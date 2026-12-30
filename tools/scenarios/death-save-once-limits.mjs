/**
 * PR #517, the limits of « one Death Saving Throw per turn », with a player's client.
 *  1. The player's window and the GM's page end at the same moment (both at 6 s here), three turns in a row: one save each time.
 *  2. The player leaves the window open while a whole round goes by, then answers: the save of that turn and the save of the new turn are
 *     two saves, none is lost, each noted for its own turn.
 *  3. The player's connection drops while the window is open: the GM's page rolls once. What the window left open does after the
 *     connection is back is only noted: that page never received the GM's result.
 */
import { pause } from "../lib/gm-save-window.mjs";
import { deathSaveStage, noOtherErrors, total } from "../lib/death-save-turns.mjs";

export default {
  name: "one Death Saving Throw per turn, limits: same instant on both pages, a whole round without an answer, player disconnected (PR #517)",
  players: true,

  async run(ctx) {
    const stage = await deathSaveStage(ctx, { seconds: 6 });
    if ( !stage ) return;

    // 1. Same instant.
    await stage.engineWaits(6000);
    for ( const n of [1, 2, 3] ) {
      const since = await stage.begin();
      await stage.gmFails();
      await stage.playerSucceeds();
      ctx.expect(!!(await stage.window()), `1.${n} the window is open on the player's client`);
      await pause(9000);
      const saves = await stage.saves(since);
      ctx.expect(saves.length === 1, `1.${n} both waits end together: one save (${JSON.stringify(saves.map(s => [s.author, s.total]))}, ${JSON.stringify(await stage.counts())})`);
    }
    await stage.engineWaits(null);

    // 2. A whole round without an answer.
    await ctx.engine("setting", { key: "combatWindowSeconds", value: 60 });
    let since = await stage.begin();
    if ( ctx.expect(!!(await stage.window()), "2. the window is open on the player's client") ) {
      await ctx.nextTurn();
      await pause(1500);
      await ctx.nextTurn();
      await pause(1500);
      const first = await stage.click();
      const second = await stage.window(6000);
      if ( second ) await stage.click();
      await pause(1500);
      const counts = await stage.counts();
      ctx.expect(!!first?.thrown && (total(counts) === 2), `2. two turns started, two saves (second window: ${!!second}, ${JSON.stringify(counts)})`);
      const noted = await stage.script(`return game.actors.get(args.id).getFlag("dnd5e-combat", "deathSaveTurns") ?? [];`);
      const rounds = noted.slice(-2).map(key => Number(key.split(".")[1]));
      ctx.expect((rounds.length === 2) && (rounds[1] === rounds[0] + 1), `2. each save is noted for its own turn (${JSON.stringify(noted)})`);
    }

    // 3. Disconnected.
    since = await stage.begin();
    if ( ctx.expect(!!(await stage.window()), "3. the window is open on the player's client") ) {
      await stage.gmFails();
      await ctx.asPlayer(`game.socket.disconnect(); return true;`, {});
      const saves = await stage.waitSaves(since, 1, 15000);
      ctx.expect(saves.length === 1, `3. player gone: the GM's page rolls (${JSON.stringify(saves.map(s => [s.author, s.total]))})`);
      await ctx.asPlayer(`game.socket.connect(); await new Promise(r => setTimeout(r, 4000)); return game.socket.connected;`, {});
      const clicked = await stage.click();
      const counts = await stage.counts();
      ctx.log(`3. after the connection is back: ${JSON.stringify({ clicked, counts, saves: (await stage.saves(since)).length })}`);
    }
    await noOtherErrors(ctx);
  }
};
