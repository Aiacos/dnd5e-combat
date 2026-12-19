/**
 * Hit Dice spent after a spell, for the creature that carries an effect (Heroes of Faerun lot F8; `afterCast` rule with `via: "effect"`,
 * core/spells/after-cast.mjs). The effect belongs to another creature's spell (Simbul's Synostodweomer): each time its bearer casts a spell
 * with a spell slot, it may spend as many of its unspent Hit Dice as the slot's level and regain their total plus a modifier written on the
 * effect when it was placed. The rule: `{ via: "effect", effect: <effect id>, hitDice: "slot" }`. Pure: no dependency on Foundry.
 */

const SLOT_KEY = /^system\.spells\.(?:spell([1-9])|(pact))\.(value|spent)$/;

/**
 * The level of the spell slot a usage card really spent, read from the consumption dnd5e records on it (`system.deltas.actor`). A slot is
 * spent when its `value` goes down (or its `spent` goes up). Null when no slot was spent: a cantrip, a ritual, a spell cast from a scroll or
 * for free, a spell used again without a slot.
 * @param {Array<{keyPath: string, delta: number}>|null|undefined} deltas
 * @param {number} pactLevel  The level of the creature's Pact Magic slots.
 * @returns {number|null}
 */
export function slotLevelSpent(deltas, pactLevel=0) {
  for ( const { keyPath, delta } of deltas ?? [] ) {
    const m = SLOT_KEY.exec(String(keyPath));
    if ( !m ) continue;
    const spent = (m[3] === "value") ? (Number(delta) < 0) : (Number(delta) > 0);
    if ( !spent ) continue;
    const level = m[2] ? (Number(pactLevel) || 0) : Number(m[1]);
    if ( level >= 1 ) return level;
  }
  return null;
}

/**
 * The level of the slot a key of `system.spells` names ("spell5", "pact"), or null: what the Core reads when it spends a slot itself, with no
 * usage card (a smite, a readied spell).
 * @param {string} key
 * @param {number} pactLevel
 */
export function slotLevelOfKey(key, pactLevel=0) {
  if ( key === "pact" ) return (Number(pactLevel) >= 1) ? Number(pactLevel) : null;
  const m = /^spell([1-9])$/.exec(String(key));
  return m ? Number(m[1]) : null;
}

/** Unspent Hit Dice by size, largest first: `[{ die: "d10", available: 3 }]`. */
export function dieSizes(bySize) {
  return Object.entries(bySize ?? {}).filter(([die, n]) => /^d\d+$/.test(die) && ((Number(n) || 0) > 0))
    .map(([die, n]) => ({ die, available: Number(n) }))
    .sort((a, b) => Number(b.die.slice(1)) - Number(a.die.slice(1)));
}

/** The numbers of dice of one size that can be asked for: 1 to what the creature has of that size, within what the slot still allows. */
export function countsFor(available, remaining) {
  return Array.from({ length: Math.max(0, Math.min(Number(available) || 0, Number(remaining) || 0)) }, (_, i) => i + 1);
}

/** The healing formula: each size spent, then the modifier ("2d10 + 1d6 + 3"). */
export function healingFormula(spent, mod=0) {
  const dice = Object.entries(spent ?? {}).filter(([, n]) => n > 0).sort((a, b) => Number(b[0].slice(1)) - Number(a[0].slice(1)))
    .map(([die, n]) => `${n}${die}`);
  const flat = Math.trunc(Number(mod) || 0);
  return [...dice, ...(flat ? [String(flat)] : [])].join(" + ").replace(/\+ -/g, "- ");
}

/**
 * The one effect that counts when a creature carries several of the same rule (two casters of the same spell): the best modifier, never two
 * offers for one spell.
 * @param {Array<{mod: number}>} carried
 */
export function bestCarried(carried) {
  return [...(carried ?? [])].sort((a, b) => (Number(b.mod) || 0) - (Number(a.mod) || 0))[0] ?? null;
}
