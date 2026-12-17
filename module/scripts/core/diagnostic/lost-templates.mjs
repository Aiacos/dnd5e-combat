/**
 * Item effect templates lost to V14's expiry (the defect fixed by `core/effects/template-expiry.mjs`, which only prevents new damage).
 *
 * Some compendium items (system and premium) ship a timed effect that one of their activities applies, saved with a non-null `start` (`{ time: 0, ... }`).
 * V14's registry tracks it (`isExpiryTrackable`: persisted, embedded, enabled, non-null `start`, temporary), marks it `duration.expired`
 * on the next passage of time, and dnd5e deletes it outside combat (`ActiveEffect5e#_onUpdate`). The activity still names the effect id
 * (`activity.effects[]._id`), but nothing is applied any more. Two states are left behind:
 *  - the template is still on the item, saved as expired (`duration.expired: true`);
 *  - the template is gone: an activity names an id the item no longer has.
 *
 * A GM who deletes an effect from the effects tab of the item sheet leaves the second state too: dnd5e removes the id from the activity
 * only when the effect is deleted from the activity's own sheet (`ActivitySheet#deleteEffect`). The state alone cannot tell the two
 * apart, so a gone template is restored only when the original has the defect's signature, and the GM chooses.
 *
 * Pure rules over plain data (`toObject()` / `_source`): no Foundry. Tested by tests/diagnostic-lost-templates.test.mjs.
 */

/** Is this duration a timed one (V14 `ActiveEffect#isTemporary`)? */
const isTimed = duration => !!duration?.expiry || Number.isFinite(duration?.value);

/**
 * Has this effect the defect's signature: V14 would track it and dnd5e would delete it once expired? A timed effect with a non-null
 * `start`, enabled, that stays on the item (not transferred to its actor) and is not an enchantment (an enchantment effect is a profile
 * of the item, switched on and off in place).
 * @param {object} effect  Effect data.
 * @returns {boolean}
 */
export function hasTemplateSignature(effect) {
  if ( !effect ) return false;
  if ( (effect.type ?? "base") === "enchantment" ) return false;
  if ( effect.transfer || effect.disabled ) return false;
  return (effect.start != null) && isTimed(effect.duration);
}

/**
 * The effect ids the activities of an item apply to others: `activity.effects[]._id`. A reference carrying a `uuid` points at an
 * effect that lives elsewhere (a summoned creature's, a riding effect): it is never one of the item's own.
 * @param {object} item  Item data.
 * @returns {Set<string>}
 */
export function appliedEffectIds(item) {
  const ids = new Set();
  for ( const activity of Object.values(item?.system?.activities ?? {}) ) {
    for ( const ref of activity?.effects ?? [] ) if ( ref?._id && !ref.uuid ) ids.add(ref._id);
  }
  return ids;
}

/**
 * Case 1: templates still on the item, saved as expired.
 * @param {object} item  Item data.
 * @returns {{ id: string, name: string }[]}
 */
export function expiredTemplates(item) {
  const applied = appliedEffectIds(item);
  return (item?.effects ?? [])
    .filter(e => applied.has(e._id) && (e.duration?.expired === true) && hasTemplateSignature(e))
    .map(e => ({ id: e._id, name: e.name ?? "" }));
}

/**
 * The ids an activity of this item names that the item no longer has.
 * @param {object} item  Item data.
 * @returns {string[]}
 */
export function missingEffectIds(item) {
  const have = new Set((item?.effects ?? []).map(e => e._id));
  return [...appliedEffectIds(item)].filter(id => !have.has(id));
}

/**
 * Case 2: templates gone from the item, that the original still has. Only an effect with the defect's signature, which an activity of
 * the original applies too, is restored: any other missing id is something else (an effect that lives elsewhere, an effect that never
 * expired, one the GM removed on purpose) and is left alone.
 * @param {object} item      Item data (as it is now).
 * @param {object} original  The original item's data.
 * @returns {object[]}  Effect data to put back, copied from the original (same `_id`), `duration.expired` cleared and `start` null.
 */
export function goneTemplates(item, original) {
  const applied = appliedEffectIds(original);
  return missingEffectIds(item).map(id => (original?.effects ?? []).find(e => e._id === id))
    .filter(e => e && applied.has(e._id) && hasTemplateSignature(e))
    .map(e => {
      const copy = cloneData(e);
      if ( copy.duration ) copy.duration.expired = false;
      copy.start = null;   // never tracked by V14's registry again (`isExpiryTrackable` needs a start); an applied copy gets its own start
      return copy;
    });
}

/** A deep copy without Foundry (this file never touches the globals). */
const cloneData = data => structuredClone(data);

/**
 * The original of an item inside an original creature: the item with the same `_id`, else the only one of the same type and
 * identifier. Several candidates for one identifier is no answer.
 * @param {object} item        Item data.
 * @param {object[]} creature  The original creature's item data.
 * @returns {object|null}
 */
export function itemInCreature(item, creature) {
  const items = Array.isArray(creature) ? creature : [];
  const sameId = items.find(i => i?._id === item?._id);
  if ( sameId ) return sameId;
  const identifier = item?.system?.identifier;
  if ( !identifier ) return null;
  const same = items.filter(i => (i?.type === item.type) && (i?.system?.identifier === identifier));
  return (same.length === 1) ? same[0] : null;
}

/**
 * The pack a compendium UUID points into (`Compendium.<scope>.<pack>.…` → `<scope>.<pack>`), or null (a world or relative UUID).
 * @param {string|null|undefined} uuid
 * @returns {string|null}
 */
export function packOf(uuid) {
  const match = /^Compendium\.([^.]+\.[^.]+)\./.exec(uuid ?? "");
  return match ? match[1] : null;
}

/**
 * Why an original could not be found, for the GM: `noLink` (the item and its creature link to no compendium entry), `missingPack`
 * (the entry's module is not installed, `pack` named), `gone` (the pack is there but the entry is not).
 * @param {{ sources: (string|null)[], hasPack: (id: string) => boolean }} facts
 *   `sources`: the compendium UUIDs tried, in order (the item's own, then its creature's).
 * @returns {{ reason: "noLink"|"missingPack"|"gone", pack: string|null }}
 */
export function unreachableReason({ sources, hasPack }) {
  const packs = (sources ?? []).map(packOf).filter(Boolean);
  if ( !packs.length ) return { reason: "noLink", pack: null };
  const absent = packs.find(p => !hasPack(p));
  return absent ? { reason: "missingPack", pack: absent } : { reason: "gone", pack: packs[0] };
}
