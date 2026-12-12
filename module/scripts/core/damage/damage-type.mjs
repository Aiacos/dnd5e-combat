/**
 * Which damage type a damage roll actually deals, once it is chosen (Discord "Elemental Adept on spells with multiple damage types",
 * Core#321).
 *
 * A damage part may offer several types (Chromatic Orb, Sorcerous Burst, Conjure Minor Elementals' 2d8). dnd5e keeps the list in
 * `options.types` and the type the roll deals in `options.type`: the one picked in its damage dialog, the engine's own window
 * (adapter/engine/messages.mjs, `chosenDamageType`), or by default the first of the list. A rule that cares about the type reads
 * `options.type`, never the list.
 *
 * Pure functions, no Foundry dependency.
 */

/**
 * The type a damage roll deals: the chosen one (`options.type`), else the only or first type of its list.
 * @param {{type?: string, types?: Iterable<string>}} [options]  A damage roll's options (or its configuration's).
 * @returns {string|null}
 */
export function rollDamageType(options) {
  if ( options?.type ) return options.type;
  return Array.from(options?.types ?? [])[0] ?? null;
}

/**
 * The type a part offering several takes: the author's choice when it is one of them, else the first.
 * @param {string[]} types
 * @param {string|null|undefined} chosen
 * @returns {string|null}
 */
export function pickedType(types, chosen) {
  return types.includes(chosen) ? chosen : (types[0] ?? null);
}

/**
 * Core#356 (§661): the types an activity deals, as declarations read them before the roll (`activity.dealsType`, a step's `damageType: "weapon"`).
 * Without a pick, every type its damage lists (parts, then the weapon's base): nothing is chosen yet. With the author's pick (the
 * engine's window, §16.27), each list deals what runtime/areas/areas.mjs gives its roll: the picked type when the list offers it, the
 * picked type for every list when it is offered by none (an added type, Psychic Spells), else the list's own (its first, dnd5e's default).
 * @param {Iterable<string>[]} lists  The type lists of the activity's damage, in order (each part's, then the base damage's).
 * @param {string|null} [picked]  The type chosen before the roll.
 * @returns {string[][]}  The types each list deals, in the same order.
 */
export function dealtTypeLists(lists, picked=null) {
  const all = lists.map(list => Array.from(list ?? []));
  if ( !picked ) return all;
  const added = !all.some(list => list.includes(picked));
  return all.map(list => ((added && list.length) || list.includes(picked)) ? [picked] : list.slice(0, 1));
}

/**
 * Core#356: every type an activity deals (`activity.dealsType`) — the union of `dealtTypeLists`.
 * @param {Iterable<string>[]} lists
 * @param {string|null} [picked]
 * @returns {string[]}
 */
export function dealtTypes(lists, picked=null) {
  return Array.from(new Set(dealtTypeLists(lists, picked).flat()));
}

/**
 * Elemental Adept: "when you roll damage for a spell of that type, you can treat any 1 on a damage die as a 2" — a die's modifiers with
 * `min2` added, unless it already has a minimum (a die never gets two).
 * @param {string[]} modifiers  A dice term's modifiers (`["r1"]`, `["min3"]`).
 * @returns {string[]}
 */
export function adeptModifiers(modifiers) {
  const list = Array.from(modifiers ?? []);
  return list.some(m => /^min/.test(m)) ? list : [...list, "min2"];
}
