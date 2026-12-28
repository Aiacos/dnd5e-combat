/**
 * After casting one's own spell (content key `afterCast`, Arcana Unleashed lot 3, family F1): a feature that answers the spells its
 * bearer casts — "when you cast an Abjuration spell using a spell slot, you can…", "…you regain your use of it", "immediately after
 * you cast a spell that restores Hit Points or ends a condition…". The rule names the feature's activity to OFFER (the bearer's
 * owner is asked, "No" first), to PLAY without asking, or the use of the feature to REGAIN; filters say which casts count.
 *
 *   afterCast: rule | rule[]
 *   rule = {
 *     activity?   the feature's activity (16 characters) offered or played; a list: one of them, chosen in the same question
 *                 (Necromancy Adept: the smallest or the largest Hit Die) — with target "self" only
 *     ask?        false: played without asking (default: offered)
 *     restore?    another activity of the feature, that gives its expended use back for a price (Beguiling Magic: one Bardic Inspiration):
 *                 offered in the same question, which says so, when no use is left and the price can be paid; with `activity`, asked
 *     regain?     true: the feature regains one expended use (no activity needed; nothing asked)
 *     target?     who the activity is used on: "self" (default), "spellTarget" (one of the spell's targets, chosen) or "creature"
 *                 (a creature the bearer sees, within the activity's range, chosen)
 *     creatureTypes?  with target "creature" or "spellTarget": only these creature types are offered (Undead Vitality: undead)
 *     scaling?    "slot": the activity is used at the spell slot's level (`@scaling` = that level)
 *     healBonus?  "slot": the healing the activity rolls gains the spell slot's level (Necromancy Adept: "the total rolled plus the
 *                 level of spell slot expended", where `@scaling` already counts the Hit Point Dice spent)
 *     school?     a spell school or a list of them ("abj", "con", "div", "enc", "evo", "ill", "nec", "trs")
 *     slot?       true: only a spell cast with a spell slot (no cantrip, ritual, innate or item spell), read from how the spell is prepared;
 *                 "spent": only a cast that really spent a slot (dnd5e's record of it on the card), so not a free cast of a prepared
 *                 spell — and also the slots the Core spends itself, with no card: a smite, a spell readied
 *     minLevel?   the cast level at least (1–9)
 *     castTime?   "action", "bonus" or "reaction", or a list: the casting activity's activation
 *     does?       "heal", "cure" or "summon", or a list (any of them): the spell restores Hit Points, ends a condition, summons
 *     ownTurn?    true: only on the bearer's own turn (or out of combat)
 *     via?        "effect" (with `effect` and `hitDice: "slot"`): the rule is carried by an EFFECT the creature bears, not by its own item — each time
 *                 the bearer casts a spell with a spell slot it may spend as many unspent Hit Dice as the slot's level and regain their total plus
 *                 a modifier written on the effect (core/spells/effect-hit-dice.mjs; Simbul's Synostodweomer). Declared on the item that places the effect
 *     strike?     "bonus": nothing is offered; the bearer's next weapon attack this turn, once the Action is spent, is paid by the
 *                 Bonus Action instead of being refused (Song of Victory). A permission, not a question; no activity or regain
 *   }
 *
 * Pure: no dependency on Foundry. The cast is described by the adapter (adapter/spells/after-cast.mjs, `castOf`).
 */

import { isId, isObject } from "../content/shared.mjs";

export const SPELL_SCHOOLS = Object.freeze(["abj", "con", "div", "enc", "evo", "ill", "nec", "trs"]);
export const AFTER_CAST_DOES = Object.freeze(["heal", "cure", "summon"]);
export const AFTER_CAST_TIMES = Object.freeze(["action", "bonus", "reaction"]);
export const AFTER_CAST_TARGETS = Object.freeze(["self", "spellTarget", "creature"]);

const RULE_KEYS = Object.freeze(["activity", "ask", "restore", "regain", "target", "creatureTypes", "scaling", "healBonus", "school", "slot", "minLevel", "castTime", "does", "ownTurn", "strike", "via", "effect", "hitDice"]);
const listOf = v => (v === undefined) ? [] : [v].flat();
const oneOrList = (v, allowed) => {
  const list = [v].flat();
  return list.length > 0 && list.every(x => allowed.includes(x)) && (new Set(list).size === list.length);
};

/** The rules of an `afterCast` value, always a list. */
export function afterCastRules(value) {
  if ( value === undefined || value === null ) return [];
  return [value].flat().filter(isObject);
}

/**
 * The errors of an `afterCast` value. Empty = valid.
 * @param {object|object[]} value
 * @param {string} [at]  Prefix of the messages (the entry's path).
 * @param {string[]} [creatureTypes]  The known creature types.
 * @returns {string[]}
 */
export function validateAfterCast(value, at="", creatureTypes=null) {
  const rules = [value].flat();
  if ( !rules.length || !rules.every(isObject) ) return [`${at}afterCast: a rule { activity | regain, filters… } or a list of them`];
  const errors = [];
  rules.forEach((r, i) => {
    const p = `${at}afterCast${Array.isArray(value) ? `[${i}]` : ""}`;
    for ( const key of Object.keys(r) ) if ( !RULE_KEYS.includes(key) ) errors.push(`${p}.${key}: unknown key (${RULE_KEYS.join(", ")})`);
    const acts = [r.activity].flat();
    if ( ("activity" in r) && !(acts.length && acts.every(isId) && (new Set(acts).size === acts.length)) ) errors.push(`${p}.activity: activity id (16 characters) or a list of them`);
    else if ( (acts.length > 1) && ((r.target ?? "self") !== "self") ) errors.push(`${p}.activity: a list only with target "self"`);
    if ( ("regain" in r) && (r.regain !== true) ) errors.push(`${p}.regain: true or absent`);
    if ( "via" in r ) {
      if ( r.via !== "effect" ) errors.push(`${p}.via: "effect" or absent`);
      if ( !isId(r.effect) ) errors.push(`${p}.effect: the id of the effect (16 characters)`);
      if ( r.hitDice !== "slot" ) errors.push(`${p}.hitDice: "slot" (as many Hit Dice as the slot's level)`);
      if ( ["activity", "restore", "regain", "strike", "ask", "target", "creatureTypes", "scaling", "healBonus", "school", "castTime", "does", "ownTurn", "slot"].some(k => k in r) ) {
        errors.push(`${p}: via "effect" takes only effect, hitDice and minLevel`);
      }
    }
    else if ( ("effect" in r) || ("hitDice" in r) ) errors.push(`${p}: effect and hitDice go with via: "effect"`);
    else if ( !("activity" in r) && (r.regain !== true) && !("strike" in r) ) errors.push(`${p}: an activity to offer or play, or regain: true, or strike: "bonus"`);
    if ( ("strike" in r) && (r.strike !== "bonus") ) errors.push(`${p}.strike: "bonus" or absent`);
    if ( ("strike" in r) && ["activity", "regain", "ask", "target", "creatureTypes", "scaling", "healBonus"].some(k => k in r) ) {
      errors.push(`${p}: strike takes no activity, regain, ask, target, creatureTypes, scaling or healBonus`);
    }
    if ( ("activity" in r) && (r.regain === true) ) errors.push(`${p}: activity or regain, not both`);
    if ( "restore" in r ) {
      if ( !isId(r.restore) || acts.includes(r.restore) ) errors.push(`${p}.restore: the id of another activity (16 characters)`);
      if ( !("activity" in r) || (r.ask === false) ) errors.push(`${p}: restore goes with an activity that is offered`);
    }
    if ( ("ask" in r) && (r.ask !== false) ) errors.push(`${p}.ask: false or absent`);
    if ( ("target" in r) && !AFTER_CAST_TARGETS.includes(r.target) ) errors.push(`${p}.target: ${AFTER_CAST_TARGETS.join(", ")}`);
    if ( "creatureTypes" in r ) {
      const ok = Array.isArray(r.creatureTypes) && r.creatureTypes.length && r.creatureTypes.every(t => (typeof t === "string") && t
        && (!creatureTypes || creatureTypes.includes(t)));
      if ( !ok ) errors.push(`${p}.creatureTypes: a list of creature types`);
      else if ( !["spellTarget", "creature"].includes(r.target) ) errors.push(`${p}.creatureTypes: only with target "spellTarget" or "creature"`);
    }
    if ( ("scaling" in r) && (r.scaling !== "slot") ) errors.push(`${p}.scaling: "slot" or absent`);
    if ( ("healBonus" in r) && (r.healBonus !== "slot") ) errors.push(`${p}.healBonus: "slot" or absent`);
    if ( ("school" in r) && !oneOrList(r.school, SPELL_SCHOOLS) ) errors.push(`${p}.school: ${SPELL_SCHOOLS.join(", ")} (one or a list)`);
    if ( ("slot" in r) && ![true, "spent"].includes(r.slot) ) errors.push(`${p}.slot: true, "spent" or absent`);
    if ( ("minLevel" in r) && !(Number.isInteger(r.minLevel) && (r.minLevel >= 1) && (r.minLevel <= 9)) ) errors.push(`${p}.minLevel: an integer from 1 to 9`);
    if ( ("castTime" in r) && !oneOrList(r.castTime, AFTER_CAST_TIMES) ) errors.push(`${p}.castTime: ${AFTER_CAST_TIMES.join(", ")} (one or a list)`);
    if ( ("does" in r) && !oneOrList(r.does, AFTER_CAST_DOES) ) errors.push(`${p}.does: ${AFTER_CAST_DOES.join(", ")} (one or a list)`);
    if ( ("ownTurn" in r) && (r.ownTurn !== true) ) errors.push(`${p}.ownTurn: true or absent`);
    if ( (r.regain === true) && ["ask", "target", "creatureTypes", "scaling", "healBonus"].some(k => k in r) ) errors.push(`${p}: regain takes no ask, target, creatureTypes, scaling or healBonus`);
  });
  return errors;
}

/**
 * Does this cast answer the rule's filters?
 * @param {object} rule
 * @param {{isSpell: boolean, school: string|null, level: number, slot: boolean, slotSpent?: boolean, castTime: string|null, does: string[],
 *   ownTurn: boolean}} cast  `level`: the cast level (0: a cantrip); `slot`: cast with a spell slot; `slotSpent`: a slot was really spent; `ownTurn`: on the caster's
 *   turn, or out of combat.
 * @returns {boolean}
 */
export function castMatches(rule, cast) {
  if ( !rule || !cast?.isSpell ) return false;
  const schools = listOf(rule.school);
  if ( schools.length && !schools.includes(cast.school) ) return false;
  if ( rule.slot && !((rule.slot === "spent") ? cast.slotSpent : cast.slot) ) return false;
  if ( rule.minLevel && !((Number(cast.level) || 0) >= rule.minLevel) ) return false;
  const times = listOf(rule.castTime);
  if ( times.length && !times.includes(cast.castTime) ) return false;
  const does = listOf(rule.does);
  if ( does.length && !does.some(d => (cast.does ?? []).includes(d)) ) return false;
  if ( rule.ownTurn && !cast.ownTurn ) return false;
  return true;
}

/** The activity ids a rule offers or plays, always a list. */
export function afterCastActivities(rule) {
  return (rule?.activity === undefined) ? [] : [rule.activity].flat();
}

/**
 * The scaling given to the activity's use (dnd5e: steps above its base, `@scaling` = steps + 1), or undefined (none asked).
 * `scaling: "slot"`: the slot's level, so `@scaling` is that level (Undead Vitality: "the spell slot's level + your Wizard level").
 */
export function scalingFor(rule, cast) {
  if ( rule?.scaling !== "slot" ) return undefined;
  return Math.max(0, (Number(cast?.level) || 1) - 1);
}

/**
 * The flat amount added to the healing the activity rolls (`healBonus: "slot"`: the cast's slot level), 0 when none.
 */
export function healBonusFor(rule, cast) {
  if ( rule?.healBonus !== "slot" ) return 0;
  return Math.max(0, Number(cast?.level) || 0);
}

/**
 * The activity whose healing is rolled after its use: the copy dnd5e scales to the use's level (`getAssociatedActivity({ scaled: true })`
 * of the usage card), else the activity itself. The activity itself is not scaled: rolled on it, `@scaling` stayed 1 whatever the slot
 * (bench campaign C1: Abjuration Adept gave 2 temporary hit points at level 3, Undead Vitality the wizard level + 1). Duck-typed.
 * @param {{message?: {getAssociatedActivity?: Function}}|null} used  What dnd5e's `activity.use` resolved to.
 * @param {object} activity  The activity used.
 */
export function rolledActivity(used, activity) {
  return used?.message?.getAssociatedActivity?.({ scaled: true }) ?? activity;
}

/**
 * The extra roll that carries `healBonus` into the activity's healing roll (dnd5e `rollDamage({ rolls })`): its own part, at the
 * healing's type, with the activity's roll data — dnd5e 6.1.2 builds every roll of the list with `config.data.roll` (HealActivity
 * `_buildDamageConfig`), a roll without `data` threw and nothing was healed (bench campaign C1, Necromancy Adept). Null when no bonus.
 * @param {number} bonus     `healBonusFor`.
 * @param {string[]} types   The healing's types (dnd5e `healing.types`).
 * @param {object} data      The activity's roll data.
 */
export function healBonusRoll(bonus, types, data) {
  if ( !(Number(bonus) > 0) ) return null;
  const list = (Array.isArray(types) && types.length) ? [...types] : ["healing"];
  return { parts: [String(bonus)], data: data ?? {}, options: { type: list[0], types: list } };
}

/**
 * Is this usage card the cast itself, not a card that follows it: a zone's replay (`areaTick`), a save asked again (`resave`), or one
 * more projectile of the same cast (`projectileOf`: Magic Missile's darts — bench C5, Shrouding Spells was asked once per dart).
 * @param {object|null|undefined} flags  the card's engine flags
 */
export function startsCast(flags) {
  return !flags?.areaTick && !flags?.resave && !flags?.projectileOf;
}

/**
 * What the rule does for this cast: "strike" (a weapon attack allowed for the Bonus Action), "regain", "play" (no question), "offer"
 * (asked first), or null (the cast doesn't count).
 */
export function afterCastAction(rule, cast) {
  if ( !castMatches(rule, cast) ) return null;
  if ( rule.strike ) return "strike";
  if ( rule.regain === true ) return "regain";
  return (rule.ask === false) ? "play" : "offer";
}
