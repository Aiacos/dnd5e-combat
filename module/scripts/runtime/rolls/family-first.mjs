/**
 * Heroes of Faerun F8 B2 (Zhentarim Ruffian, Family First; content key `familyFirst`): "if you have Heroic Inspiration when you roll
 * Initiative, you can expend it so that you and your allies have Advantage on the roll".
 *
 * Reading (sheet Q1, reading A): the Initiative of a combat is one common roll. When a combatant that bears the feature joins a combat
 * that has not started, with no Initiative yet, its player is asked BEFORE any roll whether to spend Heroic Inspiration; if so, it is
 * spent and the combat remembers it (a flag), and every first Initiative roll of the bearer and of the creatures allied with it is made with Advantage (`dnd5e.preConfigureInitiative`). Nothing is offered without Heroic Inspiration.
 */

import { MODULE_ID } from "../../constants.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { askChoice } from "../../adapter/engine/choices.mjs";
import { hasHeroic, spendHeroic } from "../../adapter/rolls/heroic.mjs";
import { areAllies } from "../../adapter/table/factions.mjs";
import { route } from "../router.mjs";
import { log } from "../shared.mjs";

const FLAG = "familyFirst";

/** The feature of the actor that carries the rule, or null. */
const featureOf = actor => Array.from(actor?.items ?? []).find(i => contentOf(i).entry?.familyFirst === true) ?? null;

/** The question to the bearer, when a combatant of a combat not yet started joins it with no Initiative. */
async function offer(combatant) {
  const combat = combatant.parent;
  const actor = combatant.actor;
  if ( !combat || combat.started || (combatant.initiative !== null) || !actor ) return;
  const feature = featureOf(actor);
  if ( !feature ) return;
  if ( !hasHeroic(actor) ) { log(`${feature.name}: not offered (${actor.name} has no Heroic Inspiration)`); return; }
  if ( combat.getFlag(MODULE_ID, FLAG) ) return;
  const answer = await askChoice(actor, {
    actor: actor.uuid, item: feature.name,
    prompt: game.i18n.localize("DND5ECOMBAT.FamilyFirst.Question"),
    // "No" first: without an answer in time, nothing is spent.
    options: [{ id: "no", label: game.i18n.localize("DND5ECOMBAT.FamilyFirst.Non") }, { id: "yes", label: game.i18n.localize("DND5ECOMBAT.FamilyFirst.Oui") }]
  });
  if ( answer?.id !== "yes" ) { log(`${feature.name}: ${actor.name} keeps Heroic Inspiration`); return; }
  // Re-read after the answer: another bearer may have answered first, or the bearer may have rolled meanwhile.
  if ( (combatant.initiative !== null) || combat.getFlag(MODULE_ID, FLAG) ) { log(`${feature.name}: not spent (the combat moved on while ${actor.name} answered)`); return; }
  if ( !await spendHeroic(actor) ) return;
  await combat.setFlag(MODULE_ID, FLAG, combatant.tokenId ?? combatant.id);
  log(`${feature.name}: ${actor.name} spent Heroic Inspiration, the bearer and its allies roll Initiative with Advantage`);
}

/** The combat that holds this actor, still with no Initiative, and carries a Family First mark (a combat can start before its rolls). */
function markedCombat(actor) {
  for ( const combat of game.combats ?? [] ) {
    if ( !combat.getFlag(MODULE_ID, FLAG) ) continue;
    if ( combat.combatants.some(c => (c.actorId === actor.id) && (c.initiative === null)) ) return combat;
  }
  return null;
}

/** dnd5e builds an Initiative roll: Advantage for the bearer and its allies when the combat carries the mark. */
function onConfigureInitiative(actor, rollConfig) {
  const combat = markedCombat(actor);
  if ( !combat ) return;
  const bearer = combat.combatants.get(combat.getFlag(MODULE_ID, FLAG)) ?? combat.combatants.find(c => c.tokenId === combat.getFlag(MODULE_ID, FLAG));
  const own = combat.combatants.find(c => c.actorId === actor.id);
  if ( !bearer?.token || !own?.token ) return;
  if ( (own.id !== bearer.id) && !areAllies(own.token, bearer.token) ) return;
  rollConfig.options ??= {};
  rollConfig.options.advantage = true;
  log(`Family First: ${actor.name} rolls Initiative with Advantage`);
}

/** Once the bearer and every ally have rolled, the mark is dropped, so a later "Reset initiative" re-rolls without Advantage. */
function onInitiativeRolled(combatant, changes) {
  const combat = combatant.parent;
  const mark = combat?.getFlag(MODULE_ID, FLAG);
  if ( !mark || (changes?.initiative == null) ) return null;
  const bearer = combat.combatants.get(mark) ?? combat.combatants.find(c => c.tokenId === mark);
  if ( !bearer?.token ) return null;
  const pending = combat.combatants.some(c => (c.initiative === null) && c.token && ((c.id === bearer.id) || areAllies(c.token, bearer.token)));
  return pending ? null : combat.unsetFlag(MODULE_ID, FLAG);
}

export function registerFamilyFirst() {
  route("createCombatant", offer, { executor: true, label: "Family First not offered" });
  route("updateCombatant", onInitiativeRolled, { executor: true, label: "Family First mark not cleared" });
  route("dnd5e.preConfigureInitiative", onConfigureInitiative, { label: "Family First Advantage not applied" });
}
