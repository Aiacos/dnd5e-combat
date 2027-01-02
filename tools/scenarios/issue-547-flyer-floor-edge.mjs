/**
 * #547: a flyer bigger than one square keeps its elevation when it passes the edge of a raised floor. Its center has left the floor, part
 * of it is still above: that floor is below the creature, it is not its ceiling.
 * Two temporary scenes, ground at -20 ft and a floor at 0 ft: one level, then two levels (the floor belongs to the upper one). The floor's
 * left edge follows the grid, its right edge does not. Every case is played on the GM's client, then on the player's, by a drag or by the
 * engine's own walk (`api.approach`); the elevation is read at every step of the move.
 *  - Large and Huge, off the floor and back, both edges; a creature with hover; Medium, as before;
 *  - a real ceiling still holds: up in place, or up and sideways, from below the floor;
 *  - a Large climber already above the floor climbs on along its wall: the floor it leans over is not above it.
 * Put back: the viewed scene, the pause; the temporary scenes and actors are deleted.
 */
const G = 100;
const ROW = 5;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const BUILD = `
  const square = (x, width) => [{ type: "rectangle", x, y: 0, width, height: 1500 }];
  const surface = (name, elevation, shapes, levels) => ({ name, shapes, levels, elevation: { bottom: elevation, top: elevation },
    behaviors: [{ type: "defineSurface", name, system: { placement: "both" } }] });
  const scenes = {};
  for ( const [key, slices] of [["one", [[-20, 60]]], ["two", [[-20, 0], [0, 60]]]] ) {
    const levels = slices.map(([bottom, top], n) => ({ _id: foundry.utils.randomID(), name: "Level " + n, sort: n, elevation: { bottom, top } }));
    const ids = levels.map(l => l._id);
    const scene = await Scene.create({ name: "DAS test - floor edge, " + key, width: 2400, height: 1500, padding: 0, grid: { size: ${G}, distance: 5, units: "ft" },
      tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, navigation: true, levels, initialLevel: ids[0] });
    await scene.createEmbeddedDocuments("Region", [surface("Ground", -20, square(0, 2400), [ids[0]]), surface("Floor", 0, square(800, 580), [ids.at(-1)])]);
    // The climber's wall, along the bottom of its squares.
    await scene.createEmbeddedDocuments("Wall", [{ c: [1100, ${(ROW + 2) * G}, 1900, ${(ROW + 2) * G}] }]);
    scenes[key] = { id: scene.id, low: ids[0], high: ids.at(-1), floors: scene.getSurfaces({ type: "move" }).map(s => s.elevation) };
  }
  const actors = {};
  for ( const [key, size, hover] of [["med", "med", false], ["lg", "lg", false], ["huge", "huge", false], ["hover", "lg", true]] ) {
    const actor = await Actor.create({ name: "DAS test - flyer " + key, type: "npc", ownership: { default: 3 },
      system: { traits: { size }, attributes: { hp: { value: 50, max: 50 }, movement: { hover, speeds: { walk: "30", fly: "60", climb: "30" } } } } });
    actors[key] = actor.id;
  }
  return { scenes, actors, previous: canvas.scene?.id ?? null };`;

const PLACE = `
  const scene = game.scenes.get(args.scene), actor = game.actors.get(args.actor);
  const data = (await actor.getTokenDocument({ x: args.at[0] * ${G}, y: ${ROW * G} })).toObject();
  const climb = args.mode === "climb";
  const [doc] = await scene.createEmbeddedDocuments("Token", [{ ...data, width: args.size, height: args.size, depth: args.size, actorLink: true, disposition: 1,
    elevation: args.at[1], level: args.level, movementAction: args.mode, ...(climb ? { flags: { "dnd5e-combat": { climb: { from: "walk", checkedAt: Date.now() } } } } : {}) }]);
  return doc.id;`;

const VIEW = `
  // A player's client hears of a new scene a little later.
  for ( let i = 0; (i < 50) && !game.scenes.has(args.scene); i++ ) await new Promise(r => setTimeout(r, 100));
  const scene = game.scenes.get(args.scene);
  if ( !scene ) return { shown: false, gm: game.user.isGM, missing: true };
  if ( canvas.scene?.id !== scene.id ) await scene.view();
  for ( let i = 0; (i < 80) && !(canvas.ready && !canvas.loading && (canvas.scene?.id === scene.id)); i++ ) await new Promise(r => setTimeout(r, 100));
  return { shown: canvas.scene?.id === scene.id, gm: game.user.isGM };`;

/** One case, in the page that plays it: the move, then every elevation the creature went through. */
const MOVE = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const scene = canvas.scene;
  for ( let i = 0; (i < 20) && !scene.tokens.has(args.id); i++ ) await wait(100);
  const doc = scene.tokens.get(args.id);
  // A client draws the tokens of the level it views.
  if ( doc && (canvas.level?.id !== doc._source.level) ) await scene.view({ level: doc._source.level });
  for ( let i = 0; (i < 30) && !doc?.object?.mesh; i++ ) await wait(100);
  if ( !doc?.object ) return { error: "the token is not drawn" };
  if ( !doc?.isOwner ) return { error: "no token, or not its owner" };
  const api = game.modules.get("dnd5e-combat").api, seen = [], [col, elevation] = args.to;
  const hook = Hooks.on("moveToken", (moved, movement) => { if ( moved.id === doc.id ) seen.push(...movement.passed.waypoints.map(w => w.elevation)); });
  const out = { started: doc._source.elevation };
  try {
    const going = (args.way === "climb") ? api.climb.up(doc, { cells: 1 })
      : (args.way === "walk") ? api.approach(doc, { cells: [{ i: ${ROW}, j: col }] })
      : doc.move([{ x: col * ${G}, y: ${ROW * G}, elevation, action: doc.movementAction }], { method: "dragging" });
    going.then(r => { out.answer = (typeof r === "object") ? (r?.reason ?? r?.arrived ?? null) : r; }, err => { out.error = err.message; });
    // Done when nothing has moved for a second.
    let last = "", still = 0;
    for ( let i = 0; (i < 65) && (still < 10); i++ ) {
      await wait(100);
      const now = doc._source.x + "/" + doc._source.elevation + "/" + seen.length;
      still = (now === last) ? still + 1 : 0;
      last = now;
    }
  } finally { Hooks.off("moveToken", hook); }
  return { ...out, seen, col: doc._source.x / ${G}, elevation: doc._source.elevation, level: doc._source.level };`;

const LG = { actor: "lg", size: 2 }, HUGE = { actor: "huge", size: 3 }, HOVER = { actor: "hover", size: 2 }, MED = { actor: "med", size: 1 };
/** `from` and `to`: column and elevation (`to` is what is asked for); `ends`: the elevation expected at every step. */
const CASES = [
  { name: "Large, off the right edge", ...LG, from: [10, 5], to: [13, 5], ends: 5 },
  { name: "Large, off the left edge, its center on the edge", ...LG, from: [9, 5], to: [7, 5], ends: 5 },
  { name: "Large, back onto the floor", ...LG, from: [16, 5], to: [13, 5], ends: 5 },
  { name: "Large, 20 ft above the floor", ...LG, from: [10, 20], to: [13, 20], ends: 20, scenes: ["one"] },
  { name: "Huge, off the right edge", ...HUGE, from: [10, 5], to: [13, 5], ends: 5 },
  { name: "Huge, off the left edge", ...HUGE, from: [9, 5], to: [6, 5], ends: 5, scenes: ["one"] },
  { name: "Huge, back onto the floor", ...HUGE, from: [16, 5], to: [13, 5], ends: 5 },
  { name: "Large with hover, off the right edge", ...HOVER, from: [10, 5], to: [13, 5], ends: 5 },
  { name: "Large, the engine's walk off the floor", ...LG, way: "walk", from: [10, 5], to: [15, 5], ends: 5 },
  { name: "Large, the engine's walk back onto the floor", ...LG, way: "walk", from: [16, 5], to: [11, 5], ends: 5 },
  { name: "Medium, off the right edge", ...MED, from: [12, 5], to: [14, 5], ends: 5 },
  { name: "Large climber above the floor, one square up", ...LG, way: "climb", mode: "climb", from: [13, 5], to: [13, 10], ends: 10 },
  { name: "Large under the edge, up in place: the floor is its ceiling", ...LG, from: [13, -15], to: [13, 5], ends: -10 },
  { name: "Large, up and sideways from below the floor", ...LG, from: [14, -15], to: [13, 0], ends: -10 },
  { name: "Huge under the edge, up in place", ...HUGE, from: [13, -15], to: [13, 5], ends: -15 },
  { name: "Medium under the floor, up in place", ...MED, from: [11, -15], to: [11, 5], ends: -5, scenes: ["two"] }
];

export default {
  name: "#547 — a big flyer keeps its elevation past the edge of a raised floor, GM and player",
  levels: ["full"],
  kind: "regression",
  fails: "off the right edge",
  players: true,

  async run(ctx) {
    const gm = async (code, args={}, waitMs=9000) => (await ctx.call("run-script", { code, args, waitMs }))?.result ?? null;
    for ( const key of ["altitude", "climbSystem"] ) {
      const was = await ctx.engine("setting", { key, value: true });
      ctx.restore(() => ctx.engine("setting", { key, value: was.before }));
    }
    // A paused game refuses every walk of a player.
    const pausing = on => gm(`if ( game.paused !== args.on ) { await game.togglePause(args.on, { broadcast: true }); return true; } return false;`, { on });
    if ( await pausing(false) ) ctx.restore(() => pausing(true));
    const built = await gm(BUILD, {}, 25000);
    if ( !ctx.expect(!!built?.scenes, "the two temporary scenes and their creatures are made") ) return;
    ctx.restore(async () => {
      await gm(`if ( args.previous ) await game.scenes.get(args.previous)?.view();
        for ( const { id } of Object.values(args.scenes) ) await game.scenes.get(id)?.delete();
        await Actor.deleteDocuments(Object.values(args.actors).filter(id => game.actors.has(id)));
        return true;`, built, 25000);
    });
    for ( const [scene, { id, low, high, floors }] of Object.entries(built.scenes) ) {
      if ( !ctx.expect(floors.join("/") === "-20/0", `${scene}: a ground at -20 ft and a floor at 0 ft (${floors.join("/")})`) ) return;
      for ( const side of ["GM", "player"] ) {
        const shown = (side === "GM") ? await gm(VIEW, { scene: id }) : await ctx.asPlayer(VIEW, { scene: id });
        if ( !ctx.expect(shown?.shown && (shown.gm === (side === "GM")), `${scene}, ${side}: the client shows the scene${shown?.missing ? " (unknown to it)" : ""}`) ) return;
      }
      for ( const side of ["GM", "player"] ) {
        for ( const c of CASES ) {
          if ( c.scenes && !c.scenes.includes(scene) ) continue;
          const levelAt = elevation => ((elevation < 0) ? low : high);
          const token = await gm(PLACE, { scene: id, actor: built.actors[c.actor], size: c.size, at: c.from, level: levelAt(c.from[1]), mode: c.mode ?? "fly" });
          await pause(300);
          const args = { id: token, to: c.to, way: c.way ?? "drag" };
          const r = (side === "GM") ? await gm(MOVE, args) : await ctx.asPlayer(MOVE, args);
          const low_ = Math.min(...(r?.seen ?? []), r?.elevation), high_ = Math.max(...(r?.seen ?? []), r?.elevation);
          // Going up from below, the steps lie between the start and the end.
          const held = (c.ends === c.from[1]) ? ((low_ === c.ends) && (high_ === c.ends)) : ((low_ >= c.from[1]) && (high_ === c.ends));
          ctx.expect(!r?.error && (r?.started === c.from[1]) && (r.col === c.to[0]) && (r.elevation === c.ends) && held && (r.level === levelAt(c.ends)),
            `${scene}, ${side}: ${c.name} — asked ${c.to[1]} ft from ${c.from[1]} ft, ends at ${r?.elevation} ft (expected ${c.ends}), column ${r?.col}, steps ${(r?.seen ?? []).join("/") || "none"}${r?.error ? `, ${r.error}` : ""}${r?.answer != null ? `, answer ${r.answer}` : ""}${(r?.level === levelAt(c.ends)) ? "" : ", wrong level"}`);
          await gm(`await game.scenes.get(args.scene).tokens.get(args.token)?.delete(); return true;`, { scene: id, token });
        }
      }
    }
  }
};
