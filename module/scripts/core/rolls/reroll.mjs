/**
 * La relance d'un jet raté que paie une activité (`rollBonus.reroll` avec `activity`, §280) : sa formule. Fonction pure.
 * @param {{bonus?: string, advantage?: true, sets?: number}|null} reroll  `advantage` — le nouveau jet a l'Avantage
 *   (Contre-charme) : deux d20, le meilleur gardé ; `sets` — rien n'est relancé, le d20 prend cette valeur (Coup de chance :
 *   « le jet devient un 20 »).
 * @returns {string}
 */
export function rerollFormula(reroll) {
  const die = Number.isInteger(reroll?.sets) ? String(reroll.sets) : (reroll?.advantage === true) ? "2d20kh" : "1d20";
  const bonus = String(reroll?.bonus ?? "").trim();
  return (bonus && (bonus !== "0")) ? `${die} + ${bonus}` : die;
}

/**
 * Cette relance se propose-t-elle ? Un jet raté contre un DD connu ; et, pour un d20 fixé (`sets`), aussi un test dont le moteur ne
 * connaît pas le DD (au joueur de juger, « après l'avoir vu ») — jamais quand le d20 vaut déjà autant. Fonction pure.
 * @param {{sets?: number, natural?: number}|null} reroll
 * @param {{d20: number|null, total: number, needed: number|null}} roll
 */
export function rerollOffered(reroll, { d20, total, needed }) {
  if ( !Number.isInteger(d20) ) return false;
  // Arcana lot 5 (F3): `natural` — offered on that natural d20 only, whatever the DC (Lucky Foot: "when you roll a 1 on the d20").
  if ( Number.isInteger(reroll?.natural) ) return d20 === reroll.natural;
  const fixed = Number.isInteger(reroll?.sets);
  if ( fixed && (d20 >= reroll.sets) ) return false;
  return Number.isFinite(needed) ? (total < needed) : fixed;
}

/** La question de cette relance (clé sous `DND5ECOMBAT.Relance.`). Fonction pure. */
export function rerollQuestion(reroll, needed) {
  if ( Number.isInteger(reroll?.sets) ) return Number.isFinite(needed) ? "QuestionFixe" : "QuestionFixeTest";
  return (reroll?.advantage === true) ? "QuestionAvantage" : "QuestionPayee";
}

/**
 * Arcana Unleashed lot 5 (F3): the filters a `rollBonus` rule adds to the roll it may answer. Pure. Every filter is opt-in: a rule
 * without them answers as before.
 *  - `magic: true` — only a saving throw against a spell or a magical effect (Spell Resistant);
 *  - `withItem: true` — only an attack made with the item that carries the rule (Keyholes Dagger);
 *  - `others: { range, units }` — the bearer may also use it for another creature's roll (Arcane Omens, Reweave Fate); a rule
 *    without `others` never answers another creature's roll.
 * @param {object} rule
 * @param {{magical?: boolean, withItem?: boolean, helping?: boolean}} roll  `withItem`: the attack is made with the rule's item;
 *   `helping`: the roll is another creature's.
 * @returns {boolean}
 */
export function rollBonusAnswers(rule, { magical=false, withItem=false, helping=false }={}) {
  if ( !rule ) return false;
  if ( (rule.magic === true) && !magical ) return false;
  if ( (rule.withItem === true) && !withItem ) return false;
  if ( helping && !rule.others ) return false;
  // Arcana lot 9: `others.allies` — an ally's roll only, never the bearer's own (Defensive Divination).
  if ( !helping && (rule.others?.allies === true) ) return false;
  return true;
}

/**
 * #354: the dice a `rollBonus` adds. The rule's own `formula` when it declares one — an item whose activity pays the use but carries
 * no roll (D&D Beyond Importer's Favored by the Gods: a utility activity without `roll.formula`) —, else the activity's. Pure.
 * @param {object} rule
 * @param {string|null} [activityFormula]  the activity's `roll.formula`, as read by the adapter
 * @returns {string|null}
 */
export function rollBonusFormula(rule, activityFormula=null) {
  const own = (typeof rule?.formula === "string") ? rule.formula.trim() : "";
  return own || activityFormula || null;
}

/**
 * Arcana bench C3: can the rule's activity be offered at all? An activity dnd5e hides (`canUse` false: a rider activity whose
 * enchantment is not on the item yet — the Keyholes Dagger's "Reroll Miss" before "Evolve to Many" —, a hidden item) is not, as
 * dnd5e would refuse its use. A rule without an activity, or an activity that does not say, answers as before. Pure.
 * @param {{canUse?: boolean}|null|undefined} activity
 * @returns {boolean}
 */
export function activityOffered(activity) {
  return activity?.canUse !== false;
}

/**
 * Arcana bench C3: the activity a rule names, as the item offers it now. A rider activity (`isRider`: the Keyholes Dagger's "Reroll
 * Miss", unlocked by "Evolve to Many") stays hidden under its own id; the enchantment that unlocks it adds a copy with a new id and
 * `flags.dnd5e.dependentOn` (dnd5e, `EnchantmentData`: `activity.toObject()`, `randomID()`), which keeps its type and name. Returns
 * that copy when the named activity is such a rider and the copy is there, else the named activity (null when absent). Pure.
 * @param {object|null|undefined} named  The activity under the rule's id.
 * @param {Iterable<object>} activities  The item's activities.
 * @returns {object|null}
 */
export function riderActivity(named, activities) {
  if ( !named ) return null;
  if ( named.isRider !== true ) return named;
  for ( const a of activities ?? [] ) {
    if ( (a === named) || (a?.id === named.id) || !a?.flags?.dnd5e?.dependentOn ) continue;
    if ( (a.type === named.type) && (a.name === named.name) ) return a;
  }
  return named;
}

/** Did the die (or reroll) turn a failure against a known DC into a success? What `then` and `afterRollBonus` wait for. Pure. */
export function turnedToSuccess({ total, added, needed }) {
  return Number.isFinite(needed) && Number.isFinite(total) && (total < needed) && ((total + (Number(added) || 0)) >= needed);
}
