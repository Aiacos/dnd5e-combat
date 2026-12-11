/**
 * Movement spec (prive/specs/MOVEMENT.md): the engine's own paths, on the "Arène de test" with the Guerrier, out of combat. A one-square
 * room is built three squares from him on a free line, its side toward him a door; a region and the Zombi are placed on the same line.
 *  1. MOV-122: the room's door is closed: the engine's walk goes to it, opens it and ends in the room.
 *  2. MOV-156: the door locked: no path — a plain warning, no window to force, the Guerrier does not move. Nothing to climb (no wall
 *     next to him, the climbing system on): a plain refusal too, no window.
 *  3. MOV-126: a region marked "to avoid" (`flags.dnd5e-combat.avoid`) on the first two squares of the line: the path to the third goes
 *     around it; opposite, the region itself may be the destination, and the path ends in it.
 *  4. MOV-50: the Zombi on the first square of the line, in a closed corridor: hostile, there is no way to the second square;
 *     opposite, made friendly, Tiny or Huge, the path goes straight through its square (dnd5e's rule, `TokenLayer5e#isOccupiedGridSpaceBlocking`, read by the engine).
 * Walls, region, positions, the Zombi's disposition and size, and the settings are put back.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "engine paths: doors opened on the way, no path, regions to avoid, creatures that block",

  async run(ctx) {
    const { tokens, sceneId } = await ctx.scene();
    const hero = await ctx.token("Guerrier");
    const zombi = await ctx.token("Zombi");
    const grid = await ctx.gridSize();
    const home = await ctx.position(hero);
    const zombiHome = await ctx.position(zombi);
    const script = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}) }))?.result;
    const cellOf = p => ({ i: Math.round(p.y / grid), j: Math.round(p.x / grid) });
    const start = cellOf(home);

    // A line of 4 free squares from the Guerrier, with free squares on both sides of it (the detours).
    const taken = new Set(tokens.filter(t => ![hero.id, zombi.id].includes(t.id)).map(t => { const c = cellOf(t); return `${c.i},${c.j}`; }));
    const dirs = [[0, 1], [0, -1], [-1, 0], [1, 0]];
    const free = (i, j) => !taken.has(`${i},${j}`);
    const dir = dirs.find(([di, dj]) => [1, 2, 3, 4].every(k => [-1, 0, 1].every(s => free(start.i + (di * k) + (dj * s), start.j + (dj * k) + (di * s)))));
    if ( !ctx.expect(!!dir, "a free line of 4 squares, and its sides, from the Guerrier") ) return;
    const at = k => ({ i: start.i + (dir[0] * k), j: start.j + (dir[1] * k) });
    const same = (a, b) => (a.i === b.i) && (a.j === b.j);
    const cellsOf = plan => (plan?.waypoints ?? []).map(w => cellOf(w));

    const goHome = async () => {
      await ctx.call("move-token", { tokenId: hero.id, x: home.x, y: home.y, elevation: 0 }).catch(() => {});
      await pause(600);
    };
    ctx.restore(goHome);
    ctx.restore(() => ctx.call("move-token", { tokenId: zombi.id, x: zombiHome.x, y: zombiHome.y, elevation: zombiHome.elevation }).catch(() => {}));
    // Engine warnings ("no path", "nothing to climb") are read through a wrapper of ui.notifications.warn on the GM's client.
    await script(`if ( !ui.notifications.__dasWarn ) { const o = ui.notifications.warn.bind(ui.notifications); ui.notifications.__dasWarn = o;
      ui.notifications.warn = (m, opts) => { (globalThis.__dasWarns ??= []).push(String(m)); return o(m, opts); }; } globalThis.__dasWarns = []; return true;`);
    ctx.restore(() => script(`if ( ui.notifications.__dasWarn ) { ui.notifications.warn = ui.notifications.__dasWarn; delete ui.notifications.__dasWarn; }
      delete globalThis.__dasWarns; return true;`));
    const warnings = () => script("const w = globalThis.__dasWarns ?? []; globalThis.__dasWarns = []; return w;");
    const noPath = await script(`return game.i18n.localize("DND5ECOMBAT.Deplacement.AucunChemin");`);

    // 1. A one-square room on the third square, its side toward the Guerrier a door.
    const room = at(3);
    const x0 = room.j * grid, y0 = room.i * grid, x1 = x0 + grid, y1 = y0 + grid;
    const sides = { n: [x0, y0, x1, y0], s: [x0, y1, x1, y1], w: [x0, y0, x0, y1], e: [x1, y0, x1, y1] };
    const doorSide = { "0,1": "w", "0,-1": "e", "-1,0": "s", "1,0": "n" }[dir.join(",")];
    const created = await ctx.call("create-walls", { walls: Object.entries(sides).map(([side, c]) => ({ c, preset: (side === doorSide) ? "door" : "wall" })) });
    const wallIds = (created?.walls ?? []).map(w => w.id ?? w._id).filter(Boolean);
    ctx.restore(async () => { for ( const id of wallIds ) await ctx.call("delete-scene-object", { type: "Wall", objectId: id }).catch(() => {}); });
    const doorId = (await script(`return canvas.scene.walls.filter(w => args.ids.includes(w.id) && w.door).map(w => w.id);`, { ids: wallIds }))?.[0];
    if ( !ctx.expect((wallIds.length === 4) && !!doorId, `room built: ${wallIds.length} walls, door ${doorId}`) ) return;
    await pause(800);

    const plan = await ctx.engine("plan", { tokenId: hero.id, cell: room });
    ctx.expect(plan.found && (plan.door === doorId), `the path to the room goes through its closed door (${plan.door})`);
    const walk = await ctx.engine("move", { tokenId: hero.id, cell: room });
    const ds = await script(`return canvas.scene.walls.get(args.id)?.ds;`, { id: doorId });
    ctx.expect(same(walk.after.cell, room) && (ds === 1), `the engine opens the door and goes on: square (${walk.after.cell.i}, ${walk.after.cell.j}), door state ${ds}`);
    await goHome();

    // 2. Locked: no path, a plain warning, nothing to force.
    await ctx.call("update-scene-object", { type: "Wall", objectId: doorId, data: { ds: 2 } });
    await pause(600);
    await warnings();
    const stuck = await ctx.engine("move", { tokenId: hero.id, cell: room });
    let seen = await warnings();
    ctx.expect(same(stuck.after.cell, start) && !stuck.newWindows.length && seen.includes(noPath),
      `door locked: no path, a warning (${seen.join(" | ") || "none"}), no window (${stuck.newWindows.length}), not moved`);
    const system = await ctx.engine("setting", { key: "climbSystem", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "climbSystem", value: system?.before ?? true }));
    await pause(600);
    const climbState = await ctx.engine("climbState", { tokenId: hero.id });
    if ( climbState.walls.length ) ctx.log(`a wall next to the Guerrier (${climbState.walls.join(", ")}): climbing step skipped`);
    else {
      const dialogs0 = (await ctx.call("list-dialogs", {}).catch(() => ({})))?.windows?.length ?? 0;
      const climb = await ctx.engine("climb", { tokenId: hero.id, cells: 1 });
      const dialogs1 = (await ctx.call("list-dialogs", {}).catch(() => ({})))?.windows?.length ?? 0;
      ctx.expect(!climb.done && (climb.after.elevation === 0) && (dialogs1 <= dialogs0),
        `nothing to climb: refused (${climb.done}), still at ${climb.after.elevation} ft, no window (${dialogs0} → ${dialogs1})`);
    }
    for ( const id of wallIds ) await ctx.call("delete-scene-object", { type: "Wall", objectId: id }).catch(() => {});
    await pause(600);

    // 3. A region to avoid on the first two squares.
    const a1 = at(1), a2 = at(2);
    const rx = Math.min(a1.j, a2.j) * grid, ry = Math.min(a1.i, a2.i) * grid;
    const region = await ctx.call("create-region", { sceneId, name: "DAS test region to avoid",
      shapes: [{ type: "rectangle", x: rx, y: ry, width: (Math.abs(a2.j - a1.j) + 1) * grid, height: (Math.abs(a2.i - a1.i) + 1) * grid }],
      regionData: { flags: { [MODULE_ID]: { avoid: true } } } }).catch(err => ({ error: err.message }));
    const regionId = region?.id ?? region?.regionId ?? region?.region?._id ?? region?.region?.id;
    if ( regionId ) ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: regionId }).catch(() => {}));
    if ( ctx.expect(!!regionId, `region to avoid placed (${region?.error ?? regionId})`) ) {
      await pause(600);
      const around = await ctx.engine("plan", { tokenId: hero.id, cell: at(3) });
      const crossed = cellsOf(around).filter(c => same(c, a1) || same(c, a2));
      ctx.expect(around.found && around.arrives && !crossed.length, `to the third square, the path goes around the region (${cellsOf(around).map(c => `${c.i},${c.j}`).join(" ")})`);
      const into = await ctx.engine("plan", { tokenId: hero.id, cell: a2 });
      ctx.expect(into.found && into.arrives && same(cellsOf(into).at(-1) ?? {}, a2), `opposite: the region is passable and may be the destination (${cellsOf(into).map(c => `${c.i},${c.j}`).join(" ")})`);
      await ctx.call("delete-scene-object", { type: "Region", objectId: regionId }).catch(() => {});
      await pause(600);
    }

    // 4. The Zombi on the first square: hostile it blocks; friendly, Tiny or Huge it does not.
    const zdata = (await ctx.call("get-scene-object", { type: "Token", objectId: zombi.id })).data;
    const sizeBefore = await script(`return canvas.scene.tokens.get(args.id).actor.system.traits.size;`, { id: zombi.id });
    ctx.restore(() => script(`const t = canvas.scene.tokens.get(args.id); await t.actor.update({ "system.traits.size": args.size });
      await t.update({ disposition: args.disposition, width: args.width, height: args.height }); return true;`,
      { id: zombi.id, size: sizeBefore, disposition: zdata.disposition, width: zdata.width, height: zdata.height }));
    const zAt = { x: a1.j * grid, y: a1.i * grid };
    await ctx.call("move-token", { tokenId: zombi.id, x: zAt.x, y: zAt.y, elevation: 0 });
    await script(`await canvas.scene.tokens.get(args.id).update({ disposition: -1 }); return true;`, { id: zombi.id });
    await pause(800);
    // A closed corridor from the Guerrier to the third square: the only way to the second square is through the Zombi's. (Without it,
    // a crossed space is Difficult Terrain in the 2024 rules, and the path prefers to go around a creature it could cross.)
    const cells = [start, at(1), at(2), at(3)];
    const left = Math.min(...cells.map(c => c.j)) * grid, right = (Math.max(...cells.map(c => c.j)) + 1) * grid;
    const top = Math.min(...cells.map(c => c.i)) * grid, bottom = (Math.max(...cells.map(c => c.i)) + 1) * grid;
    const corridor = await ctx.call("create-walls", { walls: [[left, top, right, top], [left, bottom, right, bottom], [left, top, left, bottom],
      [right, top, right, bottom]].map(c => ({ c, preset: "wall" })) });
    const corridorIds = (corridor?.walls ?? []).map(w => w.id ?? w._id).filter(Boolean);
    ctx.restore(async () => { for ( const id of corridorIds ) await ctx.call("delete-scene-object", { type: "Wall", objectId: id }).catch(() => {}); });
    ctx.expect(corridorIds.length === 4, `a closed corridor along the line (${corridorIds.length} walls)`);
    await pause(800);
    const throughZombi = async () => { const p = await ctx.engine("plan", { tokenId: hero.id, cell: a2 }); return !!p.found && p.arrives && cellsOf(p).some(c => same(c, a1)); };
    ctx.expect(!(await throughZombi()), "a hostile Medium Zombi blocks: no way through its square");
    await script(`const t = canvas.scene.tokens.get(args.id); await t.update({ disposition: args.d }); return true;`,
      { id: zombi.id, d: (await ctx.call("get-scene-object", { type: "Token", objectId: hero.id })).data.disposition });
    await pause(800);
    ctx.expect(await throughZombi(), "opposite: the same Zombi made friendly is crossed (the path goes straight through)");
    await script(`const t = canvas.scene.tokens.get(args.id); await t.update({ disposition: -1 });
      await t.actor.update({ "system.traits.size": "tiny" }); await t.update({ x: args.x, y: args.y }); return true;`, { id: zombi.id, ...zAt });
    await pause(1200);
    ctx.expect(await throughZombi(), "opposite: a hostile Tiny Zombi is crossed too");
    // Two sizes apart (Huge against the Medium Guerrier), kept on one square so that the path is the same.
    await script(`const t = canvas.scene.tokens.get(args.id); await t.actor.update({ "system.traits.size": "huge" });
      await t.update({ x: args.x, y: args.y, width: 1, height: 1 }); return true;`, { id: zombi.id, ...zAt });
    await pause(1200);
    ctx.expect(await throughZombi(), "opposite: a hostile Huge Zombi (two sizes apart) is crossed too");
  }
};
