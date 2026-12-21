/**
 * Heroes of Faerun F2, Spellfire Storm (`spellfire-storm`), « Arène des sorts », in combat: the Constitution save to cast, for every kind of
 * casting. A creature the area affects that casts a spell inside it saves; failed, the spell is lost, the slot is kept and the action kept
 * for that kind of casting is spent.
 *  - a spell cast as a REACTION (Shield, used by hand): lost on a failed save, Reaction spent, slot kept; goes through on a made save;
 *  - the spared Allié casts the same spell with no save;
 *  - a spell cast as a Bonus Action (Healing Word) and a cantrip (Fire Bolt, an action): the same save, lost, Bonus Action / action spent;
 *  - a Reaction spell offered by the reaction window (the creature is attacked and chooses Shield): the same save, the spell lost.
 * The text names « a spell »: a cantrip is one, and the engine asks it of a cantrip too.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { lend } from "../lib/arcana.mjs";

const HOF = id => `Compendium.dnd-heroes-faerun.options.Item.${id}`;
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "faerun F2 — Spellfire Storm: the save to cast also meets a Reaction spell, a Bonus Action spell and a cantrip, by hand and through the reaction window",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.options");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun absent: not applicable"); return; }
    const caster = await ctx.token("Lanceur");
    const ally = await ctx.token("Allié");
    const foeA = await ctx.token("Cible");
    const foeB = await ctx.token("Cible voisine");
    const grid = await ctx.gridSize();
    const all = [caster, ally, foeA, foeB];
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
    const unrig = () => script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`).catch(() => {});
    const rig = async (face, count=1) => { await unrig(); await ctx.engine("rigD20", { face, count }); };
    ctx.restore(unrig);
    const slotsOf = t => script(`return canvas.tokens.get(args.t).actor.system.spells.spell1.value ?? null;`, { t: t.id });
    const settings = {};
    for ( const key of ["reactionPrompts", "refusalMode", "zoneChoice"] ) settings[key] = (await ctx.engine("setting", { key }))?.now;
    ctx.restore(async () => { for ( const [key, value] of Object.entries(settings) ) await ctx.engine("setting", { key, value }).catch(() => {}); });
    await ctx.engine("setting", { key: "zoneChoice", value: "never" });
    for ( const t of all ) {
      const pos = await ctx.position(t); const hp = await ctx.hp(t);
      const before = await script(`const s = canvas.tokens.get(args.t).actor.system.spells.spell1; return { value: s.value, override: s.override ?? null };`, { t: t.id });
      ctx.restore(() => ctx.setHp(t, hp));
      ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: pos.x, y: pos.y, elevation: pos.elevation }).catch(() => {}));
      ctx.restore(() => ctx.removeEffectsFrom(t, "spellfire-storm"));
      ctx.restore(() => script(`await canvas.tokens.get(args.t).actor.update({ "system.spells.spell1.value": args.v, "system.spells.spell1.override": args.o }); return true;`, { t: t.id, v: before.value, o: before.override }).catch(() => {}));
      await script(`await canvas.tokens.get(args.t).actor.update({ "system.spells.spell1.override": 6, "system.spells.spell1.value": 4 }); return true;`, { t: t.id });
    }
    const storm = (await lend(ctx, caster, HOF("hofSpellfireStor"))).itemId;
    const lent = {};
    for ( const t of [foeA, foeB, ally] ) {
      lent[t.id] = {
        shield: (await lend(ctx, t, `${PHB}phbsplShield0000`)).itemId,
        word: (await lend(ctx, t, `${PHB}phbsplHealingWor`)).itemId,
        bolt: (await lend(ctx, t, `${PHB}phbsplFireBolt00`)).itemId
      };
      ctx.restore(() => ctx.removeEffectsNamed(t, /concentr/i));
    }
    const boltCaster = (await lend(ctx, caster, `${PHB}phbsplFireBolt00`)).itemId;
    ctx.restore(() => ctx.removeEffectsNamed(caster, /concentr/i));

    // The Storm, centred on the Cible; the caster and the Allié inside (spared: the allies, the zone choice being off).
    const foePos = await ctx.position(foeA);
    await ctx.call("move-token", { tokenId: caster.id, x: foePos.x - 2 * grid, y: foePos.y, elevation: foePos.elevation });
    await ctx.call("move-token", { tokenId: ally.id, x: foePos.x - 2 * grid, y: foePos.y + grid, elevation: foePos.elevation });
    await pause(1000);
    const centre = { x: foePos.x + grid / 2, y: foePos.y + grid / 2 };
    await rig(20, 30);
    const used = await ctx.use({ tokenId: caster.id, itemId: storm, activityType: "save", consume: false, area: { shape: "circle", ...centre, radius: 4 * grid } });
    ctx.expect(used.used && !!used.regionId, "Spellfire Storm placed");
    if ( !used.regionId ) return;
    ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: used.regionId }).catch(() => {}));
    await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
    await unrig();
    await pause(3000);

    await ctx.startCombat(all);
    await pause(1500);
    const live = await ctx.combat(); const cb = live.combat ?? live.combats?.[0] ?? live;
    for ( const [t, n] of [[caster, 20], [foeA, 18], [ally, 15], [foeB, 9]] ) await ctx.call("set-initiative", { combatantId: cb.combatants.find(x => x.tokenId === t.id).id, value: n, combatId: ctx.ownCombat });
    const current = async () => { const s = await ctx.combat(); const c = s.combat ?? s.combats?.[0] ?? s; return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const turnOf = async t => { for ( let i = 0; (i < 8) && ((await current()) !== t.id); i++ ) { await ctx.nextTurn(); await pause(2500); } return (await current()) === t.id; };
    const budgetOf = async t => (await ctx.engine("budget", { tokenId: t.id }).catch(() => null)) ?? {};
    /** One cast by hand: the gate card, whether the spell went off, the slot spent, the budget before and after. */
    const castBy = async (t, itemId, face, targetIds) => {
      await rig(face, 1);
      const since = await ctx.lastMessageId();
      const s0 = await slotsOf(t); const b0 = await budgetOf(t);
      const u = await ctx.use({ tokenId: t.id, itemId, consume: true, targetTokenIds: targetIds }).catch(err => ({ error: err.message }));
      await pause(3500);
      await unrig();
      const gate = (await ctx.messagesSince(since)).map(m => m.flags?.["dnd5e-combat"]?.gate).find(g => g?.kind === "spellFailure") ?? null;
      const b1 = await budgetOf(t);
      return { gate, went: !!u?.usageMessageId, slots: s0 - (await slotsOf(t)), reaction: [b0.reaction, b1.reaction], bonus: [b0.bonus, b1.bonus], action: [b0.action, b1.action] };
    };

    // The caster's turn: the Cible is attacked and chooses Shield through the reaction window (every Reaction is fresh in round one).
    await turnOf(caster);
    // The reaction window: the caster attacks the Cible, who chooses Shield; the save to cast is failed.
    await ctx.engine("setting", { key: "reactionPrompts", value: "ask" });
    await ctx.engine("setting", { key: "refusalMode", value: "off" });
    const s0 = await slotsOf(foeA); const since = await ctx.lastMessageId();
    const shown = [];
    // Shield turns a hit into a miss only when the total is within 5 above the Armor Class: aim for two above.
    const aim = await script(`const t = canvas.tokens.get(args.t).actor, c = canvas.tokens.get(args.c).actor; return { ac: t.system.attributes.ac.value, atk: c.system.attributes.spell?.attack ?? null };`, { t: foeA.id, c: caster.id });
    const face = Math.min(19, Math.max(2, aim.ac + 2 - (aim.atk ?? 0)));
    ctx.log(`aim: AC ${aim.ac}, spell attack ${aim.atk}, die forced to ${face}`);
    await ctx.engine("rigD20", { sequence: [face, 1, 1, 1], ms: 60000 });
    const attacking = ctx.use({ tokenId: caster.id, itemId: boltCaster, targetTokenIds: [foeA.id], usageConfig: { "dnd5e-combat": { autoReact: true } } }).catch(() => null);
    for ( const stop = Date.now() + 40000; Date.now() < stop; ) {
      const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 1500, details: true }).catch(() => null);
      for ( const d of r?.windows ?? [] ) {
        shown.push(`${d.title} [${(d.buttons ?? []).map(b => b.action).join(",")}]`);
        const pick = (d.buttons ?? []).find(b => /^use/.test(b.action ?? "")) ?? null;
        if ( pick ) await ctx.call("answer-dialog", { id: d.id, button: pick.action }).catch(() => {});
      }
      if ( (await ctx.messagesSince(since)).some(m => m.flags?.["dnd5e-combat"]?.gate?.kind === "spellFailure") ) break;
    }
    await attacking; await pause(3000); await unrig();
    ctx.log(`windows seen: ${shown.join(" | ") || "none"}`);
    const gate = (await ctx.messagesSince(since)).map(m => m.flags?.["dnd5e-combat"]?.gate).find(g => g?.kind === "spellFailure") ?? null;
    ctx.expect(gate?.failed === true && gate?.spell === "shield", `through the reaction path (the attacked Cible reacts): the save to cast is asked and failed (${JSON.stringify(gate)})`);
    ctx.expect((await slotsOf(foeA)) === s0, `through the reaction path: the slot is kept (${s0} -> ${await slotsOf(foeA)})`);
    ctx.expect(!(await ctx.effectsFrom(foeA, "shield")).length, "through the reaction path: Shield is not on the Cible");

    // Still the caster's turn: a Reaction spell by hand, failed (the Cible voisine).
    let c = await castBy(foeB, lent[foeB.id].shield, 1, [foeB.id]);
    ctx.log(`Reaction, failed save: ${JSON.stringify(c)}`);
    ctx.expect(c.gate?.failed === true && c.slots === 0, `a Reaction spell inside: the save is asked and failed, the slot is kept (${JSON.stringify(c.gate)}, slots ${c.slots})`);
    ctx.expect(c.reaction[0] > 0 && c.reaction[1] === 0, `the Reaction is spent (${c.reaction.join(" -> ")})`);
    c = await castBy(ally, lent[ally.id].shield, 1, [ally.id]);
    ctx.expect(!c.gate && c.slots === 1, `the spared Allié casts the Reaction spell with no save (${JSON.stringify(c)})`);

    // The Cible's own turn (its Reaction is back): the made save, then a Bonus Action spell and a cantrip.
    await turnOf(foeA);
    c = await castBy(foeA, lent[foeA.id].shield, 20, [foeA.id]);
    ctx.expect(c.gate?.failed === false && c.slots === 1, `a Reaction spell inside, save made: the spell goes through, the slot is spent (${JSON.stringify(c.gate)}, slots ${c.slots})`);
    c = await castBy(foeA, lent[foeA.id].word, 1, [foeA.id]);
    ctx.expect(c.gate?.failed === true && c.slots === 0 && c.bonus[0] > 0 && c.bonus[1] === 0, `a Bonus Action spell inside: save failed, slot kept, Bonus Action spent (${JSON.stringify(c)})`);
    c = await castBy(foeA, lent[foeA.id].bolt, 1, [caster.id]);
    ctx.log(`Cantrip, failed save: ${JSON.stringify(c)}`);
    ctx.expect(c.gate?.failed === true && c.action[0] > 0 && c.action[1] === 0, `a cantrip inside: the save is asked, failed, the action spent (${JSON.stringify(c)})`);
    await unrig();
    await ctx.endCombat();
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
