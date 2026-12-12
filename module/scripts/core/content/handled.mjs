/**
 * What the engine handles for an item in its own code, without a content entry: the Multiattack of a creature, Extra Attack, the
 * Unarmed Strike, the spells an innate Spellcasting feature casts… The verdict (core/content/verdict.mjs) reports them, so that
 * an item DAS does handle is never shown as "no rule". Pure, no dependency on Foundry: the adapter (adapter/content/automation.mjs
 * `engineHandledOf`) reads the facts on the living item.
 *
 * Like the verdict, this says what the engine is WRITTEN to do with the item, never that it was tested.
 */

/** The codes, each with its label `DND5ECOMBAT.Verdict.Gere.<code>` in module/lang/. */
export const HANDLED_CODES = Object.freeze([
  "multiattack", "extraAttack", "unarmedStrike", "twoWeaponFighting", "basicAction", "legendaryResistance", "attackVariants",
  "escape", "castSpells", "inCode"
]);

/**
 * Identifiers the engine reads by name in its code (outside `content/`), and what it does with them. `tests/handled.test.mjs`
 * reads the code: an `identifierOf(…).id === "<identifier>"` with an identifier missing here fails it.
 */
export const HANDLED_IDENTIFIERS = Object.freeze({
  "multiattack": "multiattack",
  "extra-attack": "extraAttack", "valor-extra-attack": "extraAttack", "bladesinger-extra-attack": "extraAttack", "thirsting-blade": "extraAttack", "devouring-blade": "extraAttack",
  "unarmed-strike": "unarmedStrike",
  "two-weapon-fighting": "twoWeaponFighting",
  "bardic-inspiration": "inCode", "brutal-strike": "inCode", "crowbar": "inCode", "dispel-magic": "inCode", "dueling": "inCode",
  "eldritch-strike": "inCode", "ethereal-sight": "inCode", "etherealness": "inCode", "magical-ambush": "inCode",
  "spell-breaker": "inCode", "tavern-brawler": "inCode", "thieves-tools": "inCode", "umbral-sight": "inCode",
  "use-magic-device": "inCode"
});

/**
 * @param {object} facts
 * @param {string|null} [facts.identifier]      the identifier the engine reads the item under
 * @param {boolean} [facts.basicAction]         one of the engine's own basic actions (Dash, Disengage…)
 * @param {boolean} [facts.multiattack]         a creature's Multiattack the engine reads (its text or its data)
 * @param {boolean} [facts.legendaryResistance] a Legendary Resistance feature (the engine spends the creature's uses on a failed save)
 * @param {boolean} [facts.variants]            attack variants the engine reads in a creature's text
 * @param {boolean} [facts.escape]              a restraint whose escape check the engine reads in the text
 * @param {string[]} [facts.activities]         the type of each activity of the item
 * @returns {string[]}  the codes, in `HANDLED_CODES` order, each once.
 */
export function handledCodes({ identifier=null, basicAction=false, multiattack=false, legendaryResistance=false, variants=false,
  escape=false, activities=[] }={}) {
  const codes = new Set();
  const byName = identifier ? HANDLED_IDENTIFIERS[identifier] : null;
  if ( byName ) codes.add(byName);
  if ( basicAction ) codes.add("basicAction");
  if ( multiattack ) codes.add("multiattack");
  if ( legendaryResistance ) codes.add("legendaryResistance");
  if ( variants ) codes.add("attackVariants");
  if ( escape ) codes.add("escape");
  // An innate Spellcasting feature: each of its activities casts a spell, and the spell brings its own rules.
  if ( activities.length && activities.every(type => type === "cast") ) codes.add("castSpells");
  return HANDLED_CODES.filter(code => codes.has(code));
}
