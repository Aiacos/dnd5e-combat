/**
 * Heights while aiming (issue #380): while an area of an activity is aimed and the "Show area heights" key is held, the area being
 * aimed shows the heights of its squares as a placed area does (numbers by square, a dash where it takes nothing, the marks under the
 * creatures it does not take), drawn from the area the aim frames compute, following the preview, gone when the key is released or the
 * aim ends. Played in the "Arène des sorts", out of combat, the climbing system off, with a real H key event and synthetic pointer
 * events on the canvas stage:
 *  1. Fireball (dnd5e's placement, aimed at a point) over the Cible and the Cible voisine, H held: one aimed area drawn, a square by
 *     its centre spans the ball's 40 ft (aimed at a token: centred at its middle); moved far away over bare ground, the drawing
 *     follows and a square by its centre reads +20 / −20; H released, nothing drawn; H held again then Escape: no aimed area.
 *     The aim label under the mouse is hidden while H is held and back when it is released (it would cover the squares' numbers).
 *  2. Lightning Bolt (the engine's aim, from the caster, by direction) toward the Cible flying 20 ft up, H held: the squares' tops rise
 *     along the Line, and the Cible voisine on the ground under the drawing gets a mark (it is not taken).
 * Reading the heights writes nothing: no region exists while aiming. With the environment variable DAS_CAPTURES (a folder), a PNG of
 * the canvas is taken during each aim, H held. Positions, hit points, regions and lent spells are put back.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { ARENE_SORTS } from "../lib/stages.mjs";

const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const HEIGHTS = `const hm = await import(foundry.utils.getRoute("modules/dnd5e-combat/scripts/ui/area-heights.mjs"));
const frames = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));`;

/**
 * What the heights display holds with the pointer at `args` (a scene point; none: where it is): the aimed area's entry (id null), the
 * marks for it, the key and the drawing, the regions. The synthetic move, the aim frames' recomputation and the reading are made in one
 * call, as zone-cadres-visee does: between two calls the core may replay the real pointer's last position and move the preview back.
 */
const READ = `${HEIGHTS}
const fr = await import(foundry.utils.getRoute("modules/dnd5e-combat/scripts/ui/area-aim-frames.mjs"));
const ai = await import(foundry.utils.getRoute("modules/dnd5e-combat/scripts/ui/area-aim-indicator.mjs"));
if ( args?.x !== undefined && canvas.regions._placementContext ) {
  const ev = new PIXI.FederatedPointerEvent(canvas.app.renderer.events);
  const g = canvas.stage.worldTransform.apply(new PIXI.Point(args.x, args.y));
  ev.global.set(g.x, g.y);
  ev.client.set(window.innerWidth / 2, window.innerHeight / 2);
  ev.target = canvas.stage;
  ev.currentTarget = canvas.stage;
  ev.nativeEvent = new PointerEvent("pointermove");
  ev.type = "pointermove";
  canvas.mousePosition.set(args.x, args.y);
  canvas.stage.emit("pointermove", ev);
}
fr.aimFramesNow();
const aimed = hm.areaHeightLabels().find(l => l.id === null) ?? null;
const name = id => canvas.scene.tokens.get(id)?.name;
const marks = hm.areaTokenMarks().filter(m => m.regionId === null).map(m => ({ token: name(m.tokenId), reason: m.reason }));
await frames();
return { aimed: aimed && { x: aimed.x, y: aimed.y, cells: aimed.cells }, marks, label: ai.aimLabelVisible(), ...hm.areaHeightsDrawn(), regions: canvas.scene.regions.size };`;

/** The real H key, down or up, as Foundry's keyboard manager receives it. */
const KEY = `window.dispatchEvent(new KeyboardEvent(args.type, { code: "KeyH", key: "h", bubbles: true }));
await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
return true;`;

/** A PNG of the canvas view centred on a scene point, the pointer kept on the aimed point (as zone-cadres-visee does). */
const CAPTURE = `canvas.pan({ x: args.x, y: args.y, scale: 1 }); await new Promise(r => setTimeout(r, 600));
const dom = canvas.app.renderer.events.domElement;
const last = canvas.app.renderer.events.rootPointerEvent;
const move = at => dom.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, pointerType: "mouse", isPrimary: true, bubbles: true, ...at, pageX: at.clientX, pageY: at.clientY }));
const was = { clientX: last.clientX, clientY: last.clientY };
const g = canvas.stage.worldTransform.apply(new PIXI.Point(args.x, args.y));
const rect = dom.getBoundingClientRect();
const res = canvas.app.renderer.resolution;
move({ clientX: rect.left + (g.x / res), clientY: rect.top + (g.y / res) });
for ( let n = 0; n < 6; n++ ) await new Promise(r => requestAnimationFrame(r));
canvas.app.renderer.render(canvas.app.stage);
const png = canvas.app.renderer.view.toDataURL("image/png");
move(was);
return { png, view: { x: canvas.stage.pivot.x, y: canvas.stage.pivot.y, scale: canvas.stage.scale.x }, scene: canvas.dimensions.sceneRect };`;

export default {
  name: "zone-hauteurs-visee — H held while aiming shows the aimed area's heights by square (#380)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const captures = process.env.DAS_CAPTURES ?? null;
    const names = ["Lanceur", "Cible", "Cible voisine"];
    const { tokens } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    const [caster, target, other] = await Promise.all(names.map(n => ctx.token(n)));
    const g = await ctx.gridSize();
    const script = (code, a) => ctx.call("run-script", { code, ...(a ? { args: a } : {}) }).then(r => r?.result);
    for ( const [key, value] of [["climbSystem", false], ["volumes", true]] ) {
      const s = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: s.before }).catch(() => {}));
    }
    const place = (token, x, y, elevation) => ctx.call("move-token", { tokenId: token.id, x, y, elevation, action: "displace" });
    let c0 = null;
    for ( const t of [caster, target, other] ) {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: t.id });
      ctx.restore(() => place(t, data.x, data.y, data.elevation ?? 0));
      const hp = await ctx.hp(t);
      ctx.restore(() => ctx.setHp(t, hp));
      if ( t === caster ) c0 = data;
    }
    const key = type => script(KEY, { type });
    ctx.restore(() => key("keyup"));
    ctx.restore(() => script("if ( canvas.regions._placementContext ) canvas.regions._cancelPlacement(); return true;"));
    const fireball = await ctx.ensureItem(caster, `${PHB}phbsplFireball00`, { system: { method: "atwill" } });
    const bolt = await ctx.ensureItem(caster, `${PHB}phbsplLightningB`, { system: { method: "atwill" } });
    const at = (col, row=0) => ({ x: c0.x + ((col + 0.5) * g), y: c0.y + ((row + 0.5) * g) });
    const regionsNow = () => script("return canvas.scene.regions.map(r => r.id);");
    const drop = id => ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});
    const read = point => script(READ, point ?? {});
    const capture = async (name, point) => {
      if ( !captures ) return;
      const data = await script(CAPTURE, point).catch(err => { ctx.log(`capture ${name}: ${err.message}`); return null; });
      if ( !data?.png ) return ctx.log(`capture ${name}: none`);
      ctx.log(`capture ${name}: aimed at ${JSON.stringify(point)}, view centred at ${JSON.stringify(data.view)}, scene ${JSON.stringify(data.scene)}`);
      mkdirSync(captures, { recursive: true });
      writeFileSync(join(captures, `${name}.png`), Buffer.from(data.png.split(",")[1], "base64"));
      ctx.log(`capture ${name}: ${join(captures, `${name}.png`)}`);
    };
    const open = async itemId => {
      for ( const t of [target, other, caster] ) await ctx.setHp(t, 300);
      await pause(500);
      const used = await ctx.call("call-module-api", { moduleId: "dnd5e-combat", fn: "use", args: { tokenId: caster.id, itemId }, waitMs: 800 });
      let ok = false;
      for ( let n = 0; (n < 20) && !ok; n++ ) { ok = !!(await script("return !!canvas.regions._placementContext;")); if ( !ok ) await pause(150); }
      return { used, ok };
    };
    /** Ends the aim with the core's cancellation, lets the use settle, removes what it may have left. */
    const cancel = async (used, before) => {
      await script("canvas.regions._cancelPlacement(); return true;");
      let r = used;
      for ( let n = 0; !r?.settled && (n < 10); n++ ) r = await ctx.call("call-module-api", { callId: r.callId, waitMs: 3000 });
      for ( const id of (await regionsNow()).filter(id => !before.has(id)) ) await drop(id);
    };
    const num = text => ((text === null) || (text === undefined)) ? NaN : Number(String(text).replace("−", "-").replace(",", "."));
    const nearest = (cells, p) => cells.reduce((best, c) => (!best || (Math.hypot(c.x - p.x, c.y - p.y) < Math.hypot(best.x - p.x, best.y - p.y))) ? c : best, null);

    await place(caster, c0.x, c0.y, 0);
    await place(target, c0.x + (6 * g), c0.y, 0);
    await place(other, c0.x + (7 * g), c0.y, 0);
    await pause(600);

    ctx.log("1. Fireball over the Cible and the Cible voisine, H held");
    {
      const before = new Set(await regionsNow());
      const { used, ok } = await open(fireball);
      if ( ctx.expect(ok, "dnd5e's placement is open") ) {
        const up = await read(at(6.5));
        ctx.expect(up.label, "H up: the aim label under the mouse is shown");
        ctx.expect(!up.held && !up.drawn, `H up: nothing drawn (${JSON.stringify({ held: up.held, drawn: up.drawn })})`);
        await key("keydown");
        const on = await read(at(6.5));
        const centre = on.aimed ? nearest(on.aimed.cells, { x: at(6.5).x, y: at(6.5).y }) : null;
        ctx.log(`aimed: ${on.aimed?.cells?.length ?? 0} squares, centre square ${JSON.stringify(centre)}, drawn ${on.drawn}`);
        ctx.expect(on.held && (on.drawn > 0) && (on.aimed?.cells?.length > 0), "H held while aiming: the aimed area's squares are drawn");
        ctx.expect(!on.label, "H held: the aim label is hidden, it covers no square's numbers");
        // Aimed at a token, the ball is centred at its middle height: a square by the centre spans about the ball's diameter.
        const span = centre ? num(centre.top) - num(centre.bottom) : null;
        ctx.expect((span >= 38) && (span <= 40), `a square by the centre spans about 40 ft (${centre?.top} / ${centre?.bottom})`);
        ctx.expect(on.regions === before.size, "no region exists while aiming");
        await capture("1-boule-de-feu-H", at(6.5));
        const far = await read(at(6.5, 12));
        ctx.expect(far.aimed && (Math.abs((far.aimed.y - on.aimed.y) - (12 * g)) < 1),
          `moved 12 squares down, the drawing follows (${on.aimed?.y} → ${far.aimed?.y})`);
        const ground = far.aimed ? nearest(far.aimed.cells, at(6.5, 12)) : null;
        ctx.expect((num(ground?.top) === 20) && (num(ground?.bottom) === -20),
          `aimed at bare ground, a square by the centre reads +20 / −20 (${ground?.top} / ${ground?.bottom})`);
        await key("keyup");
        const off = await read();
        ctx.expect(!off.held && (off.drawn === 0), `H released: nothing drawn (${off.drawn})`);
        ctx.expect(off.label, "H released: the aim label is back");
        await key("keydown");
        await script("canvas.regions._onDismissKey(new KeyboardEvent('keydown', { key: 'Escape' })); return true;");
        await pause(300);
        const gone = await read();
        ctx.expect(!gone.aimed && (gone.drawn === 0), `Escape, H still held: no aimed area left (${gone.drawn} drawn)`);
        await key("keyup");
        let r = used;
        for ( let n = 0; !r?.settled && (n < 10); n++ ) r = await ctx.call("call-module-api", { callId: r.callId, waitMs: 3000 });
        for ( const id of (await regionsNow()).filter(id => !before.has(id)) ) await drop(id);
      }
    }

    ctx.log("2. Lightning Bolt toward the Cible flying 20 ft up, the Cible voisine on the ground under the drawing, H held");
    await place(target, c0.x + (2 * g), c0.y, 20);
    await place(other, c0.x + (5 * g), c0.y, 0);
    await pause(600);
    {
      const before = new Set(await regionsNow());
      const { used, ok } = await open(bolt);
      if ( ctx.expect(ok, "the engine's aim of the Line is open") ) {
        await key("keydown");
        const on = await read(at(2));
        ctx.expect(!on.label, "H held: the Line's aim label is hidden");
        const tops = (on.aimed?.cells ?? []).filter(c => !c.none && (c.top !== null) && (Math.abs(c.y - at(2).y) < g / 2))
          .sort((a, b) => a.x - b.x).map(c => num(c.top));
        ctx.log(`squares on the Line's row, from the caster: ${tops.join(" ")}; marks ${JSON.stringify(on.marks)}`);
        ctx.expect((tops.length > 2) && (tops.at(-1) > tops[0]), "the squares' tops rise along the tilted Line");
        ctx.expect(on.marks.some(m => (m.token === "Cible voisine") && (m.reason !== "reached")),
          "the Cible voisine under the drawing gets a mark: not taken");
        await capture("2-eclair-incline-H", at(2));
        await key("keyup");
        await cancel(used, before);
      }
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
