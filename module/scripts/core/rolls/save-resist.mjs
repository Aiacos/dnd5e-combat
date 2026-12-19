/**
 * Un objet qui change une sauvegarde ratée en réussite (clé de contenu `saveResist`) : Bâton d'envoûtement — « si vous ratez un jet de
 * sauvegarde contre un sort d'enchantement qui ne cible que vous, vous pouvez changer cet échec en réussite ; vous ne pouvez plus
 * utiliser cette propriété avant l'aube ». Les utilisations sont celles de l'activité de l'objet. Fonctions pures.
 */

/**
 * La règle vaut-elle contre ce qui impose la sauvegarde ?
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
 * `saveReflect` : la même forme, pour une sauvegarde RÉUSSIE — « si vous réussissez un jet de sauvegarde contre un sort
 * d'enchantement qui ne cible que vous, vous pouvez utiliser votre Réaction pour dépenser 1 charge et retourner le sort contre son
 * lanceur, comme si vous l'aviez lancé ». Vaut-elle, avec une charge et une Réaction ?
 * F8: `whileEffect` replaces the charge (the bearer has the effect, nothing is spent but the Reaction).
 */
export function saveReflectApplies(rule, against, { charges, reaction, effect=false }) {
  const paid = rule?.whileEffect ? (effect === true) : (charges >= 1);
  return saveResistApplies(rule, against) && paid && (reaction !== false);
}

/** Les erreurs de la clé. Vide = valide. */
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
