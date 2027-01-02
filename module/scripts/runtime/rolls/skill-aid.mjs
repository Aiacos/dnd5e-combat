/**
 * §113: an aid requested for a skill or tool check (BG3 style) — the request goes to the helper's player
 * (`user.query` request of the core; failing that the active GM), who accepts or refuses:
 *  - Guidance: the helper REALLY casts the spell on the one who checks (its concentration, the skill's effect chosen in advance,
 *    without the question of the 18 effects); the native effect adds the 1d4, to this check and to the following ones as long as
 *    the spell lasts;
 *  - Bardic Inspiration: the bard uses its Inspiration for real on the one who checks (one use, the "Inspired" effect); the
 *    die is rolled after the check, if it is failed (runtime/rolls/roll-bonus.mjs);
 *  - Help: nothing is rolled, the check has Advantage (the interface sets it in the roll window) and a card says so.
 * A cast that does not happen (cancelled, lost to a failure chance, countered) gives nothing: the help reads refused.
 * The one who asks and already owns the helper (the same player, or the GM without a connected player) is not asked.
 */

import { MODULE_ID } from "../../constants.mjs";
import { replacesConcentration } from "../../core/spells/concentration.mjs";
import { rollerFor } from "../../adapter/spells/concentration.mjs";
import { answerWaitMs, timedWait, combatWindowSeconds, windowsUnlimited } from "../../adapter/table/dialogs.mjs";
import { lateAnswer, queryPlayer, waitLabel } from "../../adapter/table/player-wait.mjs";
import { guidanceSpellOf, guidanceEffectFor } from "../../adapter/rolls/skill-aid.mjs";
import { inspirationSourceOf, usesLeftFor } from "../../adapter/characters/inspiration.mjs";
import { castOnTargets } from "../engine/actions.mjs";
import { useLeft } from "../engine/suspended-uses.mjs";
import { windowHelpsCheck } from "../engine/reactions.mjs";
import { log, loc, say, locEsc, tokenOfActor } from "../shared.mjs";

export const SKILL_AID_QUERY = `${MODULE_ID}.skillAid`;

/** A free check is not a combat: the helper is given time to read. */
const answerSeconds = () => Math.max(20, combatWindowSeconds());

/** The name of the check: the skill or the tool. */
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

/** The help, on the client that owns the helper. Returns true if it is given. */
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
 * Helper side: the question, then the help. "No" at the end of the delay.
 * @param {{kind: "guidance"|"inspiration"|"help", helper: string, tester: string, skill: string|null, tool: string|null}} payload
 *   `helper`: uuid of the actor who helps; `tester`: uuid of the token making the check.
 */
export async function handleSkillAidQuery(payload, { timeout=null }={}) {
  const late = lateAnswer(timeout);   // the one who checks went on without the help: nothing is cast
  const actor = await fromUuid(payload.helper);
  const target = await fromUuid(payload.tester);
  if ( !actor || !target ) return false;
  const what = testLabel(payload);
  // Casting Guidance ends the Concentration in progress (dnd5e replaces it without a window): we say so. §494: only if the
  // creature already holds as many as its limit (several Concentrations at once: nothing drops below it).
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
  }, { fallback: "no", seconds: windowsUnlimited() ? null : answerSeconds(), awaiting: { actor, kind: "choice" } });   // §290: no delay, the GM forces
  if ( (answer !== "yes") || late(waitLabel("Aide")) ) return false;
  return perform(payload);
}

/**
 * On the tester's client: asks for help from whoever plays the helper. Returns true if it is given (Guidance is then
 * cast; its effect arrives a little later, through the active GM's resolution).
 * @param {{kind: "guidance"|"inspiration"|"help", helper: Actor, tester: TokenDocument,
 *   skill?: string|null, tool?: string|null, search?: boolean, agreed?: boolean}} request  `search`: for a search
 *   (Guidance only), no skill named; `agreed`: the helper's player already chose it.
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
    return (await queryPlayer(user, SKILL_AID_QUERY, payload, { timeout: answerWaitMs(answerSeconds()), actor: helper,
      label: waitLabel("Aide") })) === true;
  }
  catch(err) {
    console.warn(`${MODULE_ID} | check aid: no answer for ${helper.name}`, err);
    return false;
  }
}

export function registerSkillAid() {
  CONFIG.queries[SKILL_AID_QUERY] = handleSkillAidQuery;   // on every client: the helper's player is the one who answers
}
