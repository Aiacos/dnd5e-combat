/**
 * Forgotten Realms: Heroes of Faerûn (`dnd-heroes-faerun` 2.1.1), lot F7: Bloodied in `effectWhile` (brick 3) and the maximum on damage
 * dice (brick 2). Ids are read from the module's packs; played on the bench (tools/scenarios/faerun-f7-*.mjs).
 * Brick 1 (sorcery points spent) is `spellfire-burst`'s `afterItem.spends`; Honed Spellfire (`honed-spellfire`) has no activity of its own: its two
 * improved activities live on the Burst and show from level 14 of Sorcerer (their level visibility).
 */

export const HEROES_OF_FAERUN_F7 = Object.freeze({
  // Spellfire Burst: once on each of his turns (the item's use), when he spends sorcery points during an Action or a Bonus Action, the owner is
  // offered one of its effects — temporary Hit Points for himself or a creature he sees within range, or Radiant Burst on a creature (the
  // spell's own target allowed). The points count when the card that spends them is paid by an Action or a Bonus Action; a spend with no cost of
  // its own (a Metamagic option) waits, marked on its own card, for the next such card of the same turn (core/items/spend-pending.mjs); a card
  // refunded or cancelled takes its waiting points with it. Outside a combat dnd5e does not spend the Burst itself (its use recovers at the start of
  // a turn, a combat-only recovery that dnd5e leaves out of the consumption when the actor is not in a combat, `_prepareUsageConfig`): it is then
  // offered after every spend, with no limit, there being no turns. Empowered Spell's reroll point (a spend with no card) is wired but not played
  // on the bench. PARTIEL: a spend made by a card the
  // Core cannot tie to the spell it belongs to (Seeking Spell, Transmuted Spell) waits for the next paid action instead of counting for the current
  // spell. The data defects: the "Honed" Radiant Burst is visible up to level 13 in the data instead of from level 14, and both Radiant Burst
  // activities leave the number of creatures empty (free number) where the text says one creature.
  "spellfire-burst": {
    afterItem: { spends: { item: "font-of-magic", min: 1 }, castTime: ["action", "bonus"],
      offers: { oMBPgiikMtgHnqD0: "selfOrCreature", VDizxcmKZMIp6jYj: "creature", z94nYyaliG8vfojD: "selfOrCreature", ouMd9bwtzVGBTTIy: "creature" } },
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
  },

  // Boon of Exquisite Radiance: once per Long Rest (the item's use), when the author rolls damage that deals Radiant damage, he may take the
  // maximum of each die of the roll instead of rolling (reading A of the sheet: asked BEFORE the roll, once its parts are final; reading A
  // of Q3: every die of the roll, the other parts of a mixed roll and the extra dice of a Critical Hit included). A roll made by hand from the
  // card, outside the Core's resolution, asks nothing. PARTIEL: Eternal Rest (a creature he drops to 0 cannot become undead) stays with the GM.
  "boon-of-exquisite-radiance": {
    triggers: [{ on: "preDamageRoll", if: { "roll.dealsType": "radiant" }, ask: { uses: "4npDTQpGxwCS7znc" }, do: [{ type: "maximize", dice: "roll" }] }]
  },

  // Boon of Poison Mastery: once per turn (the item's use, back at the start of each turn in a combat), when the author rolls dice for the
  // Poison damage a creature takes, he may take the maximum of those dice (not the other parts of the roll); asked, never applied by itself.
  "boon-of-poison-mastery": {
    triggers: [{ on: "preDamageRoll", if: { "roll.dealsType": "poison" }, ask: { uses: "oEiAtymK7ck3rx3b" }, do: [{ type: "maximize", dice: "type", damageType: "poison" }] }]
  }
});
