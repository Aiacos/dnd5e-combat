/**
 * Areas across levels, step 9a (issue #380; AOE-V21): the engine's own wall cut (`areaWallCut`, adapter/movement/space.mjs) must take
 * the same creatures as the core's cut on one level. In the "Arène des sorts" (one level, viewed), out of combat: a 20-ft circle area
 * at a point P, made twice — once restricted by walls (the core's cut, as dnd5e creates areas), once unrestricted with the engine's
 * cut forced on. For each wall below, a north-south wall two squares east of P, the Cible right behind it, the Cible voisine in front
 * of it, the Grande cible (Large) behind it, then straddling the short wall's end; both cuts must agree on every token:
 *  1. a full wall: the Cible spared, the Cible voisine taken;
 *  2. a closed door: spared;  3. an open door: taken;  4. a window (blocks movement, not sight within reach): spared;
 *  5. a grate (the engine's flag on a movement-blocking wall): spared, as the core's drawing is cut by it (AOE-52);
 *  6. a short wall: the Grande cible past its end, partly in its shadow, taken — one containment point both in the drawing and clear
 *     of walls is enough, as for the core.
 * Each token's number of containment points is logged (the rays per creature: points × shapes × levels). Walls, regions and positions
 * are put back; nothing is rolled.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Builds the walls of one case, the two regions, reads both cuts for each token, then removes walls and regions. */
const CASE = `
const space = await import(foundry.utils.getRoute("modules/dnd5e-combat/scripts/adapter/movement/space.mjs"));
const scene = canvas.scene; const level = canvas.level?.id ?? null;
const walls = await scene.createEmbeddedDocuments("Wall", args.walls);
// The core cuts a restricted region once, when it is created (client/documents/region.mjs:1176-1182), by the edges of its level
// (canvas/geometry/clockwise-sweep.mjs:234) and only for the level being viewed (region.mjs:1103, Level#isView): wait for both.
const lv = level ? scene.levels.get(level) : null;
// A wall's edge is keyed "wall.<id>" (client/documents/wall.mjs:165).
const inEdges = w => (lv ? lv.edges : canvas.edges).has("wall." + w.id);
let waited = 0;
for ( ; (waited < 25) && !(((!lv) || lv.isView) && walls.every(inEdges)); waited++ ) await new Promise(r => setTimeout(r, 200));
const before = { view: lv ? lv.isView : null, edges: walls.filter(inEdges).length, waited };
await new Promise(r => setTimeout(r, 200));
const base = { name: "accord", shapes: [{ type: "circle", x: args.p.x, y: args.p.y, radius: args.radius }],
  ...(level ? { levels: [level] } : {}), elevation: { bottom: -20, top: 20 } };
// Who touches the restricted region after it is made, and with what: the core cut it at creation or not, someone may undo it.
const touched = [];
const watch = [["preCreateRegion", Hooks.on("preCreateRegion", (r, data) => { if ( data?.name === "accord" ) touched.push({ pre: {
  levels: [...(r._source.levels ?? [])], restricted: r._source.restriction?.enabled, view: scene.levels.get(r._source.levels?.[0])?.isView ?? null } }); })],
  ["updateRegion", Hooks.on("updateRegion", (r, changes, options, userId) => { if ( r.name === "accord" ) touched.push({ update: Object.keys(changes),
    by: userId === game.user.id ? "me" : userId, constraints: (r._source._shapeConstraints ?? []).filter(c => c?.length).length }); })]];
const [cut, open] = await scene.createEmbeddedDocuments("Region", [
  { ...base, restriction: { enabled: true, type: "move" } }, { ...base, name: "accord-open", restriction: { enabled: false } }]);
// The core cuts the restricted region's polygon a moment after its creation: wait until it is smaller than the open one (up to 3 s;
// an open door cuts nothing and waits the whole time).
const area = r => r.polygons.reduce((sum, poly) => sum + Math.abs(poly.signedArea()), 0);
for ( let n = 0; (n < 15) && (area(cut) >= area(open) - 1); n++ ) await new Promise(r => setTimeout(r, 200));
for ( const [hook, id] of watch ) Hooks.off(hook, id);
const out = { _ready: { ...before, constraints: (cut._source._shapeConstraints ?? []).filter(c => c?.length).length,
  levels: [...cut.levels], touched } };
for ( const id of args.tokens ) {
  const t = scene.tokens.get(id);
  out[t.name] = { core: t.testInsideRegion(cut), engine: t.testInsideRegion(open) && !space.areaWallCut(open, t, undefined, { force: true }),
    points: t.getContainmentTestPoints().length };
}
await scene.deleteEmbeddedDocuments("Region", [cut.id, open.id]);
await scene.deleteEmbeddedDocuments("Wall", walls.map(w => w.id));
return out;`;

export default {
  name: "zone-murs-accord — the engine's wall cut takes the same creatures as the core's, wall by wall (#380 step 9a)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Lanceur", "Cible", "Cible voisine", "Grande cible"];
    const { tokens } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    const [caster, target, front, large] = await Promise.all(names.map(n => ctx.token(n)));
    const g = await ctx.gridSize();
    const script = (code, args) => ctx.call("run-script", { code, ...(args ? { args } : {}) }).then(r => r?.result);
    const volumes = await ctx.engine("setting", { key: "volumes", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "volumes", value: volumes.before }).catch(() => {}));
    const place = (token, x, y) => ctx.call("move-token", { tokenId: token.id, x, y, elevation: 0, action: "displace" });
    let c0 = null;
    for ( const t of [caster, target, front, large] ) {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: t.id });
      ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: data.x, y: data.y, elevation: data.elevation ?? 0, action: "displace" }));
      if ( t === caster ) c0 = data;
    }
    ctx.restore(() => script(`const s = canvas.scene; await s.deleteEmbeddedDocuments("Region", s.regions.filter(r => r.name?.startsWith("accord")).map(r => r.id));
      return true;`));
    // P, the area's centre, six squares east of the Lanceur's start; the wall two squares east of P, from 2 squares north to 2 south.
    const p = { x: c0.x + (6.5 * g), y: c0.y + (0.5 * g) };
    await place(caster, c0.x - (6 * g), c0.y);
    await place(target, p.x + (2.5 * g) - (g / 2), p.y - (g / 2));
    await place(front, p.x + (1 * g) - (g / 2), p.y - (g / 2));
    await pause(800);
    const wx = p.x + (2 * g);
    const long = [wx, p.y - (4.5 * g), wx, p.y + (4.5 * g)].map(Math.round);
    const short = [wx, p.y - (2.5 * g), wx, p.y + (1 * g)].map(Math.round);
    const cases = [
      ["1. full wall", [{ c: long }], { Cible: false, "Cible voisine": true, "Grande cible": false }],
      ["2. closed door", [{ c: long, door: 1, ds: 0 }], { Cible: false }],
      ["3. open door", [{ c: long, door: 1, ds: 1 }], { Cible: true }],
      ["4. window", [{ c: long, sight: 30, light: 30, sound: 20, threshold: { sight: 20, light: 20 } }], { Cible: false }],
      ["5. grate", [{ c: long, flags: { "dnd5e-combat": { grate: true, grateMode: "grate" } } }], { Cible: false }],
      ["6. short wall, the Grande cible past its end, partly in its shadow", [{ c: short }], { "Grande cible": true }, 1.5]
    ];
    for ( const [label, walls, expected, largeRow=2] of cases ) {
      await place(large, p.x + (2 * g), p.y + (largeRow * g));
      await pause(400);
      const read = await script(CASE, { walls, p, radius: 4 * g, tokens: [target.id, front.id, large.id] });
      ctx.log(`${label}: ${JSON.stringify(read)}`);
      if ( !ctx.expect(!!read, `${label}: read`) ) continue;
      const { _ready: ready, ...tokens } = read;
      ctx.expect(ready.view !== false, `${label}: the area's level is the one viewed when the areas are made`);
      for ( const [name, r] of Object.entries(tokens) ) ctx.expect(r.core === r.engine, `${label}: ${name}, the engine agrees with the core (core ${r.core}, engine ${r.engine})`);
      for ( const [name, want] of Object.entries(expected) ) ctx.expect(read[name]?.engine === want, `${label}: ${name} ${want ? "taken" : "spared"}`);
    }
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
