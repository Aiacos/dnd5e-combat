/**
 * Aiming at a token in a pile (spec MNU-140 to MNU-160). While an aim that takes a token is open (one target, projectiles, several
 * creatures) and the pointer is over several tokens, Tab chooses the next one and Shift + Tab the previous one; the click, the chance
 * to hit, the attack line and the pointer's shape then read the chosen token instead of the one Foundry highlights (the mouse's
 * `hoveredToken`, ui/pointer-mouse.mjs, asks `aimedToken` here).
 *
 * The choice is this client's own state. Foundry's hover cannot hold it (given to a token under the pointer's top one, it is cleared
 * at once), and its targets and selection are left alone: nobody else sees the choice before the action is launched (MNU-156).
 * What the user sees: the frame of the context menu's portraits on the chosen token (ui/menu-outline.mjs), and one more line in the
 * aim's banner — the name as the menu would show it, the rank in the pile and the key (MNU-152 to MNU-155).
 *
 * The pile is read by the menu's reader (`tokensAt`, ui/menu-stack.mjs): only what this user sees and may point at.
 * Everywhere else Tab stays Foundry's: no aim, one token or none under the pointer, an area's aim, Ctrl / Alt / Meta held, a field
 * being typed in, a window's button or field holding the keyboard (MNU-149).
 *
 * Dynamic stack (ui/stack-unfold.mjs, the owner, 2026-12-25): while the dynamic stack is on for this user, the pointer on a chip
 * chooses the token and Tab is not the aim's — no key, no line in the banner.
 */

import { MODULE_ID } from "../constants.mjs";
import { aimChoiceHolds, aimKeyTaken, aimOrder, aimPile, aimRank, aimStep } from "../core/table/aim-stack.mjs";
import { typingIn } from "../core/support/typing.mjs";
import { isDeadActor } from "../adapter/health/death.mjs";
import { route } from "../runtime/router.mjs";
import { loc } from "../runtime/shared.mjs";
import { shownName } from "../runtime/table/shown-name.mjs";
import { theaterActive } from "../runtime/table/theater-state.mjs";
import { clearMenuOutline, outlineTarget } from "./menu-outline.mjs";
import { tokensAt } from "./menu-stack.mjs";
import { picking, targetTypeRefusal, targeting } from "./pointer.mjs";
import { replayHover } from "./pointer-mouse.mjs";
import { unfoldOn } from "./stack-unfold-on.mjs";

/** How often the pile under a moving pointer is read again; and under a still one, while a token is chosen. */
const REFRESH_MS = 60;
const STILL_MS = 200;

/** The pointer on the scene, in the browser's coordinates; null off the scene. */
let pointer = null;
/** The token chosen with the key, and the aim it was chosen in: that aim's own state object, never a key built from its token
 *  and action (the same action aimed again is another aim, MNU-150). */
let chosen = null;
let chosenFor = null;
let checked = 0;
/** The banner's added line. */
let line = null;

/** The open aim that takes a token (not a dash, a recall or an area), or null. */
const aim = () => picking ?? targeting ?? null;
const highlighted = () => canvas.tokens?.hover?.document ?? null;
/** A window's button or field holds the keyboard: Foundry's own test (`KeyboardManager#hasFocus`). */
const windowHasKeys = () => !!game.keyboard?.hasFocus;
/** MNU-146, MNU-147, MNU-149: is Tab the aim's over this pile? */
const taken = (pile, press={}) => aimKeyTaken({ key: "Tab", focused: windowHasKeys(), ...press, ids: pile.map(d => d.id), top: highlighted()?.id ?? null,
  actor: aim()?.token?.id ?? null });

/** MNU-140 to MNU-144: the pile under the pointer for the open aim, in order; empty with no aim or off the scene. */
function pileNow() {
  const open = aim();
  if ( !open || !pointer || !canvas?.ready || unfoldOn() ) return [];
  const me = open.token ?? null;
  const self = !!me && (targetTypeRefusal(me, me, open.activity) === null);
  const point = canvas.canvasCoordinatesFromClient(pointer);
  const tokens = tokensAt(point).map(t => t.document);
  const entries = aimPile(tokens, { actor: me?.id ?? null, self })
    .map(doc => ({ id: doc.id, elevation: doc.elevation, sort: doc.sort, dead: isDeadActor(doc.actor), doc }));
  return aimOrder(entries, highlighted()?.id ?? null).map(e => e.doc);
}

/** MNU-150: with a still pointer nothing reads the pile again — while a token is chosen, the scene's ticker does: at once when
 *  the aim is not the choice's own any more, a few times a second for the rest (the token gone, hidden or moved away). */
function watch() {
  if ( !chosen ) return;
  const now = performance.now();
  if ( (chosenFor === aim()) && ((now - checked) < STILL_MS) ) return;
  checked = now;
  refresh();
}

function forget() {
  if ( !chosen ) return;
  chosen = chosenFor = null;
  canvas?.app?.ticker?.remove(watch);
  clearMenuOutline();
}

/** MNU-154, MNU-155: the banner's line while the pointer is over a pile; nothing without the banner (the user's setting). */
function showLine(pile) {
  const banner = document.querySelector(".dnd5e-combat-banner");
  const top = highlighted();
  if ( !banner || banner.hidden || !taken(pile) ) return line?.remove();
  const current = chosen ?? (pile.includes(top) ? top : null);
  const rank = current ? aimRank(pile.map(d => d.id), current.id) : null;
  line ??= Object.assign(document.createElement("span"), { className: "pile" });
  line.textContent = rank ? loc("Visee.Pile", { name: shownName(current), ...rank }) : loc("Visee.PileTouche");
  if ( line.parentElement !== banner ) banner.append(line);
}

/** MNU-150: the choice is forgotten when its aim closed, when the pointer left the chosen token or when that token is not seen any more. */
function refresh() {
  const pile = pileNow();
  if ( chosen && !aimChoiceHolds({ chosenFor, open: aim(), inPile: pile.includes(chosen) }) ) forget();
  showLine(pile);
  return pile;
}

/**
 * MNU-157, MNU-158: the token an aim's click, preview and figures are about — the chosen one while it holds, else the one Foundry
 * highlights (`top`).
 * @param {TokenDocument|null} top
 * @returns {TokenDocument|null}
 */
export function aimedToken(top) {
  if ( !chosen ) return top;
  refresh();
  return chosen ?? top;
}

/**
 * MNU-147, MNU-148: Tab or Shift + Tab over a pile during an aim; the press goes no further (Foundry's « next token » stays shut).
 * A window whose button or field has the keyboard keeps its Tab, as Foundry itself leaves it (`KeyboardManager#hasFocus`): a
 * reaction's window opened during the aim is walked through with the key. A held key is taken too, but steps once.
 */
function onKey(event) {
  if ( (event.key !== "Tab") || !aim() ) return;
  const pile = pileNow();
  const top = highlighted();
  const press = { key: event.key, ctrl: event.ctrlKey, alt: event.altKey, meta: event.metaKey,
    focused: typingIn(event.target) || windowHasKeys() };
  if ( !taken(pile, press) ) return;
  event.stopImmediatePropagation();
  event.preventDefault();
  if ( event.repeat ) return;
  const current = chosen ?? (pile.includes(top) ? top : null);
  const id = aimStep(pile.map(d => d.id), current?.id ?? null, event.shiftKey);
  chosen = pile.find(d => d.id === id) ?? null;
  chosenFor = chosen ? aim() : null;
  if ( chosen ) {
    outlineTarget({ kind: "token", document: chosen });
    checked = performance.now();
    canvas.app.ticker.remove(watch);
    canvas.app.ticker.add(watch);
  }
  showLine(pile);
  // MNU-153: the aim's figures follow at once, without a mouse move.
  replayHover(true);
}

const follow = foundry.utils.throttle(() => refresh(), REFRESH_MS);

function onMove(event) {
  pointer = (canvas?.ready && (event.target === canvas.app?.view)) ? { x: event.clientX, y: event.clientY } : null;
  if ( aim() || chosen || line?.isConnected ) follow();
}

/** MNU-154: the keyboard went to a window, or came back: the banner's line says the key only while the key is the aim's. */
function onFocus() {
  if ( aim() || line?.isConnected ) requestAnimationFrame(() => refresh());
}

/** For the bench: the pile under the pointer, the chosen token and the banner's line, as this client has them. */
export function aimPileNow() {
  return { pile: pileNow().map(d => d.uuid), chosen: chosen?.uuid ?? null, line: line?.isConnected ? line.textContent : null };
}

export function registerAimStack() {
  route("ready", () => {
    const live = fn => event => (theaterActive() ? undefined : fn(event));
    document.addEventListener("keydown", live(onKey), true);
    document.addEventListener("pointermove", live(onMove), { capture: true, passive: true });
    document.addEventListener("focusin", live(onFocus), true);
    document.addEventListener("focusout", live(onFocus), true);
  }, { label: "aim pile: listeners not attached" });
  // A window closed while it held the keyboard: the browser tells no focus change for an element that is removed.
  route("closeApplicationV2", () => { onFocus(); }, { label: "aim pile: the banner's line not refreshed" });
  // The aim opened, closed, or took one more creature: the choice and the banner's line follow (MNU-150, MNU-159).
  route(`${MODULE_ID}.targeting`, () => { refresh(); }, { label: "aim pile: not refreshed" });
}
