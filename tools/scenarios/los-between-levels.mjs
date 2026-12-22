/**
 * Discord, Kai • Syn (2026-12-22): in Restored Keep, a character on the rampart (Second Floor) and a target in the courtyard (First
 * Floor) see each other, but the Core refuses the target of a ranged attack as out of sight.
 * The aim's verdict (`rangeStatus(...).blind`, runtime/engine/actions.mjs) must agree with the rules' own sight (`canSee`): a creature
 * the attacker sees is never refused for lack of a line of sight, whichever of the two levels is on screen.
 * For each pair the log splits the verdict: ray from the feet or from the eyes, walls of the level shown or of the attacker's level, and
 * whether a wall or a floor (Surface) cuts it. Then the approach search (`planPath`, `seeing`) from the rampart to a target below: when a
 * way down exists, a cell to shoot from must be found, and the target must be seen from it. Without a floor edge above First Floor: not applicable. Positions and view are restored.
 */
const FIRE_BOLT = "Compendium.dnd-players-handbook.spells.Item.phbsplFireBolt00";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Up to three open edges and three walled ones (a parapet), at least five squares apart. */
const SITES = `
const scene = canvas.scene; const g = scene.grid.size; const d = scene.dimensions;
const upper = scene.levels.find(l => l.elevation.base === 20); const lower = scene.levels.find(l => l.elevation.base === 0);
if ( !upper || !lower ) return null;
const floors = scene.getSurfaces({ type: "move", level: upper.id }).filter(s => (s.elevation >= upper.elevation.bottom) && (s.elevation < upper.elevation.top));
const floored = p => floors.some(s => s.region?.polygonTree?.testPoint(p));
const hit = (a, b, level) => !!CONFIG.Canvas.polygonBackends.move.testCollision(a, b, { type: "move", mode: "any", level });
const sites = [];
for ( let i = 1; i < (d.sceneHeight / g) - 1; i++ ) for ( let j = 7; j < (d.sceneWidth / g) - 7; j++ ) {
  const p = { x: d.sceneX + ((j + 0.5) * g), y: d.sceneY + ((i + 0.5) * g) };
  if ( !floored(p) ) continue;
  for ( const dir of [1, -1] ) {
    const at = k => ({ x: p.x + (dir * k * g), y: p.y });
    if ( [1, 2, 3, 4, 5, 6].some(k => floored(at(k))) ) continue;
    const walled = hit(p, at(2), upper);
    if ( sites.filter(s => s.walled === walled).length >= 3 ) continue;
    if ( sites.some(s => Math.hypot(s.p.x - p.x, s.p.y - p.y) < 5 * g) ) continue;
    sites.push({ p, dir, walled });
  }
}
return { sites, upper: upper.id, lower: lower.id, g };`;

const PROBE = `
const { hasLineOfSight, canSee } = await import("/modules/dnd5e-combat/scripts/adapter/vision/vision.mjs");
const { rangeStatus } = await import("/modules/dnd5e-combat/scripts/runtime/engine/actions.mjs");
const { tokenCenter } = await import("/modules/dnd5e-combat/scripts/adapter/turn/turn.mjs");
const scene = canvas.scene;
const me = scene.tokens.get(args.me); const target = scene.tokens.get(args.target);
if ( !me.object || !target.object ) return { shown: canvas.level?.name, drawn: false };
const activity = me.actor.items.get(args.item).system.activities.contents[0];
const status = rangeStatus(me, target, activity);
const feet = tokenCenter(me); const eye = me.getVisionOrigin();
const own = scene.levels.get(me.level); const options = { throughDarkness: true, externalRadius: me.object.externalRadius ?? 0 };
const ends = target.getVisibilityTestPoints();
const cut = (from, level) => ({
  wall: ends.every(p => CONFIG.Canvas.polygonBackends.sight.testCollision(from, p, { type: "sight", mode: "any", level, useThreshold: true, edgeTypes: { source: false } }) === true),
  floor: ends.every(p => scene.testSurfaceCollision(from, p, { type: "sight", mode: "any" }) === true) });
return { shown: canvas.level?.name, drawn: true, sees: canSee(me, target), blind: !!status?.blind, out: !!status?.out,
  feetZ: feet.elevation, eyeZ: eye.elevation, ends: [...new Set(ends.map(p => p.elevation))],
  feetShown: hasLineOfSight(feet, target, undefined, options), feetOwn: hasLineOfSight(feet, target, own, options),
  eyeShown: hasLineOfSight(eye, target, undefined, options), eyeOwn: hasLineOfSight(eye, target, own, options),
  cutFeetShown: cut(feet), cutFeetOwn: cut(feet, own), cutEyeOwn: cut(eye, own) };`;

const PLAN = `
const { planPath } = await import("/modules/dnd5e-combat/scripts/adapter/movement/movement.mjs");
const me = canvas.scene.tokens.get(args.me); const target = canvas.scene.tokens.get(args.target);
const end = plan => { const w = plan ? [...plan.waypoints, ...plan.beyond].at(-1) : null;
  return w ? { x: w.x, y: w.y, level: w.level ?? null } : null; };
const plain = planPath(me, { target, reachCells: 12 }); const seeing = planPath(me, { target, reachCells: 12, seeing: true });
return { plain: !!plain, seeing: !!seeing, end: end(seeing) };`;

export default {
  scene: "keep",
  name: "los-between-levels — a target seen from a rampart is not refused as out of sight (Discord, Kai)",

  async run(ctx) {
    const run = async (code, args={}) => (await ctx.call("run-script", { code, args }))?.result;
    const sorc = await ctx.token("Ensorceleur");
    const mage = await ctx.token("Magicien");
    const found = await run(SITES);
    if ( !found?.sites?.length ) { ctx.log("no floor edge above First Floor: not applicable"); return; }
    const { sites, upper, lower, g } = found;
    const shown0 = await run(`return canvas.level?.id ?? null;`);
    const view = async id => { await run(`await canvas.scene.view({ level: args.id }); return true;`, { id }); await pause(1200); };
    ctx.restore(() => view(shown0));
    for ( const t of [sorc, mage] ) {
      const home = { x: t.x, y: t.y, elevation: t.elevation ?? 0, levelId: t.level };
      ctx.restore(() => ctx.call("move-token", { tokenId: t.id, ...home, action: "displace" }).catch(() => {}));
    }
    const item = await ctx.ensureItem(sorc, FIRE_BOLT, { system: { method: "atwill" } });
    const place = async (t, at, levelId, elevation) => {
      const moved = await ctx.call("move-token", { tokenId: t.id, x: at.x - (g / 2), y: at.y - (g / 2), levelId, elevation, action: "displace" });
      if ( !moved?.moved ) throw new Error(`${t.name} not moved: ${moved?.warning ?? "refused"}`);
    };
    const yes = b => (b ? "yes" : "no");
    const cut = c => [c.wall && "wall", c.floor && "floor"].filter(Boolean).join("+") || "clear";
    let seen = 0;
    const wrong = [];
    for ( const level of [upper, lower] ) {
      await view(level);
      for ( const [n, { p, dir, walled }] of sites.entries() ) {
        await place(sorc, p, upper, 20);
        for ( const k of [2, 4, 6] ) {
          await place(mage, { x: p.x + (dir * k * g), y: p.y }, lower, 0);
          await pause(500);
          const r = await run(PROBE, { me: sorc.id, target: mage.id, item });
          const label = `site ${n + 1}${walled ? " (walled)" : ""}, ${k} squares away, « ${r.shown} » shown`;
          if ( !r.drawn ) { ctx.log(`${label}: a token is not drawn`); continue; }
          ctx.log(`${label}: sees ${yes(r.sees)}, refused ${yes(r.blind)}${r.out ? " (out of range)" : ""} | line feet/shown ${yes(r.feetShown)}, feet/own ${yes(r.feetOwn)}, `
            + `eyes/shown ${yes(r.eyeShown)}, eyes/own ${yes(r.eyeOwn)} | cut feet/shown ${cut(r.cutFeetShown)}, feet/own ${cut(r.cutFeetOwn)}, eyes/own ${cut(r.cutEyeOwn)} `
            + `| feet ${r.feetZ}, eyes ${r.eyeZ}, target ${r.ends.join("/")}`);
          if ( r.sees !== true ) continue;
          seen++;
          if ( r.blind ) wrong.push(label);
        }
      }
    }
    ctx.log(`${seen} pair(s) where the attacker sees the target, ${wrong.length} refused as out of sight`);
    await view(upper);
    let ways = 0;
    for ( const [n, { p, dir }] of sites.entries() ) {
      await place(sorc, p, upper, 20);
      await place(mage, { x: p.x + (dir * 6 * g), y: p.y }, lower, 0);
      await pause(500);
      const plan = await run(PLAN, { me: sorc.id, target: mage.id });
      ctx.log(`site ${n + 1}, approach: way down ${yes(plan.plain)}, cell to shoot from ${yes(plan.seeing)} ${JSON.stringify(plan.end)}`);
      if ( !plan.plain ) continue;
      ways++;
      ctx.expect(plan.seeing, `site ${n + 1}: the approach finds a cell to shoot from`);
      if ( !plan.end ) continue;
      await place(sorc, { x: plan.end.x + (g / 2), y: plan.end.y + (g / 2) }, lower, 0);
      await pause(500);
      const r = await run(PROBE, { me: sorc.id, target: mage.id, item });
      ctx.expect(!r.drawn || r.eyeOwn, `site ${n + 1}: the target is in line of sight from that cell`);
    }
    if ( !ways ) ctx.log("no way down from any site: the approach is not checked");
    ctx.expect(seen > 0, "at least one pair where the attacker sees the target");
    ctx.expect(!wrong.length, `no seen target is refused as out of sight (${wrong.join("; ") || "none"})`);
  }
};
