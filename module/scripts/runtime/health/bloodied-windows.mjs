/**
 * Lot F8-A: the `seesBloodied` moment (Scion of the Three, Bloodthirst: "an enemy you can see takes damage and is Bloodied after taking the
 * damage but not killed outright"). On the active GM, any damage to a creature (dnd5e keeps the Hit Points before the update in
 * `options.dnd5e.hp`) that leaves it Bloodied and not killed outright opens a hostile-only reaction window for each creature that sees it.
 * Unlike `becomesBloodied` it comes at EVERY wound, not only when the threshold is crossed. Bloodied is read by the Core's one reader
 * (`isBloodiedActor`: 0 Hit Points counts, a corpse does not); a creature at 0 that does not die (a character going down, a creature
 * knocked out by non-lethal damage) counts as not killed outright; a monster at 0 dies, so no window (reading A of the sheet).
 * Only creatures whose actor carries an item with a `seesBloodied` trigger are looked at (sight is only tested for them).
 */

import { woundLeavesBloodied } from "../../core/health/wounds.mjs";
import { isBloodiedActor } from "../../adapter/characters/bloodied.mjs";
import { isKnockedOut } from "../../adapter/health/knockout.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { isObjectToken } from "../../adapter/movement/bodies.mjs";
import { isUnpilotedObject } from "../../adapter/table/unpiloted-object.mjs";
import { samePlane } from "../../adapter/vision/plane.mjs";
import { canSee } from "../../adapter/vision/vision.mjs";
import { fireTargetWindow } from "../engine/reactions.mjs";
import { route } from "../router.mjs";

const tokenOfActor = actor => actor?.token ?? actor?.getActiveTokens?.(false, true)?.[0] ?? null;
const listens = actor => actor.items.some(i => contentOf(i).entry?.triggers?.some(t => t.on === "seesBloodied"));

function onUpdateActor(actor, changed, options) {
  if ( !foundry.utils.hasProperty(changed ?? {}, "system.attributes.hp") || options?.isRest || options?.isAdvancement ) return;
  const before = options?.dnd5e?.hp;
  const hp = actor.system?.attributes?.hp;
  const token = tokenOfActor(actor);
  if ( !before || !hp || !token?.parent || isUnpilotedObject(token) ) return;   // REA-117
  if ( !woundLeavesBloodied(before, hp, { bloodied: isBloodiedActor(actor), survivesZero: (actor.type === "character") || isKnockedOut(actor) }) ) return;
  const reactors = token.parent.tokens.filter(t => (t !== token) && t.actor && listens(t.actor) && !isObjectToken(t) && samePlane(t, token) && (canSee(t, token) !== false)).map(t => t.uuid);
  if ( reactors.length ) fireTargetWindow("seesBloodied", reactors, token.uuid, token.name, { promptKey: "ReactionSangEnnemi", what: "seeing a Bloodied enemy", hostile: true });
}

export function registerBloodiedWindows() {
  route("updateActor", onUpdateActor, { executor: true, label: "seesBloodied window not opened" });
}
