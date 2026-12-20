/**
 * Forgotten Realms: Heroes of Faerûn (`dnd-heroes-faerun` 2.1.1), lot F8 B2: origin and faction feats on rolls, movement, auras and damage.
 * Ids are read from the module's packs; played on the bench (tools/scenarios/faerun-f8-b2-*.mjs).
 */

export const HEROES_OF_FAERUN_F8_B2 = Object.freeze({
  // Fairy Trickster (its data fixes are in heroes-of-faerun.mjs: a replaced key is declared once per identifier). Faerie Trod Trotter: the
  // created effect (ignores Difficult Terrain) is on from the Disengage action to the end of the bearer's turn. Flustering Strike: when an
  // attack hits, a Wisdom save (DC 8 + the raised ability's modifier + proficiency: the two save activities follow the ability the feat raised;
  // unreadable, both are offered), uses = proficiency; on a fail Disadvantage on saves until the end of the bearer's next turn.
  "fairy-trickster": {
    effectWhile: { hofTrodTrotter01: { if: { disengaged: true } } },
    hitRider: [{ save: "pn4ED90WpiqZgKtV", name: "pn4ED90WpiqZgKtV", boosted: "cha" }, { save: "6gYPID7GKNubutA8", name: "6gYPID7GKNubutA8", boosted: "dex" }],
    effectEnds: { qcGxA9i7QOy0g0Ak: "casterTurnEnd" }
  },
  // Order's Resilience. Resurge: standing from Prone costs 5 feet. Stronger Together: within 5 feet of an ally that is not Incapacitated, the bearer
  // and that ally have Advantage on Strength saves (the item's own effect, copied). `pair`: an Incapacitated ally receives nothing, the bearer
  // keeps its copy only while an ally does, and an Incapacitated bearer has none (an inactive aura).
  "orders-resilience": {
    quickStand: { value: 5, units: "ft" },
    aura: { affects: "ally", radius: 5, units: "ft", includeSelf: true, pair: true, effect: "8CWcRgBFuOrNl3K2" }
  },
  // Spellfire Adept. Fueled Spellfire: once per turn, a spell that deals Radiant damage — up to two Hit Dice added to a Radiant roll.
  // Searing Spellfire: Radiant damage ignores Resistance to Radiant.
  "street-justice": { headlock: true, sturdyKnot: true },
  "zhentarim-ruffian": { exploitOpening: true, familyFirst: true },
  "spellfire-adept": {
    hitDiceDamage: { max: 2, oncePerTurn: true, damageType: "radiant" },
    ignoresResistance: { types: ["radiant"] }
  }
});
