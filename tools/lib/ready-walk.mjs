/**
 * Issue #540: a creature dragged towards others that readied an action, and every reaction window it opens, seen where it opens and when.
 * Shared by `issue-540-ready-once` (GM alone) and `issue-540-ready-once-player` (a player's client as well). A watcher runs in each page:
 * it notes each window with the squares between the mover and the one who reacts at that instant, then answers it.
 */
const MODULE_ID = "dnd5e-combat";
export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** In the page: notes the reaction windows, answers them (`none`: declined; `use`: the first reaction; `wait`: left to its timer). */
const WATCH = `
  clearInterval(globalThis.das540?.timer);
  const mover = canvas.scene.tokens.get(args.mover), size = canvas.grid.size;
  const w = globalThis.das540 = { seen: [], ids: new Set(), refusals: [], last: Date.now(), at: null };
  // stop: what a trap does — the walk stopped by the core when the mover reaches this place.
  if ( args.stop ) w.hook = Hooks.on("moveToken", doc => { if ( (doc.id === mover.id) && (doc._source.x === args.stop.x) && (doc._source.y === args.stop.y) ) doc.stopMovement(); });
  w.timer = setInterval(() => {
    const at = mover._source.x + "," + mover._source.y + "," + mover._source.elevation;
    if ( at !== w.at ) { w.at = at; w.last = Date.now(); }
    for ( const app of foundry.applications.instances.values() ) {
      const classes = app.element?.classList;
      if ( classes?.contains("dnd5e-combat-legality") ) {
        w.last = Date.now();
        if ( !w.ids.has(app.id) ) { w.ids.add(app.id); w.refusals.push(app.element.innerText.slice(0, 200)); setTimeout(() => app.close(), 200); }
      }
      // What a hit offers next: not judged here.
      if ( app.rendered && /^(On hit|Touch)/.test(app.title ?? "") ) { w.last = Date.now(); app.close(); continue; }
      if ( !app.rendered || !classes?.contains("dnd5e-combat-reaction") ) continue;
      w.last = Date.now();
      if ( w.ids.has(app.id) ) continue;
      w.ids.add(app.id);
      const other = canvas.scene.tokens.find(t => (t.id !== mover.id) && app.title.endsWith(" " + t.name));
      const gap = other ? Math.max(Math.abs(other._source.x - mover._source.x), Math.abs(other._source.y - mover._source.y)) / size : null;
      const text = app.element.querySelector(".dialog-content, .window-content")?.innerText ?? "";
      const kind = /readied|prépar/i.test(text) ? "ready" : /approach|approche/i.test(text) ? "approach" : "opportunity";
      w.seen.push({ who: other?.name ?? app.title, kind, gap: gap === null ? null : Math.round(gap * 100) / 100, elevation: mover._source.elevation });
      const button = app.element.querySelector(args.answer === "use" ? 'button[data-action^="use"]' : 'button[data-action="none"]');
      // push: what the first reaction does to the mover before it is over — moved away, outside of any walk of its own.
      const first = args.push && (w.seen.length === 1);
      if ( first ) setTimeout(() => mover.move([{ ...args.push, elevation: mover._source.elevation, action: "displace" }], { animate: false, constrainOptions: { ignoreWalls: true, ignoreTokens: true },
        "${MODULE_ID}": { cleared: true, altitude: true } }).then(() => button?.click()), 250);
      else if ( args.answer !== "wait" ) setTimeout(() => button?.click(), 250);
    }
  }, 40);
  return true;`;

const READ = `const w = globalThis.das540; return { seen: w.seen, refusals: w.refusals, still: Date.now() - w.last };`;
const STOP = `clearInterval(globalThis.das540?.timer); if ( globalThis.das540?.hook ) Hooks.off("moveToken", globalThis.das540.hook); delete globalThis.das540; return true;`;

/** `mover`, `others`: tokens. `origin`: the square (canvas pixels) the cases count from. `player`: watch the player's client too. */
export function readyWalk(ctx, { mover, origin, grid, player=false }) {
  const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 8000 }))?.result ?? null;
  const px = ([col, row]) => ({ x: origin.x + (col * grid), y: origin.y + (row * grid) });
  const walk = {
    gm, px,
    /** Put down without a walk, its movement of the turn forgotten (the engine's walk and a player are held to it). */
    place: (token, cell, elevation=0) => gm(`const t = canvas.scene.tokens.get(args.id); await t.move([{ x: args.x, y: args.y, elevation: args.elevation, action: "blink" }],
      { animate: false, constrainOptions: { ignoreWalls: true, ignoreTokens: true }, "${MODULE_ID}": { cleared: true, altitude: true } });
      await t.clearMovementHistory(); return true;`, { id: token.id, elevation, ...px(cell) }),
    at: async token => { const p = await ctx.position(token); return [Math.round((p.x - origin.x) / grid), Math.round((p.y - origin.y) / grid)]; },
    /** Its Reaction back, nothing readied. */
    async fresh(...tokens) {
      for ( const t of tokens ) await gm(`const c = game.combat.combatants.find(c => c.tokenId === args.id);
        await c.setFlag("${MODULE_ID}", "turn", { ...(c.getFlag("${MODULE_ID}", "turn") ?? {}), reaction: 1, readied: false }); return true;`, { id: t.id });
    },
    /** The first melee attack readied against an enemy coming within range; `reach`: its plan then given that range (ft). */
    async ready(token, { reach=null }={}) {
      const { options } = await ctx.engine("ready", { tokenId: token.id });
      const pick = options.find(o => !o.spell && (o.reach?.value === 5));
      if ( !pick ) { ctx.expect(false, `${token.name} has something to ready: ${JSON.stringify(options)}`); return null; }
      const r = await ctx.engine("ready", { tokenId: token.id, name: pick.name, trigger: "enters" });
      if ( reach ) await gm(`const c = game.combat.combatants.find(c => c.tokenId === args.id), turn = foundry.utils.deepClone(c.getFlag("${MODULE_ID}", "turn"));
        turn.readied.reach.value = args.reach; await c.setFlag("${MODULE_ID}", "turn", turn); return true;`, { id: token.id, reach });
      ctx.expect(r.set, `${token.name} readies ${pick.name} (${reach ?? pick.reach.value} ${pick.reach.units})`);
      return pick;
    },
    /**
     * The mover put on `from`, then dragged along `path` (squares, each one a waypoint of the drag), by the GM or by its player; `click`:
     * the engine's own walk to the last square; `run`: this code instead of a drag (`args.id`, `args.waypoints`), over once at the elevation
     * `landing`. Waits until nothing moves nor is asked any more.
     * @returns {Promise<{seen: object[], at: number[], refusals: string[]}>}
     */
    async go(from, path, { answer="none", byPlayer=false, click=false, place=true, checkpoint=true, elevation=0, action="walk", push=null, stop=null, run=null, landing=null }={}) {
      if ( place ) await walk.place(mover, from, elevation);
      await pause(300);
      const pages = player ? [gm, (code, args) => ctx.asPlayer(code, args)] : [gm];
      for ( const page of pages ) await page(WATCH, { mover: mover.id, answer, push: push && px(push), stop: stop && px(stop) });
      const waypoints = path.map(c => ({ ...px(c), elevation, action, snapped: true, explicit: true, checkpoint }));
      const drag = `canvas.scene.tokens.get(args.id).move(args.waypoints, { method: "dragging", autoRotate: false, showRuler: true }).catch(err => console.warn("ready-walk |", err)); return true;`;
      if ( click ) await gm(`game.modules.get("${MODULE_ID}").api.approach(canvas.scene.tokens.get(args.id), { cells: [canvas.grid.getOffset({ x: args.x + 1, y: args.y + 1 })] }); return true;`, { id: mover.id, ...px(path.at(-1)) });
      else await (byPlayer ? pages[1] : gm)(run ?? drag, { id: mover.id, waypoints });
      const goal = px(path.at(-1));
      let reads = [];
      for ( const stop = Date.now() + 30000; Date.now() < stop; await pause(300) ) {
        reads = [];
        for ( const page of pages ) reads.push(await page(READ));
        const p = await ctx.position(mover), arrived = (Math.abs(p.x - goal.x) < 2) && (Math.abs(p.y - goal.y) < 2) && ((landing === null) || ((p.elevation ?? 0) === landing));
        if ( Math.min(...reads.map(r => r.still)) > (arrived ? 1500 : 4000) ) break;
      }
      for ( const page of pages ) await page(STOP);
      const seen = reads.flatMap((r, i) => r.seen.map(s => ({ ...s, client: i ? "player" : "GM" })));
      const out = { seen, at: await walk.at(mover), elevation: (await ctx.position(mover)).elevation ?? 0, refusals: reads.flatMap(r => r.refusals) };
      ctx.log(`  ${seen.map(s => `${s.who} ${s.kind} at ${s.gap} square(s)${s.elevation ? `, ${s.elevation} ft up` : ""}, ${s.client}`).join("; ") || "no window"} → ${out.at.join(", ")}`);
      return out;
    }
  };
  return walk;
}

/** Windows of a kind, as "who@gap" in order. */
export const windowsOf = (seen, kind) => seen.filter(s => s.kind === kind).map(s => `${s.who}@${s.gap}`);
