/**
 * An item that turns a failed saving throw into a success (content key `saveResist`): Staff of Charming — "if you fail a saving
 * throw against an enchantment spell that targets only you, you can turn your failure into a success; you can't use this
 * property again until the next dawn". The uses are those of the item's activity. Pure functions.
 */

/**
 * Does the rule apply against what imposes the saving throw?
 * @param {{activity: string, schools?: string[], singleTarget?: boolean}|null|undefined} rule
 * @param {{isSpell: boolean, school: string|null, targets: number}} against
 */
export function saveResistApplies(rule, { isSpell, school, targets, level=0, area=false }) {
  if ( !rule?.activity || !isSpell ) return false;
  if ( rule.schools && !rule.schools.includes(school) ) return false;
  // F8 (Holy Star of Mystra): a spell of that level or lower (the level it was CAST at), that made no area of effect.
  if ( rule.maxLevel && (level > rule.maxLevel) ) return false;
  if ( rule.noArea && area ) return false;
  return !rule.singleTarget || (targets === 1);
}

/**
 * `saveReflect`: the same shape, for a SUCCESSFUL save — "if you succeed on a saving throw against an Enchantment spell that
 * targets only you, you can use your Reaction to expend 1 charge and turn the spell back on its caster, as if you had cast it".
 * Is it worth it, with a charge and a Reaction?
 * F8: `whileEffect` replaces the charge (the bearer has the effect, nothing is spent but the Reaction).
 */
export function saveReflectApplies(rule, against, { charges, reaction, effect=false }) {
  const paid = rule?.whileEffect ? (effect === true) : (charges >= 1);
  return saveResistApplies(rule, against) && paid && (reaction !== false);
}

/** The key's errors. Empty = valid. */
export function validateSaveResist(rule, at, isId, key="saveResist") {
  const ok = rule && (typeof rule === "object") && !Array.isArray(rule) && isId(rule.activity)
    && (!("schools" in rule) || (Array.isArray(rule.schools) && rule.schools.length && rule.schools.every(s => typeof s === "string")))
    && (!("singleTarget" in rule) || (rule.singleTarget === true))
    && (!("maxLevel" in rule) || (Number.isInteger(rule.maxLevel) && (rule.maxLevel >= 1) && (rule.maxLevel <= 9)))
    && (!("noArea" in rule) || (rule.noArea === true))
    && (!("whileEffect" in rule) || isId(rule.whileEffect))
    && (!("by" in rule) || (rule.by === "caster"))
    && Object.keys(rule).every(k => ["activity", "schools", "singleTarget", "maxLevel", "noArea", "whileEffect", "by"].includes(k));
  return ok ? [] : [`${at}${key}: { activity: activity id, schools?: [spell schools], singleTarget?: true, maxLevel?: 1-9, noArea?: true, whileEffect?: effect id, by?: "caster" }`];
}
