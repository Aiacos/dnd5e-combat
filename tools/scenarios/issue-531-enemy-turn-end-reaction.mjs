/**
 * Issue #531 (REA-01, REA-02, TRN-06): a Reaction taken when an enemy ends its turn belongs to the time before the reactor's own turn, even when the
 * reactor acts next. Test arena, GM side: the Bandit (reactor, first in the order) carries a test feature { on: "enemyTurnEnd", enemy within
 * 5 feet, do: use against the source }; the Guerrier beside it is the enemy. The Zombi, the Bandit's ally, is the third creature.
 *  1. Duel, the Bandit acts right after the Guerrier: the Reaction is taken at the end of the Guerrier's turn, three rounds in a row.
 *  2. The use cancelled gives nothing more than what it took.
 *  3. The Bandit already reacted during the Guerrier's turn: no window at its end, and its new turn has its Reaction.
 *  4. Going back a turn opens no window; the Guerrier's turn ended again offers nothing to a Bandit that had reacted.
 *  5. The Zombi acts between them: window each round, the Reaction is missing during the Zombi's turn and back at the Bandit's.
 *  6. Answered once the Bandit's turn has begun, after the Zombi's: the new turn keeps its Reaction.
 *  7. Two Reactions per round, one per turn: after one during the Guerrier's turn, none at the end of that same turn.
 *  8. Answered at once, while the budget of the Bandit's new turn is still being written (that write delayed by 5 s): nothing is lost.
 */
import { freshFight, knownWindows } from "../lib/smite-counter.mjs";
import { script, MODULE_ID, pause, lendReaction, besideOf, withSettings, turnOf, reactionsLeft, reactionsTaken, windowAtGm, noErrors }
  from "../lib/turn-end-reaction.mjs";

const NAME = "Test: turn end";
const IDENTIFIER = "test-turn-end-reaction";
const ACTIVITY = "testTurnEnd00001";
const TRIGGERS = [{ on: "enemyTurnEnd", if: { "source.nearSelf": { distance: 5, units: "ft" } }, do: [{ type: "use", activity: ACTIVITY, target: "source" }] }];

export default {
  name: "issue #531 — a Reaction at the end of an enemy's turn never takes the one of the reactor's new turn",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const names = ["Bandit", "Guerrier", "Zombi"];
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")}: one is missing, not applicable`); return; }
    const [bandit, fighter, zombi] = [await ctx.token("Bandit"), await ctx.token("Guerrier"), await ctx.token("Zombi")];
    await withSettings(ctx, { reactionPrompts: "ask" });
    await besideOf(ctx, fighter, bandit);
    const item = await lendReaction(ctx, bandit, { identifier: IDENTIFIER, activity: ACTIVITY, name: NAME, entry: { triggers: TRIGGERS } });

    const left = () => reactionsLeft(ctx, bandit);
    /** Goes to the end of the Guerrier's turn: what the Bandit is offered there, answered with `answer`. */
    const endFighterTurn = async (answer, ms=8000) => {
      for ( let i = 0; (i < 3) && ((await turnOf(ctx)).token !== fighter.id); i++ ) { await ctx.nextTurn(); await pause(1500); }
      const known = await knownWindows(ctx);
      await ctx.nextTurn();
      const found = await windowAtGm(ctx, NAME, { answer, known, ms });
      await pause(2500);
      return found;
    };
    const react = () => script(ctx, `const a = canvas.tokens.get(args.t).actor.items.get(args.i).system.activities.contents[0];
      await a.use({ "${MODULE_ID}": { confirmed: true } }, { configure: false }); return true;`, { t: bandit.id, i: item });
    const previousTurn = async () => { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); };

    // 1. Duel: Bandit, Guerrier, Bandit…
    await freshFight(ctx, [bandit, fighter]);
    ctx.expect((await turnOf(ctx)).token === bandit.id, "duel: the Bandit's turn first");
    for ( const round of [1, 2, 3] ) {
      const d = await endFighterTurn("use");
      ctx.expect(!!d, `1. round ${round}: the Guerrier ends its turn, the Bandit is offered its Reaction`);
      const twin = d ? await windowAtGm(ctx, NAME, { known: [d.id], ms: 1500 }) : null;
      ctx.expect(!twin, `1. round ${round}: a single window`);
      const now = await turnOf(ctx);
      ctx.expect((now.token === bandit.id) && ((await left()) === 1), `1. round ${round}: taken; the Bandit's new turn still has its Reaction (${await left()})`);
    }

    // 2. The last use is cancelled before any roll.
    await script(ctx, `const { cancelUsage } = await import("/modules/${MODULE_ID}/scripts/runtime/engine/cancel.mjs");
      await cancelUsage(game.messages.contents.findLast(m => (m.type === "usage") && (m.getAssociatedActivity?.()?.id === args.a))); return true;`, { a: ACTIVITY });
    await pause(1500);
    ctx.expect((await left()) === 1, `2. the use cancelled: one Reaction, not two (${await left()})`);

    // 3. Mirror case: it already reacted, during the Guerrier's turn.
    await ctx.nextTurn(); await pause(1500);
    ctx.expect((await turnOf(ctx)).token === fighter.id, "3. the Guerrier's turn");
    await react(); await pause(2000);
    ctx.expect((await left()) === 0, `3. the Bandit reacts during that turn (${await left()} left)`);
    ctx.expect(!(await endFighterTurn("none", 6000)), "3. no window at the end of the turn: its Reaction was gone, whatever its new turn gives back");
    ctx.expect((await left()) === 1, `3. its new turn has its Reaction (${await left()})`);

    // 4. Going back a turn.
    let known = await knownWindows(ctx);
    await previousTurn();
    ctx.expect(!(await windowAtGm(ctx, NAME, { known, ms: 5000 })), "4. back to the Guerrier's turn: no window");
    ctx.expect(!(await endFighterTurn("none", 6000)), "4. that turn ended again: still nothing for a Bandit that had reacted");
    ctx.expect((await left()) === 1, `4. the Bandit's turn has its Reaction (${await left()})`);
    await ctx.nextTurn(); await pause(1500);   // the Guerrier's turn
    known = await knownWindows(ctx);
    await previousTurn();
    ctx.expect(!(await windowAtGm(ctx, NAME, { known, ms: 5000 })), "4. from the Guerrier's turn back to the Bandit's: the Guerrier's turn did not end, no window");

    // 5. A third creature acts between them.
    await freshFight(ctx, [bandit, fighter, zombi]);
    for ( const round of [1, 2] ) {
      ctx.expect(!!(await endFighterTurn("use")), `5. three creatures, round ${round}: the window opens`);
      ctx.expect(((await turnOf(ctx)).token === zombi.id) && ((await left()) === 0), `5. during the Zombi's turn the Reaction is spent (${await left()})`);
      await ctx.nextTurn(); await pause(1500);
      ctx.expect((await left()) === 1, `5. the Bandit's turn gives it back (${await left()})`);
    }

    // 6. The window is still open when the Bandit's turn begins.
    const open = await endFighterTurn(null);
    if ( ctx.expect(!!open, "6. the window opens, left unanswered") ) {
      const since = await ctx.lastMessageId();
      await ctx.nextTurn(); await pause(1500);
      await ctx.call("answer-dialog", { id: open.id, button: open.button });
      await pause(2500);
      ctx.expect((await reactionsTaken(ctx, since, item)) === 1, "6. taken after the Bandit's turn began");
      ctx.expect((await left()) === 1, `6. the new turn keeps its Reaction (${await left()})`);
    }

    // 7. Two Reactions per round, one per turn.
    await ctx.engine("overrideContent", { identifier: IDENTIFIER, entry: { triggers: TRIGGERS, reactions: { perRound: 2 } } });
    await freshFight(ctx, [bandit, fighter]);
    ctx.expect((await left()) === 2, `7. two Reactions per round (${await left()})`);
    await ctx.nextTurn(); await pause(1500);
    await react(); await pause(2000);
    ctx.expect(!(await endFighterTurn("none", 6000)), "7. one taken during the Guerrier's turn: none more at the end of that same turn");
    ctx.expect(!!(await endFighterTurn("use")), "7. next round, nothing taken during the turn: offered");
    ctx.expect((await left()) === 2, `7. the new turn has both (${await left()})`);

    // 8. A slow server: the writes on the Bandit's combatant are done in order, the first one 5 s late.
    await freshFight(ctx, [bandit, fighter]);
    await ctx.nextTurn(); await pause(1500);
    await script(ctx, `const c = game.combats.get(args.c).combatants.find(x => x.tokenId === args.t); const setFlag = c.setFlag;
      let queue = null;
      c.setFlag = (...a) => (queue = (queue ?? new Promise(r => setTimeout(r, 5000))).then(() => setFlag.apply(c, a))); return true;`,
    { c: ctx.ownCombat, t: bandit.id });
    const since = await ctx.lastMessageId();
    ctx.expect(!!(await endFighterTurn("use")), "8. the window opens, answered at once");
    ctx.expect((await reactionsTaken(ctx, since, item)) === 1, "8. the Reaction is taken before the new budget is written");
    await pause(6000);
    ctx.expect((await left()) === 2, `8. the new turn has both (${await left()})`);

    await noErrors(ctx);
  }
};
