/**
 * Forgotten Realms: Heroes of Faerûn (`dnd-heroes-faerun` 2.1.1), lot F8 B2: origin and faction feats on rolls, movement, auras and damage.
 * Ids are read from the module's packs; played on the bench (tools/scenarios/faerun-f8-b2-*.mjs).
 */

export const HEROES_OF_FAERUN_F8_B2 = Object.freeze({
  // Order's Resilience. Resurge: standing from Prone costs 5 feet. Stronger Together: within 5 feet of an ally that is not Incapacitated, the bearer
  // and that ally have Advantage on Strength saves (the item's own effect, copied). `pair`: an Incapacitated ally receives nothing, the bearer
  // keeps its copy only while an ally does, and an Incapacitated bearer has none (an inactive aura).
  "orders-resilience": {
    quickStand: { value: 5, units: "ft" },
    aura: { affects: "ally", radius: 5, units: "ft", includeSelf: true, pair: true, effect: "8CWcRgBFuOrNl3K2" }
  },
  // Spellfire Adept. Fueled Spellfire: once per turn, a spell that deals Radiant damage — up to two Hit Dice added to a Radiant roll.
  // Searing Spellfire: Radiant damage ignores Resistance to Radiant.
  "spellfire-adept": {
    hitDiceDamage: { max: 2, oncePerTurn: true, damageType: "radiant" },
    ignoresResistance: { types: ["radiant"] }
  }
});
