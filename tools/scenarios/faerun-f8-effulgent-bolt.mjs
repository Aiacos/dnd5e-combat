/**
 * Heroes of Faerun F8, Elminster's Effulgent Spheres, Energy Blast and the end of the spell, « Arène des sorts »:
 *  1. a ranged spell attack by a Bonus Action that hits: 3d6 of the type the caster chooses (lightning), one sphere spent;
 *  2. the bolt that MISSES spends its sphere too, and deals nothing;
 *  3. a second bolt in the same turn is refused (the Bonus Action is spent); a target beyond 120 feet is refused;
 *  4. two spheres left: the bolt leaves one and the spell's effect stays; ONE sphere left: the bolt (even a miss) spends the last and the
 *     spell's effect is gone, with its end card;
 *  5. the spell's effect gone: no sphere is spent by an Absorb Energy either (the window is not offered).
 * Puts back: slots, lent items, effects, hit points, combat.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { setSlots, answerChoice, buttonLike } from "../lib/arcana.mjs";
import { hasHeroes, pause } from "../lib/faerun-f3.mjs";
import { ACT, MODULE_ID, REASON, gives, legalityWindow, script, lendSpheres, spheresLeft, setSpheres, sphereEffects, clearEffects, cast } from "../lib/faerun-f8.mjs";

export default {
  name: "faerun F8 — Effulgent Spheres: Energy Blast spends its sphere hit or miss, the last sphere ends the spell",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const caster = await ctx.token("Lanceur");
    const target = await ctx.token("Cible");
    const far = await ctx.token("Cible lointaine");
    const hp0 = await ctx.hp(target);
    ctx.restore(() => ctx.setHp(target, hp0));
    await setSlots(ctx, caster, { spell6: 3 });
    const item = await lendSpheres(ctx, caster);
    ctx.restore(() => clearEffects(ctx, caster, item).catch(() => {}));
    const issues = (activityId, who=target) => ctx.engine("issues", { tokenId: caster.id, itemId: item, activityId, targetTokenIds: [who.id] }).then(r => r ?? []);
    const damageOf = async since => {
      const out = [];
      for ( let k = 0; (k < 12) && !out.length; k++ ) {
        for ( const m of (await ctx.messagesSince(since)).filter(x => x.type === "damage") ) {
          out.push(...((await script(ctx, `return (game.messages.get(args.id)?.rolls ?? []).map(r => ({ type: r.options?.type ?? null, total: r.total, formula: r.formula }));`, { id: m.id })) ?? []));
        }
        if ( !out.length ) await pause(600);
      }
      return out;
    };
    /** One bolt at the Cible: the d20 forced (`face`), the type window answered with `type`. */
    const bolt = async (face, type, { who=target }={}) => {
      await ctx.setHp(who, hp0);
      await ctx.engine("rigD20", { face, count: 2 });
      const since = await ctx.lastMessageId();
      const used = await ctx.use({ tokenId: caster.id, itemId: item, activityId: ACT.blast, targetTokenIds: [who.id], consume: true });
      const asked = type ? await answerChoice(ctx, /type|Acid|Acide/i, buttonLike(new RegExp(type, "i")), { ms: 12000 }) : null;
      await ctx.settle(used.usageMessageId, { timeoutMs: 40000 }).catch(err => ctx.log(`bolt settle: ${err.message}`));
      await pause(2500);
      return { asked, since, damage: await damageOf(since), lost: hp0 - (await ctx.hp(who)) };
    };
    const fresh = async n => { await clearEffects(ctx, caster, item); await setSpheres(ctx, caster, item, 0); await cast(ctx, caster, item, 6); await setSpheres(ctx, caster, item, n); };

    // 1. A hit, the type chosen.
    await fresh(6);
    let r = await bolt(19, "lightning");
    ctx.log(`hit: ${JSON.stringify({ asked: r.asked?.buttons, damage: r.damage, lost: r.lost })}`);
    ctx.expect(!!r.asked, "the type window opens before the roll (five types)");
    ctx.expect(r.damage.some(d => d.type === "lightning" && /3d6/.test(d.formula)), `3d6 of the chosen type: lightning (${JSON.stringify(r.damage)})`);
    ctx.expect(r.lost >= 3 && r.lost <= 18, `the target lost 3 to 18 (${r.lost})`);
    ctx.expect((await spheresLeft(ctx, caster, item)) === 5, `one sphere spent (${await spheresLeft(ctx, caster, item)} left of 6)`);

    // 2. A miss.
    r = await bolt(1, null);
    ctx.expect(r.lost === 0 && !r.damage.length, `the bolt misses: no damage (${r.lost}, ${JSON.stringify(r.damage)})`);
    ctx.expect((await spheresLeft(ctx, caster, item)) === 4, `the sphere is spent although it missed (${await spheresLeft(ctx, caster, item)} left)`);

    // 3. One Bonus Action per turn; the range.
    await fresh(6);
    await ctx.startCombat([caster, target]);
    await pause(1500);
    const live = await ctx.combat(); const cb = live.combat ?? live.combats?.[0] ?? live;
    for ( const [t, n] of [[caster, 20], [target, 10]] ) await ctx.call("set-initiative", { combatantId: cb.combatants.find(x => x.tokenId === t.id).id, value: n, combatId: ctx.ownCombat });
    const current = async () => { const st = await ctx.combat(); const c = st.combat ?? st.combats?.[0] ?? st; return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    for ( let i = 0; (i < 4) && ((await current()) !== caster.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    ctx.expect((await current()) === caster.id, "combat: the caster's turn");
    const beyond = await legalityWindow(ctx, caster, item, ACT.blast, far.id);
    ctx.log(`the far target (150 ft), Bonus Action available: ${beyond}`);
    ctx.expect(!!beyond && REASON.range.test(beyond) && !REASON.bonusSpent.test(beyond), `a target beyond 120 feet is refused for its range, the Bonus Action being free (${beyond})`);
    const bonusBefore = (await ctx.engine("budget", { tokenId: caster.id }))?.bonus;
    r = await bolt(19, "cold");
    const bonusAfter = (await ctx.engine("budget", { tokenId: caster.id }))?.bonus;
    ctx.expect(bonusBefore > 0 && bonusAfter === 0, `the bolt spends the Bonus Action (${bonusBefore} -> ${bonusAfter})`);
    const second = await issues(ACT.blast);
    ctx.log(`second bolt, same turn: ${JSON.stringify(second)}`);
    ctx.expect(gives(second, REASON.bonusSpent), `a second bolt in the same turn is refused because the Bonus Action is spent (${JSON.stringify(second)})`);
    await ctx.endCombat();
    ctx.ownCombat = null;

    // 4. The end of the spell: the last sphere spent by a bolt that HITS (the damage is dealt), then by a miss.
    await fresh(1);
    r = await bolt(19, "acid");
    ctx.expect(r.damage.some(d => d.type === "acid") && r.lost >= 3, `the last sphere spent by a bolt that hits: the damage is still dealt (${r.lost}, ${JSON.stringify(r.damage)})`);
    ctx.expect((await spheresLeft(ctx, caster, item)) === 0 && !(await sphereEffects(ctx, caster, item)).includes("Orbiting Spheres"), `... and the spell ends (${await spheresLeft(ctx, caster, item)} left, ${JSON.stringify(await sphereEffects(ctx, caster, item))})`);
    await fresh(2);
    r = await bolt(19, "acid");
    ctx.expect((await spheresLeft(ctx, caster, item)) === 1, `two spheres, one bolt: one left (${await spheresLeft(ctx, caster, item)})`);
    ctx.expect((await sphereEffects(ctx, caster, item)).includes("Orbiting Spheres"), "one sphere left: the spell's effect stays");
    const since = await ctx.lastMessageId();
    r = await bolt(1, null);
    await pause(1500);
    ctx.expect((await spheresLeft(ctx, caster, item)) === 0, `the last bolt, a miss, spends the last sphere (${await spheresLeft(ctx, caster, item)})`);
    ctx.expect(!(await sphereEffects(ctx, caster, item)).includes("Orbiting Spheres"), `no sphere left: the spell's effect is gone (${JSON.stringify(await sphereEffects(ctx, caster, item))})`);
    const cards = (await ctx.messagesSince(since)).filter(m => m.flags?.[MODULE_ID]?.ended);
    ctx.expect(cards.some(m => m.flags[MODULE_ID].ended.reason === "usesSpent"), `the end card says the sphere ran out (${cards.length} end card)`);

    // 5. No spell, no sphere to spend.
    await setSpheres(ctx, caster, item, 3);
    const gone = await issues(ACT.absorb, caster);
    ctx.expect(gives(gone, REASON.needsEffect), `the spell gone with spheres left: Absorb Energy is refused because it needs the spell's effect (${JSON.stringify(gone)})`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
