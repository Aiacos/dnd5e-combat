/**
 * Issue #380 (plan 1, AOE frames while aiming): while an area of an activity is aimed — dnd5e's placement of an area cast at a point,
 * or the engine's aim of a Cone, Line or Cube of range Self — each creature the area would take now (`wouldTake`, the area's own tests)
 * gets a frame of the token border's shape and thickness (the core's `drawBorder`, canvas/borders.mjs:32), in white.
 * Recomputed at most once per animation frame, only when the aimed shape changed; all frames go when the placement ends
 * (created, Escape, right-click, a refusal). Drawn on this client only: no target, selection or hover state is touched. A player
 * gets no frame on a token hidden from them or out of their sight (the marks' rule, `markShown`).
 */

import { wouldTake, placementData, aimedRegion } from "../adapter/areas/area-preview.mjs";
import { markShown } from "../core/areas/area-height.mjs";

const TIME_LIMIT_MS = 5 * 60 * 1000;
let current = null;
let watcher = null;

/** The frames' colour: "user" (the placing user's), "controlled" (the core's border of a controlled token) or any colour. White: the
 * owner's choice (2026-12-13). */
export const FRAME = { color: "#ffffff" };
const frameColor = () => Number(foundry.utils.Color.from((FRAME.color === "user") ? game.user.color
  : (FRAME.color === "controlled") ? CONFIG.Canvas.dispositionColors.CONTROLLED : FRAME.color));

/**
 * Starts the frames of one placement. `dataOf(source)`: the area's creation data from the preview's source (the engine's aim gives its
 * own, tilt and band included); dnd5e's placement by default.
 * @param {Activity} activity
 * @param {{dataOf?: (source: object) => object|null}} [options]
 */
export function startAimFrames(activity, { dataOf=null }={}) {
  stopAimFrames();
  if ( !canvas?.ready ) return;
  const layer = new PIXI.Container();
  layer.zIndex = canvas.regions.zIndex + 1; // over the area's own fill, which the region layer draws
  canvas.interface.addChild(layer);
  current = { activity, dataOf, layer, opened: false, started: Date.now(), key: null, lit: new Map(), frame: null, ms: null };
  globalThis.window?.addEventListener?.("blur", stopAimFrames);
  current.frame = requestAnimationFrame(tick);
}

export function stopAimFrames() {
  if ( !current ) return;
  if ( current.frame ) cancelAnimationFrame(current.frame);
  globalThis.window?.removeEventListener?.("blur", stopAimFrames);
  if ( !current.layer.destroyed ) current.layer.destroy({ children: true });
  current = null;
  watcher?.();
}

/** The area being aimed as it would be created (`aimedRegion`, never saved) and its activity, or null when nothing is aimed. */
export function aimedArea() {
  return current?.region ? { region: current.region, activity: current.activity } : null;
}

/** `fn` is called each time the aimed area changes or the aim ends (the heights display, ui/area-heights.mjs). */
export function onAimedArea(fn) {
  watcher = fn;
}

/**
 * The frames now (the bench reads them through a dynamic import of this file): the names lit, recomputed at once from the preview,
 * those a player would get, and the time the last computation took, in ms.
 */
export function aimFramesNow() {
  if ( !current ) return null;
  const taken = refresh(true);
  return { lit: [...current.lit.keys()].map(id => canvas.scene.tokens.get(id)?.name), player: (taken ?? []).filter(t => shown(t, false)).map(t => t.name),
    ms: current.ms, color: frameColor() };
}

function tick() {
  if ( !current ) return;
  current.frame = null;
  const open = !!canvas?.ready && !!canvas.regions?._placementContext;
  if ( open ) current.opened = true;
  // dnd5e's hook comes before the core opens the placement: one second to open.
  const late = !current.opened && (Date.now() - current.started > 1000);
  if ( (current.opened && !open) || late || (Date.now() - current.started > TIME_LIMIT_MS) ) return stopAimFrames();
  if ( open ) refresh(false);
  current.frame = requestAnimationFrame(tick);
}

/** Recomputes when the preview's shape changed (or when forced); returns the creatures taken, or null when nothing was computed. */
function refresh(force) {
  const document = canvas.regions?._placementContext?.preview?.document;
  if ( !document ) return null;
  const source = document.toObject();
  const key = JSON.stringify([source.shapes, source.attachment?.token ?? null]);
  if ( !force && (key === current.key) ) return null;
  current.key = key;
  const started = performance.now();
  const data = current.dataOf ? current.dataOf(source) : placementData(current.activity, source);
  current.region = data ? aimedRegion(current.activity, data, canvas.scene) : null;
  const taken = current.region ? wouldTake(current.activity, data, canvas.scene, { region: current.region }) : [];
  current.ms = performance.now() - started;
  draw(taken.filter(t => shown(t, game.user.isGM)));
  watcher?.();
  return taken;
}

/** A player: never a token hidden from them or out of their sight. */
const shown = (token, isGM) => markShown({ labelShown: true, hidden: token.hidden, visible: !!token.object?.visible }, isGM);

/** Redraws the frames when the set of creatures changed (at most a few graphics: all are drawn again). */
function draw(tokens) {
  const ids = tokens.map(t => t.id).sort();
  const color = frameColor();
  if ( `${ids.join()}|${color}` === current.drawn ) return;
  current.drawn = `${ids.join()}|${color}`;
  current.layer.removeChildren().forEach(frame => frame.destroy());
  current.lit.clear();
  for ( const id of ids ) {
    const token = canvas.scene.tokens.get(id)?.object;
    if ( !token?.shape ) continue;
    const frame = current.layer.addChild(new PIXI.Graphics());
    foundry.canvas.borders.drawBorder(frame, token.shape, { color, alignment: 1 });
    frame.position.set(token.document.x, token.document.y);
    current.lit.set(id, frame);
  }
}
