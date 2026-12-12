/**
 * Arcana lot 9 (Taisus, Brain Drain): the outcome step `drainSlot` — "the target's highest-level unexpended spell slot is expended".
 * Pure: which slot it is, read from dnd5e's `system.spells` (`spell1`…`spell9`, and `pact` with its own `level`).
 */

/**
 * The key of the highest-level spell slot the creature still has, or null when it has none. A Pact Magic slot counts at its level;
 * at the same level as a spell slot, the spell slot goes first (the pact slot comes back on a Short Rest).
 * @param {Record<string, {value?: number, level?: number}>|null} spells   dnd5e `system.spells`.
 * @returns {{key: string, level: number}|null}
 */
export function highestSlot(spells) {
  let best = null;
  for ( const [key, slot] of Object.entries(spells ?? {}) ) {
    const level = (key === "pact") ? Number(slot?.level) : Number(/^spell(\d)$/.exec(key)?.[1]);
    if ( !Number.isInteger(level) || (level < 1) || !((Number(slot?.value) || 0) > 0) ) continue;
    if ( !best || (level > best.level) || ((level === best.level) && (best.key === "pact")) ) best = { key, level };
  }
  return best;
}
