/**
 * Arcana bench C3 (Diviner Foresight): an effect whose origin is an item of a compendium (the Diviner Archmage's Foresight, whose
 * origin is the system's SRD spell) is only read through that item once the item is loaded: until then `fromUuidSync` gives the
 * pack's index entry, not a document, and the rules the spell carries (`foresight`, `via: "effect"`) are lost. These are the item
 * uuids to load, from a list of effect origins: compendium items only (an activity's origin is cut back to its item), each once. Pure.
 * @param {Iterable<string|null|undefined>} origins
 * @returns {string[]}
 */
export function packOrigins(origins) {
  const out = new Set();
  for ( const origin of origins ?? [] ) {
    const match = /^(Compendium\.[^.]+\.[^.]+\.Item\.[A-Za-z0-9]{16})(?:\.|$)/.exec(String(origin ?? ""));
    if ( match ) out.add(match[1]);
  }
  return [...out];
}
