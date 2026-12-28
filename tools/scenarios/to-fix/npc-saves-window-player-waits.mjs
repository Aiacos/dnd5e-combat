/**
 * To fix (#504 review): with the NPC switch of the saves row off, a connected player listed AFTER the GM's creatures gets their own save
 * window only once the GM has answered every one of theirs (`requestSaves` waits inside its loop). The Bandit casts Bane on two bears then
 * the Magicien; the GM leaves the windows alone (delay 6 s): the player's must open at once, not some 12 s later.
 */
import { PHB, WATCH, SEEN, UNWATCH, pause, watch, seen, prepare, asPerson, noErrors } from "../../lib/gm-save-window.mjs";

export default {
  name: "NPC saves in a window — a player listed after the GM's creatures does not wait for the GM's answers (#504 review)",
  players: true,

  async run(ctx) {
    const cast = await ctx.cast({ "Ours A": "mmBrownBear00000", "Ours B": "mmBrownBear00000" }, { near: "Bandit" });
    const { tokens } = await ctx.scene();
    if ( !cast["Ours A"] || !cast["Ours B"] || !["Bandit", "Magicien"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("a creature is missing: not applicable"); return; }
    const bandit = await ctx.token("Bandit");
    const mage = await ctx.token("Magicien");
    const { auto } = await prepare(ctx);
    ctx.restorePlayer(UNWATCH);
    const home = await ctx.position(mage);
    ctx.restore(() => ctx.call("move-token", { tokenId: mage.id, x: home.x, y: home.y }));
    const b = await ctx.position(bandit), grid = await ctx.gridSize();
    await ctx.call("move-token", { tokenId: mage.id, x: b.x + (2 * grid), y: b.y });
    ctx.restore(async () => {
      await ctx.removeEffectsFrom(mage, "bane").catch(() => {});
      await ctx.removeStatusEffects(bandit, "concentrating").catch(() => {});
    });
    const bane = await ctx.ensureItem(bandit, `${PHB}phbsplBane000000`, { system: { method: "atwill" } });
    await auto(false);
    await watch(ctx, "none");
    await ctx.asPlayer(WATCH, { act: "close" });
    const used = await ctx.use({ tokenId: bandit.id, itemId: bane, activityType: "save", consume: false,
      targetTokenIds: [cast["Ours A"], cast["Ours B"], mage].map(t => t.id), usageConfig: asPerson });
    let his = null;
    for ( const stop = Date.now() + 30000; !his && (Date.now() < stop); await pause(500) ) his = (await ctx.asPlayer(SEEN, {}))?.windows?.[0] ?? null;
    const gm = (await seen(ctx))?.windows ?? [];
    const r = await ctx.resolution(used.usageMessageId);
    ctx.log(`targets in order: ${(r?.targets ?? []).map(t => t.name).join(", ")}; the GM's windows: ${JSON.stringify(gm)}`);
    const late = (his && gm[0]) ? (his.opened - gm[0].opened) / 1000 : null;
    ctx.expect((late !== null) && (late < 3), `the player's window opens with the GM's first one (${late} s later)`);
    await noErrors(ctx);
  }
};
