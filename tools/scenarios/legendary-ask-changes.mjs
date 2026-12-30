/**
 * Legendary actions between turns: what happens when the fight changes while the GM is asked, or while the turn waits for the GM's press
 * (PR #506, world setting `legendaryActions` on "ask"). Whatever happens, the turn is never stuck and no window or wait is left behind.
 * Test arena: Guerrier, Clerc, Zombi and two Death Knights placed for the scenario, each lent a plain legendary action.
 *  1. During the wait: "previous turn", then "next turn" again; the initiative changed; the setting put back to "auto"; the page reloaded
 *     — one press moves one turn each time.
 *  2. The page reloaded while the question is open: the turn is still there, the next press asks again.
 *  3. During the first creature's action the second one is Stunned: it is not asked.
 *  4. The combatant whose turn ends is removed while the question is open, then during the wait: the question closes, the table's wait ends.
 *  5. The combat is deleted during the wait, then while the question is open: the same, no error.
 * Restored: settings, creatures, combat, windows.
 */
import { openLegendary, pause, PLAIN } from "../lib/legendary-ask-stage.mjs";

const one = "Legendary Knight", two = "Second Knight";

export default {
  name: "legendary actions asked after each turn: the fight changes meanwhile",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Guerrier", "Clerc", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Guerrier, Clerc or Zombi absent: not applicable"); return; }
    const fighter = await ctx.token("Guerrier"), cleric = await ctx.token("Clerc"), zombie = await ctx.token("Zombi");
    const stage = await openLegendary(ctx, { near: "Guerrier", names: [one, two] });
    if ( !stage ) return;
    const { gm, set, look, until, press, ask, answer } = stage;
    const [knight, second] = stage.creatures;
    const order = [zombie, fighter, cleric, knight, second];
    let ids = await stage.fight(order);
    const alone = [second];   // nothing left to it: only the first creature is asked about
    const nameOf = id => order.find(t => t.id === id)?.name ?? id;
    const say = s => `current ${nameOf(s.current)}, ${s.passed.length} turn(s) passed, ${s.questions.length} question(s) ${s.questions.map(q => q.title).join(" | ")}, ${s.waits.length} wait(s), flag ${s.flag}`;
    /** The Guerrier's turn, held after an action. */
    const waiting = async () => {
      await stage.turnOf(fighter, { without: alone });
      await ask();
      await answer(PLAIN);
      const s = await until(x => !!x.flag, 20000);
      ctx.expect(!!s.flag && (s.current === fighter.id), `   an action taken, the turn waits (${say(s)})`);
    };
    const moves = (s, label, to=cleric) => ctx.expect((s.current === to.id) && !s.questions.length && !s.waits.length, `${label}: the turn moves, nothing left behind (${say(s)})`);

    // 1. During the wait.
    await waiting();
    await gm(`await game.combats.get(args.cid).previousTurn(); await new Promise(r => setTimeout(r, 1500)); return true;`);
    let s = await look();
    moves(s, "1. previous turn", zombie);
    await ask();
    await answer("none");
    s = await until(x => x.current === fighter.id);
    moves(s, "1. next turn, \"None\"", fighter);
    s = await press(2000);
    if ( s.questions.length ) { await answer("none"); s = await until(x => x.current === cleric.id); }
    moves(s, "1. the Guerrier's turn played again, then the next");

    await waiting();
    await ctx.call("set-initiative", { combatantId: ids[cleric.id], value: 1, combatId: ctx.ownCombat });
    await pause(1000);
    s = await press(2500);
    moves(s, "1. the Clerc's initiative lowered: the knight is next", knight);
    ctx.expect(s.passed.length === 1, `1. one press, one turn (${s.passed.length})`);
    await ctx.call("set-initiative", { combatantId: ids[cleric.id], value: 15, combatId: ctx.ownCombat });

    await waiting();
    await set("legendaryActions", "auto");
    s = await press(2500);
    moves(s, "1. the setting put back to \"auto\"");
    await set("legendaryActions", "ask");

    await waiting();
    if ( !ctx.expect(await stage.reload(), "1. the GM's page reloaded") ) return;
    s = await look();
    ctx.expect((s.current === fighter.id) && !!s.flag, `1. after the reload, still the same turn (${say(s)})`);
    s = await press(2500);
    moves(s, "1. one press after the reload");
    ctx.expect(s.passed.length === 1, `1. one press, one turn (${s.passed.length})`);

    // 2. Reloaded while the question is open.
    await stage.turnOf(fighter, { without: alone });
    await ask();
    if ( !ctx.expect(await stage.reload(), "2. the GM's page reloaded with the question open") ) return;
    s = await look();
    ctx.expect((s.current === fighter.id) && !s.questions.length, `2. the turn is still there (${say(s)})`);
    s = await ask();
    ctx.expect(s.questions.length === 1, `2. the next press asks again (${say(s)})`);
    await answer("none");
    s = await until(x => x.current === cleric.id);
    moves(s, "2. \"None\"");

    // 3. The second creature can no longer act.
    await stage.turnOf(fighter);
    await ask();
    await gm(`await canvas.tokens.get(args.t).actor.toggleStatusEffect("stunned", { active: true }); return true;`, { t: second.id });
    await pause(1000);
    await answer(PLAIN);
    s = await until(x => !!x.flag || x.questions.some(q => q.title.includes(two)), 20000);
    ctx.expect(!!s.flag && !s.questions.length, `3. the second creature, Stunned meanwhile, is not asked (${say(s)})`);
    if ( s.questions.length ) { await answer("none"); await until(x => !!x.flag); }
    s = await press(2500);
    moves(s, "3. one press");
    await gm(`await canvas.tokens.get(args.t).actor.toggleStatusEffect("stunned", { active: false }); return true;`, { t: second.id });

    // 4. The combatant whose turn ends leaves.
    const leave = token => gm(`await game.combats.get(args.cid).combatants.find(c => c.tokenId === args.t).delete(); await new Promise(r => setTimeout(r, 2500)); return true;`, { t: token.id });
    const back = async token => {
      await gm(`const c = game.combats.get(args.cid);
        await c.createEmbeddedDocuments("Combatant", [{ tokenId: args.t, sceneId: canvas.scene.id, actorId: canvas.tokens.get(args.t).document.actorId, initiative: 20 }]); return true;`, { t: token.id });
      await pause(1000);
    };
    await stage.turnOf(fighter, { without: alone });
    await ask();
    await leave(fighter);
    s = await look();
    ctx.expect(!s.questions.length && !s.waits.length, `4. removed while the question is open: the question closes (${say(s)})`);
    if ( s.questions.length ) await answer("none");
    await pause(1500);
    s = await look();
    ctx.expect(s.exists && (s.current === cleric.id), `4. the fight goes on with the next one, no turn skipped (${say(s)})`);
    await back(fighter);

    await waiting();
    await leave(fighter);
    s = await look();
    ctx.expect(!s.waits.length && (s.current === cleric.id), `4. removed during the wait: the table waits for nobody (${say(s)})`);
    s = await ask();
    if ( s.questions.length ) await answer("none");
    s = await until(x => x.current === knight.id);
    moves(s, "4. and the turns go on", knight);
    await back(fighter);

    // 5. The combat is deleted.
    await waiting();
    await gm(`await game.combats.get(args.cid).delete(); await new Promise(r => setTimeout(r, 2000)); return true;`);
    s = await look();
    ctx.expect(!s.exists && !s.questions.length && !s.waits.length, `5. deleted during the wait: nothing left (${say(s)})`);
    ids = await stage.fight(order);
    await stage.turnOf(fighter, { without: alone });
    s = await ask();
    ctx.expect(s.questions.length === 1, `5. a new combat: asked (${say(s)})`);
    await gm(`await game.combats.get(args.cid).delete(); await new Promise(r => setTimeout(r, 2000)); return true;`);
    s = await look();
    ctx.expect(!s.exists && !s.questions.length && !s.waits.length, `5. deleted while the question is open: it closes (${say(s)})`);
  }
};
