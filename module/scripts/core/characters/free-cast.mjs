/**
 * Intervention divine (Clerc 10, SRD 5.2) : « par une action Magie, choisissez un sort de clerc de niveau 5 ou moins qui ne se
 * lance pas par une Réaction ; dans la même action, vous le lancez sans dépenser d'emplacement ni avoir besoin de composantes
 * matérielles ». L'activité de l'aptitude retient le lancement gratuit ; le sort suivant qui convient le prend. Fonction pure.
 * Heroes of Faerun F5, brick 6: a closed list (`spells`: identifiers), a school (`school`), a class spell list whatever class the spell
 * is cast as (`list`), a casting time (`castTime`), and a cast level set by the character's level (`level`: `{ 11: 2, 17: 3 }`).
 */

import { isId, isObject } from "../content/shared.mjs";

const KEYS = Object.freeze(["activity", "maxLevel", "class", "spells", "school", "list", "castTime", "level"]);
const nonEmpty = v => (typeof v === "string") && !!v;
const levelStepOk = ([from, to]) => Number.isInteger(Number(from)) && (Number(from) >= 1) && Number.isInteger(to) && (to >= 1) && (to <= 9);

/**
 * Validation of a `freeCast` entry (core/content/extras.mjs).
 * @returns {string[]}
 */
export function freeCastErrors(rule, at) {
  const ok = isObject(rule) && isId(rule.activity) && Number.isInteger(rule.maxLevel) && (rule.maxLevel >= 1)
    && Object.keys(rule).every(k => KEYS.includes(k))
    && ["class", "school", "list", "castTime"].every(k => !(k in rule) || nonEmpty(rule[k]))
    && (!("spells" in rule) || (Array.isArray(rule.spells) && !!rule.spells.length && rule.spells.every(nonEmpty)))
    && (!("level" in rule) || (isObject(rule.level) && !!Object.keys(rule.level).length && Object.entries(rule.level).every(levelStepOk)));
  return ok ? [] : [`${at}freeCast: { activity, maxLevel: integer ≥ 1, class?, spells?: [identifiers], school?, list?, castTime?, `
    + "level?: { character level: cast level } }"];
}

/**
 * Ce sort prend-il le lancement gratuit retenu ?
 * @param {{maxLevel: number, class?: string, spells?: string[], school?: string, list?: string, castTime?: string}} rule
 * @param {{isSpell: boolean, level: number, activation?: string|null, sourceClass?: string|null, identifier?: string|null,
 *   school?: string|null, onList?: boolean}} spell  `level` : le niveau du sort ; `sourceClass` vide : inconnu, admis ; `onList`: the
 *   spell is on the rule's `list` (read by the caller)
 */
export function freeCastApplies(rule, { isSpell, level, activation=null, sourceClass=null, identifier=null, school=null, onList=false }) {
  if ( !rule || !isSpell || !(level >= 1) || (level > rule.maxLevel) || (activation === "reaction") ) return false;
  if ( rule.spells && !rule.spells.includes(identifier) ) return false;
  if ( rule.school && (school !== rule.school) ) return false;
  if ( rule.castTime && (activation !== rule.castTime) ) return false;
  if ( rule.list && !onList ) return false;
  return !rule.class || !sourceClass || (sourceClass === rule.class);
}

/**
 * Brick 6: the level the free spell is cast at — the highest step of `rule.level` the character has reached, never below the spell's
 * own level; without `level`, or below every step, null (dnd5e's own choice: the spell's level).
 * @param {object} rule
 * @param {number} characterLevel
 * @param {number} spellLevel
 * @returns {number|null}
 */
export function freeCastLevel(rule, characterLevel, spellLevel) {
  if ( !rule?.level ) return null;
  const reached = Object.entries(rule.level).filter(([from]) => characterLevel >= Number(from)).map(([, to]) => to);
  return reached.length ? Math.max(spellLevel, ...reached) : null;
}

/** Le lancement retenu vaut-il encore ? Jusqu'à la fin du tour où il a été pris ; hors combat, une minute. */
export function freeCastHeld(held, { turn=null, now=0 }={}) {
  if ( !held ) return false;
  if ( held.turn || turn ) return held.turn === turn;
  return (now - (Number(held.at) || 0)) <= 60;
}
