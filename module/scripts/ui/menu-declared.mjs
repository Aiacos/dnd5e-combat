/**
 * What neighbour modules declare under the pointer for the context menu's portraits (spec MNU-130 to MNU-133): a chest, a trap, a lever…
 * that is neither a token nor a door. The engine names none of them; with no listener, the portraits are the tokens and the doors.
 */

import { MODULE_ID } from "../constants.mjs";
import { declaredTargets } from "../core/table/menu-stack.mjs";

/** The targets declared at a point, for the acting token's document (null: the GM with no token in hand). */
export function declaredAt(point, token) {
  const found = [];
  // Spec MNU-130: `(targets, { token, point })`, what lies under the pointer besides tokens and doors, on the client that opens the context
  // menu on a token or a door; `token` is null for the GM with no token in hand (#470). Push `{ id, name, img | icon, entries(), bounds?,
  // elevation? }`: `id` unique and stable, `name` and image as THIS user may see them, `entries()` its menu, `{ icon, label, run(event),
  // group? }` each, `bounds` `{ x, y, width, height }` in scene pixels for the frame. Push only what this user sees and may use: a target
  // pushed is a portrait shown. Nothing else: the hook fires several times per right-click. Never push what already is a token or a door.
  // Dynamic stack (setting `stackUnfold`): one entry may carry `primary: true` — what a left click on the element's chip of
  // the dynamic stack does at once (ui/stack-unfold-things.mjs `thingPrimary`); with none, that click opens the menu. A target may
  // carry `area: true`: the point only lies in an area the element spreads over (a trap's zone of effect), not on the element itself —
  // it keeps its portrait, the dynamic stack gives it no chip. A target may carry `token` (a TokenDocument of the viewed scene): the token
  // it is (a trap's, which Foundry does not let a player point at). Its chip and its portrait are then that token's own image while this
  // user's client draws it, `img` or `icon` otherwise (STK-99); its state badge: hook `stackBadge` (ui/stack-badge.mjs).
  Hooks.callAll(`${MODULE_ID}.pointTargets`, found, { token, point: { x: point.x, y: point.y } });
  return declaredTargets(found).map(declared => ({ kind: "declared", id: declared.id, declared, point, token }));
}

/** STK-99: the Token a declared target says it is, while this client draws it (a hidden one, or one its module does not show: null). */
export function declaredToken({ declared }) {
  const token = (declared.token?.document ?? declared.token)?.object;
  return (token && !token.destroyed && token.visible && token.mesh?.visible) ? token : null;
}

/** The entries of a declared target; a neighbour that fails has none. */
export function declaredEntries({ declared }) {
  try { return (declared.entries() ?? []).filter(e => e && (typeof e.run === "function") && e.label); }
  catch(err) { console.warn(`${MODULE_ID} | pointTargets: entries of ${declared.id}`, err); return []; }
}

/** MNU-107: does its module still declare it at that point? */
export const stillDeclared = ({ id, point, token }) => declaredAt(point, token).some(t => t.id === id);
