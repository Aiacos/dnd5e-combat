/**
 * F8: the end of an effect when its item runs out of uses (`endsWhen.usesSpent`, core/effects/endings.mjs): Elminster's Effulgent
 * Spheres ends with the last sphere. Active GM only; the end card says why (`FinGenerique.usesSpent`).
 */

import { usesSpentEnds } from "../../core/effects/endings.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { comesFromItemEffect } from "../../adapter/engine/triggers.mjs";
import { route } from "../router.mjs";
import { enqueue } from "../queue.mjs";
import { endingEffects, endEntry } from "./endings.mjs";

/** The item's uses ran out: the effects its `endsWhen.usesSpent` names end on its owner. */
async function onItemUsesSpent(item, changes) {
  const actor = item?.parent;
  const ids = contentOf(item).entry?.endsWhen?.usesSpent;
  if ( !ids || (actor?.documentName !== "Actor") || !foundry.utils.hasProperty(changes, "system.uses.spent") || !usesSpentEnds(item.system?.uses) ) return;
  const entries = endingEffects([actor]).filter(e => (e.item === item) && ids.some(id => comesFromItemEffect(e.effect, id)));
  if ( !entries.length ) return;
  const scene = actor.isToken ? actor.token?.parent : (actor.getActiveTokens?.(false, true)?.[0]?.parent ?? canvas?.scene);
  return enqueue(`endsWhen:${actor.uuid}`, async () => {
    const done = new Set();
    for ( const e of entries ) await endEntry(e, "usesSpent", scene, done);
  });
}

export function registerItemUsesSpent() {
  route("updateItem", onItemUsesSpent, { executor: true, label: "effect end when the item's uses ran out: not played" });
}
