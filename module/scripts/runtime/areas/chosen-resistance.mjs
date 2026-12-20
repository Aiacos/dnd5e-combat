/**
 * Lot F8-A: the Resistance a bearer chooses for his aura (`aura.chosenResistance`, Aura of Elemental Shielding). The choice is the item's
 * flag `chosenResistance`, read by adapter/areas/auras.mjs. Out of combat the feature's activity asks the type; in combat that activity is
 * refused (the type changes only at the start of the bearer's turn, "Keep" first: the window below, opened by the active GM).
 */

import { MODULE_ID } from "../../constants.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { combatantFor } from "../../adapter/turn/turn.mjs";
import { askChoice } from "../../adapter/engine/choices.mjs";
import { route } from "../router.mjs";
import { enqueue } from "../queue.mjs";
import { log, loc } from "../shared.mjs";

const damageName = type => (CONFIG.DND5E?.damageTypes?.[type]?.label ?? type);

/** The type chosen now: asks the bearer (the current one first, as "Keep"); returns true when a type is set. */
async function chooseType(actor, item, rule) {
  const current = item.getFlag(MODULE_ID, "chosenResistance");
  const types = rule.types.includes(current) ? [current, ...rule.types.filter(t => t !== current)] : rule.types;
  const answer = await askChoice(actor, { actor: actor.uuid, item: item.name, untimed: true,
    prompt: loc("Resistance.Question", { item: item.name }),
    options: types.map(t => ({ id: t, label: (t === current) ? loc("Resistance.Garder", { type: damageName(t) }) : damageName(t) })) });
  const type = answer?.id;
  if ( !rule.types.includes(type) || (type === current) ) return false;
  await item.setFlag(MODULE_ID, "chosenResistance", type);
  log(`${actor.name}: ${item.name}, Resistance to ${type}`);
  Hooks.callAll(`${MODULE_ID}.refreshAuras`);
  return true;
}

/** The activity of an aura with a chosen Resistance: out of combat it asks the type, in combat it is refused; dnd5e's own use never runs. */
function onPreUse(activity) {
  const rule = activity?.item ? contentOf(activity.item).entry?.aura?.chosenResistance : null;
  const actor = activity?.actor;
  if ( !rule || (rule.activity !== activity.id) || !actor ) return true;
  if ( combatantFor(actor) ) ui.notifications.warn(loc("Resistance.EnCombat", { item: activity.item.name }));
  else chooseType(actor, activity.item, rule).catch(err => console.error(`${MODULE_ID} | chosen Resistance`, err));
  return false;
}

/** The start of a bearer's turn: he may change the type. Active GM; the question goes to his player. */
function onUpdateCombat(combat, changes) {
  if ( !(("turn" in (changes ?? {})) || ("round" in (changes ?? {}))) || !combat.started ) return;
  const actor = combat.combatant?.actor;
  if ( !actor ) return;
  for ( const item of actor.items ) {
    const rule = contentOf(item).entry?.aura?.chosenResistance;
    if ( rule && item.getFlag(MODULE_ID, "chosenResistance") ) enqueue(`chosenResistance:${item.uuid}`, () => chooseType(actor, item, rule));
  }
}

export function registerChosenResistance() {
  route("dnd5e.preUseActivity", onPreUse, { cancellable: true, label: "chosen Resistance not asked" });
  route("updateCombat", onUpdateCombat, { executor: true, label: "chosen Resistance not offered at the start of the turn" });
}
