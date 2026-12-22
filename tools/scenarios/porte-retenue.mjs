/**
 * Movement spec MOV-176, MOV-177: the engine's walk at a door a neighbour module holds closed (a trapped door that asks its GM first). The
 * neighbour is a probe on the GM's client: a `preUpdateWall` listener that returns false. « Arène de test », the Guerrier, out of combat; a
 * one-square room three squares from him, its side toward him a door.
 *  1. No other way in: a click in the room walks to the door, tries it once and ends there: no second try, no « no path ».
 *  2. `api.approach` to the room answers `{ arrived: false, reason: "stopped" }`, one try.
 *  3. The far wall of the room removed (another way in): held, the walk still ends at the door, it does not go around.
 *  4. The probe opens the door itself 0.7 s later, as a neighbour whose GM said yes: the walk goes on into the room.
 *  5. Opposite: the probe gone, the door opens and the walk ends in the room.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "door held closed by another module: the walk ends at it, with or without another way in",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const hero = await ctx.token("Guerrier");
    const grid = await ctx.gridSize();
    const home = await ctx.position(hero);
    const script = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}) }))?.result;
    const cellOf = p => ({ i: Math.round(p.y / grid), j: Math.round(p.x / grid) });
    const same = (a, b) => (a.i === b.i) && (a.j === b.j);
    const start = cellOf(home);
    const taken = new Set(tokens.filter(t => t.id !== hero.id).map(t => { const c = cellOf(t); return `${c.i},${c.j}`; }));
    const dir = [[0, 1], [0, -1], [-1, 0], [1, 0]].find(([di, dj]) => [1, 2, 3, 4].every(k => [-1, 0, 1]
      .every(s => !taken.has(`${start.i + (di * k) + (dj * s)},${start.j + (dj * k) + (di * s)}`))));
    if ( !ctx.expect(!!dir, "a free line of 4 squares, and its sides, from the Guerrier") ) return;
    const at = k => ({ i: start.i + (dir[0] * k), j: start.j + (dir[1] * k) });
    const room = at(3), front = at(2);

    const goHome = async () => {
      await ctx.call("move-token", { tokenId: hero.id, x: home.x, y: home.y, elevation: 0 }).catch(() => {});
      await pause(600);
    };
    ctx.restore(goHome);

    // The room, and the probe neighbour with what it saw: the tries it held back, and the engine's warnings.
    const x0 = room.j * grid, y0 = room.i * grid, x1 = x0 + grid, y1 = y0 + grid;
    const sides = { n: [x0, y0, x1, y0], s: [x0, y1, x1, y1], w: [x0, y0, x0, y1], e: [x1, y0, x1, y1] };
    const doorSide = { "0,1": "w", "0,-1": "e", "-1,0": "s", "1,0": "n" }[dir.join(",")];
    const farSide = { w: "e", e: "w", s: "n", n: "s" }[doorSide];
    const created = await ctx.call("create-walls", { walls: Object.entries(sides).map(([side, c]) => ({ c, preset: (side === doorSide) ? "door" : "wall" })) });
    const wallIds = (created?.walls ?? []).map(w => w.id ?? w._id).filter(Boolean);
    ctx.restore(async () => { for ( const id of wallIds ) await ctx.call("delete-scene-object", { type: "Wall", objectId: id }).catch(() => {}); });
    const doorId = (await script(`return canvas.scene.walls.filter(w => args.ids.includes(w.id) && w.door).map(w => w.id);`, { ids: wallIds }))?.[0];
    const farId = (await script(`return canvas.scene.walls.filter(w => args.ids.includes(w.id) && w.c.every((v, i) => v === args.c[i])).map(w => w.id);`,
      { ids: wallIds, c: sides[farSide] }))?.[0];
    if ( !ctx.expect((wallIds.length === 4) && !!doorId && !!farId, `room built: ${wallIds.length} walls, door ${doorId}, far wall ${farId}`) ) return;
    await script(`const P = globalThis.__dasHeld = { id: args.id, hold: true, openAfter: 0, tries: 0, warns: [], warn: ui.notifications.warn };
      ui.notifications.warn = function(m, o) { P.warns.push(String(m)); return P.warn.call(this, m, o); };
      P.hook = Hooks.on("preUpdateWall", (wall, change) => {
        if ( (wall.id !== P.id) || (change.ds !== 1) || !P.hold ) return;
        P.tries++;
        if ( P.openAfter ) setTimeout(() => { P.hold = false; wall.update({ ds: 1 }); }, P.openAfter);
        return false;
      }); return true;`, { id: doorId });
    ctx.restore(() => script(`const P = globalThis.__dasHeld; if ( !P ) return true; Hooks.off("preUpdateWall", P.hook); ui.notifications.warn = P.warn;
      delete globalThis.__dasHeld; return true;`));
    const set = change => script(`Object.assign(globalThis.__dasHeld, { tries: 0, warns: [] }, args.change);
      await canvas.scene.walls.get(args.id).update({ ds: 0 }); return true;`, { id: doorId, change });
    const seen = () => script(`const P = globalThis.__dasHeld; return { tries: P.tries, warns: P.warns, ds: canvas.scene.walls.get(P.id).ds };`);
    await pause(800);

    // 1. Held, no other way in.
    let walk = await ctx.engine("move", { tokenId: hero.id, cell: room });
    let state = await seen();
    ctx.expect(same(walk.after.cell, front) && (state.ds === 0), `held: the walk ends at the door (${walk.after.cell.i}, ${walk.after.cell.j}), door state ${state.ds}`);
    ctx.expect((state.tries === 1) && !state.warns.length && !walk.newWindows.length,
      `one try (${state.tries}), no warning (${state.warns.join(" | ") || "none"}), no window (${walk.newWindows.length}), ${walk.elapsedMs} ms`);
    await goHome();

    // 2. The public walk.
    await set({ hold: true });
    const answer = await script(`return game.modules.get("dnd5e-combat").api.approach(canvas.scene.tokens.get(args.id), { cells: [args.cell] });`, { id: hero.id, cell: room });
    state = await seen();
    ctx.expect((answer?.arrived === false) && (answer?.reason === "stopped") && (state.tries === 1), `api.approach: ${JSON.stringify(answer)}, ${state.tries} try`);
    await goHome();

    // 3. Another way in, by the far side: the door is still the short way.
    await ctx.call("delete-scene-object", { type: "Wall", objectId: farId });
    await set({ hold: true });
    await pause(600);
    const plan = await ctx.engine("plan", { tokenId: hero.id, cell: room });
    ctx.expect(plan.door === doorId, `with the far side open, the path still goes by the door (${plan.door})`);
    walk = await ctx.engine("move", { tokenId: hero.id, cell: room });
    state = await seen();
    ctx.expect(same(walk.after.cell, front) && (state.tries === 1) && !state.warns.length,
      `held, another way in: the walk ends at the door (${walk.after.cell.i}, ${walk.after.cell.j}), ${state.tries} try, warnings: ${state.warns.join(" | ") || "none"}`);
    await goHome();

    // 4. Opened by the neighbour a moment later.
    await set({ hold: true, openAfter: 700 });
    walk = await ctx.engine("move", { tokenId: hero.id, cell: room });
    state = await seen();
    ctx.expect(same(walk.after.cell, room) && (state.ds === 1) && (state.tries === 1),
      `opened 0.7 s later: the walk goes on into the room (${walk.after.cell.i}, ${walk.after.cell.j}), ${state.tries} try held`);
    await goHome();

    // 5. Opposite: nobody holds the door.
    await set({ hold: false, openAfter: 0 });
    walk = await ctx.engine("move", { tokenId: hero.id, cell: room });
    state = await seen();
    ctx.expect(same(walk.after.cell, room) && (state.ds === 1), `not held: the door opens, the walk ends in the room (${walk.after.cell.i}, ${walk.after.cell.j})`);
  }
};
