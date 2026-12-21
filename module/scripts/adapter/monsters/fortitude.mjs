/**
 * Undead Fortitude (§61) seen from Foundry: the item that carries it (`fortitude` content, by identifier) and the pending
 * save. The damage that triggers it is read in `dnd5e.preApplyDamage` (adapter/health/death.mjs, `planDamageAtZero`): the
 * save due leaves in the same write as the HP, as a flag of the actor, and the active GM plays it afterwards
 * (runtime/monsters/fortitude.mjs). As long as it waits, the creature is neither Dead nor Unconscious (`ensureDowned`).
 */

import { MODULE_ID } from "../../constants.mjs";
import { fortitudeSave } from "../../core/monsters/fortitude.mjs";
import { contentOf } from "../content/content.mjs";

const FLAG = "fortitude";

/** L'item de Robustesse de la non-vie de l'acteur, ou null. */
export function fortitudeOf(actor) {
  return (actor?.items ?? []).find(i => !!contentOf(i).entry?.fortitude) ?? null;
}

/** La sauvegarde en attente : `{ dc, item }`, ou null. */
export const pendingFortitude = actor => actor?.getFlag(MODULE_ID, FLAG) ?? null;

/**
 * `dnd5e.preApplyDamage`: if this damage drops the actor to 0 HP and the rule applies, the due save is recorded
 * in `updates` (written with the HP). Returns the save, or null.
 */
export function planFortitude(actor, hit, updates) {
  const item = fortitudeOf(actor);
  if ( !item ) return null;
  const breakers = contentOf(item).entry?.fortitude?.breakers;
  const save = fortitudeSave(breakers ? { ...hit, breakers } : hit);
  if ( !save ) return null;
  updates[`flags.${MODULE_ID}.${FLAG}`] = { dc: save.dc, item: item.name };
  return save;
}

export const clearFortitude = actor => actor.unsetFlag(MODULE_ID, FLAG);
