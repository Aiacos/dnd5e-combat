/**
 * §885: what the repairs of older Core versions left on sheets (`item-effects` from 0.306.0 and `phb-effects` with the Player's Handbook
 * 3.0.0 gave powers that are one choice among several, or another variant's; `clean-midi` emptied the containers it replaced). Pure.
 *
 * A wrong effect is recognised exactly: the repairs copied effects with their compendium ids. What the traces cannot tell is whether a GM
 * put or kept such an effect on purpose: nothing is ever ticked, and effects are offered for removal only when the whole set is there (a
 * GM who chose a colour kept one) and the item's origin is known, or a backup shows it without them.
 */
import { changeKeys, effectRole, isAwake, ridersOf } from "./effect-roles.mjs";

/** The effects of this item that an enchantment or a feature brought: never ours. */
const explained = effect => !!(effect.flags?.dnd5e?.dependentOn || effect.flags?.dnd5e?.advancementOrigin);
const sameChanges = (a, b) => JSON.stringify(changeKeys(a).sort()) === JSON.stringify(changeKeys(b).sort());

/**
 * The effects at work on this item that a repair may have given it wrongly.
 * @param {object} item         The item's source data.
 * @param {object|null} own     Its own original (source data), null when it has none.
 * @param {object[]} others     The other official items with its identifier (source data).
 * @returns {{ ids: string[], names: string[], whole: boolean, sure: boolean, reason: "choice"|"elsewhere" }|null}
 *   `whole`: every effect that repair would have copied is there; `sure`: false when only a backup can tell (an item without original whose
 *   effect another item gives may be a rewritten copy of that item).
 */
export function wrongCopies(item, own, others=[]) {
  const asleep = ridersOf(item).effect;
  const awake = (item?.effects ?? []).filter(e => isAwake(e) && !asleep.has(e._id) && !explained(e));
  if ( !awake.length ) return null;
  const given = own ? (own.effects ?? []).filter(e => effectRole(own, e) === "passive").map(e => e._id) : [];
  const from = (reference, reason, wanted) => {
    const copied = (reference.effects ?? []).filter(e => isAwake(e) && wanted(e));
    const found = awake.filter(e => !given.includes(e._id) && copied.some(o => (o._id === e._id) && sameChanges(o, e)));
    return found.length ? { ids: found.map(e => e._id), names: found.map(e => e.name), whole: found.length === copied.length,
      sure: !!own || (reason === "choice"), reason } : null;
  };
  const riders = reference => { const { effect } = ridersOf(reference); return e => effect.has(e._id); };
  if ( own ) {
    const choice = from(own, "choice", riders(own));
    if ( choice ) return choice;
  }
  for ( const other of others ) {
    const wrong = from(other, "choice", riders(other)) ?? from(other, "elsewhere", () => true);
    if ( wrong ) return wrong;
  }
  return null;
}

/**
 * Is this item, in a backup made just before a repair, without these effects? The proof that the repair gave them.
 * @param {object|null} saved  The item in the backup.
 * @param {string[]} ids
 */
export const savedWithout = (saved, ids) => !!saved && !(saved.effects ?? []).some(e => ids.includes(e._id));

const total = currency => Object.values(currency ?? {}).reduce((sum, v) => sum + (Number(v) || 0), 0);

/**
 * The containers that held coins in a backup and hold none now: `[{ id, name, currency }]`.
 * @param {object[]} saved    The items of the backup.
 * @param {object[]} current  The items now.
 */
export function emptiedContainers(saved, current) {
  const now = new Map((current ?? []).map(i => [i._id, i]));
  return (saved ?? []).filter(i => (i.type === "container") && total(i.system?.currency) && now.has(i._id) && !total(now.get(i._id).system?.currency))
    .map(i => ({ id: i._id, name: now.get(i._id).name, currency: Object.fromEntries(Object.entries(i.system.currency).filter(([, v]) => Number(v))) }));
}
