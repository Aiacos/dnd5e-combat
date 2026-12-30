/**
 * PR #517: one Death Saving Throw per turn, with a player's client. The Magicien (« claude player ») at 0 Hit Points, window delay at 60 s.
 *  1. The player does not answer: after its real wait of 40 s the GM's page rolls. The player's window is still open and they click in it:
 *     no second die, one result counted, the player is told.
 *  2. The player then asks for the save again (sheet, macro): refused, told.
 *  3. The GM asks for it: a question. "Give up": nothing. "Use anyway": the second save is rolled and counts (opposite).
 *  4. The turn is passed back, then forward again: the save already made is not asked again.
 *  5. The next turn has its own save, rolled by the player in time: one die, no warning (opposite).
 *  6. Outside a fight nothing is refused: two saves in a row count (opposite).
 */
import { pause, answer } from "../lib/gm-save-window.mjs";
import { deathSaveStage, noOtherErrors, total } from "../lib/death-save-turns.mjs";

/** On the GM's page: asks for a save, clicks `args.button` in the question. Gives the question's text, or null when there is none. */
const GM_ASKS = `
  game.actors.get(args.id).rollDeathSave();
  for ( let i = 0; i < 25; i++ ) {
    await new Promise(r => setTimeout(r, 200));
    const app = [...foundry.applications.instances.values()].find(a => a.rendered && a.element?.querySelector('button[data-action="go"]'));
    if ( !app ) continue;
    const text = app.element.querySelector(".window-content")?.textContent?.trim() ?? "";
    app.element.querySelector('button[data-action="' + args.button + '"]').click();
    return text;
  }
  return null;`;

export default {
  name: "one Death Saving Throw per turn: a player's window answered after the GM's page rolled, sheet, GM's choice, turn passed back (PR #517)",
  players: true,

  async run(ctx) {
    const stage = await deathSaveStage(ctx, { seconds: 60 });
    if ( !stage ) return;

    // 1. The reported case, with the real 40 seconds.
    let since = await stage.begin();
    if ( !ctx.expect(!!(await stage.window()), "1. the window is open on the player's client") ) return;
    await stage.gmFails();
    let saves = await stage.waitSaves(since, 1, 50000);
    ctx.expect((saves.length === 1) && (saves[0].author !== stage.player), `1. unanswered: the GM's page rolls the save (${JSON.stringify(saves)})`);
    await pause(1500);
    ctx.expect(!!(await stage.window(1000)), "1. the player's window is still open");
    const late = await stage.click();
    saves = await stage.saves(since);
    let counts = await stage.counts();
    ctx.expect(!!late && !late.thrown && (saves.length === 1), `1. clicked too late: no second die (${JSON.stringify({ late, saves: saves.length })})`);
    ctx.expect(total(counts) === 1, `1. one result counted (${JSON.stringify(counts)})`);
    ctx.expect((await stage.warnings()).length === 1, `1. the player is told once (${JSON.stringify(await stage.warnings())})`);

    // 2. The sheet, same turn.
    await ctx.asPlayer(`await game.actors.get(args.id).rollDeathSave({}, { configure: false }); return true;`, { id: stage.mage.actorId });
    await pause(1000);
    counts = await stage.counts();
    ctx.expect((total(counts) === 1) && ((await stage.saves(since)).length === 1), `2. asked again from the sheet: refused (${JSON.stringify(counts)})`);
    ctx.expect((await stage.warnings()).length === 2, "2. the player is told");

    // 3. The GM.
    let text = await stage.script(GM_ASKS, { button: "cancel" });
    await pause(1500);
    ctx.expect(!!text && (total(await stage.counts()) === 1), `3. the GM is asked, gives up: nothing rolled (${text})`);
    await stage.gmFails();
    text = await stage.script(GM_ASKS, { button: "go" });
    await pause(1500);
    await answer(ctx, "normal");
    await pause(2000);
    counts = await stage.counts();
    ctx.expect(!!text && (total(counts) === 2) && ((await stage.saves(since)).length === 2), `3. "Use anyway": the second save counts (${JSON.stringify(counts)})`);

    // 4. Back and forward: no new turn of the Magicien.
    const before = (await stage.saves(since)).length;
    await stage.script(`await game.combat.previousTurn(); return true;`);
    await pause(2000);
    await ctx.nextTurn();
    const again = await stage.window(4000);
    ctx.expect(!again && ((await stage.saves(since)).length === before), `4. turn passed back then forward: no save asked again (${JSON.stringify(again)})`);
    if ( again ) await stage.click();

    // 5. The next turn, answered in time.
    since = await stage.begin();
    if ( ctx.expect(!!(await stage.window()), "5. next turn: the window opens on the player's client") ) {
      await stage.click();
      await pause(1500);
      saves = await stage.saves(since);
      counts = await stage.counts();
      ctx.expect((saves.length === 1) && (saves[0].author === stage.player) && (counts.success === 1) && !counts.failure,
        `5. one save, the player's (${JSON.stringify({ saves, counts })})`);
      ctx.expect(!(await stage.warnings()).length, "5. nothing refused");
    }

    // 6. Outside a fight.
    await stage.script(`await game.combats.get(args.combat)?.delete(); return true;`, { combat: ctx.ownCombat });
    await pause(1500);
    await ctx.call("update-actor", { actorId: stage.mage.actorId, actorData: { "system.attributes.death.success": 0, "system.attributes.death.failure": 0 } });
    await ctx.engine("rigD20", { face: 7, count: 2 });
    await stage.script(`const a = game.actors.get(args.id); for ( let i = 0; i < 2; i++ ) await a.rollDeathSave({}, { configure: false }); return true;`);
    await pause(1500);
    counts = await stage.counts();
    ctx.expect(total(counts) === 2, `6. outside a fight: two saves, both count (${JSON.stringify(counts)})`);
    await noOtherErrors(ctx);
  }
};
