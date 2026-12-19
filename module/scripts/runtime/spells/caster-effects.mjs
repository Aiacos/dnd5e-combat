/**
 * F2: effects of an item that belong to the caster (item key `casterEffects`: Cacophonic Shield's thunder Resistance). When the activity
 * uses an area, dnd5e and the engine give the activity's effects to the creatures the area covers; an effect that is the caster's own is
 * kept away from them (`dropsEffects`) and put on the caster here, when the activity is used, dependent on the spell's concentration (so it
 * ends with it). Active GM only. F5 brick 3b: `{ choose: [ids] }` — the caster chooses one of them (Songal's Elemental Suffusion: the
 * damage type it resists), through the Core's choice window (its player, else the GM; no answer: the first).
 */

import { MODULE_ID } from "../../constants.mjs";
import { casterEffectPlan } from "../../core/spells/caster-effects.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { askChoice } from "../../adapter/engine/choices.mjs";
import { placeItemEffect } from "../../adapter/effects/effects.mjs";
import { concentrationOn } from "../../adapter/summons/summons.mjs";
import { enqueue } from "../queue.mjs";
import { route } from "../router.mjs";
import { log } from "../shared.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** The concentration the use opens, which may appear a moment after the usage card (null: the item has none). */
export async function concentrationOf(item) {
  if ( !item.system?.properties?.has?.("concentration") ) return null;
  for ( let i = 0; i < 15; i++ ) {
    const effect = concentrationOn(item);
    if ( effect ) return effect;
    await pause(200);
  }
  return null;
}

async function onUsage(message) {
  // A recast (the same activity again while the concentration holds, no slot) puts nothing again: the effect is already there.
  if ( (message.type !== "usage") || message.getFlag(MODULE_ID, "recast") ) return;
  const activity = message.getAssociatedActivity?.();
  const item = activity?.item;
  const declared = item ? contentOf(item).entry?.casterEffects?.[activity.id] : null;
  const caster = item?.actor;
  if ( !declared || !caster ) return;
  const ids = await chosenIds(item, caster, casterEffectPlan(declared));
  if ( !ids.length ) return;
  const dependentOn = (await concentrationOf(item))?.uuid ?? null;
  const scaling = Math.max(0, Number(message.system?.scaling) || 0);
  for ( const id of ids ) {
    const placed = await placeItemEffect(item, id, caster, { scaling, dependentOn });
    if ( placed ) log(`${item.name}: "${placed.name}" on ${caster.name}`);
  }
}

/** The effects to put on the caster: all of them, or the one the caster chooses (no answer: the first). */
async function chosenIds(item, caster, { ids, choose }) {
  if ( !choose ) return ids;
  const options = ids.map(id => ({ id, label: item.effects.get(id)?.name ?? id }));
  const answer = await askChoice(caster, { actor: caster.uuid, item: item.name, options });
  const id = options.some(o => o.id === answer?.id) ? answer.id : ids[0];
  log(`${item.name}: ${caster.name} chose "${item.effects.get(id)?.name ?? id}"${answer ? "" : " (no answer: the first)"}`);
  return [id];
}

export function registerCasterEffects() {
  route("createChatMessage", message => enqueue(`caster-effects:${message.id}`, () => onUsage(message)),
    { executor: true, label: "caster effects not placed" });
}
