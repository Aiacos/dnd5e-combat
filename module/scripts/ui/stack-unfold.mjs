/**
 * Setting `stackUnfold` (on by default) — the dynamic stack, on this client.
 *
 * The pointer rests on several tokens lying on one spot: the pile unfolds upwards like a stack of chips seen at an angle, the bottom
 * one where the pile stands. The chip under the pointer stands out, and the engine's mouse reads its token instead of the one Foundry
 * has under the pointer (`unfoldedToken`, asked by `hoveredToken`, ui/pointer-mouse.mjs): an aim's click, the chance to hit, the click
 * attack, the context menu. A press on a chip never reaches Foundry (`unfoldPress`), which would act on what really lies there.
 *
 * A click whose hand shakes keeps its chip: while a button is held the pile waits as it is, unless the press was Foundry's and turns
 * into a drag. A menu opened from a chip leaves the pile unfolded under it (`pinned`), its chip still picked, until the menu closes.
 *
 * A picture only (ui/stack-unfold-view.mjs): copies drawn in `canvas.interface`; the real tokens of the pile are not drawn on this
 * client meanwhile. No token is moved nor written, nothing is sent to the other clients. The pile is read by the menu's reader
 * (`tokensAt`, ui/menu-stack.mjs): only what this user sees and may point at, named as the menu names it (`shownName`).
 *
 * A door whose icon lies on a creature, and what a neighbour module declares under one (a chest, a pile of objects, a trap:
 * ui/stack-unfold-things.mjs) have their chip too, outside an aim: none is a token for the engine's mouse (`unfoldedThing`). A right
 * click on its chip opens its menu; so does a left click, unless one of its entries is marked as the element's own left click
 * (`primary`, ui/stack-unfold-things.mjs `thingPrimary`): that entry then runs at once (a door opens or closes, a chest is
 * searched). The pointer on the door's own icon: the pile opens with the door picked, and a press there stays what it was without
 * the pile.
 *
 * An object the engine does not pilot (a trap token, a group) is a token with the place of a thing: under the creatures, never where the
 * column stands, no chip in an aim unless marked attackable (STK-103; core/table/stack-objects.mjs, ui/stack-objects.mjs).
 *
 * While the setting is on, the context menu shows no portrait of what a pile unfolds (ui/menu-stack.mjs `stackOf`); a menu opened
 * from a chip keeps its first line, the name of what it is about.
 *
 * Geometry and first settings: core/table/stack-unfold.mjs. Setting: `stackUnfold` (user, on by default; ui/stack-unfold-on.mjs).
 */

import { isUnpilotedObject } from "../adapter/table/unpiloted-object.mjs";
import { openingPick, pileOf, standingOn } from "../core/table/stack-objects.mjs";
import { UNFOLD_DEFAULTS as U, unfoldChoice, unfoldHolds, unfoldKey, unfoldMoved, unfoldPick, unfoldSlots } from "../core/table/stack-unfold.mjs";
import { route } from "../runtime/router.mjs";
import { shownName } from "../runtime/table/shown-name.mjs";
import { theaterActive } from "../runtime/table/theater-state.mjs";
import { muteMenuOutline } from "./menu-outline.mjs";
import { stackOf, tokensAt } from "./menu-stack.mjs";
import { closeMenu, menu, openTargetMenu } from "./pointer-menu.mjs";
import { exclusive, placing } from "./pointer.mjs";
import { replayHover } from "./pointer-mouse.mjs";
import { aiming, neverAimedAt } from "./stack-objects.mjs";
import { registerUnfoldSetting, unfoldOn as on } from "./stack-unfold-on.mjs";
import { hoveredDoorId, thingHovered, thingPrimary, thingsAt, thingsStand, thingTarget } from "./stack-unfold-things.mjs";
import { bodyOf, buildView, destroyView, labelOf, placeView, refreshBadges } from "./stack-unfold-view.mjs";

/** Room kept under the top of the window, in screen pixels: the scene's navigation bar lies there. */
const TOP_MARGIN_PX = 56;
/** How often an open pile asks whether its things are still there (STK-98). */
const THINGS_MS = 200;

/**
 * The open pile: `{ key, items (bottom first: `{ id, token, object }` or `{ id, thing, from }`), under (its tokens' key), slots, chips, layer,
 * label, unveil, picked, at, moved, inside, goal, progress, timer, press (the press being held, if it began on the pile), pinned (a
 * menu is open over it), asked (when its things were last looked for) }`.
 */
let pile = null;
let rest = null;
/** The pointer's last place over the board, in client pixels; null elsewhere. */
let last = null;

const scenePoint = at => canvas.canvasCoordinatesFromClient(at);

/** The mouse is doing something else: an area or a token being placed, another layer's tool. */
const busy = () => !on() || theaterActive() || !canvas?.ready || !!placing || !canvas.tokens.active
  || !!canvas.tokens._movementPlanningContext || !!canvas.tokens._placementContext;
/** Nothing unfolds then, nor under an open menu (a pile already unfolded waits under its own menu, `pinned`). */
const blocked = () => busy() || !!menu?.isConnected;

/** In an aim the pile is what can be aimed at: the creatures and an object marked attackable (STK-103), no thing nor other object. */
const unaimable = item => !!item.thing || (item.object && neverAimedAt(item.token.document));

/**
 * What lies under a point of the scene, the lowest first: the tokens, and outside an aim what a neighbour module declares under them,
 * in the order of the menu's portraits, the objects lowest (`pileOf`). Empty when there is no pile: no creature there, or a single element.
 */
function pileAt(point) {
  const tokens = tokensAt(point);
  if ( !tokens.length ) return [];
  const things = aiming() ? [] : thingsAt(point).filter(thing => !tokens.includes(thing.body));   // a token has one chip
  const elements = [
    ...tokens.map(t => ({ id: t.document.id, elevation: t.document.elevation, sort: t.document.sort, token: t, object: isUnpilotedObject(t.document) })),
    ...things.map(thing => ({ id: thing.id, elevation: thing.elevation ?? -Infinity, thing }))
  ];
  const items = pileOf(aiming() ? elements.filter(e => !unaimable(e)) : elements);
  if ( !items.length ) return [];
  // The chip of a thing that is no token starts from where the column stands, one square wide.
  const anchor = lowest(items).center, grid = canvas.grid.size;
  for ( const item of items ) if ( !bodyOf(item) ) item.from = { x: anchor.x, y: anchor.y, w: grid, h: grid };
  return items;
}
const keyOf = items => unfoldKey(items.map(item => item.id));
/** The tokens under a point, whatever their order: the pile holds while the pointer stays on the same ones. */
const underKey = point => unfoldKey(tokensAt(point).map(t => t.document.id).sort());
/** The lowest creature of a pile: where the column stands, and what a height is counted from. */
const lowest = items => standingOn(items).token;

/** The chips' places for these elements: one column on the lowest creature's centre, kept under the top of the window. */
function slotsOf(items) {
  const anchor = lowest(items).center, grid = canvas.grid.size;
  const ceiling = scenePoint({ x: 0, y: canvas.app.view.getBoundingClientRect().top + TOP_MARGIN_PX }).y;
  return unfoldSlots(items.map(item => ({ id: item.id, x: anchor.x, y: anchor.y, w: bodyOf(item)?.w ?? grid, h: bodyOf(item)?.h ?? grid })),
    { grid, zoom: canvas.stage.scale.x, ceiling });
}

/** What the engine's mouse reads changed (the picked chip, the pointer in or out): its previews follow. */
function changed() {
  if ( pile ) pile.label.text = labelOf(pile.items[pile.picked], lowest(pile.items), pile.chips[pile.picked].badge);
  replayHover(true);
}

function tick() {
  if ( !pile ) return;
  const gone = pile.layer.destroyed || pile.items.map(bodyOf).some(token => token && (token.destroyed || !token.visible));
  if ( gone || busy() || (aiming() && pile.items.some(unaimable)) ) return close();
  const now = performance.now();
  if ( (now - pile.asked) > THINGS_MS ) {
    pile.asked = now;
    if ( !thingsStand(pile.items.filter(item => item.thing).map(item => item.thing)) ) return close();
    if ( refreshBadges(pile) ) changed();
  }
  // A menu opened from a chip: the pile waits under it as it is, and reads the pointer again when the menu closes.
  const under = !!menu?.isConnected;
  if ( under && !pile.pinned ) {
    if ( !pile.inside ) return close();
    clearTimeout(pile.timer);
    Object.assign(pile, { pinned: true, timer: null, goal: 1 });
  }
  else if ( !under && pile.pinned ) unpin();
  const dt = canvas.app.ticker.deltaMS / U.openMs;
  pile.progress = Math.clamp(pile.progress + (pile.goal ? dt : -dt), 0, 1);
  if ( !pile.goal && !pile.progress ) return close();
  placeView(pile, dt);
}

/** Folds the pile at once. */
function close() {
  if ( !pile ) return;
  const was = pile;
  pile = null;
  clearTimeout(was.timer);
  canvas?.app?.ticker?.remove(tick);
  destroyView(was);
  muteMenuOutline(false);
  changed();
}

/** The pointer has rested: unfolds the pile under it, if there is one. */
function open() {
  rest = null;
  if ( !last || blocked() ) return;
  const point = scenePoint(last);
  const items = pileAt(point);
  if ( !items.length || (pile && pile.inside) ) return;
  // The pointer is on a door's icon. With a chip, the door is the one picked, as Foundry has it; with none (no menu for this user),
  // nothing unfolds: a click there stays the door's. In an aim the creatures under the icon unfold: a door cannot be aimed at.
  const door = aiming() ? null : hoveredDoorId();
  if ( door && !items.some(item => item.thing?.id === door) ) return;
  close();
  const hovered = items.findIndex(item => door ? (item.thing?.id === door) : (!!item.token && (item.token === canvas.tokens.hover)));
  pile = { ...buildView(items, slotsOf(items)), key: keyOf(items), under: underKey(point), items, picked: openingPick(items, hovered),
    at: { ...last }, moved: false, inside: true, goal: 1, progress: 0, timer: null, asked: performance.now() };
  canvas.app.ticker.add(tick);
  muteMenuOutline(true);
  changed();
}

/** Reads the pointer's last place: is it on the pile, and on which chip. */
function track() {
  const grid = canvas.grid.size;
  const point = last ? scenePoint(last) : null;
  const under = point ? unfoldPick(pile.slots, point, U.edge * grid) : -1;
  const inside = !!point && ((under >= 0) || unfoldHolds(pile.slots, point, { edge: U.edge * grid, pad: U.hold * grid }) || (underKey(point) === pile.under));
  const was = { inside: pile.inside, picked: pile.picked };
  pile.inside = inside;
  if ( inside ) {
    clearTimeout(pile.timer);
    pile.timer = null;
    pile.goal = 1;
    pile.moved ||= unfoldMoved(pile.at, last, U.slop);
    pile.picked = unfoldChoice({ picked: pile.picked, under, moved: pile.moved, keepTop: U.keepTop });
  }
  else pile.timer ??= setTimeout(() => { if ( pile ) pile.goal = 0; }, U.closeMs);
  if ( (was.inside !== pile.inside) || (was.picked !== pile.picked) ) changed();
}

/** The menu over the pile closed, or a press on the board is closing it: the pile follows the pointer again. */
function unpin() {
  pile.pinned = false;
  track();
}

/** A press: kept with the pile, to tell a click whose hand shakes from a drag (`onMove`). Heard before the engine's own listener. */
function onDown(event) {
  if ( pile ) pile.press = pile.inside ? { x: event.clientX, y: event.clientY, event } : null;
}

/** The pointer moved: the pile opens after a rest, holds while the pointer is on it, and folds a moment after it left. */
function onMove(event) {
  const board = !!canvas?.ready && (event.target === canvas.app?.view);
  last = board ? { x: event.clientX, y: event.clientY } : null;
  clearTimeout(rest);
  rest = null;
  if ( !pile ) {
    if ( board && !event.buttons && !blocked() ) rest = setTimeout(open, U.restMs);
    return;
  }
  if ( pile.pinned ) return;
  if ( event.buttons ) {
    // A button is held. A press the engine kept from Foundry drags nothing: the pile waits for the release as it is. Any other press
    // is a click until the pointer has really moved; then it is a drag, a ruler or a pan, and the pile folds.
    const press = pile.press;
    if ( press && last && (press.event.defaultPrevented || !unfoldMoved(press, last, U.slop)) ) return;
    return close();
  }
  pile.press = null;
  track();
  if ( pile && !pile.inside && board && !blocked() ) rest = setTimeout(open, U.restMs);   // another pile, maybe
}

/** The token of the chip under the pointer (its document) while the pile is unfolded and the pointer on it; null otherwise. */
export function unfoldedToken() {
  return (pile && pile.inside && pile.goal) ? (pile.items[pile.picked].token?.document ?? null) : null;
}

/** The same, once the pointer has moved to choose that chip: null while the pile has just opened with it picked by itself (STK-31). */
export const chosenToken = () => (pile?.moved ? unfoldedToken() : null);

/**
 * What the chip under the pointer stands for when it is no token (a chest, a trap a neighbour module declares there); null otherwise.
 * The engine's mouse then has no token under it, whatever Foundry hovers, and previews nothing.
 */
export function unfoldedThing() {
  return (pile && pile.inside && pile.goal) ? (pile.items[pile.picked].thing ?? null) : null;
}

/**
 * A click on the chip of a thing, read as the scene has it now for the token in hand; nothing when it is no longer there. A left click
 * runs at once the entry marked as the element's own left click (`thingPrimary`: a door's « Open » or « Close », what a neighbour
 * marks so; for the GM with no token in hand, the core's click on the door); any other click, or with no such entry, opens its menu.
 */
export function clickThing(event, thing) {
  const target = thingTarget(thing);
  if ( !target ) return;
  const direct = (event.button === 0) ? thingPrimary(target) : null;
  if ( !direct ) return openTargetMenu(event, target, stackOf(thing.point, target), thing.point, { named: true });
  closeMenu();
  exclusive(() => direct.run(event));
}

/**
 * A press on the board. True when it is about a chip of the unfolded pile and must not reach Foundry, which would act on what really
 * lies under the pointer; a plain left click then selects the chip's token when this user may (`attacks(document)`: is that click
 * the engine's click attack instead?); the chip of a thing selects nothing (`unfoldedThing`, `clickThing` at the release). False
 * when the pile is not concerned — or when the chip's token, or its door, is the very one Foundry has under the pointer: the press
 * does the same without the pile, the drag included.
 */
export function unfoldPress(event, attacks=() => false) {
  if ( pile?.pinned ) {   // this press on the board has just closed the menu the pile waited under
    last = { x: event.clientX, y: event.clientY };
    unpin();
  }
  const thing = unfoldedThing();
  if ( thing ) return !thingHovered(thing);
  const doc = unfoldedToken();
  if ( !doc || (doc === (canvas.tokens.hover?.document ?? null)) ) return false;
  if ( (event.button === 0) && doc.isOwner && !attacks(doc) ) doc.object?.control({ releaseOthers: !event.shiftKey });
  return true;
}

/** For the bench: the unfolded pile as this client has it, or null. Names as this user reads them, bottom first. */
export function unfoldedNow() {
  if ( !pile ) return null;
  const tokens = pile.items.filter(item => item.token).map(item => item.token);
  return { ids: pile.items.map(item => item.id), names: pile.items.map(({ token, thing }) => (token ? shownName(token) : thing.name)), picked: pile.items[pile.picked].id,
    things: pile.items.filter(item => item.thing).map(item => item.id), objects: pile.items.filter(item => item.object).map(item => item.id),
    alphas: pile.chips.map(c => c.face.alpha), badges: pile.chips.map(c => (c.badge ? { label: c.badge.label, img: c.badge.img, drawn: c.badge.view.visible } : null)),
    bodies: pile.items.map(item => bodyOf(item)?.id ?? null), hiddenBodies: pile.items.map(item => (bodyOf(item)?.mesh?.renderable === false)),
    inside: pile.inside, open: pile.progress, label: pile.label.visible ? pile.label.text : null,
    slots: pile.slots.map(s => ({ ...s })), pinned: !!pile.pinned, real: tokens.map(t => ({ x: t.document.x, y: t.document.y, drawn: t.mesh?.renderable ?? null })),
    rings: pile.chips.map(c => !!c.token && (c.face.object === c.token)), ring: pile.chips[pile.picked].ring.line?.color ?? null };
}

export function registerStackUnfold() {
  registerUnfoldSetting();
  route("ready", () => {
    document.addEventListener("pointermove", onMove, { capture: true, passive: true });
    window.addEventListener("pointerdown", onDown, { capture: true, passive: true });
  }, { always: true, label: "dynamic stack: listener not attached" });
  // A token of the pile moved, changed or left: the picture would lie.
  const stale = doc => { if ( pile?.items.some(item => bodyOf(item)?.document === doc) ) close(); };
  route("updateToken", stale, { always: true, label: "dynamic stack: not folded" });
  route("deleteToken", stale, { always: true, label: "dynamic stack: not folded" });
  // A door of the pile opened, closed or left: its chip would lie.
  const staleDoor = doc => { if ( pile?.items.some(item => item.thing?.id === doc.uuid) ) close(); };
  route("updateWall", staleDoor, { always: true, label: "dynamic stack: not folded" });
  route("deleteWall", staleDoor, { always: true, label: "dynamic stack: not folded" });
  route("canvasTearDown", () => { close(); }, { always: true, label: "dynamic stack: not folded" });
}
