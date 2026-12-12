/**
 * Arcana lot 9 (sub-session 6b): a summon as the source of a rule, and the reactions around damage that need it. Pure functions, no
 * Foundry dependency.
 *
 *  - `reactor` on a trigger declaration: the reaction is taken by a creature the declaring actor summoned (its familiar, or any summon),
 *    with an activity of the declaring item — the summon's Reaction is spent, the item's actor pays the activity's consumption
 *    (Warlike Familiar, Intercept Attack: the familiar reacts, the bonus is the master's Proficiency Bonus).
 *  - `carrier` on an `aura`: the aura is centred on such a summon, not on the item's actor (Soothing Familiar, Vestige Power); `within`
 *    switches it off while the summon is too far from its summoner; `copiesResistances` copies the summon's damage resistances;
 *    `healingDiceMin` makes a creature in the aura treat lower healing dice as that number.
 *  - `summonZone`: an activity of the item whose area is an emanation from the summon (Elemental Familiar, Energy Pulse), optionally
 *    paid with the summon's Reaction and refused (forceable) when the summon is too far.
 *  - `wardsAtZero` (object form): a creature that would drop to 0 Hit Points is held at 1 while the item's actor decides on a paid
 *    Reaction (Vestige Recovery); declined, the rest of the damage is applied.
 *  - The `takesDamage` moment: the creature itself may reduce damage it is about to take, of some types only (Heat Tolerant).
 */

import { isId, isObject } from "../content/shared.mjs";

/** Which summons a rule names: `"familiar"` (a summon whose item declares `summon.familiar`) or `"summon"` (any). */
export const SUMMON_CARRIERS = Object.freeze(["familiar", "summon"]);

/** The units a `within` distance may use. */
const UNITS = Object.freeze(["ft", "m", "mi", "km"]);

/**
 * Does this summon answer the rule's `carrier` / `reactor` and `summonedBy`?
 * @param {"familiar"|"summon"} kind
 * @param {string|string[]|null} summonedBy  Identifiers of the items that summoned it (any, when absent).
 * @param {{familiar: boolean, identifier: string|null}} summon  What the summon is: a familiar, and its summoning item's identifier.
 */
export function summonAnswers(kind, summonedBy, summon) {
  if ( !summon || !SUMMON_CARRIERS.includes(kind) ) return false;
  if ( (kind === "familiar") && (summon.familiar !== true) ) return false;
  const ids = (summonedBy === null) || (summonedBy === undefined) ? [] : [summonedBy].flat();
  return !ids.length || ids.includes(summon.identifier);
}

/**
 * Is the summon close enough to its summoner (`within`, in the scene's unit)? Without `within`, always; with it and no summoner token on
 * the scene, never (Soothing Familiar: "as long as it is within 120 feet of you").
 * @param {number[]} distances  From the summon to each of its summoner's tokens on the scene.
 * @param {number|null} limit
 */
export function withinLeash(distances, limit) {
  if ( !Number.isFinite(limit) ) return true;
  return distances.some(d => Number.isFinite(d) && (d <= limit + 1e-6));
}

/**
 * Takes up to `amount` off the damage parts of the given types (in order), never below 0. Healing and temporary hit points are never
 * reduced. Without types, every damage part counts.
 * @param {Array<{type: string, value: number}>} parts
 * @param {string[]|null} types
 * @param {number} amount
 * @returns {{parts: object[], reduced: number}}
 */
export function reduceParts(parts, types, amount) {
  let left = Math.max(0, Number(amount) || 0);
  let reduced = 0;
  const out = (parts ?? []).map(part => {
    if ( !left || ["healing", "temphp"].includes(part.type) ) return part;
    if ( types?.length && !types.includes(part.type) ) return part;
    const value = Math.max(0, Number(part.value) || 0);
    const cut = Math.min(value, left);
    left -= cut;
    reduced += cut;
    return { ...part, value: value - cut };
  });
  return { parts: out, reduced };
}

/** The dice of a formula part treat rolls under `n` as `n` ("min<n>"), not those that already carry a modifier (Soothing Familiar: 3). */
export const minDice = (part, n) => String(part).replace(/(\d*d\d+)(?![\dmrxk])/g, `$1min${n}`);

/** Do these damage parts include damage of one of the types (any damage, without types)? */
export function hurtsWith(parts, types) {
  return (parts ?? []).some(p => !["healing", "temphp"].includes(p.type) && ((Number(p.value) || 0) > 0) && (!types?.length || types.includes(p.type)));
}

/**
 * `wardsAtZero` object form: is the creature held at 1 Hit Point while the reactor decides, and how much damage is left to apply if it
 * declines? Not when it is already at 0, not when the damage leaves it standing, not while a decision on it is pending.
 * @param {{hp: number, through: number, pending?: boolean}} state  `through`: the damage past temporary hit points.
 * @returns {{hold: boolean, rest: number}}
 */
export function holdAtZero({ hp, through, pending=false }) {
  if ( pending || !(hp > 0) || !(through >= hp) ) return { hold: false, rest: 0 };
  return { hold: true, rest: through - (hp - 1) };
}

/** The rule of a `wardsAtZero` value: `true` (Death Ward, the bearer of the spell's effect) or the paid reaction object. */
export const paidWard = rule => isObject(rule) && isId(rule.activity);

/* -------------------------------------------- */
/*  Validation                                  */
/* -------------------------------------------- */

function withinErrors(within, at) {
  const ok = isObject(within) && Number.isFinite(within.distance) && (within.distance > 0) && UNITS.includes(within.units)
    && Object.keys(within).every(k => ["distance", "units"].includes(k));
  return ok ? [] : [`${at}: { distance: positive number, units: ${UNITS.join(" | ")} }`];
}

function summonedByErrors(value, at) {
  const ids = [value].flat();
  return (ids.length && ids.every(v => (typeof v === "string") && !!v)) ? [] : [`${at}: an item identifier or a list of them`];
}

/** `reactor` and `summonedBy` on a trigger declaration (`moments`: its moments; `reactionWindow`: it has a "use" or reduce step). */
export function validateReactor(declaration, at, { reactionWindow }) {
  const errors = [];
  if ( "reactor" in declaration ) {
    if ( !SUMMON_CARRIERS.includes(declaration.reactor) ) errors.push(`${at}.reactor: ${SUMMON_CARRIERS.join(", ")}`);
    if ( ("via" in declaration) && (declaration.via !== null) ) errors.push(`${at}.reactor: not with via`);
    if ( !reactionWindow ) errors.push(`${at}.reactor: a reaction declaration (a "use" step)`);
  }
  if ( "summonedBy" in declaration ) {
    errors.push(...summonedByErrors(declaration.summonedBy, `${at}.summonedBy`));
    if ( !("reactor" in declaration) ) errors.push(`${at}.summonedBy: requires reactor`);
  }
  return errors;
}

/** The keys an `aura` takes for a summon carrier. */
export const CARRIED_AURA_KEYS = Object.freeze(["carrier", "summonedBy", "within", "copiesResistances", "healingDiceMin"]);

export function validateCarriedAura(aura, at) {
  const errors = [];
  if ( ("carrier" in aura) && !SUMMON_CARRIERS.includes(aura.carrier) ) errors.push(`${at}.carrier: ${SUMMON_CARRIERS.join(", ")}`);
  for ( const key of ["summonedBy", "within"] ) if ( (key in aura) && !("carrier" in aura) ) errors.push(`${at}.${key}: requires carrier`);
  if ( "summonedBy" in aura ) errors.push(...summonedByErrors(aura.summonedBy, `${at}.summonedBy`));
  if ( "within" in aura ) errors.push(...withinErrors(aura.within, `${at}.within`));
  if ( "copiesResistances" in aura ) {
    if ( aura.copiesResistances !== true ) errors.push(`${at}.copiesResistances: true or absent`);
    if ( !("carrier" in aura) ) errors.push(`${at}.copiesResistances: requires carrier`);
  }
  if ( ("healingDiceMin" in aura) && !(Number.isInteger(aura.healingDiceMin) && (aura.healingDiceMin >= 2)) ) {
    errors.push(`${at}.healingDiceMin: an integer, 2 or more`);
  }
  return errors;
}

/** `summonZone: { <activity id>: { carrier, summonedBy?, within?, reaction? } }`. */
export function validateSummonZone(value, at) {
  if ( !isObject(value) || !Object.keys(value).length ) return [`${at}: { <activity id>: { carrier, summonedBy?, within?, reaction? } }`];
  const errors = [];
  for ( const [id, rule] of Object.entries(value) ) {
    const here = `${at}.${id}`;
    if ( !isId(id) ) errors.push(`${here}: activity id (16 characters)`);
    if ( !isObject(rule) ) { errors.push(`${here}: an object`); continue; }
    if ( !SUMMON_CARRIERS.includes(rule.carrier) ) errors.push(`${here}.carrier: ${SUMMON_CARRIERS.join(", ")}`);
    if ( "summonedBy" in rule ) errors.push(...summonedByErrors(rule.summonedBy, `${here}.summonedBy`));
    if ( "within" in rule ) errors.push(...withinErrors(rule.within, `${here}.within`));
    if ( ("reaction" in rule) && (rule.reaction !== true) ) errors.push(`${here}.reaction: true or absent`);
    const extra = Object.keys(rule).filter(k => !["carrier", "summonedBy", "within", "reaction"].includes(k));
    if ( extra.length ) errors.push(`${here}: unknown key ${extra.join(", ")}`);
  }
  return errors;
}

/** `wardsAtZero: true` (Death Ward, unchanged) or `{ activity, for, summonedBy?, teleport? }` (a paid reaction of the item's actor). */
export function validateWardsAtZero(value, at) {
  if ( value === true ) return [];
  if ( !isObject(value) ) return [`${at}: true, or { activity, for, summonedBy?, teleport? }`];
  const errors = [];
  if ( !isId(value.activity) ) errors.push(`${at}.activity: activity id (16 characters)`);
  if ( !["self", ...SUMMON_CARRIERS].includes(value.for) ) errors.push(`${at}.for: self, ${SUMMON_CARRIERS.join(", ")}`);
  if ( "summonedBy" in value ) {
    errors.push(...summonedByErrors(value.summonedBy, `${at}.summonedBy`));
    if ( value.for === "self" ) errors.push(`${at}.summonedBy: not with for: "self"`);
  }
  if ( "teleport" in value ) errors.push(...withinErrors(value.teleport, `${at}.teleport`));
  const extra = Object.keys(value).filter(k => !["activity", "for", "summonedBy", "teleport"].includes(k));
  if ( extra.length ) errors.push(`${at}: unknown key ${extra.join(", ")}`);
  return errors;
}

/** `damageTypes` on a `takesDamage` declaration: the reaction is offered only for damage of these types. */
export function validateDamageTypes(declaration, at, { moments, damageTypes }) {
  if ( !("damageTypes" in declaration) ) return [];
  const errors = [];
  const list = declaration.damageTypes;
  if ( !Array.isArray(list) || !list.length || !list.every(t => damageTypes.includes(t)) ) errors.push(`${at}.damageTypes: damage types (${damageTypes.join(", ")})`);
  if ( (moments.length !== 1) || (moments[0] !== "takesDamage") ) errors.push(`${at}.damageTypes: takesDamage as the only moment`);
  return errors;
}
