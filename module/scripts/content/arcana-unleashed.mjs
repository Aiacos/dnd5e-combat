/**
 * Arcana Unleashed, official premium module `dnd-arcana-unleashed` 1.0.2: rules for its spells, feats, subclass features, magic
 * items and creatures, keyed by their identifiers (user's rule, Core#63: the rules of an official premium module go to the Core,
 * never with the book's text). Values and declarations only.
 *
 * Lot 0 (groundwork): the module's documents that carry no `system.identifier`, or an identifier shared with an unrelated rule,
 * are pinned to an English identifier by their document id in `content/sources.mjs` (block "Arcana Unleashed"), so a rule written
 * here still finds them once the module is translated.
 *
 * Lot 1: what the module's data plays wrong. Mostly `dataFixes` (core/data-fixes.mjs), each naming the value it expects to find
 * (`from`): an item of the same identifier from another source, or one edited by hand, is left as it is. Ids of activities and
 * effects read from a copy of the module's LevelDB packs (1.0.2, dnd5e 6.1.2).
 */

/** A change of an effect, in the dnd5e 6 format (V14: `system.changes`). */
const change = (key, type, value) => ({ key, type, value, phase: "initial", priority: null });

/**
 * Potions of Dragon's Breath: the breath ("Exhale") is usable without drinking and never ends. Drinking now places a one-minute
 * effect on the drinker (one effect id per colour: a black potion's effect does not open a red potion's breath), and the breath is
 * refused, forcibly, outside it. The empty flask stays on the sheet, as the module wants it to (the breath lives on it).
 */
const DRAGON_BREATH = Object.freeze({ black: "dasBreathBlack00", blue: "dasBreathBlue000", green: "dasBreathGreen00",
  red: "dasBreathRed0000", white: "dasBreathWhite00" });
const DRINK = "sro7HJpSckaMT4SR";
const EXHALE = "V4OMFWFYLCNKjQp0";
const dragonBreath = effect => ({
  dataFixes: [
    { effect, create: { name: "Dragon's Breath", type: "base", transfer: false, disabled: false, statuses: [],
      duration: { value: 1, units: "minutes" }, system: { changes: [] } } },
    { path: `system.activities.${DRINK}.effects`, from: [], value: [{ _id: effect }] }
  ],
  usageLimits: { [EXHALE]: { whileEffect: effect } }
});

/** A property list without one of its entries, written for the list as shipped and for the same list once dnd5e 6.1 adds "gear". */
const withoutProperty = (shipped, property) => [
  { path: "system.properties", from: shipped, value: shipped.filter(p => p !== property) },
  { path: "system.properties", from: [...shipped, "gear"], value: [...shipped.filter(p => p !== property), "gear"] }
];

/** Pact Bond of the vestige companions: proficiency on ability checks and saving throws (the effect of the three others). */
const PACT_BOND = [change("system.rolls.ability.check.proficiency", "override", 1), change("system.rolls.ability.save.proficiency", "override", 1)];

export const ARCANA_UNLEASHED = Object.freeze({
  // --- Spells ---
  // Uncertain Footing: the effect adds 0.5 to the movement multiplier (Speed ×1.5) where it should halve it (as Entrancing Mirrors does).
  "uncertain-footing": {
    dataFixes: [{ effect: "AnCCtvz0Cgz1YOrj", path: "system.changes",
      from: [{ key: "system.attributes.movement.multiplier", type: "add", value: 0.5 }],
      value: [change("system.attributes.movement.multiplier", "multiply", 0.5)] }]
  },
  // Zone of Amicability: its effect is a disabled passive one, and no activity places it. Placed by casting, on the caster (an
  // Emanation on self). Still too wide: every ability check, not only influence checks against a creature in the Emanation (noted
  // for a later lot, `scoreFloor` with a zone condition).
  "zone-of-amicability": {
    dataFixes: [
      { effect: "xMfVFUtbWjFfsElv", path: "transfer", from: true, value: false },
      { effect: "xMfVFUtbWjFfsElv", path: "disabled", from: true, value: false },
      { path: "system.activities.pqmJKh0aNpDcsNW3.effects", from: [], value: [{ _id: "xMfVFUtbWjFfsElv" }] }
    ]
  },
  // Power Word Pain: the damage always lands; the effect (Charmed and the rest) only on a target with 100 Hit Points or fewer, read
  // before the damage. The two other activities (save to cast, repeated save) are left out of the tiers.
  "power-word-pain": {
    hpTiers: [{ atMost: 100, activities: ["ac0OI2jWxjQy6Rji"] }, { effects: [], activities: ["ac0OI2jWxjQy6Rji"] }]
  },

  // --- Subclass features ---
  // Bursting Shot (Arcane Archer): the 10-foot area was placed around the archer (range "self"); it starts from the target. Range
  // "any": the area is placed by hand, centred on the creature hit (a 10-foot radius, close to the book's Emanation from it).
  "bursting-shot": {
    dataFixes: [{ path: "system.activities.3fRAWcVNR3YF3G69.range.units", from: "self", value: "any" }]
  },
  // Seeking Shot: part of the attack, not an action of its own (the other Arcane Shot options have no activation either).
  "seeking-shot": {
    dataFixes: [{ path: "system.activities.Bfjr6gQxrMknU9yG.activation.type", from: "action", value: "" }]
  },
  // Focused Strike (Monk, Warrior of the Mystic Arts): the activity places an effect the item does not carry. Created here: the target
  // has Disadvantage on its saving throws against the monk's spells (`spellSaveDisadvantage`) until the start of the monk's next turn.
  "focused-strike": {
    dataFixes: [{ effect: "5tmVtEA1YGthZBlb", create: { name: "Focused Strike", type: "base", transfer: false, disabled: false,
      statuses: [], system: { changes: [] } } }],
    spellSaveDisadvantage: "5tmVtEA1YGthZBlb",
    effectEnds: { "5tmVtEA1YGthZBlb": "casterTurnStart" }
  },

  // --- Feats ---
  // Spell Subterfuge: its uses are 0. The book counts the modifier of the score the feat increased (Intelligence, Wisdom or Charisma),
  // which no formula can read: the highest of the three, the caster's own as a rule.
  "spell-subterfuge": {
    dataFixes: [{ path: "system.uses.max", from: "0", value: "max(@abilities.int.mod, @abilities.wis.mod, @abilities.cha.mod, 0)" }]
  },

  // --- Magic items ---
  "potion-of-dragons-breath-black": dragonBreath(DRAGON_BREATH.black),
  "potion-of-dragons-breath-blue": dragonBreath(DRAGON_BREATH.blue),
  "potion-of-dragons-breath-green": dragonBreath(DRAGON_BREATH.green),
  "potion-of-dragons-breath-red": dragonBreath(DRAGON_BREATH.red),
  "potion-of-dragons-breath-white": dragonBreath(DRAGON_BREATH.white),
  // Mage Breaker: the attack placed an endless effect on every creature hit. The Disadvantage on the Concentration save of a creature
  // it damages is the Core's (`concentrationBreaker: "item"`, as the Mage Slayer feat), the effect is dropped.
  "mage-breaker": { concentrationBreaker: "item", dropsEffects: ["zyLTMfmrrP8ceB7Q"] },
  // Namer's Needle: the 24-hour immunity follows a successful save, not a failed one. (The chosen Critical Hit: later lot.)
  "namers-needle": { savedEffects: ["oLg9Mqd8qOPet8yA"] },
  // Staff of the Lost: a quarterstaff whose damage has no type.
  "staff-of-the-lost": {
    dataFixes: [{ path: "system.damage.base.types", from: [], value: ["bludgeoning"] }]
  },
  // Martialist's Quarterstaff: the staff already has Thrown, so "Make Throwable" (an enchantment that adds it) changed nothing and the
  // staff could always be thrown. The range 20/60 stays, for the enchantment.
  "martialists-quarterstaff": { dataFixes: withoutProperty(["foc", "mgc", "thr", "ver"], "thr") },

  // --- Creatures ---
  // Go to Ground (Groundlings): the reaction was offered and spent without reducing anything. Hit by an attack: the reaction, then half
  // the damage (as Toxic Escape). "While on the ground" is left to the one who answers.
  "go-to-ground": { triggers: [{ on: "isHit", do: [{ type: "use", activity: "EHT0Ar5z5r6afDOu" }, { type: "halve" }] }] },
  // Pact Bond of the Celestial Vestige: the three other vestiges' feature carries its effect, this one has none (its own identifier,
  // content/sources.mjs).
  "celestial-pact-bond": {
    dataFixes: [{ effect: "dasPactBondCeles", create: { name: "Pact Bond", type: "base", transfer: true, disabled: false, statuses: [],
      system: { changes: PACT_BOND } } }]
  }
});
