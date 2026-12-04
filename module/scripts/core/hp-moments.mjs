/**
 * Hit-point moments and Exhaustion rules (Arcana lot 8, families F8 and F12). Pure: no Foundry.
 *
 *  - `becameBloodied`: the creature's Hit Points just fell to half its maximum or less, without dropping to 0 (moment
 *    `becomesBloodied`, Harvest Undead).
 *  - `droppedToZero`: they just dropped to 0 from above (moment `seesDrop`, for the creatures that see it: Death's Master).
 *  - `locksExhaustion: true` (content key, Iron Body): a creature carrying an effect of the item gains no Exhaustion level.
 *  - `exhaustionOnUse: { item, by? }` (content key, Grave Power): using an activity of the item `item` (identifier) removes `by` (1)
 *    levels of Exhaustion if there are any — and the Exhaustion the data makes it consume is not consumed (the data's way refuses the
 *    use at 0 Exhaustion).
 */

const level = hp => Number(hp?.value);

/**
 * @param {{value: number}|null} before  Hit points before the update.
 * @param {{value: number}|null} after   Hit points after it.
 * @param {number} max                   The maximum (effective) Hit Points.
 */
export function becameBloodied(before, after, max) {
  const b = level(before), a = level(after), m = Number(max);
  if ( ![b, a, m].every(Number.isFinite) || (m <= 0) ) return false;
  return (b > m / 2) && (a <= m / 2) && (a > 0);
}

/** @param {{value: number}|null} before @param {{value: number}|null} after */
export function droppedToZero(before, after) {
  const b = level(before), a = level(after);
  return Number.isFinite(b) && Number.isFinite(a) && (b > 0) && (a <= 0);
}

/** `locksExhaustion`: the level to keep — the current one when the change would raise it, else the asked one. */
export function lockedExhaustion(current, asked) {
  const c = Number(current) || 0;
  const n = Number(asked);
  if ( !Number.isFinite(n) ) return asked;
  return (n > c) ? c : n;
}

/** Validation of `exhaustionOnUse`: the errors, empty when valid. */
export function validateExhaustionOnUse(value, at="") {
  const ok = value && (typeof value === "object") && !Array.isArray(value) && (typeof value.item === "string") && !!value.item
    && (!("by" in value) || (Number.isInteger(value.by) && (value.by > 0))) && Object.keys(value).every(k => ["item", "by"].includes(k));
  return ok ? [] : [`${at}exhaustionOnUse: { item (identifier), by?: integer > 0 }`];
}

/** `exhaustionOnUse`: the Exhaustion level after the use (never below 0). */
export const exhaustionAfterUse = (current, rule) => Math.max(0, (Number(current) || 0) - (Number(rule?.by) || 1));

/**
 * Arcana family 3 (`resave.exhaustion`, Vision of Elapsing Eons): the Exhaustion level after a failed repeated saving throw adds
 * `levels`, never above `max` (dnd5e's last level, 6).
 */
export const exhaustionAfterFailure = (current, levels, max=6) => Math.min(Math.max(0, Number(max) || 6),
  Math.max(0, Number(current) || 0) + Math.max(0, Math.trunc(Number(levels) || 0)));

/**
 * `exhaustionOnUse`: the indexes of the consumption targets to keep — all but those that consume Exhaustion
 * (`attribute` → `attributes.exhaustion`). `chosen`: dnd5e's `consume.resources` (true: all, a list: these).
 * @param {Array<{type: string, target: string}>} targets
 * @param {true|number[]} chosen
 * @returns {number[]|null}  null: nothing to drop.
 */
export function resourcesWithoutExhaustion(targets, chosen=true) {
  const exhausting = (targets ?? []).map((t, i) => (((t?.type === "attribute") && (t?.target === "attributes.exhaustion")) ? i : -1)).filter(i => i >= 0);
  if ( !exhausting.length ) return null;
  const all = (chosen === true) ? (targets ?? []).map((_, i) => i) : Array.from(chosen ?? []);
  return all.filter(i => !exhausting.includes(i));
}
