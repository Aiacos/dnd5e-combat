/**
 * Core#524: the chat log, at its bottom, stays there when a posted card grows (Foundry only scrolls when a message is posted). The
 * Bandit's scimitar on the Zombi (no mastery, so a miss leaves nothing else), on the « Arène de test », the chat tab shown and filled so that
 * it scrolls; after each step, once settled, how far the log is from its bottom:
 *  1. two hits with their damage and a miss, with « One card per action » on, then off;
 *  2. a message of somebody else that grows twice in a row;
 *  3. scrolled up to read: the same growth moves nothing;
 *  4. the popped-out chat, on a hit;
 *  5. a card that grows while another sidebar tab is shown.
 * The player's side: chat-follows-damage-player.
 */
import { setUp, pause } from "../lib/aiacos-review.mjs";
import { CHAT_LOG, SHOW_LOG, FILL, EMPTY, WATCH_BOTTOM, SCROLL_UP, WATCHED, unmoved } from "../lib/chat-log.mjs";

export default {
  name: "Core#524: the chat log follows when a posted card grows, and stays put when scrolled up",

  async run(ctx) {
    const k = await setUp(ctx, ["Bandit", "Zombi"], { settings: { chatCompact: true, chatLight: true } });
    if ( !k ) return;
    const [bandit, zombie] = k.tokens;
    const sword = await ctx.itemId(bandit.id, "scimitar");
    const page = (code, args={}) => k.gm(CHAT_LOG + code, args);
    const shown = await page(SHOW_LOG);
    const ids = await page(FILL);
    ctx.restore(() => page(EMPTY, { ids }));
    const filled = await page(SHOW_LOG);
    if ( !ctx.expect((shown?.view > 100) && (filled.total > filled.view), `the chat log is shown and scrolls (${filled?.view} of ${filled?.total} px)`) ) return;

    /** One attack, the d20 chosen; the distance to the bottom sampled for the whole time. */
    const attack = async (face, popout=false) => {
      await ctx.setHp(zombie, 200);
      await page(WATCH_BOTTOM, { popout });
      await k.rig(face);
      const u = await k.use(bandit, sword, null, [zombie], {}, { wait: 3000 });
      return page(WATCHED, { m: u.usageMessageId, popout });
    };
    for ( const on of [true, false] ) {
      await ctx.engine("setting", { key: "chatCompact", value: on });
      await pause(2500);
      const label = `« One card per action » ${on ? "on" : "off"}`;
      for ( const [what, face] of [["a hit", 15], ["a second hit", 15], ["a miss", 2]] ) {
        const r = await attack(face);
        ctx.log(`${label}, ${what}: ${JSON.stringify(r)}`);
        ctx.expect(r?.types.includes("damage") === (face === 15), `${label}, ${what}: ${(face === 15) ? "its damage is rolled" : "no damage"}`);
        ctx.expect(r?.end <= 5, `${label}, ${what}: the log is at its bottom (${r?.end} px from it, ${r?.hiddenBelow} px of the card out of view)`);
      }
    }
    await ctx.engine("setting", { key: "chatCompact", value: true });
    await pause(2500);

    // A message whose author is somebody else: Foundry never scrolls for it unless the log is at its bottom.
    const post = () => page(`const other = game.users.find(u => u.id !== game.user.id);
      const m = await ChatMessage.implementation.create({ author: other.id, content: "<p>DAS other</p>" });
      await pause(1500);
      return m.id;`);
    const grow = m => page(`const message = game.messages.get(args.m);
      const before = log().scrollHeight;
      // Twice in a row, without waiting for the screen in between.
      await message.update({ content: "<p>DAS other</p>" + "<p>more</p>".repeat(4) });
      await message.update({ content: "<p>DAS other</p>" + "<p>more</p>".repeat(10) });
      await pause(1500);
      return { grown: log().scrollHeight - before, ...reading() };`, { m });

    let message = await post();
    ids.push(message);
    await page(`await ui.chat.scrollBottom(); await pause(800); return true;`);
    let r = await grow(message);
    ctx.expect(r?.grown > 100, `somebody else's card grew twice (${r?.grown} px)`);
    ctx.expect(r?.left <= 5, `at the bottom, two growths in a row: still at the bottom (${r?.left} px from it)`);

    message = await post();
    ids.push(message);
    let before = await page(SCROLL_UP);
    r = await grow(message);
    ctx.expect(r?.grown > 100, `scrolled up (${before?.left} px from the bottom), somebody else's card grew (${r?.grown} px)`);
    ctx.expect(unmoved(before, r) && (r.left > before.left), `scrolled up: the reader's message did not move (${JSON.stringify(before)} → ${JSON.stringify(r)})`);
    // Back to the bottom by hand: followed again.
    await page(`log().scrollTop = log().scrollHeight; await pause(800); return true;`);
    r = await grow(await post().then(id => { ids.push(id); return id; }));
    ctx.expect(r?.left <= 5, `back at the bottom: followed again (${r?.left} px from it)`);

    // The popped-out chat.
    const popped = await page(`await ui.chat.renderPopout(); await pause(1000);
      ui.chat.popout.setPosition({ height: 450 }); await pause(1500);
      const l = ui.chat.popout.element.querySelector(".chat-scroll");
      return { view: l.clientHeight, total: l.scrollHeight };`);
    ctx.restore(() => page(`await ui.chat.popout?.close(); return true;`));
    if ( ctx.expect((popped?.view > 100) && (popped.total > popped.view), `the popped-out chat scrolls (${popped?.view} of ${popped?.total} px)`) ) {
      const p = await attack(15, true);
      ctx.log(`popped out, a hit: ${JSON.stringify(p)}`);
      ctx.expect(p?.end <= 5, `popped out, a hit: the log is at its bottom (${p?.end} px from it)`);
    }
    await page(`await ui.chat.popout?.close(); await pause(800); return true;`);

    // Grown while the chat tab is not shown.
    await page(SHOW_LOG);
    message = await post();
    ids.push(message);
    await page(`await ui.chat.scrollBottom(); await pause(800); ui.sidebar.changeTab("actors", "primary"); await pause(500); return true;`);
    await page(`await game.messages.get(args.m).update({ content: "<p>DAS other</p>" + "<p>more</p>".repeat(10) }); await pause(1000); return true;`, { m: message });
    r = await page(`ui.sidebar.changeTab("chat", "primary"); await pause(1000); return { left: left() };`);
    ctx.expect(r?.left <= 5, `grown while another tab was shown: at the bottom on return (${r?.left} px from it)`);

    await k.noErrors();
  }
};
