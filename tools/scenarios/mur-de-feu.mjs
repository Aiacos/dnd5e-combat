/**
 * Wall of Fire (SPEC §169), world `dnd-6`, arena, free corner to the northwest. The Wizard (spell lent from the Player's
 * Handbook, at will) places the wall through `api.mcp.wall` (aiming by points, the clicks replaced by the points):
 *  - L-shaped, a point off the axis: the line straightened (no diagonal), two segments, core walls that block sight, not
 *    movement; the burning side opposite the Wizard (south), its burning face placed (3 m);
 *  - the Zombie, to the south against the wall, makes the saving throw on appearance;
 *  - on its turn, it crosses the wall to the north: damage without a saving throw; it crosses back south: nothing (once per
 *    turn); it ends its turn to the south: damage without a saving throw;
 *  - the flipped face goes to the north;
 *  - §170: lights on each side (10/20 ft), removed with the wall; the fire sound if darsh-animations is active;
 *  - as a ring around the Zombie: the placed disc becomes a thin ring ("ring" shape), its walls on the radius; the "which
 *    side" window (§171) answered "outward": the crown around burns; flipped inward, the Zombie ends its turn there: damage.
 * Restores positions, HP, combat; the regions and walls placed fall with the caster's restoration.
 */
const MODULE_ID = "dnd5e-combat";
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Mur de feu — sans diagonale, opaque, face brûlante, traversée, anneau",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien or Zombi absent: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const zombi = await ctx.token("Zombi");
    const grid = await ctx.gridSize();
    const homes = new Map();
    for ( const t of [mage, zombi] ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });
    const regions = [];
    const sceneObjects = async type => (await ctx.call("list-scene-objects", { types: [type] })).objects?.[type] ?? [];
    ctx.restore(async () => {
      for ( const id of regions ) await ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});
      await pause(1000);
      for ( const t of [mage, zombi] ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.pos.x, y: h.pos.y, elevation: h.pos.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp);
      }
    });
    const P = (gx, gy) => ({ x: gx * grid, y: gy * grid });
    const place = async (t, gx, gy) => { await ctx.call("move-token", { tokenId: t.id, ...P(gx, gy), elevation: 0 }); await pause(800); };
    const fire = await ctx.ensureItem(mage, PHB + "phbsplWallofFire", { system: { method: "atwill" } });
    const state = async id => ctx.engine("wallSide", { regionId: id });
    const hits = async (re) => (await ctx.engineLog()).filter(l => re.test(l));

    await place(mage, 12, 30);
    await place(zombi, 14, 33);
    await ctx.setHp(zombi, 100);
    await ctx.startCombat([mage, zombi]);
    const current = async () => { const s = await ctx.combat(); const c = s.combat ?? s.combats?.[0] ?? s; return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const turnOf = async token => {
      for ( let i = 0; (i < 3) && ((await current()) !== token.id); i++ ) { await ctx.nextTurn(); await pause(1200); }
      return (await current()) === token.id;
    };
    if ( !ctx.expect(await turnOf(mage), "the Magicien's turn") ) return;
    // The end of the turn goes through the active GM's resolution (roll, card, animation): wait for the damage, 15 s at most.
    const burnt = async before => {
      let hp = await ctx.hp(zombi);
      for ( const stop = Date.now() + 15000; (hp >= before) && (Date.now() < stop); hp = await ctx.hp(zombi) ) await pause(500);
      return hp;
    };

    // 1. L-shaped, one point off the axis.
    await ctx.engineLog();
    const placed = await ctx.engine("wall", { tokenId: mage.id, itemId: fire, points: [P(11, 33), { x: 17 * grid, y: 33.4 * grid }, P(17, 35)] });
    if ( !ctx.expect(!!placed?.regionId, "Mur de feu: region placed") ) return;
    regions.push(placed.regionId);
    let s = null;
    for ( let i = 0; (i < 20) && !s?.burning; i++ ) { await pause(500); s = await state(placed.regionId); }
    const lines = s.shapes.filter(x => x.type === "line");
    ctx.expect((lines.length === 2) && lines.every(l => (Math.round(l.rotation) % 90) === 0) && (Math.round(lines[0].y) === 33 * grid),
      `without diagonal: ${lines.map(l => `${Math.round(l.rotation)}° ${Math.round(l.length / grid * 5)} ft`).join(", ")}`);
    ctx.expect((s.walls.length === 2) && s.walls.every(w => (w.move === 0) && (w.sight === 20)), `opaque: ${s.walls.length} walls, movement ${s.walls.map(w => w.move).join("/")}, sight ${s.walls.map(w => w.sight).join("/")}`);
    ctx.expect(s.side === -1, `burning side away from the Magicien (side ${s.side})`);
    // §170: the light, on both sides; the sound (darsh-animations, if active).
    const above = s.lights.filter(l => l.y < 33 * grid).length, below = s.lights.filter(l => l.y > 33 * grid).length;
    ctx.expect((above > 0) && (below > 0) && s.lights.every(l => (l.bright === 10) && (l.dim === 20)), `light: ${s.lights.length} sources (${above} to the north, ${below} to the south), 10/20 ft`);
    ctx.log(`fire noise: ${s.sounds} ambient sound(s)`);
    const south = (s.burning?.shapes ?? []).find(x => x.type === "polygon" && x.points.some((v, i) => (i % 2) && (v > 33 * grid)));
    ctx.expect(!!south && (Math.max(...south.points.filter((_, i) => i % 2)) === 35 * grid), `burning face to the south, 10 ft (${JSON.stringify(s.burning?.shapes?.map(x => x.points))})`);
    await pause(2500);
    const posed = await hits(/area placed: \d+ token\(s\) covered, \d+ affected/);
    ctx.expect(posed.some(l => /covered, 1 affected/.test(l)), `appearance: the Zombi, against the wall, is in the area (${posed.at(-1) ?? "nothing"})`);
    await pause(2500);
    let hp = await ctx.hp(zombi);
    ctx.expect(hp < 100, `appearance: the Zombi takes the fire (${100 - hp} HP)`);

    // 2. Crossing, once per turn; end of turn on the burning side.
    if ( !ctx.expect(await turnOf(zombi), "the Zombi's turn") ) return;
    await ctx.engineLog();
    let before = await ctx.hp(zombi);
    await ctx.engine("move", { tokenId: zombi.id, point: { x: 14.5 * grid, y: 31.5 * grid } });
    await pause(4000);
    hp = await ctx.hp(zombi);
    const crossed = await hits(/Zombi \(enter\)/);
    ctx.expect(crossed.length && (hp < before), `crossing northward: damage (${before - hp} HP, ${crossed.length} replay)`);
    before = hp;
    await ctx.engine("move", { tokenId: zombi.id, point: { x: 14.5 * grid, y: 33.5 * grid } });
    await pause(3000);
    hp = await ctx.hp(zombi);
    ctx.expect(hp === before, `crossing back, same turn: nothing (${before - hp} HP)`);
    const cards = (await ctx.call("list-chat-messages", { limit: 6, flagScope: MODULE_ID })).messages ?? [];
    const noSave = cards.map(m => m.flags?.[MODULE_ID]?.resolution).filter(r => r?.targets?.length)
      .flatMap(r => r.targets).filter(t => t.save?.auto === "noSave");
    ctx.expect(noSave.length > 0, `the crossing: no save, full damage (${noSave.map(t => t.damage?.applied).join(", ")})`);
    let t0 = Date.now();
    await ctx.nextTurn();
    hp = await burnt(before);
    ctx.log(`end of turn: damage read after ${Date.now() - t0} ms`);
    const ended = await hits(/face brûlante|burning side.*Zombi \(turnEnd\)|Zombi \(turnEnd\)/);
    ctx.expect(ended.length && (hp < before), `end of turn on the burning side: damage (${before - hp} HP)`);

    // 3. Flipped.
    s = await ctx.engine("wallSide", { regionId: placed.regionId, flip: true });
    const north = (s.burning?.shapes ?? []).some(x => x.type === "polygon" && x.points.some((v, i) => (i % 2) && (v < 33 * grid)));
    ctx.expect((s.side === 1) && north, `flipped: the burning face to the north (side ${s.side})`);
    // The outer corner (northeast of the L's corner): covered by the square that joins the two bands.
    const covers = (poly, x, y) => { const xs = poly.points.filter((_, i) => !(i % 2)), ys = poly.points.filter((_, i) => i % 2);
      return (x > Math.min(...xs)) && (x < Math.max(...xs)) && (y > Math.min(...ys)) && (y < Math.max(...ys)); };
    ctx.expect((s.burning?.shapes ?? []).some(x => (x.type === "polygon") && covers(x, 18 * grid, 32 * grid)), "flipped: the outer corner of the L is covered");
    await ctx.call("delete-scene-object", { type: "Region", objectId: placed.regionId }).catch(() => {});
    await pause(1500);
    ctx.expect(!(await sceneObjects("Region")).some(r => [placed.regionId, s.burning?.id].includes(r.id ?? r._id)), "the wall removed, its burning face too");
    const lightsLeft = (await sceneObjects("AmbientLight")).filter(l => s.lights.some(x => (x.x === l.x) && (x.y === l.y))).length;
    ctx.expect(!lightsLeft, `the wall removed, its lights too (${lightsLeft} left)`);

    // 4. As a ring around the Zombie, the Wizard outside.
    if ( !ctx.expect(await turnOf(mage), "the Magicien's turn (ring)") ) return;
    await place(zombi, 14, 34);
    const centre = { x: 14.5 * grid, y: 34.5 * grid };
    const item = ((await ctx.call("get-actor", { actorId: mage.actorId })).items ?? []).find(i => i._id === fire);
    // The Player's Handbook places a disc ("cylinder"), dnd5e a ring ("ring"); placing by coordinates, a disc.
    const ring = Object.entries(item?.system?.activities ?? {}).find(([, a]) => ["cylinder", "ring"].includes(a.target?.template?.type))?.[0];
    if ( !ctx.expect(!!ring, "ring: activity found") ) return;
    const known = (await ctx.call("list-dialogs", {})).windows.map(w => w.id);
    const used = await ctx.use({ tokenId: mage.id, itemId: fire, activityId: ring, consume: false, area: { shape: "circle", ...centre, radius: 2 * grid } });
    if ( !ctx.expect(!!used.regionId, "ring: region placed") ) return;
    regions.push(used.regionId);
    // §171: the "which side" window opens for whoever placed it (here the GM) — outward.
    let asked = null;
    for ( let i = 0; (i < 10) && !asked; i++ ) {
      asked = (await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: known, waitMs: 1000 }).catch(() => null))?.windows?.[0] ?? null;
    }
    if ( ctx.expect(!!asked, `ring: the side it burns on is asked (« ${asked?.title ?? "no window"} »)`) ) {
      await ctx.call("answer-dialog", { id: asked.id, button: "outward" });
    }
    s = null;
    for ( let i = 0; (i < 20) && !((s?.side === -1) && s?.burning); i++ ) { await pause(500); s = await state(used.regionId); }
    ctx.expect((s.side === -1) && (s.burning?.shapes?.[0]?.type === "ring"), `ring: outward — the crown around it burns (side ${s.side}, ${s.burning?.shapes?.map(x => x.type).join(", ")})`);
    s = await ctx.engine("wallSide", { regionId: used.regionId, flip: true });
    const ringShape = s.shapes.find(x => x.type === "ring");
    ctx.expect((s.shapes.length === 1) && !!ringShape && (ringShape.innerWidth + ringShape.outerWidth < grid),
      `thin ring: ${s.shapes.map(x => `${x.type} ${Math.round(x.radius)} (${Math.round(x.innerWidth ?? 0)} + ${Math.round(x.outerWidth ?? 0)})`).join(", ")}`);
    ctx.expect((s.walls.length === 24) && s.walls.every(w => w.sight === 20), `ring: ${s.walls.length} walls on the radius`);
    ctx.expect((s.side === 1) && (s.burning?.shapes?.[0]?.type === "circle"), `ring flipped: inward (side ${s.side})`);
    ctx.expect(s.lights.length > 0, `ring: ${s.lights.length} lights, ${s.sounds} sound(s)`);
    await pause(3000);
    if ( !ctx.expect(await turnOf(zombi), "the Zombi's turn (ring)") ) return;
    before = await ctx.hp(zombi);
    t0 = Date.now();
    await ctx.nextTurn();
    hp = await burnt(before);
    ctx.log(`ring, end of turn: damage read after ${Date.now() - t0} ms`);
    ctx.expect(hp < before, `ring: the Zombi ends its turn inside — damage (${before - hp} HP)`);
  }
};
