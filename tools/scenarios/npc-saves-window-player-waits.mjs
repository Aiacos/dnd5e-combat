/**
 * #363, GM and player: with the NPC switch of the saves row off, a connected player listed AFTER the GM's creatures is asked at once, not
 * once the GM has answered. The Bandit casts Bane on two bears then the Magicien; the GM leaves the windows alone (delay 6 s): the
 * player's opens with the first of them (it opened 12.6 s late before the fix) and is answered; each target saves once.
 */
import { PHB, WATCH, SEEN, UNWATCH, pause, watch, seen, savesSince, prepare, asPerson, noErrors } from "../lib/gm-save-window.mjs";

export default {
  name: "NPC saves in a window — a player listed after the GM's creatures does not wait for the GM's answers (#363)",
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
    await ctx.asPlayer(WATCH, { act: "normal" });
    const since = await ctx.lastMessageId();
    const used = await ctx.use({ tokenId: bandit.id, itemId: bane, activityType: "save", consume: false,
      targetTokenIds: [cast["Ours A"], cast["Ours B"], mage].map(t => t.id), usageConfig: asPerson });
    let his = null;
    for ( const stop = Date.now() + 30000; !his && (Date.now() < stop); await pause(500) ) his = (await ctx.asPlayer(SEEN, {}))?.windows?.[0] ?? null;
    const gm = (await seen(ctx))?.windows ?? [];
    const r = await ctx.settle(used.usageMessageId, { timeoutMs: 60000 });
    await pause(1000);
    const saves = await savesSince(ctx, since);
    ctx.log(`targets in order: ${(r?.targets ?? []).map(t => t.name).join(", ")}; the GM's windows: ${JSON.stringify(gm)}`);
    const late = (his && gm[0]) ? (his.opened - gm[0].opened) / 1000 : null;
    ctx.expect((late !== null) && (late < 3), `the player's window opens with the GM's first one (${late} s later)`);
    const names = [cast["Ours A"], cast["Ours B"], mage].map(t => t.name);
    ctx.expect((saves.length === 3) && names.every(n => saves.filter(s => s.who === n).length === 1), `one save per target (${JSON.stringify(saves)})`);
    await noErrors(ctx);
  }
};
