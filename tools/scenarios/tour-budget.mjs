/**
 * Turn spec TRN-109, TRN-110: when the turn budget comes back. Guerrier then Zombi (fixed initiative), the Guerrier takes Dash through
 * the engine's base action item (his Action spent, `dashed`).
 *  1. Start of combat: both budgets are fresh.
 *  2. The Zombi's turn starts: the Zombi's budget is fresh, the Guerrier's stays spent (not his turn).
 *  3. Round 2, the Guerrier's turn: his budget is fresh again.
 *  4. Dash again, "next turn", then "previous turn" back to the Guerrier: a fresh budget again (the user's answer, TRN Q1), same round.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "turn budget — fresh at the start of combat and of the creature's turn, kept on another's, fresh on going back",

  async run(ctx) {
    const fighter = await ctx.token("Guerrier");
    const zombi = await ctx.token("Zombi");
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 15000 }))?.result;
    const budget = token => ctx.engine("budget", { tokenId: token.id });
    const fresh = b => (b?.action === 1) && (b?.bonus === 1) && (b?.reaction >= 1) && !b?.dashed;
    const show = b => (b ? `action ${b.action}, bonus ${b.bonus}, reaction ${b.reaction}, dashed ${!!b.dashed}` : "no budget");

    await ctx.startCombat([fighter, zombi]);
    const cid = ctx.ownCombat;
    const ids = await script(`return Object.fromEntries(game.combats.get(args.cid).combatants.map(x => [x.tokenId, x.id]));`, { cid });
    for ( const [token, value] of [[fighter, 20], [zombi, 10]] ) await ctx.call("set-initiative", { combatantId: ids[token.id], value, combatId: cid });
    const state = () => script(`const c = game.combats.get(args.cid); return { round: c.round, turn: c.turn, current: c.combatant?.tokenId ?? null };`, { cid });
    const next = async () => { await ctx.nextTurn(); await pause(2500); return state(); };
    for ( let i = 0; (i < 3) && ((await state()).current !== fighter.id); i++ ) await next();
    if ( !ctx.expect((await state()).current === fighter.id, "the Guerrier's turn") ) return;
    await pause(1500);

    // 1. Start of combat.
    const g0 = await budget(fighter); const z0 = await budget(zombi);
    ctx.expect(fresh(g0) && fresh(z0), `start of combat: both fresh (Guerrier ${show(g0)}; Zombi ${show(z0)})`);

    const dashItem = await ctx.itemId(fighter.id, "dnd5e-combat-dash").catch(() => null);
    if ( !ctx.expect(!!dashItem, "the Guerrier has the engine's Dash item") ) return;
    const dash = async () => { await ctx.use({ tokenId: fighter.id, itemId: dashItem }); await pause(2000); return budget(fighter); };
    const spent = await dash();
    ctx.expect((spent?.action === 0) && spent?.dashed, `Dash: Action spent (${show(spent)})`);

    // 2. The Zombi's turn.
    const s2 = await next();
    ctx.expect(s2.current === zombi.id, `next turn: the Zombi (${JSON.stringify(s2)})`);
    const z2 = await budget(zombi); const g2 = await budget(fighter);
    ctx.expect(fresh(z2), `start of the Zombi's turn: his budget is fresh (${show(z2)})`);
    ctx.expect((g2?.action === 0) && g2?.dashed, `opposite: the Guerrier's budget is not reset on another's turn (${show(g2)})`);

    // 3. Round 2, the Guerrier again.
    const s3 = await next();
    ctx.expect((s3.current === fighter.id) && (s3.round === s2.round + 1), `next turn: round ${s3.round}, the Guerrier (${JSON.stringify(s3)})`);
    const g3 = await budget(fighter);
    ctx.expect(fresh(g3), `start of the Guerrier's turn: fresh again (${show(g3)})`);

    // 4. Going back.
    const again = await dash();
    ctx.expect(again?.action === 0, `Dash again: Action spent (${show(again)})`);
    await next();
    await script(`await game.combats.get(args.cid).previousTurn(); return true;`, { cid });
    await pause(2500);
    const s4 = await state();
    ctx.expect((s4.current === fighter.id) && (s4.round === s3.round), `previous turn: back to the Guerrier, round ${s4.round} (${JSON.stringify(s4)})`);
    const g4 = await budget(fighter);
    ctx.expect(fresh(g4), `going back gives the Guerrier a fresh budget (${show(g4)})`);
  }
};
