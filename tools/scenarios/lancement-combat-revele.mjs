/**
 * Turn spec TRN-101 (§397): with « Launch a combat » (`api.combatLaunch.launch`), an NPC the players do not see enters hidden in the
 * tracker and is shown as soon as a player's creature sees it. « Arène de la vision » (`node tools/arene-vision.mjs`): the Cible invisible
 * (Invisible, in full light) is moved far to the right, out of reach of every sense that finds an Invisible creature (See Invisibility,
 * Truesight, Blindsight, Tremorsense, all 120 ft or less), and launched alone.
 *  1. It enters hidden (its token is not hidden: only the tracker entry is).
 *  2. Opposite: moved, still out of reach, it stays hidden.
 *  3. Moved next to the Vision aveugle and the Voir l'invisible: it is shown in the tracker.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "combat launch — an unseen NPC enters hidden and is shown once a player's creature sees it",
  scene: "Arène de la vision",

  async run(ctx) {
    const { sceneId, tokens } = await ctx.scene();
    if ( !["Cible invisible", "Vision aveugle", "Voir l'invisible"].every(n => tokens.some(t => t.name === n)) ) {
      ctx.log("Cible invisible, Vision aveugle or Voir l'invisible missing: not applicable"); return;
    }
    const target = await ctx.token("Cible invisible");
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    if ( await script(`return game.combats.some(c => c.scene?.id === args.scene);`, { scene: sceneId }) ) {
      ctx.log("a combat already exists on the scene: not applicable"); return;
    }
    const grid = await ctx.gridSize();
    const home = await ctx.position(target);
    ctx.restore(() => ctx.call("move-token", { tokenId: target.id, x: home.x, y: home.y, elevation: home.elevation ?? 0 }).catch(() => {}));
    ctx.restore(() => (ctx.ownCombat ? ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}) : null));
    const moveTo = async (col, row) => { await ctx.call("move-token", { tokenId: target.id, x: col * grid, y: row * grid, elevation: 0 }); await pause(2500); };
    const entry = () => script(`const c = game.combats.get(args.cid)?.combatants.find(x => x.tokenId === args.token);
      return c ? { hidden: c.hidden, flagged: !!c.getFlag("dnd5e-combat", "revealWhenSeen"), tokenHidden: !!c.token?.hidden } : null;`,
      { cid: ctx.ownCombat, token: target.id });

    await moveTo(34, 6);
    const cid = await script(`
      const api = game.modules.get("dnd5e-combat").api.combatLaunch;
      const combat = await api.launch({ participants: [{ uuid: args.uuid }], npcAuto: true });
      return combat?.id ?? null;`, { uuid: `Scene.${sceneId}.Token.${target.id}` });
    ctx.ownCombat = cid;
    if ( !ctx.expect(!!cid, "the combat is launched") ) return;
    await pause(2500);
    let e = await entry();
    ctx.expect(e?.hidden && e?.flagged && !e?.tokenHidden, `unseen by the players: hidden in the tracker, its token is not (${JSON.stringify(e)})`);

    await moveTo(33, 7);
    e = await entry();
    ctx.expect(e?.hidden, `opposite: moved but still out of every sense, it stays hidden (${JSON.stringify(e)})`);

    await moveTo(13, 7);
    e = await entry();
    ctx.expect(e && !e.hidden && !e.flagged, `seen by a player's creature: shown in the tracker (${JSON.stringify(e)})`);
  }
};
