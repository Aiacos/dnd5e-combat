/**
 * Issue #416, step H1: while the "Show area heights" key is held (H by default, rebindable in Foundry's controls), each area placed from
 * an activity that this client already sees gets a small label: its name and how high and how low it reaches, counted from the floor of
 * the level shown (as Foundry shows token elevations, client/canvas/placeables/token.mjs:1869-1873). Nothing is read or drawn while the
 * key is up; nothing is written; each client draws for itself, on `canvas.interface`, in the attack line's label style.
 *
 * What a player never gets: a hidden area, an area on another level (Foundry draws only the viewed level's regions,
 * client/canvas/layers/base/placeables-layer.mjs:349), an area its own visibility setting keeps from them (`isVisible`), or a label
 * whose point is out of the player's sight (Foundry masks area drawings outside a player's vision, client/canvas/layers/regions.mjs:193).
 * The heights are the engine's own (the region's band, the true ball, the true Cone: adapter/movement/space.mjs), read, never recomputed.
 * Step H3: with the key held, the label of the area under the pointer also gives its true ball's or Cone's column at that point; the
 * pointer is followed only while the key is held, and only for an area whose label this client already gets.
 * Step H2: with the key held, each token this client sees inside a labelled area's drawing is marked with why the area reaches it or
 * not (adapter/areas/area-reach.mjs, the tests the area makes when it acts); a player never gets a mark on a token it cannot see.
 * `areaHeightLabels()` returns the texts as if the key were held: the drawing uses it, and so does the bench scenario
 * `zone-hauteur-etiquettes` (through a dynamic import of this file).
 */

import { MODULE_ID } from "../constants.mjs";
import { route } from "../runtime/router.mjs";
import { loc } from "../runtime/shared.mjs";
import { sphereOf, coneOf, volumeOf } from "../adapter/movement/space.mjs";
import { templateOf } from "../adapter/areas/template.mjs";
import { heightLabel, labelShown, sphereColumn, coneColumn, emanationColumn, lineColumn, columnLine, markShown, MARK_KEYS }
  from "../core/areas/area-height.mjs";
import { reachReason } from "../adapter/areas/area-reach.mjs";
import { formatHeight, labelStyle, onPlacementStart, stopAimLabel } from "./area-aim-indicator.mjs";

let held = false;
let layer = null;
let pending = false;
let pointerView = null;
let marks = null;   // step H2: computed once per change of a token, an area or the vision, not per pointer move


/** The engine's view of one area, in the scene's units: its band, and its true ball or Cone when it has one. */
function areaOf(doc) {
  const activityUuid = doc.getFlag("dnd5e", "activity");
  const activity = activityUuid ? fromUuidSync(activityUuid, { strict: false }) : null;
  const originUuid = doc.getFlag("dnd5e", "origin");
  const origin = originUuid ? fromUuidSync(originUuid, { strict: false }) : null;
  const grid = doc.parent.grid;
  const px = grid.size / grid.distance;
  const ball = activity ? sphereOf(doc, activity, origin) : null;
  const cone = (activity && !ball) ? coneOf(doc, activity, origin) : null;
  // Issue #380 step 8b: a tilted Line or an Emanation (`volumeOf`); a level Line is its drawing over its band (AOE-46).
  const volume = (activity && !ball && !cone) ? volumeOf(doc, activity) : null;
  const bolt = (volume?.kind === "line") ? volume.line : null;
  const levelLine = !volume && (templateOf(activity)?.type === "line");
  // A player reads the spell's name only for an item they may already look at; otherwise the heights alone.
  const item = activity?.item ?? null;
  const named = game.user.isGM || !!item?.testUserPermission?.(game.user, "OBSERVER");
  return {
    name: named ? (item?.name ?? doc.name) : "", band: doc.elevation, hidden: doc.hidden,
    sphere: ball ? { centre: ball.z / px, radius: ball.radius / px } : null,
    cone: cone ? { point: cone.z / px, length: cone.length / px, angle: cone.angle, tilt: cone.tilt } : null,
    line: bolt ? { start: bolt.z / px, length: bolt.length / px, width: bolt.width / px, tilt: bolt.tilt } : null,
    emanation: volume?.kind === "emanation",
    // Step H3: the column under a point of the map, in scene units; null outside the true shape, or without one.
    columnAt: at => {
      if ( levelLine ) return { bottom: doc.elevation.bottom, top: doc.elevation.top };
      let column = null;
      if ( ball ) column = sphereColumn(ball, at);
      else if ( cone ) column = coneColumn(cone, at);
      else if ( bolt ) column = lineColumn(bolt, at);
      else if ( volume?.kind === "emanation" ) column = emanationColumn(volume.around, volume.size, at);
      return column ? { bottom: column.bottom / px, top: column.top / px } : null;
    }
  };
}

/**
 * The labels this client would draw: `{ id, x, y, lines }` for each area shown, `lines` already localized. With `point` (the
 * pointer, in canvas pixels), the label of each area whose drawing holds it also gives the true ball's or Cone's column there (H3).
 * @param {{x: number, y: number}|null} [point]
 * @returns {{id: string, x: number, y: number, lines: string[]}[]}
 */
/** The areas this client labels: placed from an activity, drawn, and for a player in sight and not hidden. */
function labelledRegions(isGM) {
  return (canvas.regions?.placeables ?? []).filter(region => {
    const doc = region.document;
    const fromActivity = !!doc.getFlag("dnd5e", "activity");
    const inSight = isGM || (fromActivity && (canvas.visibility?.testVisibility?.(region.center, { tolerance: 2 }) === true));
    return labelShown({ fromActivity, drawn: region.isVisible, hidden: doc.hidden, inSight }, isGM);
  });
}

export function areaHeightLabels(point=null) {
  if ( !canvas?.ready || !canvas.scene ) return [];
  const base = canvas.level?.elevation?.base ?? 0;
  const units = canvas.scene.grid.units ?? "";
  const labels = [];
  for ( const region of labelledRegions(game.user.isGM) ) {
    const doc = region.document;
    const at = region.center;
    const area = areaOf(doc);
    const label = heightLabel(area, base);
    const column = (point && doc.polygonTree?.testPoint?.(point)) ? area.columnAt(point) : null;
    if ( column ) label.lines.splice(1, 0, columnLine(column, base));
    const text = ({ key, data }) => loc(`HauteurZones.${key}`,
      Object.fromEntries(Object.entries(data).map(([k, v]) => [k, formatHeight(v, units)])));
    labels.push({ id: doc.id, x: at.x, y: at.y, lines: [label.name, ...label.lines.map(text)].filter(Boolean) });
  }
  return labels;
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
  for ( const region of labelledRegions(isGM) ) {
    const name = areaOf(region.document).name;
    for ( const token of tokens ) {
      if ( !region.bounds.intersects(token.bounds) ) continue;
      const reason = reachReason(region.document, token.document);
      if ( !reason ) continue;
      out.push({ tokenId: token.document.id, regionId: region.document.id, area: name, reason,
        text: loc(`HauteurZones.${MARK_KEYS[reason]}`), x: token.center.x, y: token.bounds.bottom });
    }
  }
  return out;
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
  layer.zIndex = 50;
  canvas.interface?.addChild(layer);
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
  const style = labelStyle(size);
  for ( const label of areaHeightLabels(canvas.mousePosition) ) {
    const text = new PreciseText(label.lines.join("\n"), style);
    text.anchor.set(0.5, 0.5);
    text.position.set(label.x, label.y);
    root.addChild(text);
  }
  marks ??= areaTokenMarks();
  const byToken = Map.groupBy(marks, m => m.tokenId);
  const small = labelStyle(size, { small: true });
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
  marks = null;
  follow(on);
  schedule();
}

/** Step H3: the pointer is followed only while the key is held; no listener with the key up. */
function follow(on) {
  pointerView?.removeEventListener("pointermove", schedule);
  pointerView = on ? (canvas?.app?.view ?? null) : null;
  pointerView?.addEventListener("pointermove", schedule);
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
  for ( const hook of ["createRegion", "updateRegion", "deleteRegion", "updateToken", "sightRefresh", "canvasReady"] ) {
    route(hook, redraw, label);
  }
  // Issue #380 step 7: the aim label of dnd5e's placement of an area cast at a point (never cancels the placement).
  route("dnd5e.preCreateMeasuredTemplate", onPlacementStart, { label: "aim label: dnd5e's placement" });
  route("canvasTearDown", () => {
    stopAimLabel();
    held = false;
    follow(false);
    layer?.destroy?.({ children: true });
    layer = null;
  }, { label: "area heights: layer removed" });
}
