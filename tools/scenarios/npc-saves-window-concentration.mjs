/**
 * #363, GM side: Concentration saves with the NPC switch of the saves row. « Arène de test », no player online: the Zombi (an NPC), then
 * the Magicien (a character whose player is away), concentrate on a lent Moonbeam and take 2 damage (`hurt`: a real `applyDamage`).
 *  1. Switch on: no window, one save. 2. Off, Advantage clicked: one save with Advantage. 3. Off, closed on a natural 1: one plain die,
 *     the concentration ends. 4. Off, closed on a natural 20: kept. 5. The Magicien, his player away: the window opens for the GM.
 *  6. The concentration ends while the window is open, then the window is closed: no save, and dnd5e's request card is gone.
 */
import { script } from "../lib/faerun-f8.mjs";
import { PHB, pause, watch, seen, opened, answer, savesSince, prepare, noErrors } from "../lib/gm-save-window.mjs";

export default {
  name: "NPC saves in a window — Concentration: Advantage, closed on a 1 and a 20, player away, ended behind the window (#363)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Zombi", "Magicien"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Zombi or Magicien absent: not applicable"); return; }
    const zombi = await ctx.token("Zombi");
    const mage = await ctx.token("Magicien");
    const { auto } = await prepare(ctx);
    const items = new Map();
    for ( const t of [zombi, mage] ) {
      const hp0 = await ctx.hp(t);
      items.set(t.id, await ctx.ensureItem(t, `${PHB}phbsplMoonbeam00`, { system: { method: "atwill" } }));
      ctx.restore(() => ctx.setHp(t, hp0));
      ctx.restore(() => end(t));
    }
    const size = t => script(ctx, `return canvas.tokens.get(args.t).actor.concentration?.effects?.size ?? 0;`, { t: t.id });
    const end = t => script(ctx, `const a = canvas.tokens.get(args.t).actor; if ( a.concentration?.effects?.size ) await a.endConcentration(); return true;`, { t: t.id });
    /** dnd5e's Concentration request cards still in the chat after `since`. */
    const prompts = since => script(ctx, `const l = game.messages.contents; return l.slice(l.findIndex(m => m.id === args.since) + 1).filter(m => m.type === "prompt").length;`, { since });
    const start = async (token, act, face) => {
      await end(token);
      await ctx.setHp(token, 200);
      await ctx.engine("concentrate", { tokenId: token.id, itemId: items.get(token.id) });
      await pause(600);
      await watch(ctx, act);
      const since = await ctx.lastMessageId();
      if ( face ) await ctx.engine("rigD20", { face, count: 1 });
      await ctx.engine("hurt", { tokenId: token.id, amount: 2 });
      return since;
    };
    const play = async (token, act, face=null) => {
      const since = await start(token, act, face);
      let saves = [];
      for ( const stop = Date.now() + 15000; !saves.length && (Date.now() < stop); await pause(400) ) saves = await savesSince(ctx, since);
      await pause(2500);
      return { ...(await seen(ctx)), saves: await savesSince(ctx, since), kept: (await size(token)) === 1, prompts: await prompts(since) };
    };
    const once = (label, r, mode) => ctx.expect((r.saves.length === 1) && (r.saves[0].kind === "concentration") && (r.saves[0].mode === mode) && !r.prompts,
      `${label}: one Concentration save, ${mode === 1 ? "with Advantage" : "plain die"}, no request card left (${JSON.stringify(r.saves)}, ${r.prompts} card)`);

    let r = await play(zombi, "none", 20);
    ctx.expect(!r.windows.length, `1. switch on: no window (${r.windows.length})`);
    once("1. switch on", r, 0);

    await auto(false);
    r = await play(zombi, "advantage");
    ctx.expect((r.windows.length === 1) && (r.windows[0].savesBefore >= 0), `2. switch off: one window (${JSON.stringify(r.windows)})`);
    once("2. Advantage clicked", r, 1);

    r = await play(zombi, "close", 1);
    ctx.expect(r.windows.length === 1, `3. one window (${r.windows.length})`);
    once("3. closed, natural 1", r, 0);
    ctx.expect(!r.kept, "3. the concentration is lost");

    r = await play(zombi, "close", 20);
    once("4. closed, natural 20", r, 0);
    ctx.expect(r.kept, "4. the concentration is kept");

    r = await play(mage, "advantage");
    ctx.expect((r.windows.length === 1) && (r.windows[0].actorId === mage.actorId), `5. the Magicien, his player away: the window opens for the GM (${JSON.stringify(r.windows)})`);
    once("5. player away", r, 1);

    const since = await start(zombi, "none", null);
    if ( ctx.expect(!!(await opened(ctx)), "6. the window is open") ) {
      await end(zombi);
      await pause(500);
      await answer(ctx);
      await pause(2500);
      const saves = await savesSince(ctx, since);
      ctx.expect(!saves.length, `6. ended behind the window, then closed: no save (${JSON.stringify(saves)})`);
      ctx.expect((await prompts(since)) === 0, "6. dnd5e's request card is gone");
    }
    await noErrors(ctx);
  }
};
