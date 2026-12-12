/**
 * §603: a deleted scene an absent player last viewed, and world time. The GM client keeps, for each user, the scene its client last
 * reported (`User#viewedScene`); a client that disconnects reports nothing more, and the core keeps the id even once that scene is
 * deleted. Simple Timekeeping (`viewedScenes` → `game.scenes.get(id)` without a check, then `scene.getFlag`) then throws on every
 * world time change: « Error thrown in hooked function 'bound onUpdateWorldTime' … reading 'getFlag' ». The test bench met it after
 * each `players: true` scenario that deletes its temporary scene once the player client is closed (pv-flottants-visibilite,
 * vision-coeur-couleur), in the next scenario that moved world time (regard-deux-esprits, regeneration, zone-duree).
 * Played here without a player client, deterministically: an absent user is given the id of a temporary scene, the scene is deleted,
 * world time moves by one second — the error appears (read, not required: it is Simple Timekeeping's, and it may be fixed upstream);
 * then the launcher's clean-up (`ctx.forgetDeletedViews`, run after every `players: true` scenario) drops the id, and the same time
 * change throws nothing. Not applicable without Simple Timekeeping, or without a user who is not connected.
 */
export default {
  name: "deleted scene viewed by an absent player: world time changes throw nothing once the launcher drops it (Simple Timekeeping)",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 20000 }))?.result;
    const ready = await gm(`
      const absent = game.users.find(u => !u.active && !u.isGM) ?? game.users.find(u => !u.active);
      return { timekeeping: !!game.modules.get("simple-timekeeping")?.active, user: absent?.id ?? null, name: absent?.name ?? null,
        viewed: absent?.viewedScene ?? null };`);
    if ( !ready?.timekeeping ) { ctx.log("Simple Timekeeping inactive: not applicable"); return; }
    if ( !ready.user ) { ctx.log("every user is connected: not applicable"); return; }
    ctx.restore(() => gm(`const u = game.users.get(args.user); if ( u && !u.active ) u.viewedScene = game.scenes.has(args.viewed) ? args.viewed : null; return true;`,
      { user: ready.user, viewed: ready.viewed }));

    // An absent user whose last viewed scene is then deleted: what the GM client holds after a player scenario.
    const scene = await gm(`
      const scene = await Scene.create({ name: "DAS deleted viewed scene (test)", width: 1000, height: 1000, padding: 0,
        flags: { "dnd5e-combat": { test: true } } });
      game.users.get(args.user).viewedScene = scene.id;
      await scene.delete();
      return { id: scene.id, gone: !game.scenes.has(scene.id), held: game.users.get(args.user).viewedScene };`, { user: ready.user });
    ctx.expect(scene?.gone && (scene.held === scene.id), `${ready.name} absent, last viewed scene deleted, its id still held by the GM (${JSON.stringify(scene)})`);

    const tick = async () => {
      await ctx.clientErrors();   // empties the buffer
      await gm(`await game.time.advance(1); return game.time.worldTime;`);
      await new Promise(r => setTimeout(r, 1500));
      return (await ctx.clientErrors()).map(e => e.message ?? e.text ?? "").filter(m => /updateWorldTime/.test(m));
    };
    const before = await tick();
    ctx.log(`before the clean-up, one second of world time: ${before.length ? `Simple Timekeeping throws (${before[0].slice(0, 160)})` : "nothing thrown (Simple Timekeeping fixed upstream?)"}`);

    const forgotten = await ctx.forgetDeletedViews();
    ctx.expect(forgotten.includes(ready.name), `the launcher's clean-up drops the deleted scene for ${ready.name} (${JSON.stringify(forgotten)})`);
    const after = await tick();
    ctx.expect(!after.length, `after the clean-up, one second of world time throws nothing (${after.join(" | ").slice(0, 300) || "ok"})`);
  }
};
