/**
 * Forced move on a scene WITHOUT a grid (Discord, 2026-12-06: a Homebrew spell « push 10 ft on a failed save » did nothing on a
 * gridless scene — `pushAway` returned 0 squares without a word). The scene is switched to gridless for the scenario, then put back.
 * Thunderwave (engine content `thunderwave`: `{ on: "failedSave", do: [{ type: "move", mode: "push", distance: 10, units: "ft" }] }`,
 * the same step as Homebrew's « forced move » brick) is cast on the Zombi, two squares south of the Magicien, in the lane of Restored
 * Keep's yard that `poussee` uses:
 *  1. failed save: the Zombi slides 10 ft (2 grid sizes) straight away from the Magicien;
 *  2. a wall one square and a half below the Zombi's centre: it stops before the wall, having moved, but less than 10 ft.
 * Saves are random: each case is cast again until a failure (20 tries at most).
 */
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "poussee-sans-grille — Vague tonnante repousse le Zombi de 10 ft sur une scène sans grille, un mur l'arrête",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Zombi required: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const zombi = await ctx.token("Zombi");
    const grid = await ctx.gridSize();
    const { sceneId } = await ctx.scene();

    // --- The scene without a grid, put back last --------------------------------------------------------------------------
    const gridType = async type => (await ctx.call("run-script", { code: `const s = game.scenes.get(args.sceneId);
      const before = s.grid.type; if ( before !== args.type ) await s.update({ "grid.type": args.type }); return before;`, args: { sceneId, type } }))?.result;
    const before = await gridType(0);
    ctx.restore(async () => { await gridType(before); await pause(1500); });
    await pause(2500);   // the canvas redraws
    const now = (await ctx.call("run-script", { code: "return canvas.scene.grid.isGridless;" }))?.result;
    if ( !ctx.expect(now === true, `scene switched to gridless (grid type ${before} → 0)`) ) return;

    const hp0 = await ctx.hp(zombi);
    const home = await ctx.position(zombi);
    const magePos = await ctx.position(mage);
    ctx.restore(() => ctx.setHp(zombi, hp0));
    ctx.restore(() => ctx.call("move-token", { tokenId: zombi.id, x: home.x, y: home.y, elevation: home.elevation }).catch(() => {}));
    const pos0 = { x: magePos.x, y: magePos.y + 2 * grid, elevation: magePos.elevation };

    /** Cast until the Zombi fails its save; returns how far (pixels) it moved, and the resolution. */
    const castUntilFailed = async label => {
      for ( let i = 0; i < 20; i++ ) {
        await ctx.setHp(zombi, hp0);
        await ctx.call("move-token", { tokenId: zombi.id, x: pos0.x, y: pos0.y, elevation: pos0.elevation });
        await pause(500);
        const box = await ctx.box(zombi);
        const used = await ctx.use({ tokenId: mage.id, identifier: "thunderwave", activityType: "save", area: { shape: "rectangle", ...box } });
        if ( used.regionId ) ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: used.regionId }).catch(() => {}));
        const r = await ctx.settle(used.usageMessageId);
        const target = r.targets.find(t => t.name === "Zombi");
        if ( !target?.save ) { ctx.expect(false, `${label}: the Zombi is not a target of the area (${r.targets.map(t => t.name).join(", ")})`); return null; }
        await pause(1500);   // the move follows the application
        const pos = await ctx.position(zombi);
        if ( target.save.success ) continue;
        return { r, target, pos, dx: pos.x - pos0.x, dy: pos.y - pos0.y };
      }
      ctx.expect(false, `${label}: no failed save in 20 tries`);
      return null;
    };

    // 1. Open ground: 10 ft = two grid sizes, straight south (away from the Magicien).
    const open = await castUntilFailed("open ground");
    if ( !open ) return;
    ctx.expect(open.r.plan.steps.some(s => s.type === "move"), `the plan carries the push step (${JSON.stringify(open.r.plan.steps.map(s => s.type))})`);
    const moved = Math.hypot(open.dx, open.dy);
    ctx.expect(Math.abs(moved - (2 * grid)) < 2, `failed save (${open.target.save.total}): the Zombi slid ${Math.round(moved)} px (expected ${2 * grid} = 10 ft)`);
    ctx.expect((open.dy > 0) && (Math.abs(open.dx) < 2), `straight away from the Magicien (Δx ${Math.round(open.dx)}, Δy ${Math.round(open.dy)})`);
    ctx.expect((await ctx.engineLog()).some(l => /push: Zombi pushed 2 square/.test(l)), "the engine log says « push: Zombi pushed 2 square(s) »");

    // 2. A wall across the lane, 1.5 squares below the Zombi's centre: stopped before it.
    const wallY = Math.round(pos0.y + (2 * grid));
    const created = await ctx.call("create-walls", { walls: [{ c: [pos0.x - (2 * grid), wallY, pos0.x + (3 * grid), wallY].map(Math.round) }] });
    const wallId = (created?.walls ?? []).map(w => w.id ?? w._id).find(Boolean);
    if ( !ctx.expect(!!wallId, "wall created across the lane") ) return;
    ctx.restore(() => ctx.call("delete-scene-object", { type: "Wall", objectId: wallId }).catch(() => {}));
    await pause(800);
    const walled = await castUntilFailed("wall");
    if ( !walled ) return;
    const stopped = Math.hypot(walled.dx, walled.dy);
    ctx.expect((stopped > 0) && (stopped < (2 * grid) - 1), `the wall stops the push: ${Math.round(stopped)} px (0 < moved < ${2 * grid})`);
    ctx.expect(walled.pos.y + (grid / 2) < wallY, `the Zombi's centre stays on the near side of the wall (${Math.round(walled.pos.y + (grid / 2))} < ${wallY})`);
  }
};
