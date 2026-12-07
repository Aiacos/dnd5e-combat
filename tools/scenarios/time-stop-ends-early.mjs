/**
 * Time Stop (`extraTurns`, issue #274, PR #299): the GM ends the spell early ("this spell ends if one of the actions you use
 * during this period … affects a creature other than you", SRD 5.2) by setting the turn by hand to the next combatant — the way
 * PR #299 gives for it. Magicien, Zombi, Guerrier in that order; the Magicien is given two extra turns.
 *  1. One extra turn taken ("next turn" held), then the GM clicks the Zombi: the Zombi plays.
 *  2. The turns left are gone: nothing is left on the caster once the tracker has moved past him.
 *  3. Next round, the Magicien's own turn ends normally: "next turn" passes to the Zombi, no leftover extra turn.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Time Stop — ended early by the GM: no leftover turns in a later round",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Zombi", "Guerrier"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Zombi or Guerrier missing: not applicable"); return; }
    const wizard = await ctx.token("Magicien");
    const zombi = await ctx.token("Zombi");
    const fighter = await ctx.token("Guerrier");
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 15000 }))?.result;
    ctx.restore(() => script(`await canvas.tokens.get(args.id)?.actor?.unsetFlag("${MODULE_ID}", "extraTurns"); return true;`, { id: wizard.id }));

    await ctx.startCombat([wizard, zombi, fighter]);
    const cid = ctx.ownCombat;
    const ids = await script(`return Object.fromEntries(game.combats.get(args.cid).combatants.map(x => [x.tokenId, x.id]));`, { cid });
    for ( const [token, value] of [[wizard, 20], [zombi, 15], [fighter, 10]] ) {
      await ctx.call("set-initiative", { combatantId: ids[token.id], value, combatId: cid });
    }
    const state = () => script(`const c = game.combats.get(args.cid);
      return { round: c.round, turn: c.turn, current: c.combatant?.tokenId ?? null };`, { cid });
    const next = async () => { await ctx.nextTurn(); await pause(2500); return state(); };
    const flag = () => script(`return canvas.tokens.get(args.id).actor.getFlag("${MODULE_ID}", "extraTurns") ?? null;`, { id: wizard.id });
    for ( let i = 0; (i < 4) && ((await state()).current !== wizard.id); i++ ) await next();
    if ( !ctx.expect((await state()).current === wizard.id, "the Magicien's turn") ) return;
    const s0 = await state();

    await script(`await canvas.tokens.get(args.id).actor.setFlag("${MODULE_ID}", "extraTurns", { combat: args.cid, left: 2, item: "Time Stop" }); return true;`,
      { id: wizard.id, cid });

    // 1. One extra turn, then the GM ends the spell by setting the turn to the Zombi by hand.
    const s1 = await next();
    ctx.expect((s1.current === wizard.id) && (s1.round === s0.round), `extra turn 1: the Magicien again (${JSON.stringify(s1)})`);
    ctx.expect((await flag())?.left === 1, `one turn left (${JSON.stringify(await flag())})`);
    const zTurn = await script(`return game.combats.get(args.cid).turns.findIndex(t => t.id === args.zc);`, { cid, zc: ids[zombi.id] });
    await script(`await game.combats.get(args.cid).update({ turn: args.turn }); return true;`, { cid, turn: zTurn });
    await pause(2500);
    const s2 = await state();
    ctx.expect(s2.current === zombi.id, `the GM set the turn to the Zombi: it plays (${JSON.stringify(s2)})`);

    // 2. The sequence is over: nothing left on the caster.
    const left = await flag();
    ctx.expect(!left, `the spell ended early: no turns left on the caster (${JSON.stringify(left)})`);

    // 3. Next round, the Magicien's own turn ends normally.
    for ( let i = 0; (i < 4) && ((await state()).current !== wizard.id); i++ ) await next();
    const s3 = await state();
    ctx.expect((s3.current === wizard.id) && (s3.round === s0.round + 1), `next round: the Magicien's turn (${JSON.stringify(s3)})`);
    const s4 = await next();
    ctx.expect(s4.current === zombi.id, `next round: "next turn" passes to the Zombi, no leftover extra turn (${JSON.stringify(s4)})`);
  }
};
