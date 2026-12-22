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
  Hooks.callAll(`${MODULE_ID}.pointTargets`, found, { token, point: { x: point.x, y: point.y } });
  return declaredTargets(found).map(declared => ({ kind: "declared", id: declared.id, declared, point, token }));
}

/** The entries of a declared target; a neighbour that fails has none. */
export function declaredEntries({ declared }) {
  try { return (declared.entries() ?? []).filter(e => e && (typeof e.run === "function") && e.label); }
  catch(err) { console.error(`${MODULE_ID} | pointTargets: entries of ${declared.id}`, err); return []; }
}

/** MNU-107: does its module still declare it at that point? */
export const stillDeclared = ({ id, point, token }) => declaredAt(point, token).some(t => t.id === id);
