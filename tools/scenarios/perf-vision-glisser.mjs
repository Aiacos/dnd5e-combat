/**
 * Measure (Tio's report, Discord 2026-12-15): frame drops while dragging a token that has vision. Measures, verifies nothing:
 * `audit`, so it is played only when named (`node tools/scenario.mjs perf-vision-glisser`), never in a full pass.
 *
 * The probe builds two throwaway scenes on the GM client (an ordinary one: ~66 walls, 4 lights, 15 tokens; a heavy one: ~570
 * walls, 40 lights, 40 tokens; every token with vision), then compares the engine's perception layer ON with the same client where
 * it is BYPASSED in page (nothing is edited, everything is put back):
 *  - each detection mode the engine extended (`ui/perception.mjs`, `extend`) gets an own `testVisibility` that calls the core
 *    class's method (the engine's own modes — Devil's Sight, declared senses, blind hearing — answer false);
 *  - every hook listener of the engine's router is taken out of `Hooks.events` (sightRefresh `grantAll`, refreshToken
 *    `refreshMark` / `perceivedAs`, the movement hooks…) and put back at its index.
 * What it does not bypass: the engine's PIXI ticker callbacks and its CSS; other DAS modules on the bench.
 *
 * For each scene: (1) the ms of one full visibility refresh (1 and 4 tokens controlled), (2) an animated two-square move,
 * (3) a synthetic mouse drag (pointer events on the canvas, Token Drag Preview on and off, 1 then 4 tokens): rAF frame interval
 * and ticker CPU per frame, (4) both scenes again after a creature was heard (one hostile turned Invisible next to the observers:
 * the `perceivedAs` path; the hearing filter, once made, stays for the page's life, so this phase comes after the plain one), (5) where the time goes: calls and ms per detection mode, sound collision tests and Surface tests (the
 * walls of `canHear`), the engine's setting reads (`stealthRules`…), the router's own timings (`api.perf`), and micro-benchmarks
 * of `api.vision.canHear` and of a setting read. The bench's Chrome is off-screen: absolute fps are not a player's GPU; read the
 * relative numbers (with / without the engine, ms per refresh, calls per move).
 */
const MACRO = "DAS — vision perf probe";
const pause = ms => new Promise(r => setTimeout(r, ms));

async function probe(op, opts) {
  const KEY = "__dasVisionPerf";
  const state = globalThis[KEY] ??= { progress: [], done: false, result: null, error: null };
  const C = state.C ??= {};   // counters of the current run
  const S = state.S ??= { timing: false, depth: 0, inMark: false, wrapped: [], routes: null, saved: {} };
  if ( op === "poll" ) {
    return { done: state.done, error: state.error, progress: state.progress.slice(-2), result: state.done ? state.result : null };
  }
  if ( op === "cleanup" ) { await cleanup(); delete globalThis[KEY]; return { cleaned: true }; }
  if ( op !== "run" ) return { error: "op?" };
  if ( state.running ) return { already: true };
  resetCounters();
  Object.assign(state, { running: true, done: false, result: null, error: null, progress: [], made: [] });
  run(opts ?? {}).then(r => { state.result = r; state.done = true; }, e => { state.error = String(e?.stack ?? e); state.done = true; })
    .finally(() => { state.running = false; });
  return { started: true };

  /* ---------- helpers ---------- */
  function note(s) { state.progress.push(`${new Date().toISOString().slice(11, 19)} ${s}`); }
  function frames(n) {
    return new Promise(r => { let k = 0; const f = () => ((++k >= n) ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
  }
  function stats(list) {
    const a = [...list].sort((x, y) => x - y);
    if ( !a.length ) return null;
    const q = p => a[Math.min(a.length - 1, Math.floor(p * a.length))];
    const r = v => Math.round(v * 100) / 100;
    return { n: a.length, median: r(q(0.5)), p95: r(q(0.95)), max: r(a.at(-1)), mean: r(a.reduce((s, v) => s + v, 0) / a.length) };
  }
  function resetCounters() {
    Object.assign(C, { calls: {}, ms: {}, markCalls: 0, sound: { n: 0, ms: 0 }, surface: { n: 0, ms: 0 }, settings: {}, markMs: 0 });
  }
  function bump(bag, key, ms) { const b = bag[key] ??= { n: 0, ms: 0 }; b.n++; b.ms += ms; }

  /* Detection modes: own `testVisibility`, engine ("core") or core-class ("bypass") body, counted (and timed when S.timing). */
  function wrapModes(mode) {
    const OWN = ["DetectionModeDevilsSight", "DetectionModeDeclaredSense", "DetectionModeHearing"];
    unwrapModes();
    for ( const [id, m] of Object.entries(CONFIG.Canvas.detectionModes) ) {
      if ( !m ) continue;
      const ext = Object.getPrototypeOf(m);
      const extended = ext.constructor.name.endsWith("dnd5ecombat");
      const baseProto = extended ? Object.getPrototypeOf(ext) : ext;
      const baseFn = OWN.includes(baseProto.constructor.name) ? () => false : baseProto.testVisibility;
      const impl = (mode === "core") ? ext.testVisibility : baseFn;
      m.testVisibility = function(...a) {
        C.calls[id] = (C.calls[id] ?? 0) + 1;
        if ( S.inMark ) C.markCalls++;
        if ( !S.timing || S.depth ) { S.depth++; try { return impl.apply(this, a); } finally { S.depth--; } }
        const t = performance.now();
        S.depth++;
        try { return impl.apply(this, a); }
        finally { S.depth--; C.ms[id] = (C.ms[id] ?? 0) + performance.now() - t; }
      };
      S.wrapped.push(m);
    }
  }
  function unwrapModes() { for ( const m of S.wrapped.splice(0) ) delete m.testVisibility; }

  /* The engine's router listeners: `(...args) => dispatch(hook, args)` (runtime/router.mjs). */
  function isRouter(fn) { return (typeof fn === "function") && /dispatch\(hook, args\)/.test(String(fn.__dasOrig ?? fn)); }
  function bypassRouter() {
    if ( S.routes ) return;
    S.routes = [];
    for ( const [hook, list] of Object.entries(Hooks.events) ) {
      list.forEach((entry, index) => { if ( isRouter(entry.fn) ) S.routes.push({ hook, entry, index }); });
    }
    for ( const { hook, entry } of S.routes ) Hooks.events[hook].splice(Hooks.events[hook].indexOf(entry), 1);
  }
  function restoreRouter() {
    if ( !S.routes ) return;
    for ( const { hook, entry, index } of [...S.routes].sort((a, b) => a.index - b.index) ) {
      const list = Hooks.events[hook];
      if ( !list.includes(entry) ) list.splice(Math.min(index, list.length), 0, entry);
    }
    S.routes = null;
  }
  /* refreshToken: the time and the mode calls spent inside the engine's listener (`refreshMark` → `perceivedAs`). */
  function wrapMarkListener() {
    const entry = Hooks.events.refreshToken?.find(e => isRouter(e.fn));
    if ( !entry || entry.__dasOrig ) return;
    entry.__dasOrig = entry.fn;
    entry.fn = function(...a) {
      const t = performance.now();
      S.inMark = true;
      try { return entry.__dasOrig.apply(this, a); } finally { S.inMark = false; C.markMs += performance.now() - t; }
    };
    entry.fn.__dasOrig = entry.__dasOrig;   // still recognised as the router's by `isRouter`
    S.markEntry = entry;
  }
  function unwrapMarkListener() {
    const entry = S.markEntry;
    if ( entry?.__dasOrig ) { entry.fn = entry.__dasOrig; delete entry.__dasOrig; }
    S.markEntry = null;
  }
  /* The walls of `canHear` (adapter/vision/hearing.mjs `soundBlocked`) and the engine's setting reads. */
  function wrapProbes() {
    const B = CONFIG.Canvas.polygonBackends.sound;
    S.saved.sound = { B, own: Object.hasOwn(B, "testCollision"), fn: B.testCollision };
    B.testCollision = function(...a) {
      if ( a[2]?.type !== "sound" ) return S.saved.sound.fn.apply(this, a);
      const t = performance.now();
      try { return S.saved.sound.fn.apply(this, a); } finally { C.sound.n++; C.sound.ms += performance.now() - t; }
    };
    const scene = canvas.scene;
    const surf = scene.testSurfaceCollision;
    S.saved.surface = { scene, own: Object.hasOwn(scene, "testSurfaceCollision") };
    scene.testSurfaceCollision = function(...a) {
      if ( a[2]?.type !== "sound" ) return surf.apply(this, a);
      const t = performance.now();
      try { return surf.apply(this, a); } finally { C.surface.n++; C.surface.ms += performance.now() - t; }
    };
    const settings = game.settings;
    const get = settings.get;
    S.saved.settings = { settings, own: Object.hasOwn(settings, "get") };
    settings.get = function(ns, key, ...rest) {
      if ( ns !== "dnd5e-combat" ) return get.call(this, ns, key, ...rest);
      const t = performance.now();
      try { return get.call(this, ns, key, ...rest); } finally { bump(C.settings, key, performance.now() - t); }
    };
  }
  function unwrapProbes() {
    const { sound, surface, settings } = S.saved;
    if ( sound ) { if ( sound.own ) sound.B.testCollision = sound.fn; else delete sound.B.testCollision; }
    if ( surface && !surface.own ) delete surface.scene.testSurfaceCollision;
    if ( settings && !settings.own ) delete settings.settings.get;
    S.saved = {};
  }
  async function cleanup() {
    unwrapModes(); unwrapMarkListener(); restoreRouter(); unwrapProbes();
    const made = state.made ?? [];
    if ( state.dragPreview !== undefined ) await game.settings.set("core", "tokenDragPreview", state.dragPreview);
    if ( state.previous && (canvas.scene?.id !== state.previous) ) await game.scenes.get(state.previous)?.view();
    for ( const uuid of made.reverse() ) { const d = await fromUuid(uuid); if ( d ) await d.delete(); }
    state.made = [];
  }

  /* ---------- scene ---------- */
  async function buildScene(spec, actor) {
    const g = 100, { cols, rows, room, seg, lights: nLights, tokens: nTokens, label } = spec;
    const walls = [];
    const perRoom = room / seg;
    for ( let x = room; x < cols; x += room ) {
      for ( let y = 0; y < rows; y += seg ) if ( Math.floor(y / seg) % perRoom !== Math.floor(perRoom / 2) ) walls.push({ c: [x * g, y * g, x * g, Math.min(y + seg, rows) * g] });
    }
    for ( let y = room; y < rows; y += room ) {
      for ( let x = 0; x < cols; x += seg ) if ( Math.floor(x / seg) % perRoom !== Math.floor(perRoom / 2) ) walls.push({ c: [x * g, y * g, Math.min(x + seg, cols) * g, y * g] });
    }
    const W = cols * g, H = rows * g;
    walls.push({ c: [0, 0, W, 0] }, { c: [W, 0, W, H] }, { c: [W, H, 0, H] }, { c: [0, H, 0, 0] });
    const roomsX = cols / room, roomsY = rows / room;
    const rooms = [];
    for ( let ry = 0; ry < roomsY; ry++ ) for ( let rx = 0; rx < roomsX; rx++ ) rooms.push([rx * room, ry * room]);
    const lights = Array.from({ length: nLights }, (_, i) => {
      const [x, y] = rooms[Math.floor(i * rooms.length / nLights)];
      return { x: (x + room / 2) * g, y: (y + room / 2) * g, config: { dim: 20, bright: 10, color: "#ffaa55", alpha: 0.3 } };
    });
    const token = (name, cx, cy, disposition) => ({ name, actorId: actor.id, actorLink: false, x: cx * g, y: cy * g, width: 1, height: 1,
      disposition, texture: { src: actor.img }, sight: { enabled: true, range: 60, visionMode: "darkvision" } });
    const tokens = [];
    for ( const [i, [cx, cy]] of [[1, 1], [2, 1], [1, 2], [2, 2]].entries() ) tokens.push(token(`PC ${i + 1}`, cx, cy, 1));
    tokens.push(token("Listener target", 3, 3, -1));   // same room as the PCs: turned Invisible for the "heard" step
    for ( let k = 0; tokens.length < nTokens; k++ ) {
      const [x, y] = rooms[1 + (k % (rooms.length - 1))];
      const slot = Math.floor(k / (rooms.length - 1));
      tokens.push(token(`Creature ${k + 1}`, x + 1 + (slot % 3), y + 1 + Math.floor(slot / 3), (k % 3) ? -1 : 0));
    }
    const scene = await Scene.create({ name: `DAS vision perf — ${label}`, width: W, height: H, padding: 0,
      grid: { type: 1, size: g, distance: 5, units: "ft" }, tokenVision: true, fog: { exploration: false },
      environment: { darknessLevel: 0.7, globalLight: { enabled: false } }, walls, lights, tokens });
    state.made.push(scene.uuid);
    await scene.view();
    for ( let i = 0; (i < 200) && !(canvas.ready && (canvas.scene?.id === scene.id)); i++ ) await frames(3);
    await frames(30);
    return { scene, walls: scene.walls.size, lights: scene.lights.size, tokens: scene.tokens.size };
  }

  /* ---------- measures ---------- */
  function control(n) {
    canvas.tokens.releaseAll();
    const pcs = canvas.tokens.placeables.filter(t => /^PC /.test(t.name)).sort((a, b) => a.name.localeCompare(b.name)).slice(0, n);
    for ( const t of pcs ) t.control({ releaseOthers: false });
    return pcs;
  }
  function fullRefresh() {
    const t0 = performance.now();
    canvas.perception.update({ refreshVision: true });
    canvas.perception.applyRenderFlags();
    for ( const t of canvas.tokens.placeables ) t.applyRenderFlags();
    return performance.now() - t0;
  }
  function snapshot() {
    const r = v => Math.round(v * 100) / 100;
    const modes = Object.fromEntries(Object.keys(C.calls).map(id => [id, { calls: C.calls[id], ms: r(C.ms[id] ?? 0) }]));
    const settings = Object.fromEntries(Object.entries(C.settings).map(([k, v]) => [k, { n: v.n, ms: r(v.ms) }]));
    return { modes, markCalls: C.markCalls, markMs: r(C.markMs), sound: { n: C.sound.n, ms: r(C.sound.ms) },
      surface: { n: C.surface.n, ms: r(C.surface.ms) }, settings };
  }
  async function refreshBench(mode, n, reps) {
    control(n);
    await frames(10);
    for ( let i = 0; i < 3; i++ ) fullRefresh();   // warm
    S.timing = false; resetCounters();
    const plain = [];
    for ( let i = 0; i < reps; i++ ) plain.push(fullRefresh());
    const callsPer = Object.fromEntries(Object.entries(C.calls).map(([k, v]) => [k, Math.round(v / reps)]));
    S.timing = true; resetCounters();
    const api = game.modules.get("dnd5e-combat")?.api;
    api?.perf?.reset?.();
    for ( let i = 0; i < reps; i++ ) fullRefresh();
    S.timing = false;
    const shares = snapshot();
    const perf = (mode === "core") ? (api?.perf?.report?.() ?? []).slice(0, 8).map(e => ({ hook: e.hook, label: e.label, calls: e.calls, ms: Math.round(e.totalMs * 100) / 100 })) : [];
    return { ms: stats(plain), reps, callsPerRefresh: callsPer, timedShares: shares, perf };
  }
  /* Ticker CPU per frame: a listener first and one last on the canvas ticker. */
  function tickerProbe() {
    const ticker = canvas.app.ticker, P = PIXI.UPDATE_PRIORITY;
    const out = { cpu: [], t0: 0 };
    const first = () => { out.t0 = performance.now(); };
    const last = () => { if ( out.t0 ) out.cpu.push(performance.now() - out.t0); out.t0 = 0; };
    ticker.add(first, null, P.INTERACTION + 100);
    ticker.add(last, null, P.UTILITY - 100);
    out.stop = () => { ticker.remove(first); ticker.remove(last); };
    return out;
  }
  async function animatedMove(n) {
    const [tok] = control(n);
    await frames(10);
    const doc = tok.document, g = canvas.grid.size, x0 = doc.x, y0 = doc.y;
    resetCounters();
    const tick = tickerProbe();
    const t0 = performance.now();
    await doc.move({ x: x0 + 2 * g, y: y0 }, { showRuler: false });
    await tok.movementAnimationPromise;
    const ms = performance.now() - t0;
    tick.stop();
    const calls = Object.values(C.calls).reduce((s, v) => s + v, 0);
    await doc.update({ x: x0, y: y0 }, { animate: false });
    await frames(10);
    return { ms: Math.round(ms), frames: tick.cpu.length, cpuPerFrame: stats(tick.cpu), modeCalls: calls,
      modeCallsPerFrame: Math.round(calls / Math.max(1, tick.cpu.length)), markCalls: C.markCalls };
  }
  function toClient(pt) {
    const p = canvas.stage.worldTransform.apply(pt);
    const view = canvas.app.view, rect = view.getBoundingClientRect(), screen = canvas.app.renderer.screen;
    return { x: rect.left + (p.x * rect.width / screen.width), y: rect.top + (p.y * rect.height / screen.height) };
  }
  function pointer(type, at, buttons, button=0) {
    canvas.app.view.dispatchEvent(new PointerEvent(type, { clientX: at.x, clientY: at.y, screenX: at.x, screenY: at.y, button, buttons,
      pointerId: 1, pointerType: "mouse", isPrimary: true, bubbles: true, cancelable: true, view: window }));
  }
  async function drag(mode, n, preview, nFrames) {
    await game.settings.set("core", "tokenDragPreview", preview);
    const pcs = control(n);
    const lead = pcs[0], g = canvas.grid.size;
    const saved = pcs.map(t => ({ _id: t.id, x: t.document.x, y: t.document.y }));
    canvas.pan({ x: lead.center.x + g, y: lead.center.y, scale: 0.6 });
    await frames(10);
    const start = toClient(lead.center), step = toClient({ x: lead.center.x + g, y: lead.center.y }).x - start.x;
    pointer("pointerdown", start, 1);
    await frames(2);
    for ( let i = 1; i <= 4; i++ ) { pointer("pointermove", { x: start.x + i * 3, y: start.y }, 1); await frames(1); }
    // Bypass only while the pointer moves: the drop runs with the engine (no engine-less document update).
    if ( mode === "bypass" ) { wrapModes("bypass"); bypassRouter(); }
    resetCounters();
    const api = game.modules.get("dnd5e-combat")?.api;
    api?.perf?.reset?.();
    const tick = tickerProbe();
    const deltas = [], dispatch = [];
    await new Promise(resolve => {
      let i = 0, prev = 0;
      const frame = now => {
        if ( prev ) deltas.push(now - prev);
        prev = now;
        if ( ++i > nFrames ) return resolve();
        const phase = i / nFrames;   // two squares out, then back to the start
        const off = 2 * step * (phase < 0.5 ? phase * 2 : (1 - phase) * 2);
        const t = performance.now();
        pointer("pointermove", { x: start.x + off + 12, y: start.y }, 1);
        dispatch.push(performance.now() - t);
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
    tick.stop();
    const started = canvas.tokens.preview?.children?.length ?? 0;   // drag previews alive at the end of the gesture
    const calls = Object.values(C.calls).reduce((s, v) => s + v, 0);
    const perf = (mode === "core") ? (api?.perf?.report?.() ?? []).slice(0, 6).map(e => ({ hook: e.hook, label: e.label, calls: e.calls, ms: Math.round(e.totalMs) })) : [];
    if ( mode === "bypass" ) { restoreRouter(); wrapModes("core"); }
    pointer("pointermove", start, 1);
    await frames(2);
    pointer("pointerdown", start, 3, 2);   // right click: cancel the drag
    pointer("pointerup", start, 1, 2);
    await frames(4);
    pointer("pointerup", start, 0);
    await frames(10);
    const moved = saved.filter(s => { const d = canvas.scene.tokens.get(s._id); return (d.x !== s.x) || (d.y !== s.y); });
    if ( moved.length ) await canvas.scene.updateEmbeddedDocuments("Token", moved, { animate: false });
    canvas.tokens.releaseAll();
    await frames(10);
    const fps = deltas.map(d => 1000 / d);
    return { started, frames: deltas.length, frameMs: stats(deltas), fpsMedian: Math.round(1000 / (stats(deltas)?.median ?? 1)),
      fpsWorst: Math.round(Math.min(...fps)), fpsP5: Math.round(1000 / (stats(deltas)?.p95 ?? 1)), tickerCpu: stats(tick.cpu),
      dispatchMs: stats(dispatch), modeCalls: calls, modeCallsPerFrame: Math.round(calls / Math.max(1, deltas.length)),
      markCalls: C.markCalls, moved: moved.length, perf };
  }
  function micro() {
    const api = game.modules.get("dnd5e-combat")?.api;
    const pcs = canvas.tokens.placeables.filter(t => /^PC /.test(t.name)).map(t => t.document);
    const all = canvas.scene.tokens.contents;
    const out = {};
    if ( api?.vision?.canHear ) {
      resetCounters();
      const t0 = performance.now();
      let n = 0;
      for ( let rep = 0; rep < 20; rep++ ) for ( const o of pcs ) for ( const t of all ) { api.vision.canHear(o, t); n++; }
      const ms = performance.now() - t0;
      out.canHear = { calls: n, usPerCall: Math.round(ms * 1000 / n), soundTestsPerCall: Math.round(100 * C.sound.n / n) / 100,
        surfaceTestsPerCall: Math.round(100 * C.surface.n / n) / 100, settingReadsPerCall: Math.round(100 * Object.values(C.settings).reduce((s, v) => s + v.n, 0) / n) / 100 };
    }
    const t1 = performance.now();
    for ( let i = 0; i < 20000; i++ ) game.settings.get("dnd5e-combat", "stealthRules");
    out.settingReadUs = Math.round((performance.now() - t1) * 1000 / 20000 * 100) / 100;
    return out;
  }

  /**
   * Phase "plain" (nothing heard yet on this client), then phase "heard": the engine's hearing filter is a module-level object
   * created the first time a creature is heard, and `perceivedAs` pays for `token.isVisible` from then on, on every scene, until the
   * page reloads. Both scenes are measured plain first, then both heard (each scene rebuilt).
   */
  async function measureScene(spec, actor, phase) {
    note(`building ${spec.label} (${phase})`);
    const built = await buildScene(spec, actor);
    wrapProbes(); wrapMarkListener();
    const res = { scene: { walls: built.walls, lights: built.lights, tokens: built.tokens } };
    try { return (phase === "plain") ? await plainPhase(spec, res) : await heardPhase(spec, res); }
    finally { unwrapModes(); unwrapMarkListener(); restoreRouter(); unwrapProbes(); }
  }
  function runBoth(spec) {
    return async (fn, label) => {
      const out = {};
      for ( const mode of ["core", "bypass"] ) {
        note(`${spec.label}: ${label} ${mode}`);
        if ( mode === "bypass" ) { wrapModes("bypass"); bypassRouter(); } else wrapModes("core");
        try { out[mode] = await fn(mode); }
        finally { restoreRouter(); wrapModes("core"); }
      }
      return out;
    };
  }
  async function plainPhase(spec, res) {
    const both = runBoth(spec), reps = spec.reps;
    res.markCallsBefore = await probeMarkCalls();
    res.refresh1 = await both(m => refreshBench(m, 1, reps), "refresh, 1 controlled");
    res.refresh4 = await both(m => refreshBench(m, 4, reps), "refresh, 4 controlled");
    res.move = await both(() => animatedMove(1), "animated move");
    res.drag = {};
    for ( const preview of [true, false] ) for ( const n of [1, 4] ) for ( const mode of ["core", "bypass"] ) {
      note(`${spec.label}: drag ${mode} preview=${preview} n=${n}`);
      res.drag[`${mode}/${preview ? "preview" : "noPreview"}/${n}`] = await drag(mode, n, preview, spec.frames);
    }
    res.micro = micro();
    return res;
  }
  /** Mode tests made inside the engine's refreshToken listener during one refresh: 0 while nothing was heard on this client. */
  async function probeMarkCalls() {
    wrapModes("core"); control(4); await frames(5);
    resetCounters(); fullRefresh();
    canvas.tokens.releaseAll();
    return C.markCalls;
  }
  async function heardPhase(spec, res) {
    const both = runBoth(spec), reps = spec.reps;
    // Heard: one hostile next to the PCs turned Invisible — the light-perception path asks `canHear`, the hearing filter exists.
    const target = canvas.tokens.placeables.find(t => t.name === "Listener target");
    await target.actor.toggleStatusEffect("invisible", { active: true });
    control(1); await frames(20); fullRefresh(); await frames(5);
    res.heardCheck = { targetVisible: target.isVisible, filter: !!target.detectionFilter };
    res.heardRefresh1 = await both(m => refreshBench(m, 1, reps), "heard refresh, 1 controlled");
    res.heardRefresh4 = await both(m => refreshBench(m, 4, reps), "heard refresh, 4 controlled");
    res.heardMove = await both(() => animatedMove(1), "heard animated move");
    res.heardDrag = {};
    for ( const n of [1, 4] ) for ( const mode of ["core", "bypass"] ) {
      note(`${spec.label}: heard drag ${mode} n=${n}`);
      res.heardDrag[`${mode}/preview/${n}`] = await drag(mode, n, true, spec.frames);
    }
    await target.actor.toggleStatusEffect("invisible", { active: false });
    return res;
  }

  async function run(o) {
    state.previous = canvas.scene?.id ?? null;
    state.dragPreview = game.settings.get("core", "tokenDragPreview");
    const actor = await Actor.create({ name: "DAS vision perf creature", type: "npc", img: "icons/svg/mystery-man.svg" });
    state.made.push(actor.uuid);
    const out = { foundry: game.release?.version, dnd5e: game.system.version, core: game.modules.get("dnd5e-combat")?.version,
      dasModules: game.modules.filter(m => m.active && /^(darsh|dnd5e-|das-)/.test(m.id)).map(m => `${m.id} ${m.version}`),
      activeModules: game.modules.filter(m => m.active).length, view: { w: canvas.app.view.width, h: canvas.app.view.height } };
    try {
      for ( const phase of ["plain", "heard"] ) {
        for ( const spec of o.specs ?? [] ) out[`${spec.label}/${phase}`] = await measureScene(spec, actor, phase);
      }
    }
    finally { await cleanup(); }
    return out;
  }
}

const SPECS = [
  { label: "ordinary", cols: 30, rows: 24, room: 6, seg: 2, lights: 4, tokens: 15, reps: 20, frames: 90 },
  { label: "heavy", cols: 50, rows: 40, room: 5, seg: 1, lights: 40, tokens: 40, reps: 10, frames: 90 }
];

export default {
  name: "perf-vision-glisser — dragging tokens with vision: the engine's perception cost, on and bypassed (Tio's report)",
  audit: true,

  async run(ctx) {
    const command = `return await (${probe.toString()})(typeof op !== "undefined" ? op : null, typeof opts !== "undefined" ? opts : {});`;
    const made = await ctx.call("create-macro", { macroData: { name: MACRO, type: "script", command } });
    const macroId = made?.data?.id ?? made?.data?._id ?? made?.id ?? made?._id ?? made?.macro?.id;
    if ( !macroId ) throw new Error(`macro not created: ${JSON.stringify(made).slice(0, 300)}`);
    const call = async (args, waitMs=8000) => { const r = await ctx.call("run-macro", { macroId, args, waitMs }); return (r?.data ?? r)?.result; };
    ctx.restore(() => ctx.call("trash-document", { documentType: "Macro", documentId: macroId }).catch(() => {}));
    ctx.restore(() => call({ op: "cleanup" }, 30000).catch(() => {}));

    const begun = await call({ op: "run", opts: { specs: SPECS } });
    ctx.log(`started: ${JSON.stringify(begun)}`);
    let last = null;
    for ( let i = 0; i < 180; i++ ) {
      await pause(5000);
      last = await call({ op: "poll" }).catch(err => ({ pollError: String(err) }));
      if ( last?.done ) break;
      if ( (i % 6) === 0 ) ctx.log(`progress: ${JSON.stringify(last?.progress ?? last)}`);
    }
    if ( last?.error ) ctx.log(`probe error: ${last.error}`);
    const result = last?.result ?? null;
    ctx.log(`PERF-VISION-RESULT ${JSON.stringify(result)}`);
    ctx.expect(!!result && !last?.error, "the probe measured both scenes (numbers in the PERF-VISION-RESULT line)");
  }
};
