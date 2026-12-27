/**
 * §100, §813 — the engine's click attack: a plain left click on an enemy attacks it with the basic attack of the token in hand, as this
 * client's setting `clickToAttack` allows (« always », « in combat only », « never »).
 *
 * Never a dead creature (§813, owner 2026-12-23), lootable or not, with or without a neighbour module: no attack on the click, no hit
 * chance nor attack cursor while hovering. « Dead » is the engine's own test (adapter/health/death.mjs, `isDeadActor`): the Dead status,
 * or 0 HP for a creature that makes no death saving throws — not a character merely Unconscious at 0 HP. A corpse is still attacked from
 * the context menu, or through an aim opened first (a spell that targets a corpse takes it).
 *
 * Nor an object the engine does not pilot (a trap, STK-95, ui/stack-objects.mjs): like a corpse, it leaves the click to the creature there.
 * One marked attackable (STK-103) is attacked when no creature stands on it, or by its own chip.
 */
import { hostileTo, basicAttack } from "../runtime/engine/actions.mjs";
import { isDeadActor } from "../adapter/health/death.mjs";
import { orderStack } from "../core/table/menu-stack.mjs";
import { tokensAt } from "./menu-stack.mjs";
import { actingToken, inCombat, setting } from "./pointer.mjs";
import { givesWay, neverAimedAt } from "./stack-objects.mjs";
import { chosenToken } from "./stack-unfold.mjs";

/** What the click attack passes over: a dead creature, an object nothing aims at. */
const passedOver = doc => isDeadActor(doc.actor) || neverAimedAt(doc);

/** Does the click attack count now? A boolean stored by the former checkbox (true = in combat only) is read as such. */
function clickAttackAllowed() {
  let mode = setting("clickToAttack");
  // Read back as text by a setting that became a String (« true » / « false », seen on 2026-10-06), or as a boolean.
  if ( (mode === true) || (mode === "true") ) mode = "combat";
  else if ( (mode === false) || (mode === "false") ) mode = "off";
  return (mode === "always") || ((mode === "combat") && inCombat());
}

/** Is a left click of `me` on `other` (token documents) the engine's attack? */
export function clickAttackApplies(me, other) {
  // §110: for the GM, the left click on a token stays the core's (selection); the GM's actions go through the right click.
  if ( game.user.isGM ) return false;
  // §411: an enemy on another plane gets the click attack too — the legality window says why (`otherPlane`), and it can be forced.
  return clickAttackAllowed() && hostileTo(me, other) && !!basicAttack(me.actor) && !passedOver(other);
}

/**
 * The tokens under a point of the scene, the topmost first (elevation, then sort, then the one Foundry draws on top), as the context
 * menu reads them (ui/menu-stack.mjs): only those this user sees and may point at — never a « secret » one, which nothing must
 * reveal — and by their own shape, the hexagon of a hex grid, as Foundry's hover does (not their rectangle, which reaches into the
 * neighbouring hexes).
 */
function under(point) {
  const docs = tokensAt(point).map(t => t.document);
  return orderStack(docs.map(doc => ({ id: doc.id, elevation: doc.elevation, sort: doc.sort, doc }))).map(e => e.doc);
}

/**
 * §813: the token a click attack of `me` strikes here, or null. The token Foundry hovers when the attack applies to it; when that one
 * is dead, the first living creature standing under it at the same point, if the attack applies to it — a corpse can be drawn above
 * a creature (at equal elevation and sort, Foundry puts the later-created token on top), and the neighbour that would open the
 * corpse has left the click to that creature. Only the dead are passed: a living creature the click does not attack (an ally) hides
 * what stands under it, and with the token in hand itself in that pile the click is no attack (one's own token wins).
 * An object is passed the same way. Neither is passed when the pointer has chosen its own chip of an unfolded pile (STK-95, STK-102): that
 * click is about it alone. An attackable object gives way to the creature there, and is struck itself when nothing else is (STK-104).
 * `hover`: the hovered token's document; `point`: the mouse, in scene coordinates.
 */
export function clickAttackTarget(me, hover, point) {
  if ( !me || !hover || (hover === me) ) return null;
  const alone = hover === chosenToken();
  if ( (alone || !givesWay(hover)) && clickAttackApplies(me, hover) ) return hover;
  if ( alone || !(passedOver(hover) || givesWay(hover)) ) return null;
  const pile = under(point);
  if ( pile.includes(me) ) return null;
  const living = pile.filter(doc => !passedOver(doc));
  const below = living.find(doc => !givesWay(doc)) ?? living[0] ?? null;
  return (below && clickAttackApplies(me, below)) ? below : null;
}

/**
 * The hover's own question (ui/pointer-mouse.mjs): `clickAttackTarget`, whose answer is kept — the struck token may stand under the
 * hovered corpse, and the watch (ui/click-claim-watch.mjs) asks the hover again when that creature changes. No `me`: nothing is struck
 * (an aim, a pick). A hover that previews nothing (a menu open) keeps the last answer: at worst the hover is asked again for nothing.
 */
let struckNow = null;
export const lastStruck = () => struckNow;
export function hoverStrike(me, hover, point) {
  return (struckNow = clickAttackTarget(me, hover, point));
}

/**
 * §813: `clickAttackAt(point)` — the token (its document) that a plain left click of this client at this point of the scene would
 * attack with the engine's click attack, for the token in hand; null when that click is no attack (nothing there, an ally on top, a
 * dead creature alone, the setting off, the GM, no token in hand). The same answer as the engine's own click and preview: the token
 * Foundry hovers when it lies at that point — else the topmost one there —, or the living enemy under a hovered corpse.
 * For a neighbour module: what it would open there leaves the click to that creature, and shows no cursor of its own.
 * @param {{ x: number, y: number }} point  in scene coordinates
 * @returns {TokenDocument|null}
 */
export function clickAttackAt(point) {
  const me = actingToken();
  if ( !me || !point ) return null;
  const there = under(point);
  const hovered = canvas.tokens?.hover?.document ?? null;
  return clickAttackTarget(me, there.includes(hovered) ? hovered : (there[0] ?? null), point);
}

/**
 * §813: `clickAttacks(target)` — would a plain left click of this client on that token (a Token or its document) be the engine's click
 * attack, for the token in hand? True for a living enemy while the setting allows it; false for a dead creature, an ally, the GM, or
 * with no token in hand. It says nothing of what is drawn above that token: `clickAttackAt(point)` answers for a point of the scene.
 */
export function clickAttacks(target) {
  const me = actingToken(), other = target?.document ?? target;
  return !!me && !!other?.actor && (other !== me) && clickAttackApplies(me, other);
}
