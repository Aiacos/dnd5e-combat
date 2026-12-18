/**
 * Heroes of Faerun F2, Wardaway (`wardaway`), « Arène des sorts », in combat: the Lanceur casts it at the Cible.
 *  - a failed save: Speed halved (the value read on the actor), the Cible held to an action OR a Bonus Action on its turn (the Bonus Action
 *    cantrip is refused once an action is spent), the Speed back at the start of the Lanceur's next turn;
 *  - a successful save (opposite): nothing of that — Speed whole, no action-or-Bonus limit, the Bonus Action allowed after an action;
 *  - the higher slot: the damage dice grow with the slot level.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { lend } from "../lib/arcana.mjs";

const HOF = id => `Compendium.dnd-heroes-faerun.options.Item.${id}`;
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const CAST = "BqbqQHgxcTsuNXJ0";
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "faerun F2 — Wardaway: halved Speed to the caster's next turn, an action or a Bonus Action, nothing on a success, more dice at a higher slot",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.options");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun absent: not applicable"); return; }
    const caster = await ctx.token("Lanceur");
    const target = await ctx.token("Cible");
    const hp0 = await ctx.hp(target);
    ctx.restore(() => ctx.setHp(target, hp0));
    ctx.restore(() => ctx.removeEffectsFrom(target, "wardaway"));
    const ward = (await lend(ctx, caster, HOF("hofWardaway00000"))).itemId;
    const bolt = await ctx.ensureItem(target, `${PHB}phbsplFireBolt00`, { system: { method: "atwill" } });
    const stick = await ctx.ensureItem(target, `${PHB}phbsplShillelagh`, { system: { method: "atwill" } });
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
    const walkOf = t => script(`return canvas.tokens.get(args.id).actor.system.attributes.movement.walk;`, { id: t.id });
    const expiredOf = t => script(`return canvas.tokens.get(args.id).actor.effects.filter(e => /disoriented/i.test(e.name)).map(e => !!e.duration?.expired);`, { id: t.id });
    const stateOf = async t => (await ctx.engine("stats", { tokenId: t.id })) ?? {};
    const bonusIssues = async () => (await ctx.engine("issues", { tokenId: target.id, itemId: stick })) ?? [];
    const current = async () => { const s = await ctx.combat(); const c = s.combat ?? s.combats?.[0] ?? s; return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };

    const walk0 = await walkOf(target);
    ctx.expect(walk0 > 0, `the Cible's Speed before: ${walk0}`);

    await ctx.startCombat([caster, target]);
    await pause(1500);
    const live = await ctx.combat(); const cb = live.combat ?? live.combats?.[0] ?? live;
    for ( const [t, n] of [[caster, 20], [target, 10]] ) {
      await ctx.call("set-initiative", { combatantId: cb.combatants.find(x => x.tokenId === t.id).id, value: n, combatId: ctx.ownCombat });
    }
    for ( let i = 0; (i < 4) && ((await current()) !== caster.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    if ( !ctx.expect((await current()) === caster.id, "combat: the Lanceur's turn") ) return;

    const cast = async (face, slot) => {
      await ctx.engine("rigD20", { face, count: 4 });
      const since = await ctx.lastMessageId();
      const u = await ctx.use({ tokenId: caster.id, itemId: ward, activityId: CAST, consume: false, targetTokenIds: [target.id],
        usageConfig: { spell: { slot: `spell${slot}` } } });
      await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(1500);
      const dmg = (await ctx.messagesSince(since)).find(m => m.type === "damage");
      return { dice: Number(/(\d+)d4/.exec(dmg?.rolls?.[0]?.formula ?? "")?.[1] ?? 0) };
    };

    // Failed save at the first slot.
    let r = await cast(1, 1);
    ctx.expect(r.dice === 2, `slot 1: 2d4 (${r.dice}d4)`);
    ctx.expect((await walkOf(target)) === walk0 / 2, `failed save: Speed halved (${walk0} -> ${await walkOf(target)})`);
    ctx.expect((await stateOf(target)).actionOrBonus === true, "failed save: the Cible is held to an action or a Bonus Action");
    // Its turn: an action, then the Bonus Action is refused.
    await ctx.nextTurn(); await pause(2000);
    ctx.expect((await current()) === target.id, "combat: the Cible's turn");
    ctx.expect((await bonusIssues()).length === 0, "before any action: the Bonus Action cantrip is allowed");
    const u = await ctx.use({ tokenId: target.id, itemId: bolt, consume: false, targetTokenIds: [caster.id] });
    await ctx.settle(u.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
    await pause(1500);
    const issues = await bonusIssues();
    ctx.log(`Bonus Action issues after an action: ${JSON.stringify(issues)}`);
    ctx.expect(issues.length > 0, "failed save: after an action the Bonus Action is refused (forceable)");
    // Back to the Lanceur: the Speed is whole again.
    await ctx.nextTurn(); await pause(2500);
    ctx.expect((await current()) === caster.id, "combat: the Lanceur's turn again");
    ctx.expect((await walkOf(target)) === walk0, `the Lanceur's next turn: Speed whole again (${await walkOf(target)})`);
    ctx.log(`Disoriented expired flags: ${JSON.stringify(await expiredOf(target))}`);

    // Higher slot.
    await ctx.removeEffectsFrom(target, "wardaway");
    r = await cast(1, 3);
    ctx.expect(r.dice === 6, `slot 3: 6d4 (${r.dice}d4)`);
    await ctx.removeEffectsFrom(target, "wardaway");

    // Successful save: none of it. The Cible takes its turn again next round.
    await ctx.nextTurn(); await pause(2000);
    await ctx.nextTurn(); await pause(2000);
    ctx.expect((await current()) === caster.id, "combat: the Lanceur's turn, next round");
    r = await cast(20, 1);
    ctx.expect((await walkOf(target)) === walk0, `successful save: Speed whole (${await walkOf(target)})`);
    ctx.expect((await stateOf(target)).actionOrBonus === false, "successful save: no action-or-Bonus limit");
    await ctx.nextTurn(); await pause(2000);
    const u2 = await ctx.use({ tokenId: target.id, itemId: bolt, consume: false, targetTokenIds: [caster.id] });
    await ctx.settle(u2.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
    await pause(1500);
    ctx.expect((await bonusIssues()).length === 0, "successful save: after an action the Bonus Action is still allowed");

    await ctx.endCombat();
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
