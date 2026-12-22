/**
 * What the context menu is about, and its entries (spec MNU-100): the one function from a target to a menu, used by the right-click, by
 * the menu when it rebuilds itself in place, and by `api.ui`.
 *
 * A target is a plain object: `{ kind, document, wall, point, token }`.
 *  - `kind`: "token", "door", "square" or "declared" (what a neighbour module declared: ui/menu-declared.mjs, `{ id, declared }`);
 *  - `document`: the TokenDocument (token) or the WallDocument (door); `wall`: the door's Wall on the canvas;
 *  - `point`: the point of the scene (square);
 *  - `token`: the acting token's document, or null (the GM with no token in hand, #470). `document === token`: one's own token.
 */

import { hostileTo } from "../runtime/engine/actions.mjs";
import { offensiveFlags } from "../core/table/actor-menu.mjs";
import { declaredEntries } from "./menu-declared.mjs";
import { doorEntries, groundEntries } from "./menu-entries-place.mjs";
import { selfEntries } from "./menu-entries-self.mjs";
import { handlessTokenEntries, tokenEntries } from "./menu-entries-token.mjs";
import { withNeighbourEntries } from "./menu-neighbours.mjs";

export const tokenTarget = (document, token) => ({ kind: "token", document, token });
export const doorTarget = (wall, token) => ({ kind: "door", document: wall.document, wall, token });
export const squareTarget = (point, token) => ({ kind: "square", point, token });

/** Another creature, seen by an acting token: the only menu that hides offensive actions (§16.44). */
const isOther = ({ kind, document, token }) => (kind === "token") && !!token && (document !== token);

/**
 * §16.44: the menu of another creature. Its offensive actions (attacks, bare hands, attack spells) are there from the start only
 * against a hostile creature; on a neutral or friendly one, Shift held once the menu is open shows them (`aggressive`).
 */
function otherEntries({ document, token }, aggressive) {
  const fight = aggressive || hostileTo(token, document);
  const own = tokenEntries(token, document, { aggressive: fight });
  // MNU-20 (#460): the engine's offensive entries are those the calm menu hides; a neighbour's entry is offensive only if it says so.
  if ( fight ) offensiveFlags(own, tokenEntries(token, document, { aggressive: false })).forEach((flag, i) => { own[i].offensive = flag; });
  return withNeighbourEntries(own, token, document, fight);
}

/** The entries of a target's menu, neighbours' included. `aggressive`: the offensive actions too, on a creature that is not hostile. */
export function entriesOf(target, { aggressive=false }={}) {
  const { kind, document, wall, point, token } = target;
  if ( kind === "door" ) return doorEntries(token, wall);
  if ( kind === "declared" ) return declaredEntries(target);
  if ( kind === "square" ) return groundEntries(token, point);
  // #470 (MNU-66, MNU-67): the GM with no token selected — what needs no acting creature.
  if ( !token ) return handlessTokenEntries(document);
  return isOther(target) ? otherEntries(target, aggressive) : selfEntries(document);
}

/** The menu of a target: its entries, and whether Shift would show more (`hidden`: offensive actions are left out). */
export function menuOf(target) {
  const entries = entriesOf(target);
  const hidden = isOther(target) && !hostileTo(target.token, target.document)
    && (entriesOf(target, { aggressive: true }).length > entries.length);
  return { entries, hidden };
}
