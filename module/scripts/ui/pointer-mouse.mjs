/**
 * The engine's mouse: left and right clicks on the canvas, path preview and cursor on hover, Dash, recall,
 * teleportation, keys. Extracted from ui/pointer.mjs.
 */

import { forwardsIssue } from "../core/engine/forced.mjs";
import { holdsGroundPress } from "../core/movement/ground-click.mjs";
import { clickThrows } from "../core/attack/attack.mjs";
import { typingIn } from "../core/support/typing.mjs";
import { MODULE_ID } from "../constants.mjs";
import { positionOf, canBeThrown } from "../adapter/turn/turn.mjs";
import { planPath, previewPath, cellUnder, stairsEntry, stairsDestinations } from "../adapter/movement/movement.mjs";
import { teleportReadout } from "../core/movement/movement.mjs";
import { movementCap, reachCells, basicAttack, moveTo, approaches, contactAction, contactRefusal, planeRefusal, rangeStatus, teleportRange, currentTeleport, teleportClick, dashStrike, dashRefusal, dashPreview, gapCells, tooHighFor } from "../runtime/engine/actions.mjs";
import { pocketedFamiliar, recallFamiliar, recallRefusal } from "../runtime/summons/familiar.mjs";
import { leapProblem } from "../runtime/spells/projectiles.mjs";
import { chainOf, chainLimit, chainOutliers } from "../adapter/spells/chain.mjs";
import { tetherOfActivity, tetheredToken } from "../adapter/spells/tether.mjs";
import { askAnyway, closeLegalityDialogs, openLegalityDialogs } from "../runtime/turn/turn.mjs";
import { isUnpilotedObject } from "../adapter/table/unpiloted-object.mjs";
import { doorState, setDoorOpen } from "../runtime/movement/doors.mjs";
import { cleaveCandidates } from "../adapter/attack/mastery.mjs";
import { cancelPendingRoll, pendingRoll } from "../runtime/engine/cancel.mjs";
import { loc } from "../runtime/shared.mjs";
import { shownName } from "../runtime/table/shown-name.mjs";
import { endUsage } from "../runtime/engine/lifecycle.mjs";
import { fireTargetAt, igniteWithActivity } from "../runtime/areas/flammable.mjs";
import { showHitChance, showSaveChance, hideHitChance, showBadge, hitChanceShown } from "./hitchance.mjs";
import { showAttackLine } from "./attack-line.mjs";
import { floatNotice } from "./feedback.mjs";
import { pendingTargeting, actingToken, busy, dashing, engageWith, exclusive, finishGroup, inCombat, interruptWalk, markTargeting, openRecall, pickTarget, picking, placing, promptTargeting, recalling, setReticleRefused, setting, stopTargeting, targetTypeRefusal, targeting } from "./pointer.mjs";
import { closeMenu, menu, openMenu, openTargetMenu } from "./pointer-menu.mjs";
import { doorEntries, hoveredDoor, stairsEntries } from "./menu-entries-place.mjs";
import { hasSelfMenu } from "./menu-entries-self.mjs";
import { doorTarget, entriesOf, squareTarget, tokenTarget } from "./menu-target.mjs";
import { stackOf, targetBelow } from "./menu-stack.mjs";
import { aimedToken } from "./aim-stack.mjs";
import { aimOver } from "./stack-objects.mjs";
import { clickThing, unfoldedThing, unfoldedToken, unfoldPress } from "./stack-unfold.mjs";
import { clearTargets } from "./pointer-offers.mjs";
import { hasActorMenu, menuGesture, pressOpensHud, pressOpensMenu, rightClickToFoundry } from "./actor-menu.mjs";
import { mayOpenHud, toggleTokenHud } from "./token-hud.mjs";
import { opensPlaceMenuWithoutToken, opensTokenMenuWithoutToken } from "../core/table/actor-menu.mjs";
import { hasHudColumn } from "./menu-hud-column.mjs";
import { claimedByNeighbour } from "./click-claim.mjs";
import { clickAttackTarget, hoverStrike } from "./click-attack.mjs";
import { endDeafHover } from "./stale-hover.mjs";

/** #460, MNU-32: one's own token opens its menu when it has an entry, or, with « Menu only with Shift », for the HUD column alone. */
const ownMenu = token => hasSelfMenu(token) || (rightClickToFoundry() && hasHudColumn(token));

/* -------------------------------------------- */
/*  Mouse                                       */
/* -------------------------------------------- */

const onBoard = event => !!canvas.ready && (event.target === canvas.app?.view);
const plain = event => !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey;
/** An attack click accepts Alt and Ctrl: these are dnd5e's Advantage and Disadvantage keys (§15.1). */
const attackClick = event => !event.shiftKey && !event.metaKey;

/** Is a dnd5e Advantage or Disadvantage key (configurable in its shortcuts) held? */
function keyHeld(event, action) {
  try { return !!event && dnd5e.utils.areKeysPressed(event, action); }
  catch { return false; }
}

/**
 * The keys that the roll will read: those held now (dnd5e also consults the keyboard at the time of the
 * roll) and, in aim mode, those of the click that chose the action (sheet, action bar), which the suspended
 * use carries along to the roll.
 */
function heldKeys(event) {
  const origin = targeting?.usage?.[0]?.event;
  return {
    advantage: keyHeld(event, "skipDialogAdvantage") || keyHeld(origin, "skipDialogAdvantage"),
    disadvantage: keyHeld(event, "skipDialogDisadvantage") || keyHeld(origin, "skipDialogDisadvantage")
  };
}
const selecting = () => canvas.tokens?.active && (ui.controls?.tool?.name ?? game.activeTool ?? "select") === "select";
const scenePoint = event => canvas.canvasCoordinatesFromClient({ x: event.clientX, y: event.clientY });

function clickMoveAllowed() {
  const mode = setting("clickToMove");
  return (mode === "always") || ((mode === "combat") && inCombat());
}

export let down = null;
const LONG_PRESS_MS = 350;
/** Beyond this distance between the press and the release, it is a drag. */
const CLICK_SLOP_PX = 6;

function swallow(event) {
  event.stopImmediatePropagation();
  event.preventDefault();
}

/** An aim that waits for a player click (target, projectiles or group, Dash, familiar recall); not the placing of an area. */
const aimingByClick = () => !!(targeting || picking || dashing || recalling);

/** Close the current aim; a multiple aim also releases the targets already chosen. */
function cancelAiming() {
  // §636: the use this aiming belonged to is given up, at once.
  const aimed = pendingTargeting()?.activity;
  if ( aimed ) endUsage(aimed, "cancelled");
  if ( picking ) clearTargets();
  stopTargeting();
}

/** A pending action that a right click would cancel (outside aim mode): legality dialog, roll not yet made. */
export const cancellable = () => (openLegalityDialogs().length > 0) || !!pendingRoll();

/** Right click (§15.1): the legality dialog closes ("Give up"), or the roll not yet made is cancelled. */
async function cancelInProgress() {
  if ( await closeLegalityDialogs() ) return ui.notifications.info(loc("Visee.Annulee"));
  await cancelPendingRoll();
}

/**
 * The core is planning a movement (dnd5e's native teleportation, §16.10: Token#planMovement sets
 * `canvas.tokens._movementPlanningContext`): its clicks validate the destination, the engine's mouse steps aside.
 */
const corePlanning = () => !!canvas?.tokens?._movementPlanningContext;

/**
 * #470 (MNU-68): the GM's right press on a token, none selected, held back from Foundry until it is known to be a click. The core acts
 * at the press (selection, Token HUD, then the drag that pans the map): a pointer that moves away, or a press that lasts, gets its
 * press back as it was and Foundry does the rest, pan included. A click never reaches Foundry: no selection to undo.
 * MOV-184: the same for a left press on a free square that Foundry would answer by deselecting the token about to walk; the selection
 * box and the ping are Foundry's, from the press handed back.
 */
let heldPress = null;
let handingBack = false;
function holdPress(event) {
  dropHeldPress();
  const { pointerId, pointerType, isPrimary, clientX, clientY, screenX, screenY, button, buttons, shiftKey, ctrlKey, altKey, metaKey } = event;
  const press = { bubbles: true, cancelable: true, composed: true, view: window, pointerId, pointerType, isPrimary, clientX, clientY,
    screenX, screenY, button, buttons, shiftKey, ctrlKey, altKey, metaKey };
  const onMove = move => { if ( Math.hypot(move.clientX - clientX, move.clientY - clientY) > CLICK_SLOP_PX ) handBackPress(); };
  // On the window: before the canvas reads this same move, so that the token is still the one under the pointer.
  window.addEventListener("pointermove", onMove, true);
  heldPress = { press, onMove, timer: setTimeout(handBackPress, LONG_PRESS_MS) };
}
function dropHeldPress() {
  if ( !heldPress ) return null;
  const { press, onMove, timer } = heldPress;
  heldPress = null;
  clearTimeout(timer);
  window.removeEventListener("pointermove", onMove, true);
  return press;
}
function handBackPress() {
  const press = dropHeldPress();
  down = null;   // no longer the engine's click
  if ( !press || !canvas.ready ) return;
  handingBack = true;
  try { canvas.app.view.dispatchEvent(new PointerEvent("pointerdown", press)); }
  finally { handingBack = false; }
}

export function onPointerDown(event) {
  if ( handingBack ) return;
  dropHeldPress();
  // §67 ter: while aiming a teleportation, a left click on the ground chooses the destination (the core only accepts a drag
  // of the token, which stays possible: a click on the token itself is left to the core).
  const tp = currentTeleport();
  if ( tp && corePlanning() && (event.button === 0) && onBoard(event) && (hoveredToken()?.id !== tp.token.id) ) {
    down = null;
    clearPreview();   // #548: the distance read at the cursor goes with the choice, without waiting for the mouse to move
    teleportClick(scenePoint(event));
    return;
  }
  // §884: a right click gives the jump up, like Escape and like every other aim (the core's planning ignores it). A right drag still
  // pans the map, and a token being dragged to its destination is the core's.
  if ( tp && corePlanning() && (event.button === 2) && onBoard(event) && !(event.buttons & 1) ) {
    down = { x: event.clientX, y: event.clientY, button: 2, jump: true };
    if ( hoveredToken() ) swallow(event);   // no Token HUD under the jump given up
    return;
  }
  if ( corePlanning() || placing ) { down = null; return; }
  if ( menu && !menu.contains(event.target) ) closeMenu();
  hideHitChance();
  lastHoverKey = null;
  down = null;
  if ( !onBoard(event) ) return;
  if ( event.button === 1 ) return middleDown(event);
  if ( ![0, 2].includes(event.button) ) return;
  // `me`: the token in hand at the press. With no token in hand (except #470: the GM, no token selected), the core takes the right click on a token (it selects it and opens
  // its HUD); on release, this token is in hand, but the engine does not open its menu on top (feedback of 2026-10-18).
  // `keys`: the modifier keys at the press — the token menu opens on them, even if Shift is released before the button (#460).
  down = { x: event.clientX, y: event.clientY, button: event.button, at: Date.now(), me: actingToken()?.id ?? null,
    keys: pressKeys(event) };
  if ( aimingByClick() || ((event.button === 2) && cancellable()) ) return swallow(event);
  // Dynamic stack (ui/stack-unfold.mjs): a press on a chip of the dynamic stack is about that chip's token; Foundry never sees it.
  const piled = unfoldPress(event, chip => !!actingToken() && selecting() && attackClick(event) && !!clickAttackTarget(actingToken(), chip, scenePoint(event)));
  if ( piled ) swallow(event);
  if ( piled && unfoldedThing() ) { down.thing = selecting() ? unfoldedThing() : null; return; }   // the chip of a chest, a trap: its own click at the release
  if ( !piled && (event.button === 0) && claimedByNeighbour(event) ) { down.claimed = true; return; }   // §39.3 (ui/click-claim.mjs): not the engine's
  const me = actingToken();
  const hover = hoveredToken();
  // Right click on one's own grappled token or controlled object: the menu (Escape, Dismiss) instead of the core's HUD.
  if ( me && (hover === me) && (event.button === 2) && pressOpensMenu(event, me) && selecting() && clickTarget(event, me) ) return swallow(event);
  // §18.24: right click on a door, a token in hand — the door menu instead of the core's lock (GM).
  if ( me && !hover && (event.button === 2) && plain(event) && selecting() && hoveredDoor() ) return swallow(event);
  // #470 (MNU-62): the GM with no token in hand, a plain right-click on a door that has a menu entry — the engine takes the press
  // (the core locks the door at the press), the menu opens at the release. With no entry, the core keeps its quick lock.
  if ( !me && !hover && gmPlaceClick(event) && hoveredDoor() && clickTarget(event, null) ) return swallow(event);
  // #470 (MNU-66): the same on a token, none selected (several: Foundry's click) — the engine holds the press and opens its menu at the release of a click.
  if ( !me && hover && gmTokenClick(event, hover) ) {
    down.handless = hover.id;
    if ( !piled ) holdPress(event);
    return swallow(event);
  }
  // §18.25: left click on a door, when a click moves — step up, then open or close it, not open it from afar.
  if ( me && !hover && (event.button === 0) && plain(event) && selecting() && hoveredDoor() && clickMoveAllowed() ) return swallow(event);
  if ( holdsGroundPress({ releases: game.settings.get("core", "leftClickRelease"), clickMoves: clickMoveAllowed(), hasToken: !!me,
    selecting: !!selecting(), overToken: !!hover, overNote: !!canvas.notes?.hover, button: event.button, plain: plain(event) }) ) {
    canvas.tokens.hud?.close();   // what Foundry's click does besides deselecting
    holdPress(event);
    return swallow(event);
  }
  if ( !me || !hover || (hover === me) || !selecting() ) return;
  // The engine takes this click: no selection of the targeted token (GM), no token HUD.
  if ( ((event.button === 2) && pressOpensMenu(event, hover)) || ((event.button === 0) && attackClick(event) && clickAttackTarget(me, hover, scenePoint(event))) ) swallow(event);
}

export function onPointerUp(event) {
  const start = down;
  down = null;
  dropHeldPress();
  if ( start?.jump && (event.button === 2) && corePlanning() && currentTeleport()
    && (Math.hypot(event.clientX - start.x, event.clientY - start.y) <= CLICK_SLOP_PX) ) {
    canvas.tokens._cancelMovementPlanning();
    clearPreview();
    return ui.notifications.info(loc("Visee.Annulee"));
  }
  if ( corePlanning() || placing || start?.jump ) return;
  if ( !start || (start.button !== event.button) || !onBoard(event) ) return;
  if ( Math.hypot(event.clientX - start.x, event.clientY - start.y) > CLICK_SLOP_PX ) return;   // it was a drag
  // A long press is the core's ping (500 ms): it is not a movement order.
  if ( !aimingByClick() && ((Date.now() - start.at) > LONG_PRESS_MS) ) return;
  if ( start.thing ) return clickThing(event, start.thing);
  if ( start.claimed ) { if ( busy && selecting() && actingToken() ) interruptWalk(actingToken()); return; }   // §99: it still stops a walk
  if ( start.button === 1 ) return middleUp(event, start);
  if ( !targeting && !picking && (event.button === 2) && cancellable() ) return exclusive(cancelInProgress);
  const hover = hoveredToken();
  const left = event.button === 0;

  // Right click during an aim: it closes.
  if ( !left && aimingByClick() ) {
    cancelAiming();
    return ui.notifications.info(loc("Visee.Annulee"));
  }
  if ( dashing ) return dashTo(scenePoint(event));
  if ( recalling ) return recallTo(scenePoint(event));
  if ( picking ) return pickTarget(hover);
  if ( targeting ) {
    // §189: no creature under the mouse — an oil puddle, a web, for a fire action (a token on the area takes precedence).
    if ( !hover ) {
      const aim = fireTargetAt(targeting.token, targeting.activity, scenePoint(event));
      if ( !aim ) return;
      if ( aim.refused ) return floatNotice(targeting.token, loc("Retour.HorsDePortee"), "refused");
      const { token, activity, usage } = targeting;
      stopTargeting();
      return exclusive(() => igniteWithActivity(token, activity, usage, aim.zone));
    }
    // §411 (issue #44, batch 4): a refused target (out of range, wrong type, impossible bounce) is no longer a lost click — the
    // gesture goes off, and the legality window says what is wrong (Give up, or do it anyway: the GM is warned). The red
    // reticle stays the preview.
    const { token, activity, usage } = targeting;
    stopTargeting();
    return exclusive(() => targetingEngage(token, hover, activity, { usage, event }));
  }

  const me = actingToken();
  if ( !me && !hover && gmPlaceClick(event) ) return openAt(event, clickTarget(event, null));
  if ( !me && hover && (start.handless === hover.id) ) {
    if ( !doubleRightOnToken(hover, null) ) return openAt(event, clickTarget(event, null, start.keys));   // MNU-04
    closeMenu();
    return hover.sheet?.render(true);
  }
  if ( !me || !selecting() ) return;
  const struck = (left && attackClick(event)) ? clickAttackTarget(me, hover, scenePoint(event)) : null;   // §813: never a dead creature
  // §99: the token is still walking — a left click on the ground sends it elsewhere, on an enemy makes it attack there, any other
  // click stops it on the spot.
  if ( busy ) {
    const point = scenePoint(event);
    if ( struck ) {
      if ( interruptWalk(me, () => engageWith(me, struck, basicAttack(me.actor).activity, { event, clicked: true })) ) return;
    }
    else if ( left && !hover && plain(event) && clickMoveAllowed() ) {
      if ( interruptWalk(me, () => moveTo(me, point)) ) { lastHoverKey = null; return; }
    }
    else if ( interruptWalk(me) ) return;
  }
  if ( left ) {
    if ( struck ) return exclusive(() => engageWith(me, struck, basicAttack(me.actor).activity, { event, clicked: true }));
    const door = (!hover && plain(event) && clickMoveAllowed()) ? hoveredDoor() : null;
    if ( door ) return exclusive(() => setDoorOpen(me, door, doorState(door) !== "open"));
    // §41.2: a staircase — it is taken with a click (a single level at the end), or the level is chosen (elevator). Like any
    // click on the ground, only if click-to-move is active (decision of 2026-10-16); the right click always offers it.
    const steps = (!hover && plain(event) && clickMoveAllowed()) ? stairsEntries(me, scenePoint(event)) : [];
    if ( steps.length === 1 ) { lastHoverKey = null; return exclusive(() => steps[0].run(event)); }
    if ( steps.length > 1 ) return openMenu(event, steps);
    if ( !hover && plain(event) && clickMoveAllowed() ) { lastHoverKey = null; return exclusive(() => moveTo(me, scenePoint(event))); }
    return;
  }
  // Issue #460: on a token, its menu opens on the right-click its setting asks for (Shift + right-click on an actor with that
  // gesture, no right-click at all with the middle click); a cell or a door keeps the plain right-click.
  if ( hover ? !pressOpensMenu(start.keys, hover) : !plain(event) ) return;
  const target = clickTarget(event, me, start.keys);
  if ( doubleRightOnToken(hover, me, (target?.document !== hover) ? target : null) ) {
    closeMenu();
    return hover.sheet?.render(true);
  }
  if ( (hover === me) && (start.me !== me.id) ) return;   // the core took this click: selection and HUD
  openAt(event, target);
}

/**
 * What a right-click (or the middle click that opens the menu) is about, or null when it is Foundry's: the element under the pointer;
 * when that one has no menu — one's own token with nothing to offer, an open door for the GM — the next one below that this press opens
 * (MNU-106). An object the engine does not pilot with nothing to offer gives way too, to the square when nothing else is there; so does its
 * own chip of an unfolded pile, to the square alone (MNU-04). `keys`: the button and modifier keys of the press.
 */
function clickTarget(event, me, keys=event) {
  const target = targetUnder(event, me);
  const object = (target.kind === "token") && (target.document !== me) && isUnpilotedObject(target.document);
  const empty = (target.kind === "token") ? (object ? !entriesOf(target).length : ((target.document === me) && !ownMenu(me)))
    : (target.kind === "door") && !doorEntries(me, target.wall).length;
  if ( !empty ) return target;
  const opens = other => (other.kind !== "token") ? (plain(keys) && (keys.button === 2))
    : me ? pressOpensMenu(keys, other.document) : gmTokenClick(keys, other.document);
  const below = (object && unfoldedToken()) ? null : targetBelow(scenePoint(event), target, opens);
  return below ?? (object ? squareTarget(scenePoint(event), me) : null);
}

/** Opens the menu of a target, with the portraits of what lies under the same point (MNU-101). */
function openAt(event, target) {
  // Opened from a chip of the dynamic stack, the menu names what it is about (the portraits are cut there); a square has no name.
  if ( target ) openTargetMenu(event, target, stackOf(scenePoint(event), target), null, { named: (target.kind !== "square") && !!(unfoldedToken() || unfoldedThing()) });
}

/** What a right-click is about: the token under the pointer, else the door, else the square; seen by `me` (null: #470, no token in hand). */
function targetUnder(event, me) {
  const hover = hoveredToken();
  if ( hover ) return tokenTarget(hover, me);
  const door = hoveredDoor();
  return door ? doorTarget(door, me) : squareTarget(scenePoint(event), me);
}

/** #470: is this a plain right-click of the GM with no token in hand, select tool (MNU-60)? */
const gmPlaceClick = event => opensPlaceMenuWithoutToken({ isGM: game.user.isGM, hasToken: !!actingToken(), selecting: !!selecting(),
  button: event.button, shiftKey: event.shiftKey, ctrlKey: event.ctrlKey, altKey: event.altKey, metaKey: event.metaKey });

/** #470: does this press of the GM with no token selected open the engine's menu of `token` (MNU-66, MNU-68)? */
const gmTokenClick = (event, token) => opensTokenMenuWithoutToken({ isGM: game.user.isGM, selected: canvas.tokens.controlled.length,
  placement: !!canvas.regions?._placementContext || !!canvas.tokens?._placementContext,   // #532: a creature being placed too — the right click is the core's (it gives the placement up)
  selecting: !!selecting(), actor: hasActorMenu(token), gesture: menuGesture() }, event);

/** The button and modifier keys of a press, kept until its release (#460: the menu opens on the keys held at the press). */
const pressKeys = event => ({ button: event.button, shiftKey: event.shiftKey, ctrlKey: event.ctrlKey, altKey: event.altKey,
  metaKey: event.metaKey });

/**
 * MNU-14: a middle press on the board. With the middle click chosen, on an actor's token, the engine takes it (nothing else for
 * Foundry, no browser auto-scroll) and opens the menu at the release; one's own token not in hand is taken in hand first.
 * Anything else (another gesture, no token under the pointer, an aiming in progress) is left alone.
 */
function middleDown(event) {
  if ( aimingByClick() || !selecting() ) return;
  const hover = hoveredToken();
  if ( pressOpensHud(event) ) return hudDown(event, hover);
  if ( menuGesture() !== "middle" ) return;
  if ( !hover || !pressOpensMenu(event, hover) ) return;
  if ( !actingToken() && hover.isOwner ) hover.object?.control({ releaseOthers: true });
  const me = actingToken();
  if ( !me || !clickTarget(event, me) ) return;
  down = { x: event.clientX, y: event.clientY, button: 1, at: Date.now(), me: me.id, keys: pressKeys(event) };
  swallow(event);
}

/** MNU-14: the release of a middle press the engine took — the token's menu, or one's own token's. */
function middleUp(event, start) {
  const me = actingToken();
  const hover = hoveredToken();
  if ( start.hud ) return hudUp(event, start, hover);
  if ( !me || (me.id !== start.me) || !hover || !selecting() || !pressOpensMenu(start.keys, hover) ) return;
  openAt(event, clickTarget(event, me, start.keys));
}

/** MNU-17: the middle press on a token whose Token HUD this user may open — the engine takes it; any other is left alone. */
function hudDown(event, hover) {
  if ( !hover || !mayOpenHud(hover, event) ) return;
  down = { x: event.clientX, y: event.clientY, button: 1, at: Date.now(), me: null, keys: pressKeys(event), hud: hover.id };
  swallow(event);
}

/** MNU-17: its release on the same token — Foundry's Token HUD opens there, or closes. */
function hudUp(event, start, hover) {
  if ( (hover?.id !== start.hud) || aimingByClick() || !selecting() || !mayOpenHud(hover, event) ) return;
  toggleTokenHud(hover);
}

/* ---- path preview, in combat ---- */

let lastHoverKey = null;
let previewed = null;

export function clearPreview() {
  if ( previewed ) previewPath(previewed, null);
  previewed = null;
  lastHoverKey = null;
  hideHitChance();
  setCursor(null);
}

/** The canvas is torn down: the preview and the hover have no object any more (nothing to clear). */
export function forgetHover() {
  previewed = null;
  lastHoverKey = null;
}

/**
 * Cursor according to what a click would do (§15.3): move, attack in melee or at range, cast
 * a spell, out of range, impossible. An attribute on `body`, which the stylesheet translates into the
 * module's SVG cursor on the canvas (`#board`). null: Foundry's cursor (or the aim crosshair).
 */
export function setCursor(kind) {
  const wanted = (kind && setting("situationalCursor")) ? kind : null;
  if ( (document.body.dataset.dnd5eCombatCursor ?? null) === wanted ) return;
  if ( wanted ) document.body.dataset.dnd5eCombatCursor = wanted;
  else delete document.body.dataset.dnd5eCombatCursor;
}

/** The token under the mouse. */
/**
 * GM: a double right click on a token opens its configuration — the core's gesture (Token#_onClickRight2), which the engine's menu
 * intercepted as soon as a token was in hand (user's request, 2026-10-18). The first click opens the menu as before;
 * the second, on the same token within the delay, closes it and opens the configuration. The cases the engine does not take
 * (its own token without a menu of its own, a player with no token in hand, several tokens selected) stay with the core, which already
 * does the same. #470: the GM with no token selected is the engine's case too.
 */
const DOUBLE_RIGHT_MS = 400;
let lastRight = null;
function doubleRightOnToken(hover, me, below=null) {
  // MNU-106: `below`, the menu opens on what lies under this token — the engine took the press, so the core sees no double click.
  if ( !game.user.isGM || !hover || ((hover === me) && !hasSelfMenu(me) && !below) ) { lastRight = null; return false; }
  const now = Date.now();
  const double = !!lastRight && (lastRight.id === hover.id) && ((now - lastRight.at) <= DOUBLE_RIGHT_MS);
  lastRight = double ? null : { id: hover.id, at: now };
  return double;
}

/** The hover's key while the pointer is on the chip of a thing of the dynamic stack. */
const THING_HOVER = "unfolded-thing";

function hoveredToken() {
  // MNU-157: over a pile, an open aim reads the token chosen with Tab (ui/aim-stack.mjs). The chip of the dynamic stack first.
  // The chip of a thing (a chest, a trap) is no token: nothing is under the mouse then, whatever Foundry hovers.
  // STK-95, STK-104: with a trap there, an open aim reads the creature standing on it, else the trap when it is marked attackable.
  return unfoldedToken() ?? (unfoldedThing() ? null : aimOver(aimedToken(canvas.tokens.hover?.document ?? null)));
}

/**
 * §16.29: what a click on this creature would give, outside melee (which moves closer) — null if nothing opposes it,
 * otherwise the refusal text ("Out of range", "Out of sight", or the bounce's: "Already targeted…", "… more than 30 ft away").
 */
export function refusalFor(me, hover, activity, usageConfig=null, mode=null) {
  return refusalOf(me, hover, activity, usageConfig, mode)?.text ?? null;
}

/**
 * User's decision (2026-12-19, "only in the targeting"): the attack mode a click in an open targeting (True Strike's enchanted weapon…)
 * picks — "thrown" for a melee weapon with the Thrown property when the creature is beyond its reach but within its long range
 * (core/attack/attack.mjs `clickThrows`), otherwise null (melee, with the approach of §16.29). The plain click on an enemy does not use it:
 * it walks up and strikes. A mode already in the usage config (a neighbour's off hand) is kept.
 */
export function clickAttackMode(me, hover, activity, usageConfig=null) {
  if ( !activity || !hover || (hover === me) || !canBeThrown(activity) ) return null;
  const reach = reachCells(activity);
  const thrown = reachCells(activity, "thrown", { token: me, target: hover });
  if ( !reach || !thrown ) return null;
  const throws = clickThrows({ gap: gapCells(me, hover), reach: reach.normal, thrownLong: thrown.long, canThrow: true,
    chosen: !!usageConfig?.[MODULE_ID]?.attackMode });
  return throws ? "thrown" : null;
}

/**
 * The click on a creature in an open targeting: the targeting's activity, with the mode `clickAttackMode` picks; what the legality window
 * does not see itself goes with the use (§411, `refusalIssues`).
 */
export function targetingEngage(me, hover, activity, { usage=null, event=null }={}) {
  const mode = clickAttackMode(me, hover, activity, usage?.[0]);
  const issues = refusalIssues(me, hover, activity, usage?.[0], { mode });
  return engageWith(me, hover, activity, { usage, event, issues, ...(mode ? { mode } : {}) });
}

/**
 * What an attack by `me` on `hover` would do, like `engage`: a refusal (`refusal`), or the approach (`far`, `plan`), the arrival
 * cell (`posA`) and `outOfReach` when the approach does not arrive. Shared by the canvas hover and the menu hover (#33).
 * @param {object} [options]  `mode`: dnd5e's attack mode ("thrown"…); `usage`: the usage config in aim mode.
 */
export function attackPlanOf(me, hover, activity, { mode=null, usage=null }={}) {
  const refusal = refusalOf(me, hover, activity, usage, mode);
  if ( refusal ) return { refusal };
  const reach = reachCells(activity, mode);
  // §192: in three dimensions — a target on the ceiling is out of reach from the floor, and the approach does not
  // lead there (`tooHigh`).
  const gap = reach ? gapCells(me, hover) : 0;
  const tooHigh = !!reach && approaches(activity, mode) && tooHighFor(me, hover, reach);
  const far = !!reach && (gap > reach.normal) && approaches(activity, mode) && !tooHigh;
  const plan = far ? planPath(me, { target: hover, reachCells: reach.normal }, { maxCost: movementCap(me) }) : null;
  // Like `engage`: out of range if the approach does not arrive and the target is beyond the long range.
  // §18.22: a contact gesture (unarmed, Grapple, Help) only advances if it arrives.
  const outOfReach = tooHigh || (far && !plan?.arrives && (contactAction(activity) || (gap > reach.long)));
  const end = (far && plan?.arrives) ? plan.waypoints.at(-1) : null;
  return { refusal: null, far, plan, outOfReach, posA: end ? positionOf(end) : undefined };
}

/**
 * #33: the hover of a context menu attack — the same badge as the canvas hover (chance to hit, Cover), placed
 * under the menu (`rect`), and the line of aim.
 */
export function previewMenuAttack(rect, me, target, activity, mode=null) {
  if ( activity?.type !== "attack" ) return hideHitChance();
  // §39.2: the contact attack of a thrown weapon does not take up the "throw" that dnd5e remembers — `engage` restarts from the
  // weapon's default mode; the preview too (otherwise: Disadvantage of a ranged attack in melee).
  if ( !mode && approaches(activity) ) {
    const remembered = activity.item?.getFlag?.("dnd5e", `last.${activity.id}.attackMode`) ?? null;
    if ( String(remembered ?? "").startsWith("thrown") ) mode = activity.item.system.attackModes?.[0]?.value ?? null;
  }
  const { refusal, outOfReach, posA } = attackPlanOf(me, target, activity, { mode });
  if ( refusal ) {
    showBadge(null, refusal.text, { at: rect });
    if ( refusal.kind === "outOfRange" ) showAttackLine(me, target, activity, { unreachable: true, attackMode: mode });
    return;
  }
  showHitChance(null, me, target, activity, { posA, outOfReach, attackMode: mode, at: rect });
  showAttackLine(me, target, activity, { posA, unreachable: outOfReach, attackMode: mode });
}

/**
 * The refusal and its kind, without comparing a translated text: `outOfRange` (the "out of range" cursor), `blind`, `plane`,
 * `chain`, `contact`, or `other` (target type, link, Cleave, bounce).
 */
function refusalOf(me, hover, activity, usageConfig=null, mode=null) {
  const status = refusalBeforeRange(me, hover, activity, usageConfig);
  if ( status ) return status;
  if ( approaches(activity, mode) ) return null;
  const range = rangeStatus(me, hover, activity, mode);
  if ( range?.out ) return { text: loc("Retour.HorsDePortee"), kind: "outOfRange" };
  if ( range?.blind ) return { text: loc("Retour.NonVue"), kind: "blind" };
  return null;
}

/**
 * §411: the reasons for a refused aim click that the legality window does not itself pick up — it sees range, plane, Chain
 * Lightning (designated targets); `engage` sees contact and line of sight. The rest (target type, link, Cleave, bounce) goes
 * with the use (`issues`), in sentences: "Goblin: not the linked creature".
 */
export function refusalIssues(me, hover, activity, usageConfig=null, { mode=null, blind=false }={}) {
  const refusal = refusalOf(me, hover, activity, usageConfig, mode);
  if ( !refusal || !forwardsIssue(refusal.kind, { blind }) ) return [];
  // The multiple aim does not always go through `engage` (target spells): the line of sight goes with the use there.
  if ( refusal.kind === "blind" ) return [loc("Souci.noLineOfSight", { name: shownName(hover) })];
  return [loc("LabelValue", { label: shownName(hover), value: refusal.text })];
}

/** The refusals not due to range: plane, target type, link, Cleave, bounce, Chain Lightning, contact. */
function refusalBeforeRange(me, hover, activity, usageConfig) {
  const otherPlane = planeRefusal(me, hover);   // §225
  if ( otherPlane ) return { text: otherPlane, kind: "plane" };
  const wrongTarget = targetTypeRefusal(me, hover, activity);
  if ( wrongTarget ) return { text: wrongTarget, kind: "other" };
  // §16.43: the next action of a link (Witch Bolt) only targets the linked creature.
  if ( tetherOfActivity(activity)?.role === "follow" ) {
    const bound = tetheredToken(activity.item);
    if ( !bound || (bound !== hover) ) return { text: loc("Retour.PasLiee"), kind: "other" };
  }
  // §21: Cleave — only a creature within 1.5 m of the first and within reach (adapter/attack/mastery.mjs).
  const cleave = usageConfig?.[MODULE_ID]?.cleave;
  if ( cleave ) {
    const first = fromUuidSync(cleave, { strict: false });
    if ( !first || !cleaveCandidates(me, first, activity).includes(hover) ) return { text: loc("Botte.Enchainement.Refus"), kind: "other" };
  }
  const leap = usageConfig?.[MODULE_ID]?.leap;
  if ( leap ) {
    const problem = leapProblem(activity, leap, hover);
    if ( problem ) return { text: problem.replace(/^[^:]*:\s*/, ""), kind: "other" };
  }
  // §286: Chain Lightning — a secondary target within 9 m of the first.
  const chainFrom = usageConfig?.[MODULE_ID]?.chainFrom;
  if ( chainFrom ) {
    const first = fromUuidSync(chainFrom, { strict: false });
    const rule = chainOf(activity?.item);
    if ( first && rule && chainOutliers(activity, [first, hover]).length ) {
      return { text: loc("Retour.ChaineTropLoin", { name: shownName(first), distance: chainLimit(rule, first), units: first.parent.grid.units }), kind: "chain" };
    }
  }
  const contact = contactRefusal(me, hover, activity);
  return contact ? { text: contact, kind: "contact" } : null;
}

/** The arrival cell of a Dash under this point: the top-left corner of a token of its size, centered on the point. */
function dashCell(point) {
  const grid = dashing.token.parent.grid;
  return grid.getTopLeftPoint(cellUnder(dashing.token, point));
}

/** §57: on hover, what refuses the cell, or the creatures that the Dash would hit. */
function dashHover(event) {
  const at = dashCell(scenePoint(event));
  const key = `dash|${at.x},${at.y}`;
  if ( key === lastHoverKey ) return;
  lastHoverKey = key;
  const refusal = dashRefusal(dashing.activity, at);
  if ( refusal ) {
    setCursor("outOfRange");
    return showBadge(event, refusal.short);
  }
  setCursor(null);
  const names = dashPreview(dashing.activity, at).map(shownName);
  showBadge(event, names.length ? names.join(", ") : loc("Ruee.Personne"));
}

/** §57: a click on the arrival cell — refused, the aim stays open; accepted, the Dash goes off. */
function dashTo(point) {
  const at = dashCell(point);
  const refusal = dashRefusal(dashing.activity, at);
  if ( refusal && !refusal.forceable ) { ui.notifications.warn(refusal.text); return floatNotice(dashing.token, refusal.short, "refused"); }
  const { activity, usage } = dashing;
  // §412 (issue #44, batch 5): too far, cell taken, not in sight — the legality window; forced, the Dash goes off (the GM
  // warned); given up, the aim stays open as before.
  if ( refusal ) {
    floatNotice(dashing.token, refusal.short, "refused");
    return exclusive(async () => {
      if ( !(await askAnyway(`${activity.item.name} — ${dashing.token.name}`, [refusal.text], { actor: activity.actor, item: activity.item, token: dashing.token })) ) return;
      stopTargeting();
      await dashStrike(activity, usage, at, { forced: true });
    }).catch(err => console.error(`${MODULE_ID} | dash strike`, err));
  }
  stopTargeting();
  return exclusive(() => dashStrike(activity, usage, at)).catch(err => console.error(`${MODULE_ID} | dash strike`, err));
}

/** §107: on hover, what refuses the familiar's reappearance cell, or its name. */
function recallHover(event) {
  const point = scenePoint(event);
  const cell = recalling.token.parent.grid.getOffset(point);
  const key = `recall|${cell.i},${cell.j}`;
  if ( key === lastHoverKey ) return;
  lastHoverKey = key;
  const refusal = recallRefusal(recalling.token, point);
  setCursor(refusal ? "outOfRange" : null);
  showBadge(event, refusal ?? pocketedFamiliar(recalling.token)?.name ?? "");
}

/** §107: the cell of the returning familiar — refused, the aim stays open; accepted, it reappears. */
function recallTo(point) {
  const { token } = recalling;
  const refusal = recallRefusal(token, point);
  if ( refusal ) return floatNotice(token, refusal, "refused");
  stopTargeting();
  return exclusive(() => recallFamiliar(token, point));
}

/** §107: "Recall" — the cell is chosen with a click (9 m around the master), right click or Esc to give up. */
export function startRecall(token) {
  if ( !canvas.ready || !token?.object ) return;
  stopTargeting();
  const familiar = pocketedFamiliar(token);
  promptTargeting(loc("Familier.Choisir", { name: familiar?.name ?? "" }));
  openRecall(token);
  markTargeting();
}

/** Is a teleportation with a range being aimed on this client (the core's planning)? */
const aimedJump = () => { const tp = currentTeleport(); return (tp && corePlanning() && tp.token?.parent && (tp.limit !== null)) ? tp : null; };

/**
 * §16.29: while choosing a teleportation's destination (core), the range is read at the cursor. #548: and the distance to the hovered
 * space, by the measure of the refusal (`teleportRange`) — "25 ft", then "35 ft — out of range (30 ft)". A distance is hidden from
 * nobody: it shows whatever the hit-chance setting.
 */
function teleportHover(event) {
  const tp = aimedJump();
  if ( !tp ) return false;
  const grid = tp.token.parent.grid;
  const cell = cellUnder(tp.token, scenePoint(event));
  const at = grid.getTopLeftPoint(cell);
  const range = teleportRange(tp, at);
  setCursor(range.far ? "outOfRange" : null);
  lastHoverKey = null;   // the hover that follows the aim starts afresh, also when the mouse has not left its square
  hideHitChance();   // with the aiming line of the hover before
  // An arrival bounded by something else than a distance from the creature (« within 5 feet of one of the targets »): nothing to read.
  if ( !Number.isFinite(tp.limit) ) return true;
  const read = { ...teleportReadout(range, tp.limit), units: grid.units };
  showBadge(event, loc(range.far ? "Teleport.DistanceHorsPortee" : "Teleport.Distance", read), { always: true, tone: range.far ? "poor" : null });
  return true;
}

/**
 * Hover: path preview (in combat) and chance to hit (§15.3) when a click on this token
 * would launch an attack — base attack in combat, or the pending activity in aim mode. If the
 * click would first make it approach, the chance is computed from the arrival cell, like `engage`.
 */
export const onPointerMove = foundry.utils.throttle(event => {
  if ( menu ) return;   // #33: menu open, its badge (attack hover) stays; the canvas previews nothing
  if ( onBoard(event) && teleportHover(event) ) return;
  if ( dashing ) return onBoard(event) ? dashHover(event) : undefined;
  if ( recalling ) return onBoard(event) ? recallHover(event) : undefined;
  if ( busy || !onBoard(event) || event.buttons || !selecting() ) return clearPreview();
  // §16.14: the core's placing shows the area under the mouse — no path or chance to hit.
  if ( placing ) return clearPreview();
  const me = picking?.token ?? targeting?.token ?? actingToken();
  if ( !me?.object || me.object.animationContexts?.has(me.object.movementAnimationName) ) return clearPreview();
  // Dynamic stack (ui/stack-unfold.mjs): the chip of a thing (a chest, a trap) is under the pointer — its click opens a menu, the engine previews nothing.
  if ( unfoldedThing() ) {
    if ( lastHoverKey !== THING_HOVER ) { hideHitChance(); setReticleRefused(false); clearPreview(); }
    lastHoverKey = THING_HOVER;
    return;
  }
  const point = scenePoint(event);
  // §813: what the click attack strikes here (never a dead creature; under a corpse drawn on top, the living enemy) — part of the key:
  // the hovered creature dies or is raised under a still mouse.
  const struck = hoverStrike((targeting || picking) ? null : me, hoveredToken(), point);
  const hover = struck ?? hoveredToken();
  const cell = cellUnder(me, point);
  const keys = heldKeys(event);
  // §41.2: the edge of a staircase may cut a cell — the cursor follows the point, not the cell.
  const onStairs = !hover && !targeting && !picking && clickMoveAllowed() && (stairsDestinations(me, point).length > 0);
  // §39.3: is the click here a neighbour's? Asked at every move and part of the key: the answer changes under a still mouse (a death).
  const claimed = !targeting && !picking && claimedByNeighbour(event, { hover: true });   // an aiming keeps its own preview
  const id = `${me.id}|${hover?.id ?? ""}|${cell.i},${cell.j}|${(picking ?? targeting)?.activity.uuid ?? ""}|${picking?.picks.length ?? ""}|${keys.advantage}${keys.disadvantage}|${onStairs}|${claimed}|${struck?.id ?? ""}`;
  if ( id === lastHoverKey ) return;
  lastHoverKey = id;

  const preview = inCombat() && setting("pathPreview");
  let plan = null;
  let cursor = null;
  hideHitChance();
  if ( claimed ) { setReticleRefused(false); clearPreview(); lastHoverKey = id; return; }   // nothing of the engine's click is previewed
  if ( !hover || (hover === me) ) setReticleRefused(false);
  // In aim mode, the caster is a target like any other (Invisibility on oneself): its target type decides.
  if ( hover && ((hover !== me) || targeting || picking) ) {
    const activity = (picking ?? targeting)?.activity ?? (struck ? basicAttack(me.actor).activity : null);
    // §16.29: outside melee, no approach — the range is read as is, and a refusal is announced at the cursor.
    // In a targeting, the click's own choice (thrown beyond reach, `clickAttackMode`): the preview shows what the click will do.
    const mode = (activity && targeting && !picking) ? clickAttackMode(me, hover, activity, targeting.usage?.[0]) : null;
    const attempt = activity ? attackPlanOf(me, hover, activity, { usage: targeting?.usage?.[0], mode }) : {};
    const { refusal, outOfReach, posA } = attempt;
    setReticleRefused(!!refusal);
    if ( refusal ) {
      setCursor(refusal.kind === "outOfRange" ? "outOfRange" : "invalid");
      showBadge(event, refusal.text);
      // #33: out of range, the line of aim is all red, with the distance.
      if ( (refusal.kind === "outOfRange") && (activity.type === "attack") ) showAttackLine(me, hover, activity, { unreachable: true });
      if ( previewed ) previewPath(previewed, null);
      previewed = null;
      return;
    }
    if ( attempt.far ) plan = attempt.plan;
    if ( activity?.type === "attack" ) {
      showHitChance(event, me, hover, activity, { posA, outOfReach, keys, attackMode: mode });
      showAttackLine(me, hover, activity, { posA, unreachable: outOfReach, attackMode: mode });   // #33
    }
    // §15.3: a saving throw — the chance that the target fails it (aim mode only aims with a chosen activity).
    else if ( activity?.type === "save" ) showSaveChance(event, me, hover, activity, { outOfReach });
    if ( activity ) {
      cursor = outOfReach ? "outOfRange"
        : (activity.type !== "attack") ? "spell"
        : ((activity.attack?.type?.value === "ranged") || mode) ? "ranged" : "melee";
    }
  }
  // §189: when aiming a fire action, an oil puddle, a web, is aimed like a target.
  else if ( !hover && targeting && fireTargetAt(me, targeting.activity, point) ) {
    const refused = !!fireTargetAt(me, targeting.activity, point).refused;
    setReticleRefused(refused);
    cursor = refused ? "outOfRange" : "spell";
  }
  else if ( !hover && !targeting && hoveredDoor() ) cursor = null;   // §18.25: the door icon keeps the core's cursor
  // §41.2: a staircase the token can take — the click leads it there (click-to-move active).
  else if ( onStairs ) {
    cursor = "stairs";
    if ( preview ) {
      const stairs = stairsEntry(me, cell);
      plan = planPath(me, stairs ? { cells: stairs.around, level: stairs.level } : { cell }, { maxCost: movementCap(me), throughDoors: true });
    }
  }
  else if ( !hover && !targeting && clickMoveAllowed() ) {
    // §18.26: on a staircase, the preview goes up to the neighbouring cell (the last step enters it by walking).
    const stairs = preview ? stairsEntry(me, cell) : null;
    if ( preview ) plan = planPath(me, stairs ? { cells: stairs.around, level: stairs.level } : { cell }, { maxCost: movementCap(me), throughDoors: true });
    // In combat, one knows whether the click will lead anywhere: no path, or no more movement this turn.
    cursor = (preview && (!plan || (!plan.waypoints.length && !plan.arrives))) ? "invalid" : "move";
  }
  setCursor(cursor);
  if ( !preview ) {
    if ( previewed ) previewPath(previewed, null);
    previewed = null;
    return;
  }
  if ( previewed && (previewed !== me) ) previewPath(previewed, null);
  previewPath(me, plan);
  previewed = plan ? me : null;
}, 60);

/** Alt or Ctrl pressed or released without moving the mouse: the displayed chance follows (after Foundry has noted the key). */
export let lastPointer = null;
/** The last mouse movement, to replay the hover when a key changes (`onModifierKey`); and no hover left behind by a placement (#532). */
export function trackPointer(event) {
  lastPointer = event;
  if ( onBoard(event) ) endDeafHover(canvas.tokens, event);
}

/**
 * #33: a token moved while the badge is displayed (the attacker, the target, an interposed creature): Cover may have
 * changed without the mouse moving — the hover is replayed at the same point. Nothing if the badge is hidden (except `always`, MNU-153).
 */
export function replayHover(always=false) {
  if ( !lastPointer || (!always && !hitChanceShown()) ) return;
  lastHoverKey = null;
  onPointerMove({ target: lastPointer.target, clientX: lastPointer.clientX, clientY: lastPointer.clientY, buttons: 0,
    altKey: lastPointer.altKey, ctrlKey: lastPointer.ctrlKey, shiftKey: lastPointer.shiftKey, metaKey: lastPointer.metaKey });
}

export function onModifierKey(event) {
  if ( !["Alt", "Control", "Meta", "OS"].includes(event.key) || !lastPointer ) return;
  setTimeout(() => onPointerMove({ target: lastPointer.target, clientX: lastPointer.clientX, clientY: lastPointer.clientY,
    buttons: 0, altKey: event.type === "keydown" ? event.altKey || event.key === "Alt" : event.altKey && event.key !== "Alt",
    ctrlKey: event.type === "keydown" ? event.ctrlKey || event.key === "Control" : event.ctrlKey && event.key !== "Control",
    shiftKey: event.shiftKey, metaKey: event.metaKey }), 0);
}

export function onKeyDown(event) {
  onModifierKey(event);
  // A key typed in an input field (the chat, a sheet) belongs to the field: neither Enter nor Esc drives the aim from there.
  if ( typingIn(event.target) ) return;
  // §16.33: Enter casts a group spell with the creatures already chosen ("up to five creatures").
  if ( (event.key === "Enter") && (picking?.group || picking?.unique) && picking.picks.length ) { swallow(event); return finishGroup(); }
  if ( event.key !== "Escape" ) return;
  if ( aimedJump() ) clearPreview();   // #548: Escape is the core's; the distance read at the cursor goes with the jump
  if ( menu ) { closeMenu(); swallow(event); }
  else if ( aimingByClick() ) {   // an area being placed: Esc belongs to the core
    cancelAiming();
    swallow(event);
  }
}
