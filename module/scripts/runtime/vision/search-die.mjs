/**
 * « Search: add a die? » (VIS-177 to VIS-182): one window before the rolls of a search, about the search and never about a skill, when the
 * character has something to spend; then the hidden rolls themselves, each with what was chosen. The players are told that something was
 * spent, never what it gave. Used by the Search action (runtime/vision/search.mjs) and by a neighbour that rolls for a search (`api.searchDie`).
 */

import { MODULE_ID } from "../../constants.mjs";
import { cleanSearchDie } from "../../core/vision/search-die.mjs";
import { heroicWanted } from "../../core/rolls/heroic.mjs";
import { searchDiceOf, changeRoll } from "../../adapter/vision/search-die.mjs";
import { hiddenMessage, hiddenOptions } from "../../adapter/rolls/hidden-roll.mjs";
import { heroicMode, spendHeroic } from "../../adapter/rolls/heroic.mjs";
import { spendReaction, destroyWhenSpent } from "../../adapter/characters/inspiration.mjs";
import { handleChoiceQuery } from "../../adapter/engine/choices.mjs";
import { rollerFor } from "../../adapter/spells/concentration.mjs";
import { answerWaitMs, combatWindowSeconds, windowsUnlimited } from "../../adapter/table/dialogs.mjs";
import { queryPlayer, waitLabel } from "../../adapter/table/player-wait.mjs";
import { requestSkillAid } from "../rolls/skill-aid.mjs";
import { esc, loc, locEsc, log, logQuiet, notice, say, tokenOfActor } from "../shared.mjs";

export const SEARCH_DIE_QUERY = `${MODULE_ID}.searchDie`;

/** A search is not an attack: time to read, as for an aid on a check. */
const seconds = () => Math.max(20, combatWindowSeconds());

/** Nobody sees this die but the GMs: no window of manual dice either. */
const rollHidden = async (formula, data={}) => (await new Roll(formula, data).evaluate({ allowInteractive: false })).total;

function optionLabel({ kind, label, formula, value }) {
  return loc(`FouilleDe.Choix.${kind}`, { label, formula, value });
}

/** What the window lists on this client: Heroic Inspiration leaves with this user's own setting on « never » (VIS-178). */
const offered = actor => searchDiceOf(actor).filter(o => (o.id !== "heroic") || heroicWanted(heroicMode(), null));

/** The other user whose screen gets the window; null when it opens on this client. */
function askedUser(actor) {
  const userId = game.user.isGM ? rollerFor(actor) : null;
  return (userId && (userId !== game.user.id)) ? userId : null;
}

/** On the client of whoever plays the searcher: the window, when there is something to spend. The list is read here, never received. */
async function handleSearchDieQuery({ actor: uuid }={}, { timeout=null }={}) {
  const actor = await fromUuid(uuid);
  if ( !actor?.isOwner ) return null;
  const options = offered(actor);
  if ( !options.length ) return null;
  return handleChoiceQuery({
    actor: actor.uuid, title: loc("FouilleDe.Titre"), icon: "fa-solid fa-magnifying-glass", tiles: true, prompt: loc("FouilleDe.Question"),
    // « Without » first: no answer in time spends nothing.
    options: [{ id: "no", label: loc("FouilleDe.Sans"), icon: "fa-solid fa-magnifying-glass" },
      ...options.map(o => ({ id: o.id, label: optionLabel(o), icon: "fa-solid fa-dice-d20" }))],
    ...(windowsUnlimited() ? {} : { seconds: seconds() })
  }, { timeout });
}

/** Pays for an item's option as `offerRollBonus` does; false when dnd5e refused. */
async function payItem(actor, { item, rule, activity, reaction }) {
  const targets = activity.consumption?.targets ?? [];
  const untracked = targets.some(c => c.type === "activityUses") && !Number(activity.uses?.max);
  const used = await activity.use({ [MODULE_ID]: { confirmed: true }, ...(untracked ? { consume: false } : {}) }, { configure: false }, { create: false }).catch(logQuiet);
  if ( !used ) return false;
  if ( reaction ) await spendReaction(actor);
  // §298: an activity that spends nothing in the data — the use of its item goes here.
  if ( rule.reroll && !targets.some(c => ["itemUses", "activityUses"].includes(c.type)) && Number(item.system.uses?.max) ) {
    await item.update({ "system.uses.spent": (Number(item.system.uses.spent) || 0) + 1 });
  }
  await destroyWhenSpent(actor, item, rule);
  return true;
}

/** Spends the option chosen; the die is rolled once, here. Null when it could not be spent, or when the ally asked refused. */
async function spend(actor, option) {
  const { kind, label, formula, value } = option;
  let data = actor.getRollData?.() ?? {};
  if ( option.id === "heroic" ) { if ( !await spendHeroic(actor) ) return null; }
  else if ( option.inspiration ) await option.inspiration.effect.delete();
  else if ( option.aid ) {
    const { helper, tester } = option.aid;
    // The player who just chose it also plays the helper: not asked twice.
    const agreed = option.aid.self || (rollerFor(helper) === rollerFor(actor));
    if ( !await requestSkillAid({ kind: "guidance", helper, tester, search: true, agreed }) ) {
      await say({ actor }, locEsc("FouilleDe.CarteRefus", { name: actor.name, die: label }));
      return null;
    }
  } else {
    data = option.activity.getRollData?.() ?? data;
    if ( !await payItem(actor, option) ) return null;
  }
  const die = { kind, label, formula, total: (kind === "die") ? await rollHidden(formula, data) : (kind === "set") ? value : 0 };
  await say({ actor }, locEsc("FouilleDe.Carte", { name: actor.name, die: label }), { searchDie: true });
  const token = tokenOfActor(actor), heroic = option.id === "heroic";
  if ( token ) notice(token, { key: "FouilleDe.Avis", data: { die: label } }, heroic ? "heroic" : "gain", { all: true, action: heroic ? "heroic" : "stage", outcome: "success" });
  log(`search: ${actor.name} spends ${option.id}`);
  return die;
}

/**
 * Asks whoever plays this character what to add to its search, and spends it. Call it before any roll of the search, from a client that owns
 * the character. No window when it has nothing to spend.
 * @param {Actor} actor
 * @returns {Promise<{kind: "die"|"reroll"|"set", label: string, formula: string, total: number}|null>}  null: a search without a die
 */
export async function askSearchDie(actor) {
  if ( !actor?.isOwner || !searchDiceOf(actor).length ) return null;
  const userId = askedUser(actor);
  let answer = null;
  if ( !userId ) answer = await handleSearchDieQuery({ actor: actor.uuid });
  else {
    try { answer = await queryPlayer(game.users.get(userId), SEARCH_DIE_QUERY, { actor: actor.uuid }, { timeout: answerWaitMs(seconds()), actor, label: waitLabel("Fouille") }); }
    catch(err) { console.warn(`${MODULE_ID} | search die for ${actor.name}: no answer from the player`, err); }
  }
  // Read again: it may have been spent elsewhere while the window was open.
  const option = answer?.id ? searchDiceOf(actor).find(o => o.id === answer.id) : null;
  return option ? spend(actor, option) : null;
}

/** For the GMs, on the Perception card: what was added, the total before and after. */
const gmLine = ({ kind, label, formula, total }, before, after) => locEsc(`FouilleDe.CarteMJ.${kind}`, { label, formula, total, before, after });

/**
 * One hidden roll of a search, with what was chosen.
 * @param {Actor} actor
 * @param {string} skill
 * @param {object|null} chosen   what `askSearchDie` gave
 * @param {object} [options]
 * @param {object} [options.config]   more of dnd5e's roll configuration (Disadvantage…)
 * @param {string[]} [options.parts]  more dice on the roll
 * @param {boolean} [options.card]    post the « ? » card, whose content only the GMs read
 * @returns {Promise<{roll: D20Roll, total: number, before: number}|null>}  `before`: the total without what was chosen
 */
export async function rollSearchCheck(actor, skill, chosen=null, { config={}, parts=[], card=false }={}) {
  const die = cleanSearchDie(chosen);
  const tag = die?.label.replace(/[[\]{}@]/g, "").trim();
  const added = (die?.kind === "die") ? [`${die.total}${tag ? `[${tag}]` : ""}`] : [];   // Foundry cannot parse an empty « [] »
  const all = [...parts, ...added];
  const rolls = await actor.rollSkill({ skill, ...config, rolls: [{ ...(all.length ? { parts: all } : {}), options: hiddenOptions() }] },
    { configure: false }, (card && !die) ? hiddenMessage() : { create: false });
  const roll = rolls?.[0];
  if ( !Number.isFinite(roll?.total) ) return null;
  let gain = 0;
  if ( die?.kind === "die" ) gain = die.total;
  else if ( die ) gain = changeRoll(roll, die.kind, (die.kind === "set") ? die.total : await rollHidden("1d20"));
  const before = roll.total - gain;
  if ( card && die ) await postCard(actor, skill, roll, gmLine(die, before, roll.total));
  return { roll, total: roll.total, before };
}

/** The « ? » card of a roll changed after its evaluation: the one `rollSkill` would have posted (dnd5e 6.1.2 `#rollSkillTool`), plus the GMs' line. */
function postCard(actor, skill, roll, line) {
  const ability = roll.data?.abilityId ?? actor.system?.skills?.[skill]?.ability;
  const flavor = game.i18n.format("DND5E.SkillPromptTitle", { skill: CONFIG.DND5E.skills[skill].label, ability: CONFIG.DND5E.abilities[ability]?.label ?? "" });
  return roll.constructor.toMessage([roll], { type: "check", system: { ability, skill }, speaker: ChatMessage.implementation.getSpeaker({ actor }),
    flavor: `${esc(flavor)}<br>${line}` }, hiddenMessage());
}

/** For the neighbours that roll for a search (`api.searchDie`). */
export const searchDieApi = Object.freeze({
  /**
   * Has this character something to spend on a search → true when `ask` may open the window. Asked from a GM's client for a character a player
   * plays: that player's own setting for Heroic Inspiration is not known here, so with that alone to spend `ask` may open nothing.
   */
  available: actor => (askedUser(actor) ? searchDiceOf(actor) : offered(actor)).length > 0,
  /** Opens « Search: add a die? » on the screen of whoever plays the character and spends the choice → `{ kind, label, formula, total }`, or null. Before any roll. */
  ask: actor => askSearchDie(actor),
  /** One roll of a search, hidden and without a card, with what `ask` (or `searched.die`) gave → `{ roll, total, before }`, or null. */
  roll: (actor, skill, die=null) => rollSearchCheck(actor, skill, die)
});

export function registerSearchDie() {
  CONFIG.queries[SEARCH_DIE_QUERY] = handleSearchDieQuery;   // on every client: the searcher's player answers
}
