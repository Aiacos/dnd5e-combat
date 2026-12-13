/**
 * Issue #416: while the "Show area heights" key is held (H by default, rebindable in Foundry's controls), each area placed from an
 * activity that this client already sees shows its name above its drawing and, plan 2 (issue #380), two numbers in each square of its
 * drawing: the top and the bottom of its true column there, counted from the floor of the level shown (as Foundry shows token
 * elevations, client/canvas/placeables/token.mjs:1869-1873; ui/area-cells-draw.mjs). Nothing is read or drawn while the key is up;
 * nothing is written; each client draws for itself, over every canvas group (tokens, effects, interface) while the key is held.
 *
 * What a player never gets: a hidden area, an area on another level (Foundry draws only the viewed level's regions,
 * client/canvas/layers/base/placeables-layer.mjs:349), an area its own visibility setting keeps from them (`isVisible`), or an area
 * whose centre is out of the player's sight (Foundry masks area drawings outside a player's vision, client/canvas/layers/regions.mjs:193).
 * The heights are the engine's own (the region's band, the true ball, Cone, Line or Emanation: adapter/movement/space.mjs).
 * Step H2: each token this client sees inside a labelled area's drawing and not taken by it is marked with why (above, below, outside
 * the shape, a floor in between: adapter/areas/area-reach.mjs, the tests the area makes when it acts); a taken one gets no mark.
 * Issue #380: the area being aimed is drawn the same way while the key is held, from the area the aim frames compute (it has no
 * document yet: only the aiming client draws it), and follows the preview.
 * `areaHeightLabels()` and `areaTokenMarks()` return what would be drawn: the bench scenarios read them (dynamic import of this file).
 */

import { MODULE_ID } from "../constants.mjs";
import { route } from "../runtime/router.mjs";
import { loc } from "../runtime/shared.mjs";
import { sphereOf, coneOf, volumeOf } from "../adapter/movement/space.mjs";
import { labelShown, sphereColumn, coneColumn, emanationColumn, lineColumn, markShown, MARK_KEYS } from "../core/areas/area-height.mjs";
import { cellsReadable, noHeightLimit } from "../core/areas/area-cells.mjs";
import { reachReason } from "../adapter/areas/area-reach.mjs";
import { labelStyle, onPlacementStart, stopAimLabel, hideAimLabel } from "./area-aim-indicator.mjs";
import { aimedArea, onAimedArea } from "./area-aim-frames.mjs";
import { regionCells, drawCells } from "./area-cells-draw.mjs";

let held = false;
let layer = null;
let pending = false;
let readable = null;
let marks = null;   // step H2: computed once per change of a token, an area or the vision, not per pointer move


/** The engine's view of one area: its name, its band, and its column at a point of the map (scene units). */
function areaOf(doc) {
  const activityUuid = doc.getFlag("dnd5e", "activity");
  const activity = activityUuid ? fromUuidSync(activityUuid, { strict: false }) : null;
  const originUuid = doc.getFlag("dnd5e", "origin");
  const origin = originUuid ? fromUuidSync(originUuid, { strict: false }) : null;
  const grid = doc.parent.grid;
  const px = grid.size / grid.distance;
  const ball = activity ? sphereOf(doc, activity, origin) : null;
  const cone = (activity && !ball) ? coneOf(doc, activity, origin) : null;
  // Issue #380 step 8b: a tilted Line or an Emanation (`volumeOf`); a level Line, or an area with no true shape, is its band.
  const volume = (activity && !ball && !cone) ? volumeOf(doc, activity) : null;
  const shaped = !!(ball || cone || volume);
  // A player reads the spell's name only for an item they may already look at; otherwise the heights alone.
  const item = activity?.item ?? null;
  const named = game.user.isGM || !!item?.testUserPermission?.(game.user, "OBSERVER");
  const band = { bottom: doc.elevation.bottom ?? -Infinity, top: doc.elevation.top ?? Infinity };
  return {
    name: named ? (item?.name ?? doc.name) : "", band, shaped, hidden: doc.hidden, color: doc.color?.css ?? "#ffffff",
    columnAt: at => {
      if ( !shaped ) return band;
      let column = null;
      if ( ball ) column = sphereColumn(ball, at);
      else if ( cone ) column = coneColumn(cone, at);
      else if ( volume.kind === "line" ) column = lineColumn(volume.line, at);
      else if ( volume.kind === "emanation" ) column = emanationColumn(volume.around, volume.size, at);
      return column ? { bottom: column.bottom / px, top: column.top / px } : null;
    }
  };
}

/** The areas this client labels: placed from an activity, drawn, and for a player in sight and not hidden. */
function labelledRegions(isGM) {
  return (canvas.regions?.placeables ?? []).filter(region => {
    const doc = region.document;
    const fromActivity = !!doc.getFlag("dnd5e", "activity");
    const inSight = isGM || (fromActivity && (canvas.visibility?.testVisibility?.(region.center, { tolerance: 2 }) === true));
    return labelShown({ fromActivity, drawn: region.isVisible, hidden: doc.hidden, inSight }, isGM);
  });
}

/**
 * The areas this client draws while the key is held: the labelled ones, then the one this client is aiming (`aimedRegion`, issue
 * #380): no document exists yet, so only the aiming user sees it, GM or player. Its id is null.
 */
function shownAreas(isGM) {
  const placed = labelledRegions(isGM).map(region => ({ doc: region.document, bounds: region.bounds, aimed: false }));
  const aimed = aimedArea()?.region;
  return aimed ? [...placed, { doc: aimed, bounds: aimed.bounds, aimed: true }] : placed;
}

/**
 * What this client would draw for each area shown: `{ id, x, y, lines, color, hidden, cells }` — the name label's lines (already
 * localized) at the middle of the drawing's top edge, and its squares (`regionCells`).
 * @returns {object[]}
 */
export function areaHeightLabels() {
  if ( !canvas?.ready || !canvas.scene ) return [];
  const base = canvas.level?.elevation?.base ?? 0;
  return shownAreas(game.user.isGM).map(({ doc, bounds }) => {
    const area = areaOf(doc);
    const lines = [area.name, area.hidden ? loc("HauteurZones.Hidden") : "", noHeightLimit(area.band, area.shaped)
      ? loc("HauteurZones.NoLimit") : ""].filter(Boolean);
    return { id: doc.id, x: bounds.x + (bounds.width / 2), y: bounds.y, lines, color: area.color, hidden: area.hidden,
      cells: regionCells({ bounds, document: doc }, area.columnAt, base) };
  });
}

/**
 * Step H2: the marks this client would draw, `{ tokenId, regionId, area, reason, text, x, y }`, one per token and labelled area whose
 * drawing holds it. A token the user cannot see, or a hidden one for a player, is skipped before any test is made for it.
 * `asPlayer` applies the player's filter on a GM's client (the bench scenario: a hidden token must be absent).
 * @param {{asPlayer?: boolean}} [options]
 */
export function areaTokenMarks({ asPlayer=false }={}) {
  if ( !canvas?.ready || !canvas.scene ) return [];
  const isGM = game.user.isGM && !asPlayer;
  const tokens = (canvas.tokens?.placeables ?? []).filter(t => markShown({ labelShown: true, hidden: t.document.hidden,
    visible: t.isVisible }, isGM));
  const out = [];
  for ( const { doc, bounds, aimed } of shownAreas(isGM) ) {
    const name = areaOf(doc).name;
    for ( const token of tokens ) {
      if ( !bounds.intersects(token.bounds) ) continue;
      const reason = reachReason(doc, token.document, { aimed });
      // Plan 2: a taken creature gets no mark, only the "why not" ones (its square's numbers show the heights).
      if ( !reason || (reason === "reached") ) continue;
      out.push({ tokenId: token.document.id, regionId: doc.id, area: name, reason,
        text: loc(`HauteurZones.${MARK_KEYS[reason]}`), x: token.center.x, y: token.bounds.bottom });
    }
  }
  return out;
}

/** Whether the key is held and how many things are drawn now (the bench reads it). */
export function areaHeightsDrawn() {
  return { held, drawn: (layer && !layer.destroyed) ? layer.children.length : 0 };
}

/** The marks under one token: the reason alone, or each area's name and reason when several areas hold it. */
function markText(list) {
  if ( list.length === 1 ) return list[0].text;
  return list.map(m => (m.area ? loc("HauteurZones.MarqueDe", { area: m.area, mark: m.text }) : m.text)).join("\n");
}

function ensureLayer() {
  if ( layer && !layer.destroyed ) return layer;
  layer = new PIXI.Container();
  layer.eventMode = "none";
  // A child of `canvas.root` (the sorted container of the core's groups, moved by pan and zoom) above all of them: animation modules
  // put effects in `canvas.interface` at huge zIndex values (Sequencer), and `canvas.overlay` is drawn in screen space.
  layer.zIndex = Math.max(0, ...(canvas.root?.children ?? []).map(c => c.zIndex)) + 1;
  canvas.root?.addChild(layer);
  return layer;
}

function draw() {
  pending = false;
  if ( !canvas?.ready ) return;
  const root = ensureLayer();
  root.removeChildren().forEach(c => c.destroy({ children: true }));
  if ( !held ) return;
  const { PreciseText } = foundry.canvas.containers;
  const size = canvas.dimensions.size;
  const small = labelStyle(size, { small: true });
  const labels = areaHeightLabels();
  for ( const label of labels ) {
    if ( !label.lines.length ) continue;
    const text = new PreciseText(label.lines.join("\n"), small);
    text.anchor.set(0.5, 1);
    text.position.set(label.x, label.y - 2);
    root.addChild(text);
  }
  // Zoomed out under a readable size: the names alone.
  readable = cellsReadable(size, canvas.stage.scale.x);
  if ( readable ) drawCells(root, labels);
  marks ??= areaTokenMarks();
  const byToken = Map.groupBy(marks, m => m.tokenId);
  for ( const list of byToken.values() ) {
    const text = new PreciseText(markText(list), small);
    text.anchor.set(0.5, 0);
    text.position.set(list[0].x, list[0].y + 2);
    root.addChild(text);
  }
}

/** Redraw at the next frame, once, however many events. */
function schedule() {
  if ( pending ) return;
  pending = true;
  requestAnimationFrame(draw);
}

/** Shows or hides the labels; the window losing focus hides them (Foundry forgets held keys then, with no release event). */
function show(on) {
  if ( held === on ) return;
  held = on;
  hideAimLabel(on);   // the aim label under the mouse would cover the squares' numbers
  marks = null;
  schedule();
}

export function registerAreaHeights() {
  game.keybindings?.register?.(MODULE_ID, "areaHeights", {
    name: "DND5ECOMBAT.HauteurZones.Raccourci", hint: "DND5ECOMBAT.HauteurZones.RaccourciAide",
    editable: [{ key: "KeyH" }],
    // Returns false so the key is not consumed: Foundry stops at the first binding that returns true
    // (KeyboardManager, "if ( handled ) break"), and other modules bind H too (BG3 HUD, Mass Edit).
    onDown: () => {
      if ( canvas?.ready ) show(true);
      return false;
    },
    onUp: () => {
      show(false);
      return false;
    }
  });
  globalThis.window?.addEventListener?.("blur", () => show(false));
  globalThis.document?.addEventListener?.("visibilitychange", () => { if ( globalThis.document.hidden ) show(false); });
  // While the key is held only: an area or a token that moves, a vision that changes.
  const redraw = () => {
    marks = null;
    if ( held ) schedule();
  };
  const label = { label: "area heights: labels redrawn" };
  // The area being aimed: redrawn as its preview moves, gone when the aim ends.
  onAimedArea(redraw);
  for ( const hook of ["createRegion", "updateRegion", "deleteRegion", "updateToken", "sightRefresh", "canvasReady"] ) {
    route(hook, redraw, label);
  }
  // A zoom that crosses the readable size shows or hides the numbers.
  route("canvasPan", () => {
    if ( held && (readable !== cellsReadable(canvas.dimensions.size, canvas.stage.scale.x)) ) schedule();
  }, { label: "area heights: numbers shown or hidden by the zoom" });
  // Issue #380 step 7: the aim label of dnd5e's placement of an area cast at a point (never cancels the placement).
  route("dnd5e.preCreateMeasuredTemplate", onPlacementStart, { label: "aim label: dnd5e's placement" });
  route("canvasTearDown", () => {
    stopAimLabel();
    held = false;
    hideAimLabel(false);
    layer?.destroy?.({ children: true });
    layer = null;
  }, { label: "area heights: layer removed" });
}
