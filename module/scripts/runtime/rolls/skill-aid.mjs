/**
 * §113 : une aide demandée pour un test de compétence ou d'outil (à la manière de BG3) — la demande part au joueur de l'aidant
 * (requête `user.query` du cœur ; à défaut le MJ actif), qui accepte ou refuse :
 *  - Assistance : l'aidant lance VRAIMENT le sort sur le testeur (sa concentration, l'effet de la compétence choisi d'avance,
 *    sans la question des 18 effets) ; l'effet natif ajoute le 1d4, à ce test et aux suivants tant que le sort dure ;
 *  - Inspiration bardique : le barde utilise pour de bon son Inspiration sur le testeur (une utilisation, l'effet « Inspiré ») ; le
 *    dé se lance après le test, s'il est raté (runtime/rolls/roll-bonus.mjs) ;
 *  - Soutien : rien n'est lancé, le test a l'Avantage (l'interface le pose dans la fenêtre du jet) et une carte le dit.
 * A cast that does not happen (cancelled, lost to a failure chance, countered) gives nothing: the help reads refused.
 * Celui qui demande et possède déjà l'aidant (le même joueur, ou le MJ sans joueur connecté) n'est pas questionné.
 */

import { MODULE_ID } from "../../constants.mjs";
import { replacesConcentration } from "../../core/spells/concentration.mjs";
import { rollerFor } from "../../adapter/spells/concentration.mjs";
import { timedWait, combatWindowSeconds, windowsUnlimited } from "../../adapter/table/dialogs.mjs";
import { queryPlayer, waitLabel } from "../../adapter/table/player-wait.mjs";
import { guidanceSpellOf, guidanceEffectFor } from "../../adapter/rolls/skill-aid.mjs";
import { inspirationSourceOf, usesLeftFor } from "../../adapter/characters/inspiration.mjs";
import { castOnTargets } from "../engine/actions.mjs";
import { useLeft } from "../engine/suspended-uses.mjs";
import { windowHelpsCheck } from "../engine/reactions.mjs";
import { log, loc, say, locEsc, tokenOfActor } from "../shared.mjs";

export const SKILL_AID_QUERY = `${MODULE_ID}.skillAid`;

/** Un test libre n'est pas un combat : on laisse à l'aidant le temps de lire. */
const answerSeconds = () => Math.max(20, combatWindowSeconds());

/** Le nom du test : la compétence ou l'outil. */
function testLabel({ skill=null, tool=null, search=false }) {
  if ( search ) return loc("FouilleDe.Nom");   // VIS-180: a search names no skill
  if ( skill ) return game.i18n.localize(CONFIG.DND5E.skills?.[skill]?.label ?? skill);
  return globalThis.dnd5e?.documents?.Trait?.keyLabel?.(tool, { trait: "tool" }) ?? tool ?? "";
}

/** Casts on the tester; false (and nothing given) when the cast does not happen. A cast suspended by a gate is awaited. */
async function castAid(actor, activity, usage, target) {
  const left = await useLeft(activity.uuid, () => castOnTargets(activity, usage, [target.uuid]));
  if ( !left ) log(`check aid: ${actor.name}'s ${activity.item?.name} did not go off, ${target.name} gets nothing`);
  return left;
}

/**
 * VIS-181: Guidance for a search. The spell is cast (its concentration replaces the one the caster cannot keep) but leaves neither effect nor
 * concentration: its die counts for this search alone, and its running effect would name a skill.
 */
async function castForSearch(actor, target) {
  const activity = guidanceSpellOf(actor)?.system.activities?.contents[0];
  if ( !activity ) return false;
  const replaced = replacedConcentration(actor);
  const usage = [{ [MODULE_ID]: { confirmed: true }, concentration: { begin: false } }, { configure: false }, { create: false }];
  if ( !(await castAid(actor, activity, usage, target)) ) return false;
  if ( replaced ) await actor.endConcentration(replaced.id);
  log(`guidance: ${actor.name} for the search of ${target.name}`);
  return true;
}

/** The concentration that casting one more spell would end, or null. §494: only once the creature holds as many as its limit. */
function replacedConcentration(actor) {
  const held = Array.from(actor.concentration?.effects ?? []);
  return replacesConcentration(held.length, actor.system?.attributes?.concentration?.limit) ? held[0] : null;
}

/** L'aide, sur le client qui possède l'aidant. Rend true si elle est donnée. */
async function perform({ kind, helper, tester, skill, tool, search=false }) {
  const actor = await fromUuid(helper);
  const target = await fromUuid(tester);
  if ( !actor || !target?.actor ) return false;
  if ( search ) return castForSearch(actor, target);
  const what = testLabel({ skill, tool });
  if ( kind === "help" ) {
    // The helper's token rides on the card: the GM reads it (runtime/attack/help.mjs) to offer the swap of places some features allow with the Help.
    const helperToken = tokenOfActor(actor)?.uuid ?? null;
    await say({ actor }, locEsc("AideTest.CarteSoutien", { helper: actor.name, name: target.name, test: what }), helperToken ? { helpCheck: { helper: helperToken } } : null);
    log(`help: ${actor.name} helps ${target.name} with their ${what} check (Advantage)`);
    windowHelpsCheck(helperToken, target.uuid);   // Arcana lot 9 (F15): what the Help triggers (Arcane Safeguard)
    return true;
  }
  if ( kind === "inspiration" ) {
    const source = inspirationSourceOf(actor);
    if ( !source ) {
      ui.notifications.warn(loc("AideTest.SansInspiration", { name: actor.name }));
      return false;
    }
    if ( !(await castAid(actor, source.activity, [{ [MODULE_ID]: { confirmed: true } }, { configure: false }, {}], target)) ) return false;
    log(`Bardic Inspiration: ${actor.name} inspires ${target.name} (${what})`);
    return true;
  }
  const spell = guidanceSpellOf(actor);
  const found = guidanceEffectFor(spell, skill);
  if ( !found ) {
    ui.notifications.warn(loc("AideTest.SansSort", { name: actor.name }));
    return false;
  }
  const usage = [{ [MODULE_ID]: { choice: found.effectId, confirmed: true } }, { configure: false }, {}];
  if ( !(await castAid(actor, found.activity, usage, target)) ) return false;
  log(`guidance: ${actor.name} casts ${spell.name} on ${target.name} (${what})`);
  return true;
}

/**
 * Côté de l'aidant : la question, puis l'aide. « Non » au bout du délai.
 * @param {{kind: "guidance"|"inspiration"|"help", helper: string, tester: string, skill: string|null, tool: string|null}} payload
 *   `helper` : uuid de l'acteur qui aide ; `tester` : uuid du token qui fait le test.
 */
export async function handleSkillAidQuery(payload) {
  const actor = await fromUuid(payload.helper);
  const target = await fromUuid(payload.tester);
  if ( !actor || !target ) return false;
  const what = testLabel(payload);
  // Lancer Assistance met fin à la concentration en cours (dnd5e la remplace sans fenêtre) : on le dit. §494 : seulement si la créature
  // en tient déjà autant que sa limite (plusieurs concentrations à la fois : rien ne tombe en dessous).
  const current = (payload.kind === "guidance") ? replacedConcentration(actor) : null;
  const source = payload.kind === "inspiration" ? inspirationSourceOf(actor) : null;
  const ask = { guidance: "DemandeAssistance", inspiration: "DemandeInspiration", help: "DemandeSoutien" }[payload.kind];
  const lines = [payload.search ? loc("FouilleDe.DemandeAssistance", { name: target.name }) : loc(`AideTest.${ask}`, { name: target.name, test: what, formula: source?.formula ?? "",
    left: source ? usesLeftFor(source.activity) : 0 })];
  if ( current ) lines.push(loc("AideTest.FinConcentration", { effect: current.name }));
  const answer = await timedWait({
    window: { title: loc(`AideTest.${{ guidance: "TitreAssistance", inspiration: "TitreInspiration", help: "TitreSoutien" }[payload.kind]}`, { name: actor.name }) },
    content: lines.map(l => `<p>${l}</p>`).join(""),
    buttons: [
      { action: "yes", label: loc("AideTest.Accepter"), icon: "fa-solid fa-hand-holding-heart", default: true },
      { action: "no", label: loc("AideTest.Refuser"), icon: "fa-solid fa-xmark" }
    ]
  }, { fallback: "no", seconds: windowsUnlimited() ? null : answerSeconds(), awaiting: { actor, kind: "choice" } });   // §290 : sans délai, le MJ force
  if ( answer !== "yes" ) return false;
  return perform(payload);
}

/**
 * Sur le client du testeur : demande l'aide à qui joue l'aidant. Rend true si elle est donnée (l'Assistance est alors lancée ;
 * son effet arrive un peu après, par la résolution du MJ actif).
 * @param {{kind: "guidance"|"inspiration"|"help", helper: Actor, tester: TokenDocument, skill?: string|null, tool?: string|null,
 *   search?: boolean, agreed?: boolean}} request  `search`: for a search (Guidance only), no skill named; `agreed`: the helper's player already chose it.
 */
export async function requestSkillAid({ kind, helper, tester, skill=null, tool=null, search=false, agreed=false }) {
  const payload = { kind, helper: helper.uuid, tester: tester.uuid, skill, tool, ...(search ? { search } : {}) };
  const userId = rollerFor(helper);
  if ( (agreed && helper.isOwner) || (userId === game.user.id) || (!userId && helper.isOwner) ) return perform(payload);
  const user = userId ? game.users.get(userId) : game.users.activeGM;
  if ( !user ) {
    ui.notifications.warn(loc("AideTest.Personne", { name: helper.name }));
    return false;
  }
  try {
    return (await queryPlayer(user, SKILL_AID_QUERY, payload, { timeout: (answerSeconds() + 15) * 1000, actor: helper,
      label: waitLabel("Aide") })) === true;
  }
  catch(err) {
    console.warn(`${MODULE_ID} | check aid: no answer for ${helper.name}`, err);
    return false;
  }
}

export function registerSkillAid() {
  CONFIG.queries[SKILL_AID_QUERY] = handleSkillAidQuery;   // sur tous les clients : c'est le joueur de l'aidant qui répond
}
