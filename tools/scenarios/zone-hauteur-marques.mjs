/**
 * Issue #416, step H2, and plan 2 of issue #380: while the "Show area heights" key is held, each token inside a labelled area's
 * drawing that the area does not take is marked with why, from the tests the area makes when it acts; a taken one gets no mark, and
 * the square under it shows the column it stands in. The key is a manual step; this scenario reads what the drawing uses
 * (`areaTokenMarks()` and `areaHeightLabels()` of ui/area-heights.mjs, imported in the GM's client). In the "Arène des sorts",
 * Cloudkill (a 20-ft Sphere) at P, square (15, 10), then:
 *  1. the Cible flies 15 ft up in a corner of the drawing (inside the band, outside the true ball): "outside the ball", and its square's
 *     top is under 15 ft;
 *  2. the Cible voisine stands on a floor 10 ft up, inside the ball, the floor between it and the point of origin: "floor";
 *  3. the Cible lointaine stands on the ground inside the ball: taken, no mark; its square's column holds its feet;
 *  4. the Allié, hidden by the GM, flies 15 ft up in the opposite corner: "outside the ball" for the GM, absent from the player's marks
 *     (the GM's client applying the player's filter: the bench has no player client);
 *  5. the Cible flies 40 ft up over the centre, above the band: "above", and the centre square's top is under 40 ft; the Lanceur,
 *     outside the drawing, never gets a mark.
 * Reading the marks writes nothing. Positions, elevations, hit points, effects, hidden state, regions and surfaces are put back.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** The marks the GM's client would draw, and the same filtered as for a player; whether reading them changed any token or region. */
const READ = `
const mod = await import(foundry.utils.getRoute("modules/dnd5e-combat/scripts/ui/area-heights.mjs"));
const stamp = () => JSON.stringify([...canvas.scene.regions, ...canvas.scene.tokens].map(d => [d.id, d._stats?.modifiedTime ?? null]));
const before = stamp();
const pick = list => list.map(m => ({ token: m.tokenId, region: m.regionId, reason: m.reason, text: m.text }));
const cells = mod.areaHeightLabels().find(l => l.id === args.region)?.cells ?? null;
return { gm: pick(mod.areaTokenMarks()), player: pick(mod.areaTokenMarks({ asPlayer: true })), cells, unchanged: stamp() === before };
`;

export default {
  name: "zone-hauteur-marques — while a key is held, each token in an area is marked with why it is reached or not (#416 step H2)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Lanceur", "Allié", "Cible", "Cible voisine", "Cible lointaine"];
    const { tokens, sceneId } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    const [caster, ally, flyer, floored, control] = await Promise.all(names.map(n => ctx.token(n)));
    const moved = [ally, flyer, floored, control];
    const g = await ctx.gridSize();
    const script = (code, args) => ctx.call("run-script", { code, ...(args ? { args } : {}) }).then(r => r?.result);
    const del = (type, objectId) => ctx.call("delete-scene-object", { type, objectId }).catch(() => {});
    const regions = [];
    ctx.restore(async () => { for ( const id of regions.splice(0) ) await del("Region", id); });
    for ( const key of ["climbSystem"] ) {
      const s = await ctx.engine("setting", { key, value: false });
      ctx.restore(() => ctx.engine("setting", { key, value: s.before }).catch(() => {}));
    }
    const volumes = await ctx.engine("setting", { key: "volumes", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "volumes", value: volumes.before }).catch(() => {}));

    // Positions, hidden state, hit points and effects put back.
    const homes = new Map();
    for ( const t of [caster, ...moved] ) homes.set(t.id, (await ctx.call("get-scene-object", { type: "Token", objectId: t.id })).data);
    for ( const t of [caster, ...moved] ) {
      const h = homes.get(t.id);
      ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation ?? 0, action: "displace" }).catch(() => {}));
    }
    const hide = value => script("await canvas.scene.tokens.get(args.id).update({ hidden: args.value }); return true;", { id: ally.id, value });
    ctx.restore(() => hide(!!homes.get(ally.id).hidden).catch(() => {}));
    for ( const t of moved ) { const hp = await ctx.hp(t); ctx.restore(() => ctx.setHp(t, hp)); await ctx.setHp(t, 200); }
    const effects0 = new Map();
    for ( const t of [caster, ...moved] ) effects0.set(t.id, new Set((await ctx.effects(t)).map(e => e._id ?? e.id)));
    const targetOf = t => {
      const h = homes.get(t.id);
      return h.actorLink ? { documentType: "Actor", id: h.actorId } : { uuid: `Scene.${sceneId}.Token.${t.id}.Actor.${h.actorId}` };
    };
    ctx.restore(async () => {
      for ( const t of [caster, ...moved] ) {
        for ( const e of (await ctx.effects(t)).filter(e => !effects0.get(t.id).has(e._id ?? e.id)) ) {
          await ctx.call("remove-embedded-effect", { ...targetOf(t), effectId: e._id ?? e.id }).catch(() => {});
        }
      }
    });

    const put = (t, col, row, elevation=0) => ctx.call("move-token", { tokenId: t.id, x: col * g, y: row * g, elevation, action: "displace" });
    const [P, row] = [15, 10];
    // Everyone away from P while Cloudkill is placed.
    await put(control, 30, 10);
    await put(flyer, 20, 16);
    await put(floored, 20, 4);
    await put(ally, 30, 14);
    await pause(800);
    const itemId = await ctx.ensureItem(caster, `${PHB}phbsplCloudkill0`, { system: { method: "atwill" } });
    const used = await ctx.use({ tokenId: caster.id, itemId, activityType: "save", consume: false,
      area: { shape: "circle", x: (P + 0.5) * g, y: (row + 0.5) * g, radius: 4 * g } });
    if ( used.regionId ) regions.push(used.regionId);
    if ( used.usageMessageId ) await ctx.settle(used.usageMessageId).catch(() => null);
    if ( !ctx.expect(!!used.regionId, `Cloudkill placed (${used.regionId})`) ) return;
    const floor = await ctx.call("create-surface", { sceneId, name: "DAS test floor P+1", elevation: 10,
      shapes: [{ type: "rectangle", x: (P + 1) * g, y: row * g, width: g, height: g }], blocks: ["move"] }).catch(err => ({ error: err.message }));
    const floorId = floor?.id ?? floor?.regionId ?? floor?.region?.id ?? floor?.surface?.regionId;
    if ( floorId ) regions.push(floorId);
    ctx.expect(!!floorId, "a floor 10 ft up, one square right of P");

    await put(flyer, P + 3, row + 2, 15);
    await put(floored, P + 1, row, 10);
    await put(control, P - 2, row, 0);
    await put(ally, P - 3, row - 2, 15);
    await hide(true);
    await pause(2500);

    let read;
    try { read = await script(READ, { region: used.regionId }); }
    catch ( err ) { ctx.expect(false, `the mark hook answers (ui/area-heights.mjs: ${err.message ?? err})`); return; }
    const reasonOf = (t, list=read.gm) => list?.filter(m => (m.token === t.id) && (m.region === used.regionId)).map(m => m.reason) ?? [];
    for ( const t of [caster, ...moved] ) ctx.log(`${t.name}: GM ${JSON.stringify(reasonOf(t))}, player ${JSON.stringify(reasonOf(t, read.player))}`);
    ctx.expect(JSON.stringify(reasonOf(flyer)) === "[\"outsideBall\"]", `1. the flyer in the corner, 15 ft up: outside the ball (${reasonOf(flyer)})`);
    ctx.expect(JSON.stringify(reasonOf(floored)) === "[\"floor\"]", `2. the creature on a floor inside the ball: a floor in between (${reasonOf(floored)})`);
    ctx.expect(!reasonOf(control).length, `3. the creature on the ground inside the ball: taken, no mark (${reasonOf(control)})`);
    // The square under a token, by its centre; its numbers read back as numbers ("+13", "−13", "0").
    const num = t => ((t === null) || (t === undefined) ? NaN : Number(String(t).replace("−", "-").replace(",", ".")));
    const square = (cells, col, r) => (cells ?? []).find(c => (Math.abs(c.x - ((col + 0.5) * g)) < 1) && (Math.abs(c.y - ((r + 0.5) * g)) < 1)) ?? null;
    const under = square(read.cells, P - 2, row);
    ctx.expect(!!under && (num(under.bottom) <= 0) && (num(under.top) >= 0), `3. its square's column holds its feet (${JSON.stringify(under)})`);
    const corner = square(read.cells, P + 3, row + 2);
    ctx.expect(!!corner && (num(corner.top) < 15), `1. the flyer's square tops out under its 15 ft (${JSON.stringify(corner)})`);
    ctx.expect(JSON.stringify(reasonOf(ally)) === "[\"outsideBall\"]", `4. the hidden creature, for the GM: marked (${reasonOf(ally)})`);
    ctx.expect(!read.player.some(m => m.token === ally.id), "4. the hidden creature, for a player: no mark at all");
    ctx.expect(JSON.stringify(read.player.filter(m => m.token !== ally.id)) === JSON.stringify(read.gm.filter(m => m.token !== ally.id)),
      "4. the player's other marks are the GM's: nothing else changes with the hidden creature");
    ctx.expect(!reasonOf(caster).length, `5. the caster, outside the drawing: no mark (${reasonOf(caster)})`);
    ctx.expect(read.unchanged === true, "reading the marks changes no token and no region");
    ctx.expect(read.gm.every(m => typeof m.text === "string" && m.text.length && !m.text.includes("HauteurZones")), "each mark has its text");

    await put(flyer, P, row, 40);
    await pause(2000);
    const high = await script(READ, { region: used.regionId });
    const centre = square(high.cells, P, row);
    ctx.expect(!!centre && (num(centre.top) < 40), `5. the centre square tops out under 40 ft (${JSON.stringify(centre)})`);
    ctx.expect(JSON.stringify(reasonOf(flyer, high.gm)) === "[\"above\"]", `5. the flyer 40 ft up over the centre: above the area (${reasonOf(flyer, high.gm)})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
