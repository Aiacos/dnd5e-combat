/**
 * When a summoned creature arrives (content key `onSummon`, Arcana Unleashed lot 4, family F2): a feature of the summoner that acts
 * on each creature its spells summon — Durable Summons: "whenever a creature you summon or create with a Conjuration spell cast using
 * a spell slot appears, it gains Temporary Hit Points… and Resistance…". The rule names the feature's activity, used without a
 * question on every creature the summon places; the filters are those of `afterCast` (core/spells/after-cast.mjs), read on the summoning
 * spell.
 *
 *   onSummon: rule | rule[]
 *   rule = {
 *     activity    the feature's activity (16 characters), used on each summoned creature (its healing rolled, its effects applied)
 *     school?     a spell school or a list of them ("abj", "con", "div", "enc", "evo", "ill", "nec", "trs")
 *     slot?       true: only a spell cast with a spell slot (no cantrip, ritual, innate or item spell)
 *     minLevel?   the summoning level at least (1–9)
 *   }
 *
 * What the feature gives may end with `endsWhen.tempHpGone` (core/effects/endings.mjs): "…as long as it has Temporary Hit Points".
 * Pure: no dependency on Foundry. The summon is described by the adapter (adapter/spells/after-cast.mjs, `summonCastOf`).
 */

import { isId, isObject } from "../content/shared.mjs";
import { SPELL_SCHOOLS, castMatches } from "../spells/after-cast.mjs";

const RULE_KEYS = Object.freeze(["activity", "school", "slot", "minLevel"]);
const oneOrList = (v, allowed) => {
  const list = [v].flat();
  return list.length > 0 && list.every(x => allowed.includes(x)) && (new Set(list).size === list.length);
};

/** The rules of an `onSummon` value, always a list. */
export function onSummonRules(value) {
  if ( value === undefined || value === null ) return [];
  return [value].flat().filter(isObject);
}

/**
 * The errors of an `onSummon` value. Empty = valid.
 * @param {object|object[]} value
 * @param {string} [at]  Prefix of the messages (the entry's path).
 * @returns {string[]}
 */
export function validateOnSummon(value, at="") {
  const rules = [value].flat();
  if ( !rules.length || !rules.every(isObject) ) return [`${at}onSummon: a rule { activity, school?, slot?, minLevel? } or a list of them`];
  const errors = [];
  rules.forEach((r, i) => {
    const p = `${at}onSummon${Array.isArray(value) ? `[${i}]` : ""}`;
    for ( const key of Object.keys(r) ) if ( !RULE_KEYS.includes(key) ) errors.push(`${p}.${key}: unknown key (${RULE_KEYS.join(", ")})`);
    if ( !isId(r.activity) ) errors.push(`${p}.activity: activity id (16 characters)`);
    if ( ("school" in r) && !oneOrList(r.school, SPELL_SCHOOLS) ) errors.push(`${p}.school: ${SPELL_SCHOOLS.join(", ")} (one or a list)`);
    if ( ("slot" in r) && (r.slot !== true) ) errors.push(`${p}.slot: true or absent`);
    if ( ("minLevel" in r) && !(Number.isInteger(r.minLevel) && (r.minLevel >= 1) && (r.minLevel <= 9)) ) errors.push(`${p}.minLevel: an integer from 1 to 9`);
  });
  return errors;
}

/**
 * Does this summon answer the rule? `summon`: the summoning cast as `castMatches` reads it (`level`: the level the creature was
 * summoned at). A summon that does not come from a spell (a feature's own summon activity) never counts.
 */
export function summonMatches(rule, summon) {
  if ( !isObject(rule) || !isId(rule.activity) ) return false;
  return castMatches({ school: rule.school, slot: rule.slot, minLevel: rule.minLevel }, summon);
}
