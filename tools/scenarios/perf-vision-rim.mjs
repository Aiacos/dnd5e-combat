/**
 * Measure (Core#493): the cost of sight around a darkness, on a player's client. Verifies nothing: `audit`, played only when named.
 * The temporary scene of `sight-from-corners` with 20 creatures around a Hunger of Hadar: ten with their centre inside the darkness and a
 * corner of their space outside, ten in the light. The player looks through one token: « Lit », in the light, then « Rim0 », on the rim.
 *  1. The time of one full vision refresh: the core's visibility refresh and every token's (the way of `perf-vision-glisser`), 200 times.
 *  2. The viewer dragged along the rim by pointer events, 240 frames: frame interval, and the canvas ticker's CPU time per frame. The core
 *     recomputes vision during a drag only with its world setting « Token Drag Preview » (off by default): measured off, then on.
 *  3. The viewer walking along the rim, 3 s each way (the core's animation, on this client only: no document is written): there the core
 *     recomputes vision at every frame by default (« Animated Token Vision »).
 * `loop` times a fixed piece of JavaScript: it tells how busy the machine was, to compare two runs. The bench's Chrome is off-screen: the
 * fps is not a player's.
 */
import { HADAR, SETUP, CLEANUP } from "./sight-from-corners.mjs";

const RIM = [[3, 0], [3, 1], [2, 2], [1, 3], [0, 3], [-1, 3], [-2, 3], [-3, 2], [3, -2], [2, -3]];
const LIGHT = [[16, 1], [7, 0], [8, 3], [6, -5], [0, -7], [-7, 2], [2, 7], [10, -3], [12, 6]];
const at = ([i, j]) => [2000 + (i * 100), 2000 + (j * 100)];
const SQUARES = { Caster: [1200, 3200], ...Object.fromEntries(RIM.map((s, i) => [`Rim${i}`, at(s)])),
  Lit: at(LIGHT[0]), ...Object.fromEntries(LIGHT.slice(1).map((s, i) => [`Out${i}`, at(s)])) };

const TOOLS = `
  const frames = n => new Promise(r => { let k = 0; const f = () => ((++k >= n) ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
  const stats = list => { const a = [...list].sort((x, y) => x - y), q = p => Math.round(a[Math.min(a.length - 1, Math.floor(p * a.length))] * 100) / 100;
    return { n: a.length, median: q(0.5), p95: q(0.95), max: q(1) }; };
  const loop = () => { const t0 = performance.now(); let s = 0; for ( let i = 0; i < 3e6; i++ ) s += Math.hypot(i, s % 7); return performance.now() - t0; };
  for ( let i = 0; (i < 60) && !(canvas.ready && canvas.tokens.get(args.viewer)); i++ ) await new Promise(r => setTimeout(r, 150));
  const viewer = canvas.tokens.get(args.viewer);
  viewer.control({ releaseOthers: true });
  await frames(20);`;

const REFRESH = `${TOOLS}
  const refresh = () => { const t0 = performance.now();
    canvas.perception.update({ refreshVision: true });
    canvas.perception.applyRenderFlags();
    for ( const t of canvas.tokens.placeables ) t.applyRenderFlags();
    return performance.now() - t0; };
  for ( let i = 0; i < 20; i++ ) refresh();
  const ms = [], loops = [];
  for ( let i = 0; i < 200; i++ ) { ms.push(refresh()); if ( !(i % 20) ) { loops.push(loop()); await frames(1); } }
  return { tokens: canvas.tokens.placeables.length, visible: canvas.tokens.placeables.filter(t => t.isVisible && !t.detectionFilter).length,
    refreshMs: stats(ms), loopMs: stats(loops) };`;

const DRAG = `${TOOLS}
  const toClient = pt => { const p = canvas.stage.worldTransform.apply(pt), view = canvas.app.view, rect = view.getBoundingClientRect(), screen = canvas.app.renderer.screen;
    return { x: rect.left + (p.x * rect.width / screen.width), y: rect.top + (p.y * rect.height / screen.height) }; };
  const pointer = (type, p, buttons, button=0) => canvas.app.view.dispatchEvent(new PointerEvent(type, { clientX: p.x, clientY: p.y, screenX: p.x, screenY: p.y,
    button, buttons, pointerId: 1, pointerType: "mouse", isPrimary: true, bubbles: true, cancelable: true, view: window }));
  canvas.pan({ x: 2300, y: 2000, scale: 0.4 });
  await frames(10);
  const from = { ...viewer.center }, start = toClient(from);
  pointer("pointermove", start, 0);
  await frames(3);
  pointer("pointerdown", start, 1);
  await frames(2);
  for ( let i = 1; i <= 4; i++ ) { pointer("pointermove", { x: start.x + (i * 3), y: start.y }, 1); await frames(1); }
  const ticker = canvas.app.ticker, P = PIXI.UPDATE_PRIORITY, cpu = [], deltas = [];
  let t0 = 0;
  const first = () => { t0 = performance.now(); }, last = () => { cpu.push(performance.now() - t0); };
  ticker.add(first, null, P.INTERACTION + 100);
  ticker.add(last, null, P.UTILITY - 100);
  const N = 240;
  let previews = 0;
  await new Promise(resolve => { let i = 0, prev = 0;
    const frame = now => {
      if ( prev ) deltas.push(now - prev);
      prev = now;
      if ( ++i > N ) return resolve();
      // Along the rim, a quarter of the circle down and back, at 380 px from the centre of the darkness.
      const a = Math.PI / 2 * (i < N / 2 ? i / (N / 2) : 2 - (i / (N / 2)));
      pointer("pointermove", toClient({ x: 2000 + (380 * Math.cos(a)), y: 2000 + (380 * Math.sin(a)) }), 1);
      previews = Math.max(previews, canvas.tokens.preview?.children?.length ?? 0);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame); });
  ticker.remove(first); ticker.remove(last);
  const back = toClient(from);
  pointer("pointermove", back, 1); await frames(2);
  pointer("pointerdown", back, 3, 2); pointer("pointerup", back, 1, 2); await frames(4);
  pointer("pointerup", back, 0); await frames(10);
  const f = stats(deltas);
  return { previews, frameMs: f, fpsMedian: Math.round(1000 / f.median), tickerCpuMs: stats(cpu), loopMs: stats([loop(), loop(), loop()]) };`;

const WALK = `${TOOLS}
  const { x, y } = viewer.document;
  const ticker = canvas.app.ticker, P = PIXI.UPDATE_PRIORITY, cpu = [], deltas = [];
  let t0 = 0, visions = 0;
  const first = () => { t0 = performance.now(); }, last = () => { cpu.push(performance.now() - t0); };
  const hook = Hooks.on("sightRefresh", () => { visions++; });
  canvas.pan({ x: 2300, y: 2000, scale: 0.4 });
  await frames(10);
  ticker.add(first, null, P.INTERACTION + 100);
  ticker.add(last, null, P.UTILITY - 100);
  let prev = 0, on = true;
  const frame = now => { if ( prev ) deltas.push(now - prev); prev = now; if ( on ) requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
  await viewer.animate({ x, y: y + 300 }, { duration: 3000 });
  await viewer.animate({ x, y }, { duration: 3000 });
  on = false;
  ticker.remove(first); ticker.remove(last);
  Hooks.off("sightRefresh", hook);
  const f = stats(deltas);
  return { visions, frameMs: f, fpsMedian: Math.round(1000 / f.median), over17: deltas.filter(d => d > 17.5).length, tickerCpuMs: stats(cpu),
    animated: game.settings.get("core", "visionAnimation"), loopMs: stats([loop(), loop(), loop()]) };`;

export default {
  name: "perf-vision-rim — a crowd on the rim of a darkness: one vision refresh, and a drag along the rim (player)",
  audit: true,
  players: true,

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
    const setup = await gm(SETUP, { squares: SQUARES, owned: ["Rim0", "Lit"] });
    if ( !ctx.expect(setup?.tokens?.Lit, `temporary scene and its creatures ready (${setup?.error ?? "ok"})`) ) return;
    ctx.restore(() => gm(CLEANUP, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));
    const t = setup.tokens;
    // A player cannot drag a token while the game is paused, as a world is when it opens.
    if ( await gm("const was = game.paused; if ( was ) await game.togglePause(false, { broadcast: true }); return was;") ) {
      ctx.restore(() => gm("await game.togglePause(true, { broadcast: true }); return true;"));
    }
    const measure = async when => {
      for ( const name of ["Lit", "Rim0"] ) ctx.log(`PERF-RIM ${when}, refresh through ${name}: ${JSON.stringify(await ctx.asPlayer(REFRESH, { viewer: t[name].id }))}`);
    };
    await measure("no darkness");
    const itemId = await ctx.ensureItem(t.Caster, HADAR, { system: { method: "atwill" } });
    const cast = await ctx.use({ tokenId: t.Caster.id, itemId, activityType: "utility", area: { shape: "circle", x: 2000, y: 2000, radius: 400 } });
    if ( !ctx.expect(cast.used && !!cast.regionId, "Hunger of Hadar placed") ) return;
    await new Promise(r => setTimeout(r, 2000));
    await measure("darkness");
    for ( const name of ["Lit", "Rim0"] ) {
      const r = await ctx.asPlayer(WALK, { viewer: t[name].id });
      ctx.log(`PERF-RIM darkness, walk of ${name}: ${JSON.stringify(r)}`);
      ctx.expect(r.visions > 20, `${name} walked, vision recomputed on the way (${r.visions} times)`);
    }
    const drag = async when => {
      for ( const name of ["Rim0", "Lit"] ) {
        const r = await ctx.asPlayer(DRAG, { viewer: t[name].id });
        ctx.log(`PERF-RIM darkness, drag of ${name}, ${when}: ${JSON.stringify(r)}`);
        ctx.expect(r.previews > 0, `${name} was really dragged`);
      }
    };
    const preview = await gm("return game.settings.get('core', 'tokenDragPreview');");
    const setPreview = value => gm("await game.settings.set('core', 'tokenDragPreview', args.value); return true;", { value });
    ctx.restore(() => setPreview(preview));
    await setPreview(false);
    await drag("preview off");
    await setPreview(true);
    await drag("preview on");
  }
};
