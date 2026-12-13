/**
 * Issue #380 step 7 (AOE-V17, AOE-V18): while an area is aimed, a small label under the mouse says what is aimed — the token's name,
 * the aimed height counted from the floor of the level shown, the level, and for a Cone its tilt. Shown in the engine's own aim of a
 * Self area (ui/area-aim.mjs, which hands its own reading here) and during dnd5e's placement of an area cast at a point (Fireball), read
 * through `aimedPlacementFor`, the very function that sets the area's height at creation: the label cannot say something else than
 * where the area lands. Drawn only on the placing user's client, in the height labels' style (ui/area-heights.mjs, issue #416).
 *
 * Never left on screen: each frame checks the core's placement is still open (`canvas.regions._placementContext`, read only) and
 * stops when it is gone (created, Escape, right-click); the canvas torn down, the window losing focus and a time limit stop it too.
 * No placement in progress: no listener, no frame. While aiming: at most one computation per frame, only when the mouse moved.
 * While the area heights key is held the label is hidden, so it never covers the squares' numbers; it comes back when the key is up.
 */

import { aimedPlacementFor } from "../adapter/movement/space.mjs";
import { aimLabel, markShown } from "../core/areas/area-height.mjs";
import { loc } from "../runtime/shared.mjs";
import { startAimFrames } from "./area-aim-frames.mjs";

const TIME_LIMIT_MS = 5 * 60 * 1000;
let current = null;
let hidden = false;   // the area heights key is held (ui/area-heights.mjs)

/** A height in the scene's units, signed like the token's elevation ("+20 ft", "−5 ft", "0 ft"); the height labels' (issue #416) too. */
export function formatHeight(value, units) {
  const text = value.toLocaleString(game.i18n.lang, { signDisplay: "exceptZero", maximumFractionDigits: 2 });
  return units ? `${text} ${units}` : text;
}

/** The height labels' text style (issue #416), white with a black outline; `small` for the marks under tokens. */
export function labelStyle(size, { small=false }={}) {
  const look = { fill: 0xffffff, stroke: 0x000000, align: "center" };
  return foundry.canvas.containers.PreciseText.getTextStyle(small
    ? { ...look, fontSize: Math.max(12, size / 6), strokeThickness: 3 }
    : { ...look, fontSize: Math.max(16, size / 4), strokeThickness: 4 });
}

/**
 * What the label says for one reading `{ token, height, level, tilt, held, shape }` (heights in the scene's units; `token` a TokenDocument
 * or null; `tilt` null when the area does not tilt). A player gets a token's name only when it sees it and it is not hidden
 * (`markShown`, the height marks' rule); the aim itself never takes a hidden token for a player (`aimAt`).
 * @returns {string[]}
 */
export function aimLabelLines(reading, { asPlayer=false }={}) {
  if ( !reading ) return [];
  const scene = canvas.scene;
  const isGM = game.user.isGM && !asPlayer;
  const t = reading.token;
  const shown = !!t && markShown({ labelShown: true, hidden: !!t.hidden, visible: !!t.object?.isVisible }, isGM);
  const levels = scene.levels?.size > 1;
  const label = aimLabel({ name: shown ? t.name : null, height: reading.height,
    level: levels ? (scene.levels.get(reading.level)?.name ?? null) : null, tilt: reading.tilt, held: reading.held },
  canvas.level?.elevation?.base ?? 0);
  const units = scene.grid.units ?? "";
  // Step 8b: a Line's tilt reads as a Line's (a Line is never held: `areaTiltOf`).
  const named = key => (((reading.shape === "line") && key.startsWith("Incline")) ? `Ligne${key}` : key);
  const text = ({ key, data={}, text={} }) => loc(`Visee.${named(key)}`, { ...text,
    ...Object.fromEntries(Object.entries(data).map(([k, v]) => [k, formatHeight(v, units)])) });
  return [label.name, ...label.lines.map(text)].filter(Boolean);
}

/** dnd5e's placement of an area cast at a point: the shape under the mouse, read as the area's creation will read it. */
function placementReading(activity) {
  const shape = canvas.regions?._placementContext?.shape;
  if ( !shape ) return null;
  const placed = aimedPlacementFor(activity, { scene: canvas.scene, shapes: [shape], shownLevel: canvas.level?.id ?? null });
  if ( !placed ) return null;
  return { token: placed.aim.onToken ? placed.aim.token : null, height: placed.height, level: placed.level, tilt: null, held: false };
}

/**
 * Starts the label for one placement. `read()` gives the reading, or null for no label; the engine's aim passes its own, dnd5e's
 * placement none (then `placementReading`).
 * @param {Activity} activity
 * @param {{read?: () => object|null}} [options]
 */
export function startAimLabel(activity, { read=null }={}) {
  stopAimLabel();
  if ( !canvas?.ready ) return;
  current = { read: read ?? (() => placementReading(activity)), opened: false, started: Date.now(), last: null, frame: null, text: null };
  globalThis.window?.addEventListener?.("blur", stopAimLabel);
  current.frame = requestAnimationFrame(tick);
}

export function stopAimLabel() {
  if ( !current ) return;
  if ( current.frame ) cancelAnimationFrame(current.frame);
  globalThis.window?.removeEventListener?.("blur", stopAimLabel);
  current.text?.destroy?.();
  current = null;
}

/** Hides the label while the area heights key is held; shows it again, redrawn at the next frame, when the key is up. */
export function hideAimLabel(on) {
  hidden = on;
  if ( !current ) return;
  if ( current.text && !current.text.destroyed && on ) current.text.visible = false;
  if ( !on ) current.last = null;
}

/** Whether the label is on screen now (the bench reads it). */
export function aimLabelVisible() {
  return !!(current?.text && !current.text.destroyed && current.text.visible);
}

/** The label's text now, as drawn (the bench scenario reads it through a dynamic import of this file). */
export function aimLabelNow({ asPlayer=false }={}) {
  return current ? aimLabelLines(current.read(), { asPlayer }) : null;
}

function tick() {
  if ( !current ) return;
  current.frame = null;
  const open = !!canvas?.ready && !!canvas.regions?._placementContext;
  if ( open ) current.opened = true;
  // Not yet open: dnd5e's hook comes before the core opens the placement; give it one second.
  const late = !current.opened && (Date.now() - current.started > 1000);
  if ( (current.opened && !open) || late || (Date.now() - current.started > TIME_LIMIT_MS) ) return stopAimLabel();
  const m = canvas.mousePosition;
  if ( open && (!current.last || (m.x !== current.last.x) || (m.y !== current.last.y)) ) {
    current.last = { x: m.x, y: m.y };
    draw(aimLabelLines(current.read()), m);
  }
  current.frame = requestAnimationFrame(tick);
}

function draw(lines, at) {
  const { PreciseText } = foundry.canvas.containers;
  if ( !lines.length ) {
    if ( current.text ) current.text.visible = false;
    return;
  }
  if ( !current.text || current.text.destroyed ) {
    current.text = new PreciseText("", labelStyle(canvas.dimensions.size));
    current.text.anchor.set(0.5, 0);
    current.text.eventMode = "none";
    current.text.zIndex = canvas.regions.zIndex + 1;   // over the area's own fill, which the region layer draws
    canvas.interface.addChild(current.text);
  }
  current.text.text = lines.join("\n");
  current.text.visible = !hidden;
  current.text.position.set(at.x, at.y + (canvas.dimensions.size / 2));
}

/** dnd5e is about to open its placement for an area cast at a point: start the label (returns nothing, never cancels). */
export function onPlacementStart(activity) {
  if ( !activity ) return;
  startAimLabel(activity);
  startAimFrames(activity);   // plan 1: who the area would take, framed while it is aimed
}
