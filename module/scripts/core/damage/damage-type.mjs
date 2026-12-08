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
 * Elemental Adept: "when you roll damage for a spell of that type, you can treat any 1 on a damage die as a 2" — a die's modifiers with
 * `min2` added, unless it already has a minimum (a die never gets two).
 * @param {string[]} modifiers  A dice term's modifiers (`["r1"]`, `["min3"]`).
 * @returns {string[]}
 */
export function adeptModifiers(modifiers) {
  const list = Array.from(modifiers ?? []);
  return list.some(m => /^min/.test(m)) ? list : [...list, "min2"];
}
