/**
 * Legendary actions between turns, the player's side (PR #506, world setting `legendaryActions`): a real "claude player" client, owner of the
 * Mage des refus, ends their turn ("End Turn" = `combat.nextTurn()`). "Arène des refus": the Mage, the Mannequin, and a Death Knight placed for the
 * scenario with a plain legendary action.
 *  1. "As today": End Turn passes at once, on both clients.
 *  2. "Ask": the question opens on the GM's client only; the player's turn stays, they see that the GM is awaited. End Turn pressed again
 *     changes nothing. "None": one turn passes, on both clients.
 *  3. After an action, the player's End Turn passes nothing and tells them why; the GM's press moves one turn.
 *  4. The GM's page reloaded while the question is open: the player's client passes the turn, once.
 *  5. The GM's page reloaded during the wait: the turn stays; the GM's press moves one turn.
 *  6. A forged query from the player, about a creature that is not theirs: refused, nothing opens, nothing moves.
 *  7. The Death Knight given to the connected player: they play it, nobody is asked.
 * Restored: settings, creature, combat, windows, the player's hooks.
 */
import { openLegendary, pause, PLAIN, LOOK, UNWATCH } from "../lib/legendary-ask-stage.mjs";

const MODULE_ID = "dnd5e-combat";

export default {
  name: "legendary actions asked after each turn: a player ends their turn",
  scene: "Arène des refus",
  players: true,

  async run(ctx) {
    const { sceneId, tokens } = await ctx.scene();
    if ( !["Mage des refus", "Mannequin des refus"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Mage or Mannequin des refus missing: not applicable"); return; }
    const mage = await ctx.token("Mage des refus"), dummy = await ctx.token("Mannequin des refus");
    const stage = await openLegendary(ctx, { near: "Mannequin des refus" });
    if ( !stage ) return;
    const { gm, set, look, until, press, answer, spent } = stage;
    const [knight] = stage.creatures;
    const ids = await stage.fight([mage, dummy, knight]);

    // The player's page: on the scene, its notices and its turns noted.
    const who = await ctx.asPlayer(`
      if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene).view(); await new Promise(r => setTimeout(r, 4000)); }
      window.__dasTold = [];
      window.__dasInfo ??= ui.notifications.info;
      ui.notifications.info = function(text, ...rest) { window.__dasTold.push(String(text)); return window.__dasInfo.call(this, text, ...rest); };
      if ( window.__dasTurnHook ) Hooks.off("combatTurnChange", window.__dasTurnHook);
      window.__dasTurns = [];
      window.__dasTurnHook = Hooks.on("combatTurnChange", (combat, prior, current) => window.__dasTurns.push(current.tokenId));
      return { user: game.user.name, gm: game.user.isGM, owner: !!canvas.scene.tokens.get(args.mage)?.isOwner, knight: !!canvas.scene.tokens.get(args.knight)?.isOwner };`,
    { scene: sceneId, mage: mage.id, knight: knight.id });
    ctx.restorePlayer(`if ( window.__dasInfo ) ui.notifications.info = window.__dasInfo; delete window.__dasInfo; delete window.__dasTold; ${UNWATCH}`);
    if ( !ctx.expect(!who?.gm && who?.owner && !who.knight, `a player, owner of the Mage, not of the Death Knight (${JSON.stringify(who)})`) ) return;

    const theirs = () => ctx.asPlayer(`${LOOK} return { ...state(), told: [...window.__dasTold] };`, { cid: ctx.ownCombat });
    const fresh = async () => { await stage.turnOf(mage); await ctx.asPlayer(`window.__dasTurns = []; window.__dasTold = []; return true;`); };
    const endTurn = () => ctx.asPlayer(`await game.combats.get(args.cid).nextTurn(); await new Promise(r => setTimeout(r, 1500)); return true;`, { cid: ctx.ownCombat });
    const say = (g, p) => `GM: ${g.current === mage.id ? "Mage" : g.current === dummy.id ? "Mannequin" : g.current}, ${g.passed.length} passed, ${g.questions.length} question(s), flag ${!!g.flag}; `
      + `player: ${p.current === mage.id ? "Mage" : p.current === dummy.id ? "Mannequin" : p.current}, ${p.passed.length} passed, ${p.questions.length} question(s), ${p.waits.length} wait(s), told ${JSON.stringify(p.told)}`;
    const held = (g, p) => [g, p].every(s => (s.current === mage.id) && !s.passed.length);
    const moved = (g, p) => [g, p].every(s => (s.current === dummy.id) && (s.passed.length === 1));

    // 1. As today.
    await set("legendaryActions", "auto");
    await fresh();
    await endTurn();
    let g = await look(), p = await theirs();
    ctx.expect(moved(g, p) && !g.questions.length && !p.told.length, `1. "auto": End Turn passes at once (${say(g, p)})`);
    await set("legendaryActions", "ask");
    await pause(500);

    // 2. Asked.
    const ended = async () => { await fresh(); await endTurn(); return until(s => s.questions.length > 0, 8000); };
    g = await ended(); p = await theirs();
    ctx.expect(held(g, p) && (g.questions.length === 1) && !p.questions.length, `2. the GM alone is asked, the turn stays (${say(g, p)})`);
    ctx.expect(p.waits.length === 1, `2. the player sees that the GM is awaited (${JSON.stringify(p.waits.map(w => ({ kind: w.kind, gm: w.gm, shown: w.shown })))})`);
    await endTurn();
    g = await look(); p = await theirs();
    ctx.expect(held(g, p) && (g.questions.length === 1), `2. End Turn again: nothing more (${say(g, p)})`);
    await answer("none");
    await until(s => s.passed.length > 0);
    await pause(2000);
    g = await look(); p = await theirs();
    ctx.expect(moved(g, p) && !p.waits.length, `2. "None": one turn, on both clients (${say(g, p)})`);

    // 3. An action.
    const acted = async () => { await ended(); await answer(PLAIN); return until(s => !!s.flag, 20000); };
    await acted();
    await endTurn();
    g = await look(); p = await theirs();
    ctx.expect(held(g, p) && !g.questions.length && ((await spent(knight)) === 1), `3. after an action, the player's End Turn passes nothing (${say(g, p)})`);
    ctx.expect(p.told.length === 1, `3. they are told why (${JSON.stringify(p.told)})`);
    ctx.expect(p.waits.length === 1, `3. and still see that the GM is awaited (${p.waits.length})`);
    g = await press(2500); p = await theirs();
    ctx.expect(moved(g, p) && !g.questions.length && !p.waits.length, `3. the GM's press: one turn (${say(g, p)})`);

    // 4. The GM leaves with the question open.
    await ended();
    if ( !ctx.expect(await stage.reload(), "4. the GM's page reloaded, the question open") ) return;
    g = await look(); p = await theirs();
    ctx.expect((g.current === dummy.id) && (p.current === dummy.id) && (p.passed.length === 1) && !g.questions.length && !p.waits.length, `4. the turn passed, once (${say(g, p)})`);

    // 5. The GM leaves during the wait.
    await acted();
    if ( !ctx.expect(await stage.reload(), "5. the GM's page reloaded during the wait") ) return;
    g = await look(); p = await theirs();
    ctx.expect((g.current === mage.id) && (p.current === mage.id) && !p.passed.length, `5. the turn is still there (${say(g, p)})`);
    g = await press(2500); p = await theirs();
    ctx.expect((g.current === dummy.id) && (p.current === dummy.id) && (p.passed.length === 1), `5. the GM's press: one turn (${say(g, p)})`);

    // 6. A forged query, on the Mannequin's turn.
    const forged = await ctx.asPlayer(`const c = game.combats.get(args.cid);
      return game.users.activeGM.query("${MODULE_ID}.legendaryHold", { combatId: c.id, combatantId: args.combatant, round: c.round, turn: c.turn, gm: game.users.activeGM.id,
        changes: { round: c.round, turn: c.turn + 1 } }, { timeout: 8000 }).then(held => ({ held }), err => ({ error: String(err?.message ?? err) }));`, { cid: ctx.ownCombat, combatant: ids[dummy.id] });
    await pause(1500);
    g = await look();
    ctx.expect((forged?.held === false) && !g.questions.length && (g.current === dummy.id), `6. a forged query is refused (${JSON.stringify(forged)}, ${g.questions.length} question(s))`);

    // 7. A creature the connected player plays.
    await gm(`await game.actors.get(args.actor).update({ ["ownership." + game.users.getName("claude player").id]: 3 }); return true;`, { actor: knight.actorId });
    await fresh();
    await endTurn();
    await pause(1500);
    g = await look(); p = await theirs();
    ctx.expect(moved(g, p) && !g.questions.length && !p.questions.length, `7. the Death Knight played by the player: nobody is asked (${say(g, p)})`);
  }
};
