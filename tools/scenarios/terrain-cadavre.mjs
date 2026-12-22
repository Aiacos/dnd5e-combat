/**
 * MOV-55 — a dead creature's square is not Difficult Terrain. "Arène de test", GM side: the Guerrier walks a free line of three squares,
 * the Zombi (made hostile to him) stands on the second one. dnd5e counts the square of any creature of another disposition as difficult.
 *  1. Nobody on the line: 3 squares for 15 ft (measured, then spent in combat).
 *  2. The Zombi alive on the second square: difficult, 20 ft measured.
 *  3. The Zombi dead there: not difficult, 15 ft measured, 15 ft spent when walking straight through, 10 ft when ending
 *     on its square.
 *  4. The Zombi alive again: difficult again.
 * Put back: places, the Zombi's disposition and status, the combat.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "corpse: a dead creature's square is not Difficult Terrain, a living one's is (MOV-55)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const hero = await ctx.token("Guerrier");
    const zombi = await ctx.token("Zombi");
    const foe = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const home = await ctx.position(hero);
    const zombiHome = await ctx.position(zombi);
    const script = async (code, args) => (await ctx.call("run-script", { code, args: args ?? {} }))?.result;
    const cellOf = p => ({ i: Math.round(p.y / grid), j: Math.round(p.x / grid) });
    const start = cellOf(home);
    const taken = new Set(tokens.filter(t => ![hero.id, zombi.id].includes(t.id)).map(t => { const c = cellOf(t); return `${c.i},${c.j}`; }));
    const line = [[0, 1], [0, -1], [-1, 0], [1, 0]].find(([di, dj]) => [1, 2, 3].every(k => !taken.has(`${start.i + (di * k)},${start.j + (dj * k)}`)));
    if ( !ctx.expect(!!line, "a free line of 3 squares from the Guerrier") ) return;
    const at = k => ({ i: start.i + (line[0] * k), j: start.j + (line[1] * k) });
    const place = (token, { x, y }) => ctx.call("move-token", { tokenId: token.id, x, y });
    const square = k => ({ x: at(k).j * grid, y: at(k).i * grid });
    const dead = active => ctx.call("set-status", { tokenId: zombi.id, statusId: "dead", active });
    const endCombat = async () => { if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; } };

    const was = await script("const t = canvas.scene.tokens.get(args.id); return { disposition: t.disposition, dead: t.actor.statuses.has('dead') };", { id: zombi.id });
    ctx.restore(async () => {
      await endCombat();
      await dead(was.dead).catch(() => {});
      await place(hero, home).catch(() => {});
      await place(zombi, zombiHome).catch(() => {});
      await ctx.call("update-scene-object", { type: "Token", objectId: zombi.id, data: { disposition: was.disposition } }).catch(() => {});
    });
    await script("await canvas.scene.tokens.get(args.id).update({ disposition: -canvas.scene.tokens.get(args.hero).disposition || -1 });", { id: zombi.id, hero: hero.id });

    /** What the ruler shows: the cost Foundry measures along the straight line, and dnd5e's answer for the second square. */
    const measured = () => script(`const t = canvas.tokens.get(args.id), d = t.document;
      const point = p => ({ x: p.x, y: p.y, elevation: d.elevation, width: d.width, height: d.height, shape: d.shape, level: d.level, action: "walk" });
      const m = t.measureMovementPath([d._source, ...args.points].map(point), {});
      return { cost: m.cost, difficult: canvas.tokens.isOccupiedGridSpaceDifficult({ ...args.second, k: Math.floor(d.elevation / canvas.grid.distance) }, t) };`,
    { id: hero.id, points: [1, 2, 3].map(square), second: at(2) });
    /** What a walk to the square `k` spends, in a combat of its own: square by square, straight on (the engine's path would go around). */
    const spent = async k => {
      await endCombat();
      await place(hero, home);
      await pause(700);
      await ctx.startCombat([hero, foe]);
      await pause(800);
      const before = (await ctx.engine("movement", { tokenId: hero.id })).combat?.spent ?? 0;
      const end = await script(`const d = canvas.scene.tokens.get(args.id);
        await d.move(args.points.map(p => ({ x: p.x, y: p.y, elevation: d.elevation, level: d.level, action: "walk" })), { method: "dragging" });
        await new Promise(r => setTimeout(r, 2500));
        return { x: d.x, y: d.y };`, { id: hero.id, points: [1, 2, 3].slice(0, k).map(square) });
      const after = (await ctx.engine("movement", { tokenId: hero.id })).combat?.spent ?? null;
      const there = (cellOf(end).i === at(k).i) && (cellOf(end).j === at(k).j);
      await endCombat();
      await place(hero, home);
      await pause(700);
      return { there, ft: after - before };
    };
    const near = (a, b) => Math.abs(a - b) < 0.01;

    // 1. Nobody.
    let m = await measured();
    let s = await spent(3);
    ctx.expect(near(m.cost, 15) && !m.difficult && s.there && near(s.ft, 15), `nobody on the line: ${JSON.stringify({ ...m, ...s })}`);

    // 2. Alive.
    await place(zombi, square(2));
    await pause(700);
    m = await measured();
    ctx.expect(near(m.cost, 20) && m.difficult, `the Zombi alive on the second square: difficult, 20 ft (${JSON.stringify(m)})`);

    // 3. Dead.
    await dead(true);
    await pause(1000);
    m = await measured();
    ctx.expect(near(m.cost, 15) && !m.difficult, `the Zombi dead there: not difficult, 15 ft (${JSON.stringify(m)})`);
    s = await spent(3);
    ctx.expect(s.there && near(s.ft, 15), `crossing the corpse: 15 ft spent (${JSON.stringify(s)})`);
    s = await spent(2);
    ctx.expect(s.there && near(s.ft, 10), `ending on the corpse's square: 10 ft spent (${JSON.stringify(s)})`);

    // 4. Alive again.
    await dead(false);
    await pause(1000);
    m = await measured();
    ctx.expect(near(m.cost, 20) && m.difficult, `alive again: difficult again (${JSON.stringify(m)})`);
  }
};
