/**
 * Arcana family 3 (content key `lowersSave`, Modify Magic's Tenacious Spell): when a creature the bearer can see succeeds on the
 * saving throw of a spell the bearer cast, the bearer may use an activity of the item (paid as its data says: Channel Divinity) and
 * subtract its roll (`roll.formula`, 1d6) from that save, which may then fail. The first save against the cast only (not a repeated
 * save), once per cast. Pure functions; the offer is adapter/characters/inspiration.mjs `offerSaveLowering`, read by runtime/engine/engine-messages.mjs.
 *
 *   lowersSave: { activity }
 */

/** The errors of a `lowersSave` value. Empty = valid. */
export function validateLowersSave(rule, at, isId) {
  const ok = rule && (typeof rule === "object") && !Array.isArray(rule) && isId(rule.activity)
    && Object.keys(rule).every(k => k === "activity");
  return ok ? [] : [`${at}lowersSave: { activity (activity id) }`];
}

/**
 * Is the lowering offered for this save? `succeeded`: the save meets its DC; `isSpell`: it answers a spell cast by the bearer;
 * `repeated`: a repeated save or a zone's tick (not the first save against the spell); `sees`: the bearer sees the saver (false when
 * known not to, null unknown: offered); `done`: this cast was already lowered once.
 */
export function lowerSaveOffered({ succeeded, isSpell, repeated=false, sees=null, done=false }) {
  return !!succeeded && !!isSpell && !repeated && (sees !== false) && !done;
}
