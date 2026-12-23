/**
 * §100, §813 — the engine's click attack: a plain left click on an enemy attacks it with the basic attack of the token in hand, as this
 * client's setting `clickToAttack` allows (« always », « in combat only », « never »).
 *
 * Never a dead creature (§813, owner 2026-12-23), lootable or not, with or without a neighbour module: no attack on the click, no hit
 * chance nor attack cursor while hovering. « Dead » is the engine's own test (adapter/health/death.mjs, `isDeadActor`): the Dead status,
 * or 0 HP for a creature that makes no death saving throws — not a character merely Unconscious at 0 HP. A corpse is still attacked from
 * the context menu, or through an aim opened first (a spell that targets a corpse takes it).
 */
import { hostileTo, basicAttack } from "../runtime/engine/actions.mjs";
import { isDeadActor } from "../adapter/health/death.mjs";
import { actingToken, inCombat, setting } from "./pointer.mjs";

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
  return clickAttackAllowed() && hostileTo(me, other) && !!basicAttack(me.actor) && !isDeadActor(other.actor);
}

/**
 * §813: the token a click attack of `me` strikes here, or null. The token Foundry hovers when the attack applies to it; when that one
 * is dead, a living enemy standing at the same point — a corpse can be drawn above a creature (at equal elevation and sort, Foundry
 * puts the later-created token on top), and the neighbour that would open the corpse has left the click to that creature.
 * `hover`: the hovered token's document; `point`: the mouse, in scene coordinates.
 */
export function clickAttackTarget(me, hover, point) {
  if ( !me || !hover || (hover === me) ) return null;
  if ( clickAttackApplies(me, hover) ) return hover;
  if ( !isDeadActor(hover.actor) ) return null;
  const below = (canvas.tokens?.placeables ?? []).find(t => (t.document !== hover) && (t.document !== me) && t.visible
    && t.bounds.contains(point.x, point.y) && clickAttackApplies(me, t.document));
  return below?.document ?? null;
}

/**
 * §813: `clickAttacks(target)` — would a plain left click of this client on that token (a Token or its document) be the engine's click
 * attack, for the token in hand? True for a living enemy while the setting allows it; false for a dead creature, an ally, the GM, or
 * with no token in hand. For a neighbour module: what lies under such a creature leaves it the click, and shows no cursor of its own.
 */
export function clickAttacks(target) {
  const me = actingToken(), other = target?.document ?? target;
  return !!me && !!other?.actor && (other !== me) && clickAttackApplies(me, other);
}
