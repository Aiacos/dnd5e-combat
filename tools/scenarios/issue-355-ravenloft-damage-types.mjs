/**
 * #355: two Ravenloft: The Horrors Within 2.0.0 attacks ship dice with no damage type, so resistance never applies. The engine's
 * `dataFixes` give each its type, with a `from` guard. Arena (Zombi, the attacker; Bandit, the target), dataFixes on. The items are
 * created on the Zombi from the module's actors (`fromUuid` + `createEmbeddedDocuments`, as a drop does):
 *  - data: the Reanimated Companion's Dreadful Swipe gets Necrotic on its own die (this module's own defect); the 3d8 of the
 *    Vampire Umbral Lord's Grave Strike (pack `fallback-actors`) gets Necrotic through the Monster Manual's fix (same identifier and
 *    activity, PR #367), dice kept;
 *  - damage: Dreadful Swipe (its die is a formula on a flag of the companion, `flags.world.dsDie`, set to 4 on the Zombi for the
 *    strike) applied to the Bandit resistant to Necrotic: rolled and halved; Grave Strike the same, its Slashing whole.
 * The Bandit takes the damage on 999 temporary HP. Restores the setting, the flag, the Bandit's traits and HP, and removes the items.
 */
const RHW = "Compendium.dnd-ravenloft-horrors-within";
// key: [uuid, the activity fixed (null: the item's own dice), the type expected]
const FIXED = {
  swipe: [`${RHW}.actors.Actor.rhwReanimatedCom.Item.esYBaygflUwoZ438`, null, "necrotic"],
  grave: [`${RHW}.fallback-actors.Actor.CrIzbZx8Db8aQK0M.Item.mmGraveStrike000`, "cyu0AKgdlXdB7Mys", "necrotic"]
};
const UNTOUCHED = {};
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

// The damage of an item as stored: its own dice, then each activity's parts.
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

// The activity's damage as dnd5e builds it for a use, each roll evaluated, then applied to the target as a damage card's button does.
const HIT = `const item = canvas.tokens.get(args.attacker).actor.items.get(args.item);
  const target = canvas.tokens.get(args.target).actor;
  const config = item.system.activities.get(args.activity).getDamageConfig({});
  const rolls = [];
  for ( const r of config.rolls ) {
    const roll = new CONFIG.Dice.DamageRoll(r.parts.join(" + "), r.data, r.options);
    await roll.evaluate();
    rolls.push({ formula: roll.formula, dice: roll.dice.map(d => d.number + "d" + d.faces), value: roll.total,
      type: r.options.type ?? (r.options.types ?? [])[0] ?? null });
  }
  const before = target.system.attributes.hp.temp ?? 0;
  await target.applyDamage(rolls.map(r => ({ value: r.value, type: r.type, properties: new Set() })));
  return { rolls, lost: before - (target.system.attributes.hp.temp ?? 0) };`;

export default {
  name: "issue-355 — Ravenloft attacks with no damage type: Dreadful Swipe gets Necrotic and meets resistance",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const need = ["Zombi", "Bandit"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    const packs = JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => null)) ?? "");
    if ( ["dnd-ravenloft-horrors-within.actors", "dnd-ravenloft-horrors-within.fallback-actors"].some(p => !packs.includes(p)) ) { ctx.log("Ravenloft: The Horrors Within missing: not applicable"); return; }
    const zombie = await ctx.token("Zombi");
    const bandit = await ctx.token("Bandit");
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result ?? null;
    const fixes = await ctx.engine("setting", { key: "dataFixes" });
    ctx.restore(() => ctx.engine("setting", { key: "dataFixes", value: fixes.before }));
    await ctx.engine("setting", { key: "dataFixes", value: true });

    // --- Data: fixed where the module ships no type, left alone elsewhere ------------------------------------------------------------
    const items = { ...Object.fromEntries(Object.entries(FIXED).map(([key, [uuid]]) => [key, uuid])), ...UNTOUCHED };
    await script(UNLEND, { attacker: zombie.id });
    const lent = await script(LEND, { attacker: zombie.id, items });
    ctx.restore(() => script(UNLEND, { attacker: zombie.id }).catch(() => {}));
    if ( !ctx.expect(!!lent?.ids && Object.keys(lent.ids).length === 2, `2 items lent to the Zombi (${JSON.stringify(lent?.error ?? lent?.ids)})`) ) return;
    const { book, ids } = lent;
    await pause(2500);
    const now = await script(READ, { attacker: zombie.id, ids });
    ctx.log(`fixed: ${JSON.stringify(now)}`);
    for ( const [key, [, activity, type]] of Object.entries(FIXED) ) {
      const was = activity ? book[key].acts[activity]?.[0] : book[key].base;
      const is = activity ? now[key]?.acts[activity]?.[0] : now[key]?.base;
      ctx.expect(!!was && !was[3].length, `${key}: the module ships these dice with no type (${JSON.stringify(was)})`);
      ctx.expect(JSON.stringify(is) === JSON.stringify([...(was ?? []).slice(0, 3), [type]]), `${key}: ${type}, dice and bonus kept (${JSON.stringify(is)})`);
      // Nothing else of the item moved: its own dice (when an activity is fixed) and every other activity.
      const rest = shape => JSON.stringify({ base: activity ? shape?.base : null,
        acts: Object.fromEntries(Object.entries(shape?.acts ?? {}).filter(([id]) => id !== activity)) });
      ctx.expect(rest(now[key]) === rest(book[key]), `${key}: the rest of the item unchanged`);
    }
    for ( const key of Object.keys(UNTOUCHED) ) ctx.expect(JSON.stringify(now[key]) === JSON.stringify(book[key]), `${key} (typed) left alone (${JSON.stringify(now[key])})`);

    // --- Damage: rolled, applied to a resistant Bandit -----------------------------------------------------------------------------
    const start = await script(TARGET, { target: bandit.id });
    ctx.restore(() => script(TARGET, { target: bandit.id, set: { dr: start.dr, di: start.di, dv: start.dv, temp: start.temp, hp: start.hp } }).catch(() => {}));
    // Dreadful Swipe's die size is read on the companion (`1d(@flags.world.dsDie)`): the Zombi borrows it for the strike.
    const FLAG = `const actor = canvas.tokens.get(args.attacker).actor;
      await actor.update(args.die ? { "flags.world.dsDie": args.die } : { "flags.world.-=dsDie": null });
      return actor.flags?.world?.dsDie ?? null;`;
    await script(FLAG, { attacker: zombie.id, die: 4 });
    ctx.restore(() => script(FLAG, { attacker: zombie.id, die: null }).catch(() => {}));
    for ( const [key, activity, resisted, dice] of [["swipe", Object.keys(book.swipe.acts)[0], "necrotic", "1d4"], ["grave", FIXED.grave[1], "necrotic", "3d8"]] ) {
      // Rolled again (up to five times) while the resisted roll is under 2: halving 0 or 1 would not show the resistance.
      let r = null;
      for ( let attempt = 0; attempt < 5; attempt++ ) {
        await script(TARGET, { target: bandit.id, set: { dr: [resisted], temp: 999 } });
        r = await script(HIT, { attacker: zombie.id, item: ids[key], activity, target: bandit.id });
        ctx.log(`${key} vs ${resisted}: ${JSON.stringify(r)}`);
        if ( (r?.rolls ?? []).some(roll => (roll.type === resisted) && (roll.value >= 2)) ) break;
      }
      const expected = (r?.rolls ?? []).reduce((sum, roll) => sum + ((roll.type === resisted) ? Math.trunc(roll.value / 2) : roll.value), 0);
      ctx.expect((r?.rolls ?? []).some(roll => (roll.type === resisted) && roll.dice.includes(dice) && (roll.value >= 2)), `${key}: a ${resisted} roll of ${dice}, 2 or more (${JSON.stringify(r?.rolls)})`);
      ctx.expect((r?.rolls ?? []).every(roll => roll.type), `${key}: every roll has a damage type`);
      ctx.expect(r?.lost === expected, `${key} vs ${resisted} resistance: ${r?.lost} lost, ${expected} expected (the ${resisted} halved)`);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
