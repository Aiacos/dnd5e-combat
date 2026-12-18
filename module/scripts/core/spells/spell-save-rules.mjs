/**
 * Heroes of Faerun F5, brick 5 — a creature fails its saving throw against one of MY named spells (`onSpellSave`), and an option offered
 * as such a spell is cast, paid with a use of the feature (`castOption`). Pure functions, no Foundry.
 *
 *   onSpellSave: { spells: [spell identifiers], on: "failedSave", use: <activity id>, target: "self"|"creature", needsOption?: true }
 *     Each time a creature fails its saving throw against one of these spells cast by the feature's bearer, the activity is used: on the
 *     bearer (`self`: Absorb Spells, 1d4 Sorcery Points back), or on another creature the bearer chooses among those it sees within the
 *     activity's range, the one that failed excluded (`creature`: Blessing of Moonlight's 2d4). `needsOption`: only for a casting modified
 *     by this feature's `castOption`.
 *   castOption: { spells: [spell identifiers], uses: n, casterEffects?: [effect ids] }
 *     As one of these spells is cast, its caster is asked whether to modify it ("No" first) when the feature has `uses` uses left; "Yes"
 *     spends them and puts the feature's `casterEffects` on the caster, ended with the spell's concentration.
 */

import { isId, isObject } from "../content/shared.mjs";

const spellsOk = v => Array.isArray(v) && v.length && v.every(s => (typeof s === "string") && !!s);

/** @returns {string[]} */
export function onSpellSaveErrors(value, at) {
  const r = value;
  const ok = isObject(r) && spellsOk(r.spells) && (r.on === "failedSave") && isId(r.use) && ["self", "creature"].includes(r.target)
    && (!("needsOption" in r) || (r.needsOption === true))
    && Object.keys(r).every(k => ["spells", "on", "use", "target", "needsOption"].includes(k));
  return ok ? [] : [`${at}onSpellSave: { spells: [identifiers], on: "failedSave", use: activity id, target: "self" | "creature", needsOption?: true }`];
}

/** @returns {string[]} */
export function castOptionErrors(value, at) {
  const r = value;
  const ok = isObject(r) && spellsOk(r.spells) && Number.isInteger(r.uses) && (r.uses >= 1)
    && (!("casterEffects" in r) || (Array.isArray(r.casterEffects) && r.casterEffects.length && r.casterEffects.every(isId)))
    && Object.keys(r).every(k => ["spells", "uses", "casterEffects"].includes(k));
  return ok ? [] : [`${at}castOption: { spells: [identifiers], uses: integer ≥ 1, casterEffects?: [effect ids] }`];
}

/**
 * Does a feature's `onSpellSave` rule play for this failed saving throw?
 * @param {object|null} rule
 * @param {{spell: string, modifiedBy: string|null, feature: string, failed: boolean}} save  `modifiedBy`: the id of the feature whose
 *   `castOption` modified this casting (null: none); `feature`: the id of the feature that carries the rule.
 */
export function spellSaveApplies(rule, { spell, modifiedBy=null, feature, failed }) {
  if ( !rule || !failed || !rule.spells.includes(spell) ) return false;
  return !rule.needsOption || (modifiedBy === feature);
}

/** Is the caster asked to modify this spell? Only with enough uses left, and never twice for one casting. */
export function castOptionOffered(option, { spell, usesLeft, answered=false }) {
  return !!option && !answered && option.spells.includes(spell) && (usesLeft >= option.uses);
}
