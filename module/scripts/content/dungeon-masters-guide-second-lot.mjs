/**
 * Dungeon Master's Guide 2024, official premium module `dnd-dungeon-masters-guide`, second lot: declarations for magic items that
 * content/gear.mjs does not carry, keyed on the module's identifiers. Activity and effect ids are read from the module's packs.
 * Values and identifiers only: nothing of the book's text.
 */

export const DUNGEON_MASTERS_GUIDE_SECOND_LOT = Object.freeze({
  // ---- Magic items ----
  // Axe of the Dwarvish Lords: A thrown hit on a Giant gets a second force d8 on top of the one the Throw activity already rolls.
  "axe-of-the-dwarvish-lords": {
    triggers: [
      {
        on: "preDamageRoll",
        if: { "activity.id": "DNPpfjzR43pxDMD0", "target.creatureType": "giant" },
        do: [{ type: "damage", formula: "1d8", damageType: "force" }]
      }
    ]
  },
  // Book of Exalted Deeds: The manifested halo lights its bearer (10 ft bright, 10 ft more dim), and Fiends or Undead within 10 ft attack that bearer
  // with Disadvantage. Left to the table: the halo's Advantage on Persuasion checks.
  "book-of-exalted-deeds": {
    triggers: [
      {
        on: "preAttackRoll",
        via: "effect",
        fromEffect: "xVePaG6sfu3n4Ueq",
        if: {
          "target.hasEffect": { item: "book-of-exalted-deeds", effect: "xVePaG6sfu3n4Ueq" },
          "source.creatureType": ["fiend", "undead"],
          "target.within": { distance: 10, units: "ft" }
        },
        do: [{ type: "disadvantage" }]
      }
    ],
    light: { on: "effect", bright: 10, dim: 20, units: "ft" }
  },
  // Book of Vile Darkness: A Fiend or an Undead is left unaffected by the book's speech.
  "book-of-vile-darkness": { targets: { unaffectedIf: { "activity.id": "QCNkGQX4lTt0Dfi3", "target.creatureType": ["fiend", "undead"] } } },
  // Dark Shard Amulet: Gives the amulet's single use a full recovery on a long rest, which the official item lacks, so the attempt comes back.
  "dark-shard-amulet": { dataFixes: [{ path: "system.uses.recovery", from: [], value: [{ period: "lr", type: "recoverAll" }] }] },
  // Potion of Fire Breath: The fire breath is refused (forceable) while the potion's single use is unspent, so it opens only after the Drink
  // activity. Left to the table: its end after 1 hour.
  "potion-of-fire-breath": { usageLimits: { tDobVPzjRHCozb5g: { whenEmpty: "potion-of-fire-breath" } } },
  // Quaal's Feather Token, Whip: The summoned whip joins the combat right after its user, is commanded with the user's Bonus Action (a 20 ft move
  // then one attack), and goes away once the user is Incapacitated or dead.
  "whip-quaals-feather-token": { summon: { initiative: "after", pilot: { cost: "bonus", distance: 20, units: "ft" }, endsIfIncapacitated: true } },
  // Sphere of Annihilation: A creature brought to 0 HP by the sphere's Dexterity save damage dies outright, with no death saves.
  "sphere-of-annihilation": { killsAtZero: { activities: ["eA2EcW8p6IoxeM4n"] } },
  // Sword of Answering: Hurt by an adjacent creature, the wielder is offered the sword's reaction attack on it, rolled with Advantage.
  // Left to the table: that attack ignoring Immunity and Resistance.
  "sword-of-answering": {
    triggers: [
      {
        on: "isDamaged",
        if: { "target.within": { distance: 5, units: "ft" } },
        do: [{ type: "use", target: "source", activity: "YyLROSyOY5TaohRu", advantage: true }]
      }
    ]
  },
  // Thunderous Greatclub: A creature that fails the Earthquake Constitution save loses the concentration it was holding.
  "thunderous-greatclub": { triggers: [{ on: "failedSave", if: { "activity.id": "yLcHX3mcjhGVnbPj" }, do: [{ type: "breakConcentration" }] }] },
  // Tome of the Stilled Tongue: Using the book's bonus-action power holds a free cast: the next leveled spell goes off with no slot and no further
  // action cost. Left to the table: the components it waives.
  "tome-of-the-stilled-tongue": { freeCast: { activity: "0rgdvjQJsCN1p2Fa", maxLevel: 9 } },
  // Wave: The trident's beast-command casting leaves unaffected any Beast that has no swimming speed.
  "wave": { spellTargets: { YtGNeczELIMudLQB: { unaffectedIf: { not: { "target.hasSpeed": "swim" } } } } }
});
