/**
 * Areas spec (prive/specs/AREAS.md): who an area takes when it appears and what the table sees, in the "Arène des sorts".
 *  1. AOE-04: a circle drawn as dnd5e draws it (a plain circle, not grid-based) takes the squares whose centre it holds: of one
 *     square's radius on a square's centre, that square only (the neighbours' centres sit on its edge); a little wider, a cross of five;
 *     on a grid intersection, a 2×2 block.
 *  2. AOE-60, AOE-72, AOE-162: the Lanceur casts Fireball on a circle that covers the edge of the Cible's square but not its centre,
 *     and the centre of the Cible voisine: only the Cible voisine is taken, shown as the GM's target; the area, placed visible to
 *     everyone, is put on the Region layer only as soon as its use resolves. A circle on one square of the Grande cible (Large) but not
 *     on its centre takes it.
 *  3. AOE-162, opposite: a lasting area (Moonbeam) stays visible to everyone after its first resolution.
 * The visibility writes are traced by module: Boss Loot FX, when active, sets its spell areas to GM only on its own; that is logged as
 * a fact, the checks judge what the engine writes.
 * Hit points, regions, concentration, lent spells and the GM's targets are put back.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const SPELLS = "Compendium.dnd-players-handbook.spells.Item.";
/** Records every visibility write on a region, with whether the engine made it (its module path in the call stack). */
const TRACE_ON = `
globalThis.__dasVis = [];
globalThis.__dasVisHook = Hooks.on("preUpdateRegion", (region, changes) => {
  if ( !("visibility" in changes) ) return;
  const stack = new Error().stack ?? "";
  const by = (/modules\\/([\\w-]+)\\//.exec(stack.split("\\n").slice(2).join(" ")) ?? [])[1] ?? "?";
  globalThis.__dasVis.push({ id: region.id, name: region.name, visibility: changes.visibility, engine: by === "dnd5e-combat", by });
});
return true;`;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Uses the activity with no placement, then creates its region as dnd5e's placement does (same data, flags, visibility). */
const CAST = `
const token = canvas.scene.tokens.get(args.token);
const activity = token.actor.items.get(args.item).system.activities.find(a => a.target?.template?.type);
const results = await activity.use({ consume: false, create: { measuredTemplate: false }, subsequentActions: false,
  "dnd5e-combat": { confirmed: true, autoReact: "none", areaPlaced: true } }, { configure: false }, {});
const [region] = await canvas.scene.createEmbeddedDocuments("Region", [{ name: activity.item.name + " [" + game.user.name + "]",
  color: game.user.color, shapes: [{ type: "circle", x: args.x, y: args.y, radius: args.radius }], restriction: { enabled: true, type: "move" }, levels: canvas.level ? [canvas.level.id] : [],
  visibility: CONST.REGION_VISIBILITY.ALWAYS, highlightMode: "coverage",
  flags: { dnd5e: { activity: activity.uuid, item: activity.item.uuid, origin: token.uuid } } }]);
return { message: results?.message?.id ?? null, region: region.id, visibility: region.visibility, setting: game.settings.get("dnd5e-combat", "areaVisibility") };
`;

export default {
  name: "areas spec — grid circle, who is inside, targets shown, instant area hidden at resolution",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Lanceur", "Cible", "Cible voisine", "Grande cible"];
    const { tokens, sceneId } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    const [caster, near, next, large] = await Promise.all(names.map(n => ctx.token(n)));
    const g = await ctx.gridSize();
    const script = (code, args) => ctx.call("run-script", { code, ...(args ? { args } : {}) }).then(r => r?.result);
    const regions = [];
    const traced = id => script("return (globalThis.__dasVis ?? []).filter(w => w.id === args.id);", { id }).then(r => r ?? []);
    const hp = new Map();
    for ( const t of [near, next, large] ) hp.set(t.id, await ctx.hp(t));
    ctx.restore(async () => {
      for ( const id of regions.splice(0) ) await ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});
      for ( const t of [near, next, large] ) await ctx.setHp(t, hp.get(t.id)).catch(() => {});
      await ctx.removeEffectsFrom(caster, "moonbeam").catch(() => {});
      await ctx.removeEffectsNamed(caster, /concentr/i).catch(() => {});
      await script("for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false }); return true;").catch(() => {});
    });
    // §530: the world setting can make areas less visible; this scenario checks the default (visible to everyone).
    const was = await ctx.engine("setting", { key: "areaVisibility", value: "all" });
    ctx.restore(() => ctx.engine("setting", { key: "areaVisibility", value: was?.before ?? "all" }));
    for ( const t of [near, next, large] ) await ctx.setHp(t, 999);
    const fireball = await ctx.ensureItem(caster, `${SPELLS}phbsplFireball00`);
    const moonbeam = await ctx.ensureItem(caster, `${SPELLS}phbsplMoonbeam00`);

    // 1. AOE-04: a circle of one square's radius on a free part of the scene (row 17, columns 28 to 32).
    const grid = await script(`
      const g = canvas.scene.grid.size;
      const make = async (x, y, radius = g) => (await canvas.scene.createEmbeddedDocuments("Region", [{ name: "grid circle (scenario)",
        shapes: [{ type: "circle", x, y, radius }] }]))[0];
      const inside = (r, cells) => cells.filter(([i, j]) => r.testPoint({ x: (j + 0.5) * g, y: (i + 0.5) * g, elevation: 0 })).map(c => c.join(","));
      const ring = (i0, j0, n) => { const out = []; for ( let i = i0; i < i0 + n; i++ ) for ( let j = j0; j < j0 + n; j++ ) out.push([i, j]); return out; };
      const a = await make(29.5 * g, 17.5 * g);
      const onSquare = inside(a, ring(16, 28, 3));
      const b = await make(30 * g, 18 * g);
      const onCorner = inside(b, ring(16, 28, 4));
      const c = await make(29.5 * g, 17.5 * g, 1.1 * g);
      const wider = inside(c, ring(16, 28, 3));
      await canvas.scene.deleteEmbeddedDocuments("Region", [a.id, b.id, c.id]);
      return { onSquare, onCorner, wider };`);
    // A true circle, not drawn on the grid: at exactly one square's radius the four neighbours' centres sit on its edge, outside.
    ctx.expect(JSON.stringify(grid?.onSquare?.sort()) === JSON.stringify(["17,29"]),
      `centred on a square, one square's radius: that square only (${grid?.onSquare?.join(" ")})`);
    ctx.expect(JSON.stringify(grid?.wider?.sort()) === JSON.stringify(["16,29", "17,28", "17,29", "17,30", "18,29"]),
      `a little wider: a cross of five squares (${grid?.wider?.join(" ")})`);
    ctx.expect(JSON.stringify(grid?.onCorner?.sort()) === JSON.stringify(["17,29", "17,30", "18,29", "18,30"]),
      `centred on an intersection: a 2×2 block (${grid?.onCorner?.join(" ")})`);

    // Who writes an area's visibility: the engine, or another module (Boss Loot FX hides its spell areas from players on its own).
    await script(TRACE_ON);
    ctx.restore(() => script("Hooks.off(\"preUpdateRegion\", globalThis.__dasVisHook); delete globalThis.__dasVis; return true;"));
    // 2. AOE-60, AOE-72, AOE-162: Fireball on the edge of the Cible's square and the centre of the Cible voisine.
    const nearBox = await ctx.box(near);
    const nextBox = await ctx.box(next);
    ctx.expect(nextBox.x === nearBox.x + g, `the Cible voisine stands just right of the Cible (${nearBox.x}, ${nextBox.x})`);
    const cx = nextBox.x + (g / 2);
    const cy = nextBox.y + (g / 2);
    const cast = await script(CAST, { token: caster.id, item: fireball, x: cx, y: cy, radius: 0.75 * g });
    if ( cast?.region ) regions.push(cast.region);
    if ( !ctx.expect(!!cast?.message && !!cast?.region, `Fireball used and its area placed (${JSON.stringify(cast)})`) ) return;
    ctx.expect(cast.visibility === 2, `the area is created visible to everyone (visibility ${cast.visibility}, areaVisibility ${cast.setting})`);
    // The engine targets what the area takes once its createRegion handler has read the area (runtime/engine/engine-areas.mjs,
    // after awaits): read as soon as the area exists, the targets could still be empty (bench pass of 2026-12-15).
    const targeted = () => script("return [...game.user.targets].map(t => t.document.name);");
    let shown = await targeted();
    for ( let i = 0; (i < 25) && !shown?.length; i++ ) { await pause(200); shown = await targeted(); }
    const r = await ctx.settle(cast.message);
    await pause(1000);
    const writes = await traced(cast.region);
    ctx.expect(writes.some(w => w.engine && (w.visibility === 0)),
      `as its use resolves, the engine puts the instant area on the Region layer (${JSON.stringify(writes)})`);
    const taken = (r.targets ?? []).map(t => t.name);
    ctx.expect(taken.includes("Cible voisine") && !taken.includes("Cible"),
      `the creature whose centre is inside is taken, not the one whose square only is (${taken.join(", ") || "nobody"})`);
    ctx.expect(JSON.stringify(shown) === JSON.stringify(["Cible voisine"]), `the GM who placed it sees the taken creature targeted (${shown?.join(", ")})`);

    // AOE-60, larger creature: a circle on one of the Grande cible's squares, away from its centre.
    const largeBox = await ctx.box(large);
    ctx.expect(largeBox.width >= 2 * g, `the Grande cible covers 2×2 squares (${largeBox.width} px)`);
    const big = await script(CAST, { token: caster.id, item: fireball, x: largeBox.x + (g / 2), y: largeBox.y + (g / 2), radius: 0.4 * g });
    if ( big?.region ) regions.push(big.region);
    if ( big?.message ) {
      const rb = await ctx.settle(big.message);
      const names2 = (rb.targets ?? []).map(t => t.name);
      ctx.expect(names2.includes("Grande cible"), `a Large creature is taken by one of its squares' centres (${names2.join(", ") || "nobody"})`);
    }

    // 3. AOE-162, opposite: a lasting area stays visible.
    const lasting = await script(CAST, { token: caster.id, item: moonbeam, x: cx, y: cy, radius: 0.75 * g });
    if ( lasting?.region ) regions.push(lasting.region);
    if ( lasting?.message ) await ctx.settle(lasting.message).catch(() => null);
    await pause(1500);
    const still = await ctx.call("list-scene-objects", { sceneId, types: ["Region"] }).then(o => (o.objects?.Region ?? []).find(x => x.id === lasting?.region));
    const kept = await traced(lasting?.region);
    ctx.expect(!!still && (lasting?.visibility === 2) && !kept.some(w => w.engine),
      `Moonbeam's lasting area, created visible to everyone, is not hidden by the engine (${JSON.stringify(kept)})`);
    for ( const w of [...await traced(cast.region), ...kept].filter(x => !x.engine) ) ctx.log(`fact: another module set ${w.name}'s visibility to ${w.visibility} (${w.by})`);
  }
};
