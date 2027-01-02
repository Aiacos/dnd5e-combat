/**
 * #355 (PR #367): seven Monster Manual 1.4.0 attacks ship damage dice with no damage type, so resistance never applies. The engine's
 * `dataFixes` give each its stat block's type, with a `from` guard. Arena (Zombi, the attacker; Bandit, the target), dataFixes on.
 * The items are created on the Zombi from the module's actors (`fromUuid` + `createEmbeddedDocuments`, as a drop does):
 *  - data: Vampire Umbral Lord's Grave Strike gets Necrotic on its 3d8 part (dice kept), Giant Seahorse's Ram gets Bludgeoning on its
 *    Moving Attack's 2d8 + @mod (dice and bonus kept), Cultist's Ritual Sickle gets Slashing on its own dice;
 *  - left alone: the Vampire's Grave Strike (same activity id, already typed 2d6 Necrotic) and the Elk's Ram (same identifier, other
 *    activities) keep the compendium's damage exactly;
 *  - damage: Grave Strike rolled as dnd5e builds it for a use and applied to the Bandit resistant to Necrotic: the 3d8 is rolled and
 *    halved, the Slashing is not; Ritual Sickle applied to the Bandit resistant to Slashing: the weapon's dice halved, the Necrotic not.
 * The Bandit takes the damage on 999 temporary HP. Restores the setting, the Bandit's traits and HP, and removes the items.
 */
const MM = "Compendium.dnd-monster-manual.actors.Actor";
const ITEMS = {
  umbral: `${MM}.mmVampireUmbralL.Item.mmGraveStrike000`,
  vampire: `${MM}.mmVampire0000000.Item.mmGraveStrike000`,
  seahorse: `${MM}.mmGiantSeahorse0.Item.mmRam00000000000`,
  elk: `${MM}.mmElk00000000000.Item.mmRam00000000000`,
  sickle: `${MM}.mmCultist0000000.Item.mmRitualSickle00`
};
const GRAVE = "cyu0AKgdlXdB7Mys";
const MOVING = "YI7aqJ7iiFSYAT7z";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

// The damage of an item as stored (source data: a prepared attack also lists its own dice among its parts): its own dice, then
// each activity's parts.
const SHAPE = `const shape = doc => { const s = doc._source.system; return { base: [s.damage.base.number, s.damage.base.denomination,
  s.damage.base.bonus, [...(s.damage.base.types ?? [])].sort()], acts: Object.fromEntries(Object.entries(s.activities ?? {}).map(([id, a]) =>
  [id, (a.damage?.parts ?? []).map(p => [p.number, p.denomination, p.bonus, [...(p.types ?? [])].sort()])])) }; };`;

// The compendium items' damage, then the same items created on the attacker (the engine fixes them on creation).
const LEND = `${SHAPE}
  const actor = canvas.tokens.get(args.attacker).actor;
  const book = {}, docs = [];
  for ( const [key, uuid] of Object.entries(args.items) ) {
    const doc = await fromUuid(uuid);
    if ( !doc ) return { error: "missing " + uuid };
    book[key] = shape(doc);
    const data = doc.toObject();
    delete data._id;
    data._stats = { ...(data._stats ?? {}), compendiumSource: uuid };
    data.flags = { ...(data.flags ?? {}), world: { ...(data.flags?.world ?? {}), issue355: key } };
    docs.push(data);
  }
  const created = await actor.createEmbeddedDocuments("Item", docs);
  return { book, ids: Object.fromEntries(created.map(i => [i.flags.world.issue355, i.id])) };`;

const READ = `${SHAPE}
  const actor = canvas.tokens.get(args.attacker).actor;
  return Object.fromEntries(Object.entries(args.ids).map(([key, id]) => [key, actor.items.get(id) ? shape(actor.items.get(id)) : null]));`;

const UNLEND = `const actor = canvas.tokens.get(args.attacker)?.actor;
  const ids = (actor?.items ?? []).filter(i => i.flags?.world?.issue355).map(i => i.id);
  if ( ids.length ) await actor.deleteEmbeddedDocuments("Item", ids);
  return ids.length;`;

// The Bandit's traits and HP: read, or set (resistances to `dr`, no immunity or vulnerability, `temp` temporary HP).
const TARGET = `const actor = canvas.tokens.get(args.target).actor;
  const read = () => ({ dr: [...actor.system.traits.dr.value], di: [...actor.system.traits.di.value], dv: [...actor.system.traits.dv.value],
    hp: actor.system.attributes.hp.value, temp: actor.system.attributes.hp.temp ?? 0 });
  if ( args.set ) await actor.update({ "system.traits.dr.value": args.set.dr, "system.traits.di.value": args.set.di ?? [],
    "system.traits.dv.value": args.set.dv ?? [], "system.attributes.hp.temp": args.set.temp ?? 0,
    ...(args.set.hp !== undefined ? { "system.attributes.hp.value": args.set.hp } : {}) });
  return read();`;

// The activity's damage as dnd5e builds it for a use (`getDamageConfig`, one roll per part), each roll evaluated, then applied to the
// target as a damage card's button does (`applyDamage` with one damage per roll and its type). Every die is forced to its highest face
// while it is rolled: the Zombi's Dexterity makes the sickle 1d4 - 2, which reaches 2 (so that halving shows) on a 4 only.
const HIT = `const item = canvas.tokens.get(args.attacker).actor.items.get(args.item);
  const target = canvas.tokens.get(args.target).actor;
  const config = item.system.activities.get(args.activity).getDamageConfig({});
  const rolls = [];
  for ( const r of config.rolls ) {
    const roll = new CONFIG.Dice.DamageRoll(r.parts.join(" + "), r.data, r.options);
    const draw = CONFIG.Dice.randomUniform;
    CONFIG.Dice.randomUniform = () => 0.01;   // the core maps 0…1 to the highest…lowest face
    try { await roll.evaluate(); }
    finally { CONFIG.Dice.randomUniform = draw; }
    rolls.push({ formula: roll.formula, dice: roll.dice.map(d => d.number + "d" + d.faces), value: roll.total,
      type: r.options.type ?? (r.options.types ?? [])[0] ?? null });
  }
  const damages = rolls.map(r => ({ value: r.value, type: r.type, properties: new Set() }));
  const before = target.system.attributes.hp.temp ?? 0;
  await target.applyDamage(damages);
  return { rolls, lost: before - (target.system.attributes.hp.temp ?? 0) };`;

export default {
  name: "issue-355 — Monster Manual attacks with no damage type: Grave Strike's 3d8 Necrotic and Ritual Sickle's Slashing meet resistance",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const need = ["Zombi", "Bandit"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    if ( !JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => null)) ?? "").includes("dnd-monster-manual.actors") ) {
      ctx.log("Monster Manual missing: not applicable"); return;
    }
    const zombie = await ctx.token("Zombi");
    const bandit = await ctx.token("Bandit");
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result ?? null;
    const fixes = await ctx.engine("setting", { key: "dataFixes" });
    ctx.restore(() => ctx.engine("setting", { key: "dataFixes", value: fixes.before }));
    await ctx.engine("setting", { key: "dataFixes", value: true });

    // --- Data: fixed where the module ships no type, left alone elsewhere ------------------------------------------------------------
    await script(UNLEND, { attacker: zombie.id });
    const lent = await script(LEND, { attacker: zombie.id, items: ITEMS });
    ctx.restore(() => script(UNLEND, { attacker: zombie.id }).catch(() => {}));
    if ( !ctx.expect(!!lent?.ids && Object.keys(lent.ids).length === 5, `five Monster Manual items lent to the Zombi (${JSON.stringify(lent?.error ?? lent?.ids)})`) ) return;
    const { book, ids } = lent;
    ctx.log(`book: ${JSON.stringify(book)}`);
    ctx.expect(JSON.stringify(book.umbral.acts[GRAVE]) === JSON.stringify([[3, 8, "", []]]), `the book's Grave Strike 3d8 has no type (${JSON.stringify(book.umbral.acts[GRAVE])})`);
    await pause(2000);
    const now = await script(READ, { attacker: zombie.id, ids });
    ctx.log(`fixed: ${JSON.stringify(now)}`);
    ctx.expect(JSON.stringify(now.umbral?.acts[GRAVE]) === JSON.stringify([[3, 8, "", ["necrotic"]]]),
      `Umbral Lord's Grave Strike: 3d8 Necrotic, dice kept (${JSON.stringify(now.umbral?.acts[GRAVE])})`);
    ctx.expect(JSON.stringify(now.umbral?.base) === JSON.stringify(book.umbral.base), `Umbral Lord's Grave Strike: own dice unchanged (${JSON.stringify(now.umbral?.base)})`);
    ctx.expect(JSON.stringify(now.seahorse?.acts[MOVING]) === JSON.stringify([[2, 8, "@mod", ["bludgeoning"]]]),
      `Giant Seahorse's Ram: Moving Attack 2d8 + @mod Bludgeoning (${JSON.stringify(now.seahorse?.acts[MOVING])})`);
    ctx.expect(JSON.stringify({ ...now.seahorse?.acts, [MOVING]: null }) === JSON.stringify({ ...book.seahorse.acts, [MOVING]: null })
      && JSON.stringify(now.seahorse?.base) === JSON.stringify(book.seahorse.base), "Giant Seahorse's Ram: its other activity and own dice unchanged");
    ctx.expect(JSON.stringify(now.sickle?.base) === JSON.stringify([...book.sickle.base.slice(0, 3), ["slashing"]]),
      `Cultist's Ritual Sickle: own dice Slashing (${JSON.stringify(now.sickle?.base)})`);
    ctx.expect(JSON.stringify(now.sickle?.acts) === JSON.stringify(book.sickle.acts), "Cultist's Ritual Sickle: its 1 Necrotic part unchanged");
    ctx.expect(JSON.stringify(now.vampire) === JSON.stringify(book.vampire), `Vampire's Grave Strike (same activity id, typed) left alone (${JSON.stringify(now.vampire)})`);
    ctx.expect(JSON.stringify(now.elk) === JSON.stringify(book.elk), `Elk's Ram (same identifier, other activities) left alone (${JSON.stringify(now.elk)})`);

    // --- Damage: rolled, applied to a resistant Bandit -----------------------------------------------------------------------------
    const start = await script(TARGET, { target: bandit.id });
    ctx.restore(() => script(TARGET, { target: bandit.id, set: { dr: start.dr, di: start.di, dv: start.dv, temp: start.temp, hp: start.hp } }).catch(() => {}));
    const strike = async (key, activity, resisted) => {
      await script(TARGET, { target: bandit.id, set: { dr: [resisted], temp: 999 } });
      const r = await script(HIT, { attacker: zombie.id, item: ids[key], activity, target: bandit.id });
      ctx.log(`${key} vs ${resisted}: ${JSON.stringify(r)}`);
      ctx.expect((r?.rolls ?? []).some(roll => (roll.type === resisted) && (roll.value >= 2)), `${key}: a ${resisted} roll of 2 or more, so halving shows`);
      const expected = (r?.rolls ?? []).reduce((sum, roll) => sum + ((roll.type === resisted) ? Math.trunc(roll.value / 2) : roll.value), 0);
      return { ...r, expected };
    };

    const grave = await strike("umbral", GRAVE, "necrotic");
    const necrotic = grave.rolls?.find(r => r.type === "necrotic");
    ctx.expect(!!necrotic && necrotic.dice.includes("3d8"), `Grave Strike: a Necrotic roll of 3d8 (${JSON.stringify(grave.rolls)})`);
    ctx.expect(grave.rolls?.some(r => r.type === "slashing"), "Grave Strike: its own dice are Slashing");
    ctx.expect(grave.rolls?.every(r => r.type), "Grave Strike: every roll has a damage type");
    ctx.expect(grave.lost === grave.expected, `Grave Strike vs Necrotic resistance: ${grave.lost} lost, ${grave.expected} expected (Necrotic halved, Slashing whole)`);

    const sickle = await strike("sickle", Object.keys(book.sickle.acts)[0], "slashing");
    ctx.expect(sickle.rolls?.some(r => r.type === "slashing") && sickle.rolls?.some(r => r.type === "necrotic"),
      `Ritual Sickle: a Slashing roll and a Necrotic one (${JSON.stringify(sickle.rolls)})`);
    ctx.expect(sickle.lost === sickle.expected, `Ritual Sickle vs Slashing resistance: ${sickle.lost} lost, ${sickle.expected} expected (Slashing halved, Necrotic whole)`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
