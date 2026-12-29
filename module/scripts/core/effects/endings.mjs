/**
 * §258: generic ends of a spell or of an effect (`endsWhen`, CAT / CPR audit of 2026-10-28) — what decides, without Foundry:
 *  - `armor`: the bearer dons armor ("any": Mage Armor), heavy armor ("heavy": Rage) or armor of one of the listed
 *    weights (`["medium", "heavy"]`: the 2014 Bladesong);
 *  - `apart`: the bearer and the caster are separated by more than the distance (Warding Bond: 18 m; Compelled Duel: 9 m at the
 *    end of the caster's turn);
 *  - `zeroHp`: the bearer and/or the caster drops to 0 HP (`true` = either; `"caster"`: Warding Bond, issue #150) ;
 *  - `unaffected`: the use affected nobody (all the saves succeeded, no hit landed) — the concentration drops,
 *    the spell has nothing left to hold (Hold Person, Banishment…). Table comfort, world setting.
 *
 *  - §495 `healedByMagic`: the bearer receives magical healing ("until it receives magical healing").
 *  - `unperceived`: the bearer can neither see nor hear the caster; `reused`: the activity that placed the effect is used again.
 *
 * Pure: no dependency on Foundry.
 */

import { isMagicalUse } from "../spells/antimagic.mjs";

/** The armor weights of dnd5e (`system.type.value` of an equipment item), from lightest to heaviest. */
export const ARMOR_WEIGHTS = Object.freeze(["light", "medium", "heavy"]);

/**
 * Does armor of this weight, just donned, end the effect? `rule`: "any", "heavy", or a list of weights
 * (`["medium", "heavy"]`: the 2014 Bladesong, which light armor does not end; issue #472).
 */
export function armorEnds(rule, weight) {
  if ( !ARMOR_WEIGHTS.includes(weight) ) return false;
  if ( rule === "any" ) return true;
  if ( Array.isArray(rule) ) return rule.includes(weight);
  return (rule === "heavy") && (weight === "heavy");
}

/** `endsWhen.usesSpent`: the item's uses are all spent (it has some at all, and none is left). */
export function usesSpentEnds({ max, value } = {}) {
  return (Number(max) > 0) && !(Number(value) > 0);
}

/** Who a `zeroHp` rule watches: `true` (legacy) or "either", "bearer", "caster". */
export const ZERO_HP_WHO = Object.freeze(["bearer", "caster", "either"]);

/**
 * Does dropping to 0 HP end the effect? `rule`: the `zeroHp` value; `isBearer` / `isCaster`: the creature at 0 HP is the effect's
 * bearer / the caster of its item. Warding Bond (SRD 5.2): "if you drop to 0 Hit Points" — the caster only (issue #150).
 */
export function zeroHpEnds(rule, { isBearer = false, isCaster = false } = {}) {
  if ( !rule ) return false;
  const who = (rule === true) ? "either" : rule;
  if ( !ZERO_HP_WHO.includes(who) ) return false;
  return (isBearer && ["bearer", "either"].includes(who)) || (isCaster && ["caster", "either"].includes(who));
}

/** Are two creatures `distance` apart (in the unit of the limit) farther apart than `limit`? Unknown: no. */
export function tooFarApart(distance, limit) {
  return Number.isFinite(distance) && Number.isFinite(limit) && (distance > limit + 1e-6);
}

/**
 * Did the resolved use affect no one? Targets that the action could not affect (`unaffected`: type, immunity)
 * do not count.
 *  - "failedSave": no target failed its save (an automatic failure counts as failed);
 *  - "noHits": no attack hit;
 *  - "noTargets": no affectable target.
 * A resolution with no save judged (pending) has decided nothing: no.
 * @param {{targets: object[], plan?: object}} resolution
 * @param {"failedSave"|"noHits"|"noTargets"} condition
 */
export function nobodyAffected(resolution, condition) {
  const targets = (resolution?.targets ?? []).filter(t => !t.unaffected);
  if ( condition === "noTargets" ) return !targets.length;
  if ( !targets.length ) return true;
  if ( condition === "noHits" ) return targets.every(t => t.hit === false);
  if ( condition === "failedSave" ) {
    if ( targets.some(t => !t.save) ) return false;
    return targets.every(t => t.save.success === true);
  }
  return false;
}

/**
 * §275: only the original use says whether the spell "affected" someone. A repeated save (`resave`: Bestow Curse, start of
 * turn), the replay of an area (`areaTick`) or a recast under concentration (`recast`) decides nothing — otherwise a
 * successful save on replay would drop the concentration of the whole spell (Bestow Curse succeeded: the curse disappeared;
 * Hold Person on two targets: the second freed along with the first). `flags`: the engine's flags on the use message.
 */
export function isReplayUsage(flags) {
  // `reflected`: the card of a spell turned back on its caster (F8). Its replay (`areaTick.judged`) is the one that says who was affected.
  return !!(flags?.resave || flags?.recast || flags?.reflected || (flags?.areaTick && !flags.areaTick.judged));
}

/**
 * §495: are these applied HP magical healing? Healing (negative amount) that came from a magical use — a spell cast, a
 * magic item activity, a feature that the content declares `magical` (core/spells/antimagic.mjs `isMagicalUse`) — or from a
 * potion. Healing whose source is unknown (HP changed by hand, Hit Die, rest) is not.
 * @param {number} amount   The amount applied by dnd5e (negative: healing).
 * @param {{spellCast?: boolean, item?: object, activityType?: string, magical?: boolean}|null} use   as for isMagicalUse.
 */
export function healsMagically(amount, use) {
  if ( !(Number(amount) < 0) || !use ) return false;
  if ( isMagicalUse(use) ) return true;
  return (use.item?.type === "consumable") && (use.item?.subtype === "potion");
}

/**
 * §447: the enchantment that a generic end can remove — a copy applied to an item (dnd5e's `isAppliedEnchantment`), never the
 * definition that the item carries for its "enchant" activity (Shillelagh: its four profiles): removing it would empty the
 * item, which could no longer enchant anything. `applied` absent (a dnd5e without this flag): any active enchantment counts,
 * as before.
 * §525: except the profile of the item activated in place of a self-enchantment (`ownProfile`, "Wild Wrath":
 * runtime/spells/enchant.mjs) — dnd5e does not count it as applied, but it is the current effect; its end switches it off
 * (`switchesOff`) without removing it.
 * @param {{type?: string, disabled?: boolean, applied?: boolean|null, ownProfile?: boolean}} effect
 * @returns {boolean}
 */
export function isEndableEnchantment({ type, disabled = false, applied = null, ownProfile = false } = {}) {
  return (type === "enchantment") && !disabled && ((applied ?? true) || (ownProfile === true));
}

/**
 * `endsWhen.unperceived`: the bearer can neither see nor hear the creature the effect comes from (Hypnotic Presence, Arcana Unleashed:
 * "can't see or hear the wizard"). `sees`: null when the vision can't tell (no canvas, token not drawn) — nothing is decided then.
 * @param {{sees: boolean|null, hears: boolean}} senses
 */
export function unperceivedEnds({ sees, hears }) {
  return (sees === false) && (hears === false);
}

/**
 * `endsWhen.reused`: a new use of the activity that placed the effect ends it ("…or until you use this option again"). `placedBy`: the
 * id of the activity that placed the effect, null when it can't be read back; `used`: the id of the activity now used; `usedPlaces`: that
 * activity places effects. Unknown origin: any activity of the item that places effects counts (an escape check of the same item does
 * not).
 * @param {{placedBy: string|null, used: string, usedPlaces?: boolean}} use
 */
export function reusedEnds({ placedBy, used, usedPlaces = false }) {
  if ( !used ) return false;
  return placedBy ? (placedBy === used) : usedPlaces;
}

/** `breaksOnOrigin.against`: whom the origin's gesture must aim at — anyone (Friends: "force anyone to make a saving throw"), or the bearer. */
export const ORIGIN_BREAK_AGAINST = Object.freeze(["any", "bearer"]);

/**
 * `breaksOnOrigin`, as a list of moments (any creature) or `{ on, against }`, read as `{ on, against }`.
 * @param {string[]|{on: string[], against?: string}|null} value
 * @returns {{on: string[], against: string}}
 */
export function originBreakRule(value) {
  if ( Array.isArray(value) ) return { on: value, against: "any" };
  if ( value && (typeof value === "object") ) return { on: Array.isArray(value.on) ? value.on : [], against: value.against ?? "any" };
  return { on: [], against: "any" };
}

/**
 * Does this gesture of the effect's origin end it? `moment`: "attack", "damage" or "forcesSave"; `aimsAtBearer`: the gesture's targets
 * include the bearer (Beguiling Shot: "attacks, damages or forces a saving throw on the target" — not on anyone else).
 * @param {string[]|{on: string[], against?: string}|null} value   The item's `breaksOnOrigin`.
 * @param {string} moment
 * @param {{aimsAtBearer?: boolean}} [gesture]
 */
export function originBreaks(value, moment, { aimsAtBearer = false } = {}) {
  const rule = originBreakRule(value);
  if ( !rule.on.includes(moment) ) return false;
  return (rule.against !== "bearer") || aimsAtBearer;
}

/**
 * Core#487: the tokens other than the author that really lost something to applied damage — Hit Points, temporary Hit Points, or a death
 * saving throw failure for a creature already at 0. Nothing for a miss, an immune target or healing.
 * @param {Array<{token: string, before?: object|null, after?: object|null}|null>} entries  What was applied (`{ value, temp, failures? }`).
 * @param {string|null} author  The token that dealt the damage.
 * @returns {string[]}
 */
export function hurtByOther(entries, author=null) {
  const total = hp => (Number(hp.value) || 0) + (Number(hp.temp) || 0);
  return (entries ?? []).filter(e => e?.token && (e.token !== author) && e.before && e.after
    && ((total(e.before) > total(e.after)) || ((e.after.failures ?? 0) > (e.before.failures ?? 0)))).map(e => e.token);
}
