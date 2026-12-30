/**
 * Core#524, player side: the GM attacks, the player watches — every card is somebody else's. The Bandit's scimitar on the Zombi on the
 * « Arène de test », the player's chat tab shown and filled so that it scrolls:
 *  1. the player's log at its bottom: still there once the card has its damage (two hits);
 *  2. the player scrolled up to read: a hit moves nothing in their view.
 */
import { setUp, playerReady } from "../lib/aiacos-review.mjs";
import { CHAT_LOG, SHOW_LOG, FILL, EMPTY, WATCH_BOTTOM, SCROLL_UP, WATCHED, unmoved } from "../lib/chat-log.mjs";

export default {
  name: "Core#524, player side: the player's chat log follows the GM's card, and stays put when scrolled up",
  players: true,

  async run(ctx) {
    const k = await setUp(ctx, ["Bandit", "Zombi", "Magicien"], { settings: { chatCompact: true } });
    if ( !k ) return;
    const [bandit, zombie, mage] = k.tokens;
    if ( !await playerReady(ctx, k.sceneId, mage) ) return;
    const sword = await ctx.itemId(bandit.id, "scimitar");
    const ids = await k.gm(CHAT_LOG + FILL);
    ctx.restore(() => k.gm(CHAT_LOG + EMPTY, { ids }));
    const page = (code, args={}) => ctx.asPlayer(CHAT_LOG + code, args);
    const shown = await page(SHOW_LOG);
    if ( !ctx.expect((shown?.view > 100) && (shown.total > shown.view), `the player's chat log is shown and scrolls (${shown?.view} of ${shown?.total} px)`) ) return;

    /** The GM attacks; what the player sees. */
    const attack = async prepare => {
      await ctx.setHp(zombie, 200);
      const before = await page(prepare);
      await k.rig(15);
      const u = await k.use(bandit, sword, null, [zombie], {}, { wait: 3000 });
      return { before, after: await page(WATCHED, { m: u.usageMessageId }) };
    };
    for ( const what of ["a hit", "a second hit"] ) {
      const { after: r } = await attack(WATCH_BOTTOM);
      ctx.log(`player at the bottom, ${what}: ${JSON.stringify(r)}`);
      ctx.expect((r?.author !== r?.me) && r?.types.includes("damage"), `${what}: a card of ${r?.author}, read by ${r?.me}, with its damage`);
      ctx.expect(r?.end <= 5, `player at the bottom, ${what}: still there (${r?.end} px from it, ${r?.hiddenBelow} px of the card out of view)`);
    }
    const { before, after } = await attack(SCROLL_UP);
    ctx.log(`player scrolled up, a hit: ${JSON.stringify({ before, after })}`);
    ctx.expect(after?.types.includes("damage") && (after.left > before.left), `the GM's card arrived and grew below the player's view (${before?.left} → ${after?.left} px from the bottom)`);
    ctx.expect(unmoved(before, after), `player scrolled up: their view did not move (${before?.id} at ${before?.y} → ${after?.id} at ${after?.y})`);
    await k.noErrors();
  }
};
