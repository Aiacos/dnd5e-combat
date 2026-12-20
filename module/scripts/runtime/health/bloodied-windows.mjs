/**
 * Lot F8-A: the `seesBloodied` moment (Scion of the Three, Bloodthirst: "an enemy you can see takes damage and is Bloodied after taking the
 * damage but not killed outright"). On the active GM, any damage to a creature (dnd5e keeps the Hit Points before the update in
 * `options.dnd5e.hp`) that leaves it Bloodied and not killed outright opens a hostile-only reaction window for each creature that sees it.
 * Unlike `becomesBloodied` it comes at EVERY wound, not only when the threshold is crossed. Bloodied counts at 0 Hit Points too (the user's
 * decision of 2026-12-20): a creature at 0 that does not die (a character, going down) counts as not killed outright; a monster at 0 dies, so
 * no window (reading A of the sheet).
 */

import { isBloodiedHp } from "../../core/characters/feats.mjs";
import { isObjectToken } from "../../adapter/movement/bodies.mjs";
import { samePlane } from "../../adapter/vision/plane.mjs";
import { canSee } from "../../adapter/vision/vision.mjs";
import { fireTargetWindow } from "../engine/reactions.mjs";
import { route } from "../router.mjs";

const tokenOfActor = actor => actor?.token ?? actor?.getActiveTokens?.(false, true)?.[0] ?? null;

/** Was this update a wound that leaves the creature Bloodied and not killed outright? Pure on the numbers (tests/heroes-of-faerun-f8-a.test.mjs). */
export function woundLeavesBloodied(before, after, { max, survivesZero=false }) {
  if ( !before || !after || !(Number(after.value) < Number(before.value)) ) return false;
  if ( !isBloodiedHp({ value: Number(after.value), effectiveMax: max }) ) return false;
  return (Number(after.value) > 0) || survivesZero;
}

function onUpdateActor(actor, changed, options) {
  if ( !foundry.utils.hasProperty(changed ?? {}, "system.attributes.hp") || options?.isRest || options?.isAdvancement ) return;
  const before = options?.dnd5e?.hp;
  const hp = actor.system?.attributes?.hp;
  const token = tokenOfActor(actor);
  if ( !before || !hp || !token?.parent ) return;
  const max = Number(hp.effectiveMax ?? hp.max);
  if ( !woundLeavesBloodied(before, hp, { max, survivesZero: actor.type === "character" }) ) return;
  const reactors = token.parent.tokens.filter(t => (t !== token) && t.actor && !isObjectToken(t) && samePlane(t, token) && (canSee(t, token) !== false)).map(t => t.uuid);
  if ( reactors.length ) fireTargetWindow("seesBloodied", reactors, token.uuid, token.name, { promptKey: "ReactionSangEnnemi", what: "seeing a Bloodied enemy", hostile: true });
}

export function registerBloodiedWindows() {
  route("updateActor", onUpdateActor, { executor: true, label: "seesBloodied window not opened" });
}
