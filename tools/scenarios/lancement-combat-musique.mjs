/**
 * Turn spec TRN-116 (§397): the music of a combat launched with « Launch a combat » (`api.combatLaunch.launch`). Two test playlists are
 * created (core sounds), the « before » one playing; the Zombi alone enters (an NPC: its Initiative rolls by itself).
 *  1. Launched with the combat playlist: « before » stops, the combat playlist plays; the combat ends: the combat playlist stops and
 *     « before » plays again.
 *  2. Opposite, launched without a playlist: « before » keeps playing during and after the combat.
 * Both playlists are deleted at the end.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "combat launch — the combat music, and the music from before back when the combat ends",

  async run(ctx) {
    const zombi = await ctx.token("Zombi");
    const { sceneId } = await ctx.scene();
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const running = await script(`return game.combats.some(c => c.scene?.id === args.scene);`, { scene: sceneId });
    if ( running ) { ctx.log("a combat already exists on the scene: not applicable"); return; }

    const ids = await script(`
      const make = (name, path) => Playlist.implementation.create({ name, mode: 0, sounds: [{ name, path, repeat: true, volume: 0 }] });
      const before = await make("DAS test — before", "sounds/drums.wav");
      const combat = await make("DAS test — combat", "sounds/notify.wav");
      return { before: before.id, combat: combat.id };`);
    ctx.restore(() => script(`for ( const id of [args.before, args.combat] ) { const p = game.playlists.get(id); if ( p ) { await p.stopAll(); await p.delete(); } }
      return true;`, ids));
    const playing = () => script(`return { before: !!game.playlists.get(args.before)?.playing, combat: !!game.playlists.get(args.combat)?.playing };`, ids);
    const launch = playlist => script(`
      const api = game.modules.get("dnd5e-combat").api.combatLaunch;
      const combat = await api.launch({ participants: [{ uuid: args.uuid }], npcAuto: true, playlist: args.playlist });
      return combat?.id ?? null;`, { uuid: `Scene.${sceneId}.Token.${zombi.id}`, playlist });
    // A launched combat left by a failed check is ended (the launcher only ends the ones `ctx.startCombat` made).
    ctx.restore(() => (ctx.ownCombat ? ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}) : null));
    const end = async id => { await ctx.call("end-combat", { combatId: id }); ctx.ownCombat = null; await pause(2500); };

    // 1. With the combat playlist.
    await script(`await game.playlists.get(args.before).playAll(); return true;`, ids);
    await pause(1000);
    let p = await playing();
    if ( !ctx.expect(p.before && !p.combat, `the « before » playlist plays (${JSON.stringify(p)})`) ) return;
    let cid = await launch(ids.combat);
    ctx.ownCombat = cid;
    if ( !ctx.expect(!!cid, "the combat is launched") ) return;
    await pause(2500);
    p = await playing();
    ctx.expect(!p.before && p.combat, `in combat: the combat playlist plays, « before » is stopped (${JSON.stringify(p)})`);
    await end(cid);
    p = await playing();
    ctx.expect(p.before && !p.combat, `combat over: « before » plays again, the combat playlist stopped (${JSON.stringify(p)})`);

    // 2. Opposite, without a playlist.
    cid = await launch(null);
    ctx.ownCombat = cid;
    if ( !ctx.expect(!!cid, "the combat is launched again, without music") ) return;
    await pause(2500);
    p = await playing();
    ctx.expect(p.before && !p.combat, `no combat playlist: « before » keeps playing (${JSON.stringify(p)})`);
    await end(cid);
    p = await playing();
    ctx.expect(p.before && !p.combat, `combat over: nothing changed (${JSON.stringify(p)})`);
  }
};
