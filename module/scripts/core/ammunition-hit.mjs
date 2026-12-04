/**
 * A rule carried by the ammunition an attack fires (content key `ammunitionHit`, Arcana lot 6, family F7 — N1). Pure: no Foundry.
 *
 * `ammunitionHit: { activity, wounds? }` on an ammunition item: when an attack that fired it hits, the activity of the ammunition is
 * played on the creature hit (a save activity: its saving throw; another activity: used on that creature, so the ammunition's own keys —
 * `dispel`, `noReactions`… — apply as for any use). `wounds: true`: only a hit that dealt damage.
 */

const ID = /^[a-zA-Z0-9]{16}$/;

/** Validation: the errors, empty when it is valid. */
export function validateAmmunitionHit(value, at="") {
  const ok = value && (typeof value === "object") && !Array.isArray(value) && ID.test(String(value.activity ?? ""))
    && (!("wounds" in value) || (value.wounds === true)) && Object.keys(value).every(k => ["activity", "wounds"].includes(k));
  return ok ? [] : [`${at}ammunitionHit: { activity (activity id), wounds?: true }`];
}

/**
 * The creatures the ammunition's activity is played on: those the attack hit (and wounded, with `wounds`).
 * @param {{wounds?: boolean}} rule
 * @param {Array<{token: string, hit?: boolean, damage?: {applied?: number}}>} targets  The resolution's targets.
 * @returns {string[]}  Their token UUIDs.
 */
export function ammunitionHitTargets(rule, targets) {
  if ( !rule ) return [];
  return (targets ?? []).filter(t => (t?.hit === true) && (!rule.wounds || ((t.damage?.applied ?? 0) > 0))).map(t => t.token);
}
