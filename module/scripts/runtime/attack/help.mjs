/**
 * Soutien (Help, SPEC §15.2, règles 2024), partie attaque, sur le MJ actif :
 *  - l'item Soutien utilisé sur un ennemi : une marque est posée sur lui ;
 *  - une attaque d'un allié de l'aidant contre lui : l'avantage est donné au jet (adapter/effects/conditions.mjs),
 *    puis la marque est consommée ;
 *  - au début du prochain tour de l'aidant, ou à la fin du combat, les marques restantes tombent.
 * La partie « test de caractéristique » du Soutien : runtime/rolls/skill-aid.mjs (§113, hors combat).
 */

import { MODULE_ID } from "../../constants.mjs";
import { takesBasicAction } from "../../adapter/turn/basics.mjs";
import { helpMarksOn, helpMarksUsedBy, markHelped } from "../../adapter/attack/help.mjs";
import { route } from "../router.mjs";
import { log, loc } from "../shared.mjs";
import { speakerTokenOf } from "../../adapter/turn/turn.mjs";
import { offerHelpSwap } from "../turn/help-swap.mjs";
import { enqueue } from "../queue.mjs";
import { placeHelpEffects } from "./help-effect.mjs";

async function onUsage(message) {
  const activity = message.getAssociatedActivity?.();
  // §72 : l'item Soutien, ou une activité qui le déclare (`basicActions` : Maître des tactiques, à 9 m).
  if ( !takesBasicAction(activity, "help") ) return;
  const helper = speakerTokenOf(message);
  if ( !helper ) return;
  const targets = (message.system?.targets ?? []).map(t => fromUuidSync(t.token)).filter(t => t && (t !== helper));
  const target = targets[0];
  if ( !target ) return ui.notifications.info(loc("Soutien.SansCible", { name: helper.name }));
  await markHelped(target, helper, { name: loc("Soutien.Marque", { name: helper.name }), img: "icons/svg/aura.svg" });
  log(`help: ${helper.name} distracts ${target.name}`);
  await placeHelpEffects(helper, target);   // F8 (B1): Withering Wordplay
  // The swap of places the Help allows (Duo): asked in the background, so the windows never hold the other Help cards back.
  queueSwap(helper);
}

/** The swap of places a Help allows (Duo), asked in the background, one at a time per helper. */
function queueSwap(helper) {
  enqueue(`help-swap:${helper.uuid}`, () => offerHelpSwap(helper)).catch(err => log(`help: the swap offer of ${helper.name} failed (${err.message})`));
}

/** The Help given to an ability check (the card of runtime/rolls/skill-aid.mjs): the same offer, if the card's author really plays the helper. */
function onCheckHelp(message) {
  const helper = fromUuidSync(message.getFlag(MODULE_ID, "helpCheck")?.helper ?? "", { strict: false });
  if ( !helper?.actor ) return;
  const author = message.author;
  if ( !author || !(author.isGM || helper.actor.testUserPermission(author, "OWNER")) ) { log(`help: the check help card of ${helper.name} was not written by its player, no swap offered`); return; }
  queueSwap(helper);
}

async function onAttack(message) {
  const attacker = speakerTokenOf(message);
  if ( !attacker ) return;
  for ( const t of message.system?.targets ?? [] ) {
    const target = fromUuidSync(t.token);
    const used = helpMarksUsedBy(attacker, target);
    if ( !used.length ) continue;
    await target.actor.deleteEmbeddedDocuments("ActiveEffect", used.map(e => e.id));
    log(`help used: ${attacker.name} against ${target.name}`);
  }
}

/** Retire les marques posées par cet aidant (tous les tokens du combat), ou toutes si `helper` est null. */
async function dropMarks(combat, helper=null) {
  for ( const combatant of combat.combatants ) {
    const actor = combatant.token?.actor;
    const marks = helpMarksOn(actor).filter(e => !helper || (e.getFlag(MODULE_ID, "help").helper === helper.uuid));
    if ( marks.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", marks.map(e => e.id));
  }
}

export function registerHelp() {
  const executor = { executor: true, label: "help" };
  route("createChatMessage", message => (message.type === "usage") ? onUsage(message)
    : (message.type === "attack") ? onAttack(message) : message.getFlag(MODULE_ID, "helpCheck") ? onCheckHelp(message) : null, executor);
  // « Avant le début de votre prochain tour » : au tour de l'aidant, ses marques tombent.
  route("combatTurnChange", (combat, prior, current) => dropMarks(combat, combat.combatants.get(current.combatantId)?.token ?? null),
    { executor: true, label: "help: ends on the helper's turn" });
  route("deleteCombat", combat => dropMarks(combat), { executor: true, label: "help: end of combat" });
}
