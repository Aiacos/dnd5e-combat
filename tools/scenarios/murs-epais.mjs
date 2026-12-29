/**
 * Thick walls placed on cells (SPEC §172), world `dnd-6`, arena, free corner to the northwest. The Wizard (spells lent from
 * the Player's Handbook, at will) places the walls through `api.mcp.wall` (aiming by points, the clicks replaced by cell centers):
 *  - Wall of Thorns: the row of cells (a point off the straightened axis, ends extended by half a cell), a core wall that blocks
 *    sight, movement cost ×4; the Zombie, in a cell of the wall, makes the saving throw on appearance; on its turn, out then
 *    back in the wall: the crossing saving throw (once per turn); as a ring: a band inside the circle, its walls;
 *  - Blade Barrier: the row of cells, Difficult Terrain; the Fighter and the Bandit on either side: three-quarters Cover.
 * Restores positions, HP, combat.
 */
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "murs épais — Mur d'épines, Barrière de lames : sur les cases, ×4, traversée, anneau, abri",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const names = ["Magicien", "Zombi", "Guerrier", "Bandit"];
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required: not applicable`); return; }
    const [mage, zombi, fighter, bandit] = await Promise.all(names.map(n => ctx.token(n)));
    const grid = await ctx.gridSize();
    const homes = new Map();
    for ( const t of [mage, zombi, fighter, bandit] ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });
    const regions = [];
    ctx.restore(async () => {
      for ( const id of regions ) await ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});
      await pause(1000);
      for ( const t of [mage, zombi, fighter, bandit] ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.pos.x, y: h.pos.y, elevation: h.pos.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp);
      }
    });
    const C = (gx, gy) => ({ x: (gx + 0.5) * grid, y: (gy + 0.5) * grid });
    const place = async (t, gx, gy) => { await ctx.call("move-token", { tokenId: t.id, x: gx * grid, y: gy * grid, elevation: 0 }); await pause(800); };
    const lend = id => ctx.ensureItem(mage, PHB + id, { system: { method: "atwill" } });
    const state = id => ctx.engine("wallSide", { regionId: id });
    const hits = async re => (await ctx.engineLog()).filter(l => re.test(l));
    const remove = async id => { await ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {}); await pause(1500); };

    await place(mage, 12, 30);
    await place(zombi, 14, 33);
    await place(fighter, 22, 30);
    await place(bandit, 22, 36);
    await ctx.setHp(zombi, 100);
    await ctx.startCombat([mage, zombi]);
    const current = async () => { const s = await ctx.combat(); const c = s.combat ?? s.combats?.[0] ?? s; return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const turnOf = async token => {
      for ( let i = 0; (i < 3) && ((await current()) !== token.id); i++ ) { await ctx.nextTurn(); await pause(1200); }
      return (await current()) === token.id;
    };
    if ( !ctx.expect(await turnOf(mage), "the Magicien's turn") ) return;

    // 1. Wall of Thorns, in a line.
    const thorns = await lend("phbsplWallofThor");
    await ctx.engineLog();
    const placed = await ctx.engine("wall", { tokenId: mage.id, itemId: thorns, points: [C(11, 33), { x: 16.5 * grid, y: 33.8 * grid }] });
    if ( !ctx.expect(!!placed?.regionId, "Mur d'épines: region placed") ) return;
    regions.push(placed.regionId);
    await pause(3000);
    let s = await state(placed.regionId);
    const [line] = s.shapes;
    ctx.expect((s.shapes.length === 1) && (line.type === "line") && (Math.round(line.x) === 11 * grid) && (Math.round(line.y) === 33.5 * grid)
      && (Math.round(line.length) === 6 * grid) && (Math.round(line.width) === grid),
      `on the squares: ${line.type} from (${Math.round(line.x / grid)}, ${(line.y / grid).toFixed(1)}) over ${Math.round(line.length / grid)} squares, ${Math.round(line.width / grid)} thick`);
    ctx.expect((s.walls.length === 1) && (s.walls[0].sight === 20) && (s.walls[0].move === 0), `sight stopped: ${s.walls.length} wall(s), sight ${s.walls.map(w => w.sight).join("/")}`);
    const cost = s.behaviors.find(b => b.type === "modifyMovementCost");
    ctx.expect(cost?.system?.difficulties?.walk === 4, `movement ×4 (${JSON.stringify(cost?.system?.difficulties ?? null)})`);
    const posed = await hits(/area placed: \d+ token\(s\) covered, \d+ affected/);
    ctx.expect(posed.some(l => /covered, 1 affected/.test(l)), `appearance: the Zombi, inside the wall, saves (${posed.at(-1) ?? "nothing"})`);
    await pause(2500);
    let hp = await ctx.hp(zombi);
    ctx.expect(hp < 100, `appearance: damage (${100 - hp} HP)`);

    if ( !ctx.expect(await turnOf(zombi), "the Zombi's turn") ) return;
    await ctx.engineLog();
    let before = await ctx.hp(zombi);
    // Against the wall: a cell of thorns costs 6 m (×4), the Zombie's whole Speed.
    await place(zombi, 14, 34);
    const moved = await ctx.engine("move", { tokenId: zombi.id, point: C(14, 33) });
    ctx.log(`movement: ${JSON.stringify(moved?.cost ?? moved?.after ?? null)}`);
    await pause(4500);
    hp = await ctx.hp(zombi);
    const entered = await hits(/Zombi \(enter\)/);
    ctx.expect((entered.length === 1) && (hp < before), `back into the wall: crossing save (${entered.length} replay, ${before - hp} HP)`);
    before = hp;
    await ctx.nextTurn();
    await pause(3500);
    hp = await ctx.hp(zombi);
    ctx.expect(hp === before, `end of turn inside the wall, same turn: nothing more (${before - hp} HP)`);
    await remove(placed.regionId);

    // 2. Wall of Thorns as a ring around the Zombie.
    if ( !ctx.expect(await turnOf(mage), "the Magicien's turn (ring)") ) return;
    const item = ((await ctx.call("get-actor", { actorId: mage.actorId })).items ?? []).find(i => i._id === thorns);
    const ring = Object.entries(item?.system?.activities ?? {}).find(([, a]) => ["cylinder", "ring"].includes(a.target?.template?.type))?.[0];
    const used = await ctx.use({ tokenId: mage.id, itemId: thorns, activityId: ring, consume: false, area: { shape: "circle", ...C(14, 33), radius: 2 * grid } });
    if ( ctx.expect(!!used.regionId, "ring of thorns: region placed") ) {
      regions.push(used.regionId);
      await pause(3000);
      s = await state(used.regionId);
      const r = s.shapes[0];
      ctx.expect((s.shapes.length === 1) && (r.type === "ring") && (Math.round(r.innerWidth) === grid) && !r.outerWidth,
        `ring: a one-square band inside the circle (${r.type} ${Math.round(r.radius)} − ${Math.round(r.innerWidth ?? 0)})`);
      ctx.expect(s.walls.length === 24, `ring: ${s.walls.length} walls`);
      await remove(used.regionId);
    }

    // 3. Blade Barrier: three-quarters Cover behind it.
    const blades = await lend("phbsplBladeBarri");
    await place(zombi, 30, 36);
    const barrier = await ctx.engine("wall", { tokenId: mage.id, itemId: blades, points: [C(18, 33), C(26, 33)] });
    if ( !ctx.expect(!!barrier?.regionId, "Barrière de lames: region placed") ) return;
    regions.push(barrier.regionId);
    await pause(3000);
    s = await state(barrier.regionId);
    ctx.expect((s.shapes.length === 1) && (Math.round(s.shapes[0].length) === 9 * grid), `on the squares: ${Math.round(s.shapes[0].length / grid)} squares`);
    ctx.expect(s.behaviors.some(b => b.type === "dnd5e.difficultTerrain"), "difficult terrain");
    const cover = await ctx.engine("cover", { attackerId: fighter.id, targetId: bandit.id });
    ctx.expect(cover?.degree === "threeQuarters", `the Bandit behind the Barrière: cover ${cover?.degree ?? "none"} (+${cover?.bonus ?? 0})`);
    // A free cell of the Barrier (the test Arena may have another token on the line: Alara Dhampir at 22, 33).
    const { tokens: here } = await ctx.scene();
    const taken = new Set(here.filter(t => t.id !== bandit.id).map(t => `${Math.round(t.x / grid)},${Math.round(t.y / grid)}`));
    const gx = [22, 21, 23, 20, 24, 19, 25].find(x => !taken.has(`${x},33`)) ?? 22;
    await place(bandit, gx, 33);
    ctx.expect((await ctx.position(bandit)).y === 33 * grid, `the Bandit placed in the Barrière (${gx}, 33)`);
    const inside = await ctx.engine("cover", { attackerId: fighter.id, targetId: bandit.id });
    ctx.expect(!inside || (inside.degree !== "threeQuarters"), `the Bandit in the Barrière: no cover from it (${inside?.degree ?? "none"})`);
  }
};
