/**
 * Forgotten Realms: Heroes of Faerûn (`dnd-heroes-faerun` 2.1.1), lot F7: Bloodied in `effectWhile` (brick 3) and the maximum on damage
 * dice (brick 2). Ids are read from the module's packs; played on the bench (tools/scenarios/faerun-f7-*.mjs).
 * Not declared here: the sorcery points spent (brick 1, `spellfire-burst`'s offers wait for it; only its value fixes are made).
 */

export const HEROES_OF_FAERUN_F7 = Object.freeze({
  // Spellfire Burst (brick 1 pending): the data defects only. The "Honed" Radiant Burst is visible up to level 13 in the data instead of
  // from level 14, and both Radiant Burst activities leave the number of creatures empty (free number) where the text says one creature.
  "spellfire-burst": {
    dataFixes: [
      { path: "system.activities.ouMd9bwtzVGBTTIy.visibility.level", from: { min: null, max: 13 }, value: { min: 14, max: null } },
      { path: "system.activities.ouMd9bwtzVGBTTIy.target.affects.count", from: "", value: "1" },
      { path: "system.activities.VDizxcmKZMIp6jYj.target.affects.count", from: "", value: "1" }
    ]
  },

  // Boon of Desperate Resilience: the carried effect (Resistance to every damage type but force) is on while the bearer is Bloodied, 0 Hit
  // Points included (reading A of the sheet), and off otherwise. The activity that placed a copy of the effect by hand loses its link
  // (the copy would never go off: same fix as F0's Moon's Inspiration).
  "boon-of-desperate-resilience": {
    effectWhile: { "1wwg8ROyk0yY7iRA": { if: { bloodied: true } } },
    dataFixes: [{ path: "system.activities.l6QLAFvmupF6wqSw.effects", from: [{ _id: "1wwg8ROyk0yY7iRA" }], value: [] }]
  }
});
