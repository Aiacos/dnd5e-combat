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
 * being typed in (MNU-149).
 */

import { MODULE_ID } from "../constants.mjs";
import { aimKeyTaken, aimOrder, aimPile, aimRank, aimStep } from "../core/table/aim-stack.mjs";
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

/** How often the pile under a moving pointer is read again. */
const REFRESH_MS = 60;

/** The pointer on the scene, in the browser's coordinates; null off the scene. */
let pointer = null;
/** The token chosen with the key, and the aim it was chosen for (`aimKey`). */
let chosen = null;
let chosenFor = null;
/** The banner's added line. */
let line = null;

/** The open aim that takes a token (not a dash, a recall or an area), or null. */
const aim = () => picking ?? targeting ?? null;
const aimKey = open => (open ? `${open.token?.uuid}|${open.activity?.uuid}` : null);
const highlighted = () => canvas.tokens.hover?.document ?? null;

/** MNU-140 to MNU-144: the pile under the pointer for the open aim, in order; empty with no aim or off the scene. */
function pileNow() {
  const open = aim();
  if ( !open || !pointer || !canvas?.ready ) return [];
  const me = open.token ?? null;
  const self = !!me && (targetTypeRefusal(me, me, open.activity) === null);
  const point = canvas.canvasCoordinatesFromClient(pointer);
  const tokens = tokensAt(point).map(t => t.document);
  const entries = aimPile(tokens, { actor: me?.id ?? null, self })
    .map(doc => ({ id: doc.id, elevation: doc.elevation, sort: doc.sort, dead: isDeadActor(doc.actor), doc }));
  return aimOrder(entries, highlighted()?.id ?? null).map(e => e.doc);
}

function forget() {
  if ( !chosen ) return;
  chosen = chosenFor = null;
  clearMenuOutline();
}

/** MNU-154, MNU-155: the banner's line while the pointer is over a pile; nothing without the banner (the user's setting). */
function showLine(pile) {
  const banner = document.querySelector(".dnd5e-combat-banner");
  const top = highlighted();
  const taken = aimKeyTaken({ key: "Tab", count: pile.length, topInPile: pile.includes(top) });
  if ( !banner || banner.hidden || !taken ) return line?.remove();
  const current = chosen ?? (pile.includes(top) ? top : null);
  const rank = current ? aimRank(pile.map(d => d.id), current.id) : null;
  line ??= Object.assign(document.createElement("span"), { className: "pile" });
  line.textContent = rank ? loc("Visee.Pile", { name: shownName(current), ...rank }) : loc("Visee.PileTouche");
  if ( line.parentElement !== banner ) banner.append(line);
}

/** MNU-150: the choice is forgotten when its aim closed, when the pointer left the chosen token or when that token is not seen any more. */
function refresh() {
  const pile = pileNow();
  if ( chosen && ((chosenFor !== aimKey(aim())) || !pile.includes(chosen)) ) forget();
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

/** MNU-147, MNU-148: Tab or Shift + Tab over a pile during an aim; the press goes no further (Foundry's « next token » stays shut). */
function onKey(event) {
  if ( (event.key !== "Tab") || !aim() || typingIn(event.target) ) return;
  const pile = pileNow();
  const top = highlighted();
  if ( !aimKeyTaken({ key: event.key, ctrl: event.ctrlKey, alt: event.altKey, meta: event.metaKey, count: pile.length, topInPile: pile.includes(top) }) ) return;
  event.stopImmediatePropagation();
  event.preventDefault();
  const current = chosen ?? (pile.includes(top) ? top : null);
  const id = aimStep(pile.map(d => d.id), current?.id ?? null, event.shiftKey);
  chosen = pile.find(d => d.id === id) ?? null;
  chosenFor = chosen ? aimKey(aim()) : null;
  if ( chosen ) outlineTarget({ kind: "token", document: chosen });
  showLine(pile);
  // MNU-153: the aim's figures follow at once, without a mouse move.
  replayHover(true);
}

const follow = foundry.utils.throttle(() => refresh(), REFRESH_MS);

function onMove(event) {
  pointer = (canvas?.ready && (event.target === canvas.app?.view)) ? { x: event.clientX, y: event.clientY } : null;
  if ( aim() || chosen || line?.isConnected ) follow();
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
  }, { label: "aim pile: listeners not attached" });
  // The aim opened, closed, or took one more creature: the choice and the banner's line follow (MNU-150, MNU-159).
  route(`${MODULE_ID}.targeting`, () => { refresh(); }, { label: "aim pile: not refreshed" });
}
