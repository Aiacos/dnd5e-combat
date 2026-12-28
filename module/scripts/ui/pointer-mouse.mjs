/**
 * La souris du moteur : clics gauche et droit sur le canevas, aperçu du chemin et curseur au survol, ruée, rappel,
 * téléportation, touches. Extrait d'ui/pointer.mjs.
 */

import { forwardsIssue } from "../core/engine/forced.mjs";
import { holdsGroundPress } from "../core/movement/ground-click.mjs";
import { clickThrows } from "../core/attack/attack.mjs";
import { typingIn } from "../core/support/typing.mjs";
import { MODULE_ID } from "../constants.mjs";
import { positionOf, distanceBetween, canBeThrown } from "../adapter/turn/turn.mjs";
import { planPath, previewPath, cellUnder, stairsEntry, stairsDestinations } from "../adapter/movement/movement.mjs";
import { movementCap, reachCells, basicAttack, moveTo, approaches, contactAction, contactRefusal, planeRefusal, rangeStatus, currentTeleport, teleportClick, dashStrike, dashRefusal, dashPreview, gapCells, tooHighFor } from "../runtime/engine/actions.mjs";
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

/** #460, MNU-32: one's own token opens its menu when it has an entry, or, with « Menu only with Shift », for the HUD column alone. */
const ownMenu = token => hasSelfMenu(token) || (rightClickToFoundry() && hasHudColumn(token));

/* -------------------------------------------- */
/*  Souris                                      */
/* -------------------------------------------- */

const onBoard = event => !!canvas.ready && (event.target === canvas.app?.view);
const plain = event => !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey;
/** Un clic d'attaque accepte Alt et Ctrl : ce sont les touches d'avantage et de désavantage de dnd5e (§15.1). */
const attackClick = event => !event.shiftKey && !event.metaKey;

/** Une touche d'avantage ou de désavantage de dnd5e (réglable dans ses raccourcis) est-elle tenue ? */
function keyHeld(event, action) {
  try { return !!event && dnd5e.utils.areKeysPressed(event, action); }
  catch { return false; }
}

/**
 * Les touches que le jet lira : celles tenues maintenant (dnd5e consulte aussi le clavier au moment du
 * jet) et, en mode visée, celles du clic qui a choisi l'action (fiche, barre d'actions), que l'utilisation
 * suspendue emporte jusqu'au jet.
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

/** Une visée qui attend un clic du joueur (cible, projectiles ou groupe, ruée, rappel d'un familier) ; pas la pose d'une zone. */
const aimingByClick = () => !!(targeting || picking || dashing || recalling);

/** Fermer la visée en cours ; une visée multiple relâche aussi les cibles déjà choisies. */
function cancelAiming() {
  // §636: the use this aiming belonged to is given up, at once.
  const aimed = pendingTargeting()?.activity;
  if ( aimed ) endUsage(aimed, "cancelled");
  if ( picking ) clearTargets();
  stopTargeting();
}

/** Une action en cours qu'un clic droit annulerait (hors mode visée) : dialogue de légalité, jet pas encore lancé. */
export const cancellable = () => (openLegalityDialogs().length > 0) || !!pendingRoll();

/** Clic droit (§15.1) : le dialogue de légalité se ferme (« Renoncer »), ou le jet pas encore lancé est annulé. */
async function cancelInProgress() {
  if ( await closeLegalityDialogs() ) return ui.notifications.info(loc("Visee.Annulee"));
  await cancelPendingRoll();
}

/**
 * Le cœur planifie un déplacement (téléportation native de dnd5e, §16.10 : Token#planMovement pose
 * `canvas.tokens._movementPlanningContext`) : ses clics valident la destination, la souris du moteur s'efface.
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
  // §67 ter : pendant la visée d'une téléportation, un clic gauche au sol choisit la destination (le cœur n'accepte qu'un glisser
  // du token, qui reste possible : un clic sur le token lui-même est laissé au cœur).
  const tp = currentTeleport();
  if ( tp && corePlanning() && (event.button === 0) && onBoard(event) && (hoveredToken()?.id !== tp.token.id) ) {
    down = null;
    teleportClick(scenePoint(event));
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
  // `me` : le token en main à l'appui. Sans token en main (hors #470 : le MJ, aucun token sélectionné), le cœur prend le clic droit sur un token (il le sélectionne et ouvre son
  // HUD) ; au relâchement, ce token est en main, mais le moteur n'ouvre pas son menu par-dessus (retour du 2026-10-18).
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
  // Clic droit sur son propre token agrippé ou objet piloté : le menu (S'échapper, Renvoyer) au lieu du HUD du cœur.
  if ( me && (hover === me) && (event.button === 2) && pressOpensMenu(event, me) && selecting() && clickTarget(event, me) ) return swallow(event);
  // §18.24 : clic droit sur une porte, un token en main — le menu de porte au lieu du verrou du cœur (MJ).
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
  // §18.25 : clic gauche sur une porte, quand un clic déplace — s'avancer puis l'ouvrir ou la fermer, pas l'ouvrir de loin.
  if ( me && !hover && (event.button === 0) && plain(event) && selecting() && hoveredDoor() && clickMoveAllowed() ) return swallow(event);
  if ( holdsGroundPress({ releases: game.settings.get("core", "leftClickRelease"), clickMoves: clickMoveAllowed(), hasToken: !!me,
    selecting: !!selecting(), overToken: !!hover, overNote: !!canvas.notes?.hover, button: event.button, plain: plain(event) }) ) {
    canvas.tokens.hud?.close();   // what Foundry's click does besides deselecting
    holdPress(event);
    return swallow(event);
  }
  if ( !me || !hover || (hover === me) || !selecting() ) return;
  // Le moteur prend ce clic : ni sélection du token visé (MJ), ni HUD de token.
  if ( ((event.button === 2) && pressOpensMenu(event, hover)) || ((event.button === 0) && attackClick(event) && clickAttackTarget(me, hover, scenePoint(event))) ) swallow(event);
}

export function onPointerUp(event) {
  const start = down;
  down = null;
  dropHeldPress();
  if ( corePlanning() || placing ) return;
  if ( !start || (start.button !== event.button) || !onBoard(event) ) return;
  if ( Math.hypot(event.clientX - start.x, event.clientY - start.y) > CLICK_SLOP_PX ) return;   // c'était un glisser
  // Un appui long est le ping du cœur (500 ms) : ce n'est pas un ordre de déplacement.
  if ( !aimingByClick() && ((Date.now() - start.at) > LONG_PRESS_MS) ) return;
  if ( start.thing ) return clickThing(event, start.thing);
  if ( start.claimed ) { if ( busy && selecting() && actingToken() ) interruptWalk(actingToken()); return; }   // §99: it still stops a walk
  if ( start.button === 1 ) return middleUp(event, start);
  if ( !targeting && !picking && (event.button === 2) && cancellable() ) return exclusive(cancelInProgress);
  const hover = hoveredToken();
  const left = event.button === 0;

  // Clic droit pendant une visée : elle se ferme.
  if ( !left && aimingByClick() ) {
    cancelAiming();
    return ui.notifications.info(loc("Visee.Annulee"));
  }
  if ( dashing ) return dashTo(scenePoint(event));
  if ( recalling ) return recallTo(scenePoint(event));
  if ( picking ) return pickTarget(hover);
  if ( targeting ) {
    // §189 : pas de créature sous la souris — une flaque d'huile, une toile, pour une action de feu (un token sur la zone l'emporte).
    if ( !hover ) {
      const aim = fireTargetAt(targeting.token, targeting.activity, scenePoint(event));
      if ( !aim ) return;
      if ( aim.refused ) return floatNotice(targeting.token, loc("Retour.HorsDePortee"), "refused");
      const { token, activity, usage } = targeting;
      stopTargeting();
      return exclusive(() => igniteWithActivity(token, activity, usage, aim.zone));
    }
    // §411 (issue #44, lot 4) : une cible refusée (hors de portée, mauvais type, rebond impossible) n'est plus un clic perdu — le geste part,
    // et la fenêtre de légalité dit ce qui cloche (Renoncer, ou faire quand même : le MJ prévenu). Le réticule rouge reste l'aperçu.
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
  // §99 : le token marche encore — un clic gauche au sol l'envoie ailleurs, sur un ennemi l'y fait attaquer, tout autre clic
  // l'arrête sur place.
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
    // §41.2 : un escalier — on le prend d'un clic (un seul niveau au bout), ou l'on choisit le niveau (ascenseur). Comme tout
    // clic au sol, seulement si le clic-déplacement est actif (décision du 2026-10-16) ; le clic droit l'offre toujours.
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
  if ( (hover === me) && (start.me !== me.id) ) return;   // le cœur a pris ce clic : sélection et HUD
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
  placement: !!canvas.regions?._placementContext,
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

/* ---- aperçu du chemin, en combat ---- */

let lastHoverKey = null;
let previewed = null;

export function clearPreview() {
  if ( previewed ) previewPath(previewed, null);
  previewed = null;
  lastHoverKey = null;
  hideHitChance();
  setCursor(null);
}

/** Le canevas se démonte : l'aperçu et le survol n'ont plus d'objet (rien à effacer). */
export function forgetHover() {
  previewed = null;
  lastHoverKey = null;
}

/**
 * Curseur selon ce qu'un clic ferait (§15.3) : se déplacer, attaquer au contact ou à distance, lancer
 * un sort, hors de portée, impossible. Un attribut sur `body`, que la feuille de style traduit en
 * curseur SVG du module sur le canevas (`#board`). null : le curseur de Foundry (ou la mire de la visée).
 */
export function setCursor(kind) {
  const wanted = (kind && setting("situationalCursor")) ? kind : null;
  if ( (document.body.dataset.dnd5eCombatCursor ?? null) === wanted ) return;
  if ( wanted ) document.body.dataset.dnd5eCombatCursor = wanted;
  else delete document.body.dataset.dnd5eCombatCursor;
}

/** Le token sous la souris. */
/**
 * MJ : un double clic droit sur un token ouvre sa configuration — le geste du cœur (Token#_onClickRight2), que le menu du moteur
 * interceptait dès qu'un token était en main (demande de l'utilisateur, 2026-10-18). Le premier clic ouvre le menu comme avant ;
 * le second, sur le même token dans le délai, le ferme et ouvre la configuration. Les cas que le moteur ne prend pas (son propre
 * token sans menu à lui, un joueur sans token en main, plusieurs tokens sélectionnés) restent au cœur, qui fait déjà de même. #470: the
 * GM with no token selected is the engine's case too.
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
 * §16.29 : ce qu'un clic sur cette créature donnerait, hors du corps à corps (qui s'approche) — null si rien ne s'y oppose,
 * sinon le texte du refus (« Hors de portée », « Hors de vue », ou celui du rebond : « Déjà visé… », « … à plus de 30 ft »).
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
 * Ce qu'une attaque de `me` sur `hover` ferait, comme `engage` : un refus (`refusal`), ou l'approche (`far`, `plan`), la case
 * d'arrivée (`posA`) et `outOfReach` quand l'approche n'arrive pas. Partagé par le survol du canevas et le survol du menu (#33).
 * @param {object} [options]  `mode` : le mode d'attaque de dnd5e (« thrown »…) ; `usage` : la config d'usage en mode visée.
 */
export function attackPlanOf(me, hover, activity, { mode=null, usage=null }={}) {
  const refusal = refusalOf(me, hover, activity, usage, mode);
  if ( refusal ) return { refusal };
  const reach = reachCells(activity, mode);
  // §192 : en trois dimensions — une cible au plafond est hors d'allonge depuis le sol, et l'approche n'y mène pas (`tooHigh`).
  const gap = reach ? gapCells(me, hover) : 0;
  const tooHigh = !!reach && approaches(activity, mode) && tooHighFor(me, hover, reach);
  const far = !!reach && (gap > reach.normal) && approaches(activity, mode) && !tooHigh;
  const plan = far ? planPath(me, { target: hover, reachCells: reach.normal }, { maxCost: movementCap(me) }) : null;
  // Comme `engage` : hors de portée si l'approche n'arrive pas et que la cible est au-delà de la portée longue.
  // §18.22 : un geste de contact (mains nues, Lutte, Soutien) n'avance que s'il arrive.
  const outOfReach = tooHigh || (far && !plan?.arrives && (contactAction(activity) || (gap > reach.long)));
  const end = (far && plan?.arrives) ? plan.waypoints.at(-1) : null;
  return { refusal: null, far, plan, outOfReach, posA: end ? positionOf(end) : undefined };
}

/**
 * #33 : le survol d'une attaque du menu contextuel — la même pastille que le survol du canevas (chance de toucher, abri), posée
 * sous le menu (`rect`), et la ligne de visée.
 */
export function previewMenuAttack(rect, me, target, activity, mode=null) {
  if ( activity?.type !== "attack" ) return hideHitChance();
  // §39.2 : l'attaque au contact d'une arme de jet ne reprend pas le « lancer » dont dnd5e se souvient — `engage` repart du mode par
  // défaut de l'arme ; l'aperçu aussi (sinon : désavantage d'une attaque à distance au corps à corps).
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
 * Le refus et son genre, sans comparer un texte traduit : `outOfRange` (le curseur « hors de portée »), `blind`, `plane`, `chain`, `contact`,
 * ou `other` (type de cible, lien, Enchaînement, rebond).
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
 * §411 : les raisons d'un clic de visée refusé que la fenêtre de légalité ne relève pas elle-même — elle voit la portée, le plan, la Chaîne
 * d'éclairs (cibles désignées) ; `engage` voit le contact et la ligne de vue. Le reste (type de cible, lien, Enchaînement, rebond) part
 * avec l'utilisation (`issues`), en phrases : « Gobelin : pas la créature liée ».
 */
export function refusalIssues(me, hover, activity, usageConfig=null, { mode=null, blind=false }={}) {
  const refusal = refusalOf(me, hover, activity, usageConfig, mode);
  if ( !refusal || !forwardsIssue(refusal.kind, { blind }) ) return [];
  // La visée multiple ne passe pas toujours par `engage` (sorts à cibles) : la ligne de vue y part avec l'utilisation.
  if ( refusal.kind === "blind" ) return [loc("Souci.noLineOfSight", { name: shownName(hover) })];
  return [loc("LabelValue", { label: shownName(hover), value: refusal.text })];
}

/** Les refus qui ne tiennent pas à la portée : plan, type de cible, lien, Enchaînement, rebond, Chaîne d'éclairs, contact. */
function refusalBeforeRange(me, hover, activity, usageConfig) {
  const otherPlane = planeRefusal(me, hover);   // §225
  if ( otherPlane ) return { text: otherPlane, kind: "plane" };
  const wrongTarget = targetTypeRefusal(me, hover, activity);
  if ( wrongTarget ) return { text: wrongTarget, kind: "other" };
  // §16.43 : l'action suivante d'un lien (Trait ensorcelé) ne vise que la créature liée.
  if ( tetherOfActivity(activity)?.role === "follow" ) {
    const bound = tetheredToken(activity.item);
    if ( !bound || (bound !== hover) ) return { text: loc("Retour.PasLiee"), kind: "other" };
  }
  // §21 : Enchaînement — seulement une créature à 1,50 m de la première et à l'allonge (adapter/attack/mastery.mjs).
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
  // §286 : Chaîne d'éclairs — une cible secondaire à 9 m de la première.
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

/** La case d'arrivée d'une ruée sous ce point : le coin haut-gauche d'un token de sa taille, centré sur le point. */
function dashCell(point) {
  const grid = dashing.token.parent.grid;
  return grid.getTopLeftPoint(cellUnder(dashing.token, point));
}

/** §57 : au survol, ce qui refuse la case, ou les créatures que la ruée toucherait. */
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

/** §57 : un clic sur la case d'arrivée — refusée, la visée reste ouverte ; acceptée, la ruée part. */
function dashTo(point) {
  const at = dashCell(point);
  const refusal = dashRefusal(dashing.activity, at);
  if ( refusal && !refusal.forceable ) { ui.notifications.warn(refusal.text); return floatNotice(dashing.token, refusal.short, "refused"); }
  const { activity, usage } = dashing;
  // §412 (issue #44, lot 5) : trop loin, case prise, pas en vue — la fenêtre de légalité ; forcée, la ruée part (le MJ prévenu) ; renoncée,
  // la visée reste ouverte comme avant.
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

/** §107 : au survol, ce qui refuse la case de réapparition du familier, ou son nom. */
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

/** §107 : la case du familier qui revient — refusée, la visée reste ouverte ; acceptée, il réapparaît. */
function recallTo(point) {
  const { token } = recalling;
  const refusal = recallRefusal(token, point);
  if ( refusal ) return floatNotice(token, refusal, "refused");
  stopTargeting();
  return exclusive(() => recallFamiliar(token, point));
}

/** §107 : « Rappeler » — la case se choisit d'un clic (9 m autour du maître), clic droit ou Échap pour renoncer. */
export function startRecall(token) {
  if ( !canvas.ready || !token?.object ) return;
  stopTargeting();
  const familiar = pocketedFamiliar(token);
  promptTargeting(loc("Familier.Choisir", { name: familiar?.name ?? "" }));
  openRecall(token);
  markTargeting();
}

/** §16.29 : pendant le choix de la destination d'une téléportation (cœur), la portée se lit au curseur. */
function teleportHover(event) {
  const tp = currentTeleport();
  if ( !tp || !corePlanning() || !tp.token?.parent || (tp.limit === null) ) return false;
  const grid = tp.token.parent.grid;
  const cell = cellUnder(tp.token, scenePoint(event));
  const at = grid.getTopLeftPoint(cell);
  const far = distanceBetween(tp.token, tp.token, { posB: { x: at.x, y: at.y } }).value > tp.limit + 1e-6;
  setCursor(far ? "outOfRange" : null);
  if ( far ) showBadge(event, loc("Retour.HorsDePortee"));
  else hideHitChance();
  return true;
}

/**
 * Survol : aperçu du chemin (en combat) et chance de toucher (§15.3) quand un clic sur ce token
 * lancerait une attaque — attaque de base en combat, ou activité en attente en mode visée. Si le
 * clic ferait d'abord approcher, la chance est calculée depuis la case d'arrivée, comme `engage`.
 */
export const onPointerMove = foundry.utils.throttle(event => {
  if ( menu ) return;   // #33 : menu ouvert, sa pastille (survol d'une attaque) reste ; le canevas ne prévisualise rien
  if ( onBoard(event) && teleportHover(event) ) return;
  if ( dashing ) return onBoard(event) ? dashHover(event) : undefined;
  if ( recalling ) return onBoard(event) ? recallHover(event) : undefined;
  if ( busy || !onBoard(event) || event.buttons || !selecting() ) return clearPreview();
  // §16.14 : la pose du cœur montre la zone sous la souris — ni chemin ni chance de toucher.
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
  // §41.2 : le bord d'un escalier peut couper une case — le curseur suit le point, pas la case.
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
  // En mode visée, le lanceur est une cible comme une autre (Invisibilité sur soi) : son type de cible en décide.
  if ( hover && ((hover !== me) || targeting || picking) ) {
    const activity = (picking ?? targeting)?.activity ?? (struck ? basicAttack(me.actor).activity : null);
    // §16.29 : hors du corps à corps, pas d'approche — la portée se lit telle quelle, et un refus s'annonce au curseur.
    // In a targeting, the click's own choice (thrown beyond reach, `clickAttackMode`): the preview shows what the click will do.
    const mode = (activity && targeting && !picking) ? clickAttackMode(me, hover, activity, targeting.usage?.[0]) : null;
    const attempt = activity ? attackPlanOf(me, hover, activity, { usage: targeting?.usage?.[0], mode }) : {};
    const { refusal, outOfReach, posA } = attempt;
    setReticleRefused(!!refusal);
    if ( refusal ) {
      setCursor(refusal.kind === "outOfRange" ? "outOfRange" : "invalid");
      showBadge(event, refusal.text);
      // #33 : hors de portée, la ligne de visée est toute rouge, avec la distance.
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
    // §15.3 : une sauvegarde — la chance que la cible la rate (le mode visée ne vise qu'avec une activité choisie).
    else if ( activity?.type === "save" ) showSaveChance(event, me, hover, activity, { outOfReach });
    if ( activity ) {
      cursor = outOfReach ? "outOfRange"
        : (activity.type !== "attack") ? "spell"
        : ((activity.attack?.type?.value === "ranged") || mode) ? "ranged" : "melee";
    }
  }
  // §189 : en visée d'une action de feu, une flaque d'huile, une toile, se vise comme une cible.
  else if ( !hover && targeting && fireTargetAt(me, targeting.activity, point) ) {
    const refused = !!fireTargetAt(me, targeting.activity, point).refused;
    setReticleRefused(refused);
    cursor = refused ? "outOfRange" : "spell";
  }
  else if ( !hover && !targeting && hoveredDoor() ) cursor = null;   // §18.25 : l'icône de porte garde le curseur du cœur
  // §41.2 : un escalier que le token peut prendre — le clic l'y mène (clic-déplacement actif).
  else if ( onStairs ) {
    cursor = "stairs";
    if ( preview ) {
      const stairs = stairsEntry(me, cell);
      plan = planPath(me, stairs ? { cells: stairs.around, level: stairs.level } : { cell }, { maxCost: movementCap(me), throughDoors: true });
    }
  }
  else if ( !hover && !targeting && clickMoveAllowed() ) {
    // §18.26 : sur un escalier, l'aperçu va jusqu'à la case voisine (le dernier pas y entre en marchant).
    const stairs = preview ? stairsEntry(me, cell) : null;
    if ( preview ) plan = planPath(me, stairs ? { cells: stairs.around, level: stairs.level } : { cell }, { maxCost: movementCap(me), throughDoors: true });
    // En combat, on sait si le clic mènera quelque part : aucun chemin, ou plus de déplacement ce tour.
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

/** Alt ou Ctrl pressé ou relâché sans bouger la souris : la chance affichée suit (après que Foundry a noté la touche). */
export let lastPointer = null;
/** Le dernier mouvement de la souris, pour rejouer le survol quand une touche change (`onModifierKey`). */
export function trackPointer(event) {
  lastPointer = event;
}

/**
 * #33 : un token a bougé pendant que la pastille est affichée (l'attaquant, la cible, une créature interposée) : l'abri a pu
 * changer sans que la souris bouge — le survol est rejoué au même point. Rien si la pastille est cachée (sauf `always`, MNU-153).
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
  // Une touche frappée dans un champ de saisie (le chat, une fiche) est au champ : ni Entrée ni Échap ne pilotent la visée de là.
  if ( typingIn(event.target) ) return;
  // §16.33 : Entrée lance un sort de groupe avec les créatures déjà choisies (« jusqu'à cinq créatures »).
  if ( (event.key === "Enter") && (picking?.group || picking?.unique) && picking.picks.length ) { swallow(event); return finishGroup(); }
  if ( event.key !== "Escape" ) return;
  if ( menu ) { closeMenu(); swallow(event); }
  else if ( aimingByClick() ) {   // une zone en cours de pose : Échap est au cœur
    cancelAiming();
    swallow(event);
  }
}
