/**
 * #363, GM and player: an area spell on two bears (NPCs) and the Magicien, whose player is connected (« claude player », the bench's
 * player client). The Bandit casts Fireball on the three of them, NPC switch of the saves row off.
 *  1. The GM gets one window per bear, one after the other, never one for the Magicien; Advantage clicked: each bear's save once, with it.
 *  2. The Magicien's window opens on the player's client; untouched, it rolls after the delay: one save, plain die, made by the player.
 *  3. Switch on: no window for the GM, the player's opens as before (the players' own saves are unchanged).
 * The delay between the first GM window and the player's is logged: the player waits for the GM when the bears come first.
 */
import { PHB, WATCH, SEEN, UNWATCH, pause, watch, seen, savesSince, prepare, asPerson, noErrors } from "../lib/gm-save-window.mjs";

export default {
  name: "NPC saves in a window — Fireball on two NPCs and a connected player: the GM's windows in turn, the player's own unchanged (#363)",
  players: true,

  async run(ctx) {
    const grid = await ctx.gridSize();
    const cast = await ctx.cast({ "Ours A": "mmBrownBear00000", "Ours B": "mmBrownBear00000" }, { near: "Zombi" });
    const { tokens } = await ctx.scene();
    if ( !cast["Ours A"] || !cast["Ours B"] || !["Bandit", "Magicien"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("a creature is missing: not applicable"); return; }
    const bears = [cast["Ours A"], cast["Ours B"]];
    const bandit = await ctx.token("Bandit");
    const mage = await ctx.token("Magicien");
    const who = await ctx.asPlayer(`return { gm: game.user.isGM, owner: !!game.actors.get(args.a)?.isOwner, name: game.user.name };`, { a: mage.actorId });
    if ( !ctx.expect(!who.gm && who.owner, `a player client that owns the Magicien (${JSON.stringify(who)})`) ) return;
    const { auto } = await prepare(ctx);
    ctx.restorePlayer(UNWATCH);
    const inspired = (await ctx.call("get-actor", { actorId: mage.actorId })).system?.attributes?.inspiration;
    const inspiration = value => ctx.call("update-actor", { actorId: mage.actorId, actorData: { "system.attributes.inspiration": value } });
    if ( inspired ) { await inspiration(false); ctx.restore(() => inspiration(true)); }

    for ( const t of [bandit, mage] ) {
      const p = await ctx.position(t), hp = await ctx.hp(t);
      ctx.restore(async () => { await ctx.call("move-token", { tokenId: t.id, x: p.x, y: p.y }); await ctx.setHp(t, hp); });
    }
    const at = { x: 24 * grid, y: 36 * grid };
    for ( const [t, dx, dy] of [[bears[0], 0, 0], [bears[1], 2, 0], [mage, 0, 2], [bandit, 8, 0]] ) {
      await ctx.call("move-token", { tokenId: t.id, x: at.x + (dx * grid), y: at.y + (dy * grid), elevation: 0 });
    }
    await pause(1000);
    const fireball = await ctx.ensureItem(bandit, `${PHB}phbsplFireball00`, { system: { method: "atwill" } });

    const blast = async act => {
      for ( const t of [...bears, mage] ) await ctx.setHp(t, 200);
      await watch(ctx, act);
      await ctx.asPlayer(WATCH, { act: "none" });
      const since = await ctx.lastMessageId();
      const used = await ctx.use({ tokenId: bandit.id, itemId: fireball, activityType: "save", consume: false, targetTokenIds: [...bears, mage].map(t => t.id),
        usageConfig: asPerson, area: { shape: "rectangle", x: at.x + 2, y: at.y + 2, width: (4 * grid) - 4, height: (3 * grid) - 4 } });
      const r = await ctx.settle(used.usageMessageId, { timeoutMs: 60000 });
      if ( used.regionId ) await ctx.call("delete-scene-object", { type: "Region", objectId: used.regionId }).catch(() => {});
      await pause(1200);
      return { r, gm: await seen(ctx), player: await ctx.asPlayer(SEEN, {}), saves: await savesSince(ctx, since) };
    };
    const check = (n, out, mode) => {
      ctx.expect(out.saves.length === 3, `${n}. three saves, one each (${JSON.stringify(out.saves)})`);
      for ( const t of bears ) {
        const mine = out.saves.filter(s => s.who === t.name);
        ctx.expect((mine.length === 1) && (mine[0].mode === mode), `${n}. ${t.name}: one save, ${mode ? "with Advantage" : "plain die"} (${JSON.stringify(mine)})`);
      }
      const his = out.saves.filter(s => s.who === mage.name);
      ctx.expect((his.length === 1) && (his[0].mode === 0) && (his[0].author === who.name), `${n}. the Magicien: one plain save, made by ${who.name} (${JSON.stringify(his)})`);
      ctx.expect(out.player?.windows?.length === 1, `${n}. one window on the player's client (${JSON.stringify(out.player?.windows)})`);
      ctx.expect((out.r.targets ?? []).filter(t => Number.isFinite(t.save?.total)).length === 3, `${n}. the resolution read the three saves`);
    };

    await auto(false);
    let out = await blast("advantage");
    const g = out.gm.windows;
    ctx.expect((g.length === 2) && bears.every(b => g.some(x => x.who === b.name)), `1. the GM gets the two bears' windows, none for the Magicien (${JSON.stringify(g)})`);
    ctx.expect((g.length === 2) && (g[1].opened >= g[0].closed), "1. the second opens once the first is closed");
    check(2, out, 1);
    ctx.log(`the player's window opened ${out.player?.windows?.[0] && g[0] ? out.player.windows[0].opened - g[0].opened : "?"} ms after the GM's first one (targets in order: ${(out.r.targets ?? []).map(t => t.name).join(", ")})`);

    await auto(true);
    out = await blast("none");
    ctx.expect(!out.gm.windows.length, `3. switch on: no window for the GM (${JSON.stringify(out.gm.windows)})`);
    check(3, out, 0);
    await noErrors(ctx);
  }
};
