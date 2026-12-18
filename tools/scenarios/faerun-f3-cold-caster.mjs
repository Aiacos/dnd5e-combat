/**
 * Heroes of Faerun F3, Cold Caster (`cold-caster`, premium module `dnd-heroes-faerun` 2.1.1), « Arène des sorts », the Lanceur.
 * Term: when an attack roll deals Cold damage, the character may weaken the creature's next saving throw (-1d4), once per turn.
 *  - a Fire Bolt hit (not Cold): no window, no effect (the opposite);
 *  - a Ray of Frost hit (Cold): the offer opens; accepted, the Cible carries the effect and the use is spent;
 *  - the Cible's next saving throw carries -1d4, and the effect ends with that save (it breaks on a save);
 *  - a second Ray of Frost hit, the use spent: no new effect (once per turn);
 *  - a Ray of Frost hit, the offer declined: no effect, the use kept;
 *  - the next turn of the character: the use is back (once per TURN, not once per combat).
 * Played in a combat: dnd5e spends a use that recovers only on combat periods inside a combat only.
 * Restores: lent items, effects, Hit Points, settings, dice.
 */
import { lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes, phbSpell, watchWindows, yes, aimFor, hitFace, unrig, combatWith } from "../lib/faerun-f3.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

const FEAT_ACTIVITY = "fwB1rhhu4Zad0w5k";

export default {
  name: "faerun F3 — Cold Caster: the offer after Cold damage from an attack roll, the -1d4 on the next save, once per turn",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const caster = await ctx.token("Lanceur");
    const foe = await ctx.token("Cible");
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
    ctx.restore(() => unrig(ctx));
    for ( const t of [caster, foe] ) { const hp = await ctx.hp(t); ctx.restore(() => ctx.setHp(t, hp)); }
    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before })); };
    await setting("reactionPrompts", "ask");

    const featId = (await lend(ctx, caster, HOF("hofColdCaster000"))).itemId;
    const frostUuid = await phbSpell(ctx, "ray-of-frost");
    const boltUuid = await phbSpell(ctx, "fire-bolt");
    if ( !ctx.expect(!!frostUuid && !!boltUuid, `the spells are found (${frostUuid ? "Ray of Frost" : "-"}, ${boltUuid ? "Fire Bolt" : "-"})`) ) return;
    const frost = (await lend(ctx, caster, frostUuid)).itemId;
    const bolt = (await lend(ctx, caster, boltUuid)).itemId;
    ctx.restore(() => ctx.removeEffectsFrom(foe, "cold-caster"));

    const fight = await combatWith(ctx, [[caster, 20], [foe, 10]]);
    ctx.restore(async () => { if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; } });
    if ( !ctx.expect(await fight.turnOf(caster), "the Lanceur's turn") ) return;

    const spent = () => script(`return canvas.tokens.get(args.t).actor.items.get(args.i).system.activities.get(args.a).uses.spent;`, { t: caster.id, i: featId, a: FEAT_ACTIVITY });
    const negating = () => script(`return canvas.tokens.get(args.t).actor.effects.filter(e => /Negate/i.test(e.name)).map(e => ({ id: e.id, name: e.name, duration: e.duration?.label ?? null }));`, { t: foe.id });
    const clear = () => script(`const a = canvas.tokens.get(args.t).actor; await a.deleteEmbeddedDocuments("ActiveEffect", a.effects.filter(e => /Negate/i.test(e.name)).map(e => e.id)); return true;`, { t: foe.id });
    const resetUses = () => script(`await canvas.tokens.get(args.t).actor.items.get(args.i).system.activities.get(args.a).update({ "uses.spent": 0 }); return true;`, { t: caster.id, i: featId, a: FEAT_ACTIVITY });

    const aim = await aimFor(ctx, caster, foe);
    const face = hitFace(aim.ac, aim.spell);
    ctx.log(`aim: AC ${aim.ac}, spell attack ${aim.spell}, die forced to ${face}`);
    /** One attack roll at the Cible with the lent spell; the offer is answered `accept` (true), `decline` (false) or left alone. */
    const hit = async (itemId, accept) => {
      await ctx.engine("rigD20", { face, count: 4 });
      const watch = watchWindows(ctx, (w, buttons) => /Cold Caster|Negate/i.test(`${w.title} ${w.text}`) || (buttons.length && /Cold|Frost|Negate/i.test(w.text))
        ? (accept ? yes(buttons) : (buttons.find(b => /decline|no|non|cancel|skip/i.test(`${b.action} ${b.label}`))?.action ?? null)) : null);
      const used = await ctx.use({ tokenId: caster.id, itemId, activityType: "attack", consume: false, targetTokenIds: [foe.id], usageConfig: { "dnd5e-combat": { autoReact: true } } }).catch(err => ({ error: err.message }));
      if ( used?.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 40000 }).catch(() => null);
      await pause(2500);
      const windows = await watch.stop();
      await unrig(ctx);
      return { windows, used };
    };
    const offered = r => r.windows.filter(w => /Cold Caster|Negate|Cold/i.test(`${w.title} ${w.text}`));

    // 1. Not Cold: Fire Bolt, the use fresh.
    await clear(); await resetUses();
    let r = await hit(bolt, true);
    ctx.log(`Fire Bolt windows: ${JSON.stringify(r.windows)}`);
    ctx.expect(!offered(r).length, "Fire Bolt (fire): no Cold Caster offer");
    ctx.expect((await negating()).length === 0 && (await spent()) === 0, "Fire Bolt: no effect on the Cible, the use kept");

    // 2. Cold: Ray of Frost, offer accepted.
    r = await hit(frost, true);
    ctx.log(`Ray of Frost windows: ${JSON.stringify(r.windows)}`);
    ctx.expect(offered(r).length >= 1, "Ray of Frost (cold): the offer opens");
    const effects = await negating();
    ctx.expect(effects.length === 1, `accepted: the Cible carries the effect (${JSON.stringify(effects)})`);
    const dbg = await script(`const act = canvas.tokens.get(args.t).actor.items.get(args.i).system.activities.get(args.a);
      return { uses: { spent: act.uses.spent, max: act.uses.max, value: act.uses.value, recovery: act.uses.recovery }, consumption: act.consumption.targets.map(c => ({ type: c.type, value: c.value })) };`, { t: caster.id, i: featId, a: FEAT_ACTIVITY });
    ctx.log(`activity state after the offer: ${JSON.stringify(dbg)}`);
    ctx.expect((await spent()) === 1, `accepted: the use is spent (${await spent()})`);

    // 3. The next saving throw: -1d4, and the effect ends with it.
    const roll = await script(`const a = canvas.tokens.get(args.t).actor;
      const rolls = await a.rollSavingThrow({ ability: "wis", advantage: false, disadvantage: false }, { configure: false }, { create: true });
      return { formula: rolls?.[0]?.formula ?? null };`, { t: foe.id });
    ctx.log(`save: ${JSON.stringify(roll)}`);
    ctx.expect(/-\s*1d4/.test(roll?.formula ?? ""), `the save carries -1d4 (${roll?.formula})`);
    await pause(3000);
    ctx.expect((await negating()).length === 0, "the effect ended with that save");

    // 4. Once per turn: the use is spent, a new hit offers nothing more.
    r = await hit(frost, true);
    ctx.expect((await negating()).length === 0, `second Cold hit, use spent: no new effect (windows: ${offered(r).length})`);

    // 5. Declined.
    await clear(); await resetUses();
    r = await hit(frost, false);
    ctx.expect((await negating()).length === 0 && (await spent()) === 0, `offer declined: no effect, the use kept (${await spent()})`);
    // 6. The next turn of the character: the use is back, the offer opens again.
    await clear(); await resetUses();
    r = await hit(frost, true);
    ctx.expect(!!(await negating()).length && (await spent()) === 1, `the use spent again this turn (${await spent()})`);
    await clear();
    ctx.expect(await fight.turnOf(foe) && await fight.turnOf(caster), "round done: the Lanceur's turn again");
    ctx.expect((await spent()) === 0, `a new turn: the use is back (${await spent()})`);
    r = await hit(frost, true);
    ctx.expect(offered(r).length >= 1 && (await negating()).length === 1, "a new turn: the offer opens again and the effect is carried");
    await ctx.endCombat();
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
