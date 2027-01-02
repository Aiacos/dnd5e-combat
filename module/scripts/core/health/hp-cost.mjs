/**
 * Hit point cost on use (issue #276): using an item, or some of its activities, costs its user hit points.
 *
 *   hpCost: { formula, damageType?, irreducible?, activities? }
 *
 * `formula` is rolled on the user (its roll data: "1d4", "@prof", "@scale.<class>.<die>"); `damageType` types the damage, so the
 * user's resistance, immunity or vulnerability applies, unless `irreducible` says the cost cannot be reduced; `activities`
 * limits the cost to these activities of the item (all of them otherwise).
 *
 * Pure functions, no dependency on Foundry.
 */

// The shared checks: `isId` also takes a role selector (`@save`, `@attack:2`, §580), resolved to the item's ids when it is read.
import { isObject, isId } from "../content/shared.mjs";

const KEYS = ["formula", "damageType", "irreducible", "activities"];

/** The errors of an `hpCost` rule (pushed to `errors`). */
export function validateHpCost(rule, at, errors) {
  const ok = isObject(rule) && (typeof rule.formula === "string") && !!rule.formula.trim()
    && (!("damageType" in rule) || ((typeof rule.damageType === "string") && /^[a-z]+$/.test(rule.damageType)))
    && (!("irreducible" in rule) || (rule.irreducible === true))
    && (!("activities" in rule) || (Array.isArray(rule.activities) && rule.activities.length && rule.activities.every(isId)))
    && Object.keys(rule).every(k => KEYS.includes(k));
  if ( !ok ) errors.push(`${at}hpCost: { formula, damageType?, irreducible?: true, activities?: [activity ids or role selectors] }`);
}

/** The cost rule of an entry that applies to this activity, or null. */
export function hpCostFor(entry, activityId) {
  const rule = entry?.hpCost;
  if ( !isObject(rule) ) return null;
  if ( rule.activities && !rule.activities.includes(activityId) ) return null;
  return rule;
}

/** Activities dnd5e rolls for once they are used: they are applied by that roll, and may be given up until then. */
const ROLLED = new Set(["attack", "damage", "heal"]);

/**
 * #532 (TRN-169): may this use still be given up once it has its card? Its cost then waits until the use is applied — nothing is
 * taken from who gives up, so nothing has to be given back (Resistance, temporary Hit Points, a Concentration lost, a fall to 0…).
 * @param {object} use
 * @param {string} use.type         The activity's type.
 * @param {boolean} use.places      dnd5e places a summoned creature after the payment.
 * @param {boolean} use.teleports   The engine aims a teleportation of the caster after the payment.
 */
export function costWaits({ type="", places=false, teleports=false }={}) {
  return places || teleports || ROLLED.has(type);
}

/**
 * Is the cost due now?
 * @param {object} use
 * @param {boolean|undefined} use.held   The card's own mark: `true` the cost waits, `false` the use is applied, absent: a use that never waits.
 * @param {boolean} use.rolled           A die of the use is rolled, whoever rolled it.
 */
export function costDue({ held=undefined, rolled=false }={}) {
  return (held !== true) || rolled;
}

/**
 * What the user loses for a rolled total: the damage parts and the options of the damage application. An irreducible cost
 * ignores resistance, immunity and flat damage modification; vulnerability still applies. Null when nothing is lost.
 * @returns {{damages: {value: number, type?: string}[], options: object}|null}
 */
export function hpCostDamage(rule, total) {
  const value = Math.floor(Number(total));
  if ( !(value > 0) ) return null;
  const part = rule.damageType ? { value, type: rule.damageType } : { value };
  const options = rule.irreducible ? { ignore: { resistance: true, immunity: true, modification: true } } : {};
  return { damages: [part], options };
}
