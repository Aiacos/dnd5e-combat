/**
 * Where the source of an effect stands, seen from the creature that bears it: rules that hold « while you can see the source » (Frightened,
 * Fear's repeated save) end when it leaves the scene, not when it changes shape.
 */
import { tokensOfActorOn } from "../summons/pilot.mjs";
import { canSee, isVisionAvailable, tokenOnViewedScene } from "../vision/vision.mjs";

/**
 * The sheet of the creature this one is a form of (itself otherwise). Read without `isPolymorphed`: when a player reverts with dnd5e's own
 * button, the form's sheet stays in the world, still naming its original (`Actor5e#revertOriginalForm`), and is the origin of what it placed.
 */
const creatureOf = actor => game.actors?.get(actor.getFlag?.("dnd5e", "originalActor")) ?? actor;

/**
 * The tokens this source stands as on a scene: its own, or those of the same creature in another form (Wild Shape, Polymorph). dnd5e gives
 * a linked token the form's actor, and the origin of the effects stays on the one that placed them.
 */
export function sourceTokensOn(actor, scene) {
  const own = tokensOfActorOn(actor, scene);
  if ( own.length || actor.isToken ) return own;
  const creature = creatureOf(actor);
  return scene.tokens.filter(t => t.actor && (creatureOf(t.actor) === creature));
}

/**
 * The one token this source stands as on a scene: the linked one (the first, if it has several), else the only unlinked copy. null when
 * there is none, or several unlinked copies: which one placed the effect cannot be told (cast from the world's sheet, the usage card names
 * the selected token, or the first).
 */
export function sourceTokenOn(actor, scene) {
  const there = sourceTokensOn(actor, scene);
  return there.find(t => t.actorLink) ?? ((there.length === 1) ? there[0] : null);
}

/**
 * Is this source known to have had a token? One that never did (a hazard used from an actor nobody placed) did not leave anything. The
 * usage card tells it: its speaker names the token the activity was used from, or none. Without the card, a token on some scene does.
 */
function wasPlaced(effect, actor) {
  if ( actor.isToken ) return true;
  const speaker = game.messages?.get(String(effect?.system?.origin?.message ?? "").split(".").pop())?.speaker;
  if ( speaker ) return !!speaker.token;
  return Array.from(game.scenes ?? []).some(scene => sourceTokensOn(actor, scene).length);
}

/**
 * Does this creature see the source of an effect it bears?
 * @param {TokenDocument} token   The creature.
 * @param {ActiveEffect} effect   The effect.
 * @param {Actor|null} actor      Its source, when known.
 * @returns {boolean|null}  false too when the source left the creature's scene. null: cannot be told — source unknown, or known but never
 *   placed; vision out of service; the GM viewing another scene; several unlinked copies of it there (`sourceTokenOn`). An unlinked source whose token is deleted for good is unknown as well: its
 *   origin leads nowhere, and dnd5e also replaces the token of an unlinked creature that leaves a form, which stands there all the same.
 */
export function seesEffectSource(token, effect, actor) {
  if ( !actor || !token?.parent ) return null;
  if ( !sourceTokensOn(actor, token.parent).length ) return wasPlaced(effect, actor) ? false : null;
  if ( !isVisionAvailable() ) return null;
  const viewed = token.parent === globalThis.canvas?.scene;
  return canSee(tokenOnViewedScene(token.actor), tokenOnViewedScene(actor) ?? (viewed ? sourceTokenOn(actor, token.parent) : null));
}
