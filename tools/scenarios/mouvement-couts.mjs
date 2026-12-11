/**
 * Movement spec (prive/specs/MOVEMENT.md): what a move costs, measured in the movement of the turn, on the "Arène de test" with the
 * Guerrier (Fly and Burrow Speeds of 30 ft lent by an effect).
 *  1. MOV-31: the world setting `altitude` off, raising the Guerrier's elevation leaves him walking; on, he is flying.
 *  2. MOV-23: in combat, taking off, landing, burrowing and surfacing each cost 5 ft.
 *  3. MOV-40: a band of Difficult Terrain across the line, two squares deep: the engine walks straight through, 4 squares for 30 ft.
 *  4. MOV-60, MOV-41: Prone, the Guerrier crawls: a square outside the band costs 10 ft, a square inside 15 ft.
 *  5. To check V5: the world's diagonals (`core.gridDiagonals`, read by the scene's grid in V14) set to "alternating" (5-10-5): 6 diagonal squares asked, the walk stops after 4 (30 ft);
 *     opposite, "equidistant": the 6 squares for 30 ft.
 * Settings, the diagonal rule, positions, modes, statuses, the effect and the region are put back.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "movement costs: the altitude setting, mode changes, Difficult Terrain, crawling, alternating diagonals",

  async run(ctx) {
    const { tokens, sceneId } = await ctx.scene();
    const hero = await ctx.token("Guerrier");
    const zombi = await ctx.token("Zombi");
    const grid = await ctx.gridSize();
    const home = await ctx.position(hero);
    const script = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}) }))?.result;
    const cellOf = p => ({ i: Math.round(p.y / grid), j: Math.round(p.x / grid) });
    const start = cellOf(home);
    const taken = new Set(tokens.filter(t => t.id !== hero.id).map(t => { const c = cellOf(t); return `${c.i},${c.j}`; }));
    const free = (i, j) => !taken.has(`${i},${j}`);
    const line = [[0, 1], [0, -1], [-1, 0], [1, 0]].find(([di, dj]) => [1, 2, 3, 4].every(k => free(start.i + (di * k), start.j + (dj * k))));
    const diagonal = [[1, 1], [1, -1], [-1, 1], [-1, -1]].find(([di, dj]) => [1, 2, 3, 4, 5, 6].every(k => free(start.i + (di * k), start.j + (dj * k))));
    if ( !ctx.expect(!!line && !!diagonal, "a free line of 4 squares and a free diagonal of 6 from the Guerrier") ) return;
    const at = k => ({ i: start.i + (line[0] * k), j: start.j + (line[1] * k) });
    const diag = k => ({ i: start.i + (diagonal[0] * k), j: start.j + (diagonal[1] * k) });

    const { data: tdata } = await ctx.call("get-scene-object", { type: "Token", objectId: hero.id });
    const target = tdata.actorLink ? { documentType: "Actor", id: tdata.actorId } : { uuid: `Scene.${sceneId}.Token.${hero.id}.Actor.${tdata.actorId}` };
    const mode0 = tdata.movementAction ?? "walk";
    const read = async () => { const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: hero.id }); return { mode: data.movementAction ?? null, elevation: data.elevation ?? 0 }; };
    const waitFor = async test => { for ( let i = 0; i < 24; i++ ) { const s = await read(); if ( test(s) ) return s; await pause(250); } return read(); };
    const goHome = async () => {
      await ctx.call("set-status", { tokenId: hero.id, statusId: "prone", active: false }).catch(() => {});
      await ctx.call("update-scene-object", { type: "Token", objectId: hero.id, data: { movementAction: mode0 } }).catch(() => {});
      await ctx.call("move-token", { tokenId: hero.id, x: home.x, y: home.y, elevation: 0 }).catch(() => {});
      await pause(700);
    };
    const endCombat = async () => { if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; } };
    const fight = async () => {
      await endCombat();
      await ctx.startCombat([hero, zombi]);
      const s = await ctx.combat();
      const combat = s.combat ?? s.combats?.[0] ?? s;
      for ( const [t, v] of [[hero, 20], [zombi, 1]] ) await ctx.call("set-initiative", { combatantId: combat.combatants.find(x => x.tokenId === t.id).id, value: v, combatId: ctx.ownCombat });
      for ( let i = 0; i < 3; i++ ) {
        const c = (await ctx.combat()).combat ?? (await ctx.combat());
        if ( c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId === hero.id ) break;
        await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1200);
      }
      await pause(800);
    };
    const spent = async () => (await ctx.engine("movement", { tokenId: hero.id })).combat?.spent ?? null;
    const near = (a, b) => Math.abs(a - b) < 0.01;

    for ( const [key, value] of [["altitude", true], ["climbSystem", true]] ) {
      const was = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: was?.before ?? value }));
    }
    ctx.restore(async () => { await endCombat(); await goHome(); await ctx.removeEffectsNamed(hero, /\(scenario\)/); });
    await ctx.call("upsert-embedded-effect", { ...target, effectData: { name: "speeds (scenario)", img: "icons/svg/wing.svg",
      system: { changes: [{ key: "system.attributes.movement.fly", value: 30, type: "upgrade", phase: "initial" },
        { key: "system.attributes.movement.burrow", value: 30, type: "upgrade", phase: "initial" }] } } });
    await pause(600);

    // 1. The altitude setting.
    await ctx.engine("setting", { key: "altitude", value: false });
    await pause(600);
    await ctx.call("update-scene-object", { type: "Token", objectId: hero.id, data: { elevation: 10 } });
    let s = await waitFor(x => x.elevation === 10);
    await pause(800);
    s = await read();
    ctx.expect((s.elevation === 10) && (s.mode !== "fly"), `altitude off: raised to ${s.elevation} ft, mode ${s.mode} (not flying)`);
    await goHome();
    await ctx.engine("setting", { key: "altitude", value: true });
    await pause(600);
    await ctx.call("update-scene-object", { type: "Token", objectId: hero.id, data: { elevation: 10 } });
    s = await waitFor(x => (x.elevation === 10) && (x.mode === "fly"));
    ctx.expect(s.mode === "fly", `opposite, altitude on: raised to ${s.elevation} ft, mode ${s.mode}`);
    await goHome();

    // 2. Mode changes in combat.
    await fight();
    const steps = [["take off", () => ctx.engine("flight", { tokenId: hero.id, run: true }), x => (x.mode === "fly") && (x.elevation === 5)],
      ["land", () => ctx.engine("flight", { tokenId: hero.id, run: true }), x => (x.mode !== "fly") && (x.elevation === 0)],
      ["burrow", () => ctx.call("update-scene-object", { type: "Token", objectId: hero.id, data: { movementAction: "burrow" } }), x => (x.mode === "burrow") && (x.elevation < 0)],
      ["surface", () => ctx.call("update-scene-object", { type: "Token", objectId: hero.id, data: { movementAction: "walk" } }), x => (x.mode === "walk") && (x.elevation === 0)]];
    for ( const [label, act, reached] of steps ) {
      const before = await spent();
      await act();
      s = await waitFor(reached);
      await pause(500);
      const after = await spent();
      ctx.expect(reached(s) && near(after - before, 5), `${label}: mode ${s.mode} at ${s.elevation} ft, ${after - before} ft of movement (${before} → ${after})`);
    }
    await goHome();

    // 3. Difficult Terrain, measured: a band two squares deep across the line, on the second and third squares.
    const a2 = at(2), a3 = at(3);
    const across = line[0] === 0 ? { x: Math.min(a2.j, a3.j) * grid, y: (start.i - 2) * grid, width: 2 * grid, height: 5 * grid }
      : { x: (start.j - 2) * grid, y: Math.min(a2.i, a3.i) * grid, width: 5 * grid, height: 2 * grid };
    const region = await ctx.call("create-region", { sceneId, name: "DAS test difficult band", shapes: [{ type: "rectangle", ...across }],
      behaviors: [{ type: "dnd5e.difficultTerrain", system: { magical: false, types: [] } }] }).catch(err => ({ error: err.message }));
    const regionId = region?.id ?? region?.regionId ?? region?.region?._id ?? region?.region?.id;
    if ( regionId ) ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: regionId }).catch(() => {}));
    if ( ctx.expect(!!regionId, `band of Difficult Terrain placed (${region?.error ?? regionId})`) ) {
      await fight();
      const speed = (await ctx.engine("movement", { tokenId: hero.id })).combat?.speed;
      const walk = await ctx.engine("move", { tokenId: hero.id, cell: at(4) });
      const cost = await spent();
      ctx.expect((speed >= 30) && (walk.after.cell.i === at(4).i) && (walk.after.cell.j === at(4).j) && near(cost, 30),
        `walked through the band: square (${walk.after.cell.i}, ${walk.after.cell.j}), ${cost} ft for 4 squares (two of them difficult), Speed ${speed}`);
      await goHome();

      // 4. Crawling, outside then inside the band.
      await fight();
      await ctx.call("set-status", { tokenId: hero.id, statusId: "prone", active: true });
      s = await waitFor(x => x.mode === "crawl");
      ctx.expect(s.mode === "crawl", `Prone: mode ${s.mode}`);
      await ctx.engine("move", { tokenId: hero.id, cell: at(1) });
      const outside = await spent();
      ctx.expect(near(outside, 10), `crawling one square outside the band: ${outside} ft`);
      await ctx.engine("move", { tokenId: hero.id, cell: at(2) });
      const inside = (await spent()) - outside;
      ctx.expect(near(inside, 15), `crawling one square of Difficult Terrain: ${inside} ft`);
      await goHome();
      await ctx.call("delete-scene-object", { type: "Region", objectId: regionId }).catch(() => {});
      await pause(600);
    }

    // 5. Alternating diagonals (5-10-5), against equidistant ones.
    // The setting asks for a reload; the scene is prepared again and the canvas drawn instead, on the GM's client.
    const setDiagonals = d => script("await game.settings.set(\"core\", \"gridDiagonals\", args.d); canvas.scene.reset(); await canvas.draw(); return canvas.scene.grid.diagonals;", { d });
    const modes = await script("return { now: game.settings.get(\"core\", \"gridDiagonals\"), ...CONST.GRID_DIAGONALS };");
    ctx.restore(() => setDiagonals(modes.now));
    for ( const [name, value] of [["equidistant", modes.EQUIDISTANT], ["alternating", modes.ALTERNATING_1]] ) {
      const now = await setDiagonals(value);
      await pause(2500);
      ctx.expect(now === value, `${name}: the grid measures with rule ${now}`);
      await fight();
      const walk = await ctx.engine("move", { tokenId: hero.id, cell: diag(6) });
      const cost = await spent();
      const reached = Math.max(Math.abs(walk.after.cell.i - start.i), Math.abs(walk.after.cell.j - start.j));
      const wanted = (name === "equidistant") ? 6 : 4;
      ctx.expect((reached === wanted) && near(cost, 30), `${name} diagonals: ${reached} diagonal squares of 6 asked, for ${cost} ft (expected ${wanted})`);
      await goHome();
    }
  }
};
