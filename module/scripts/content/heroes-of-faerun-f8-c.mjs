/**
 * Forgotten Realms: Heroes of Faerûn (`dnd-heroes-faerun` 2.1.1), lot F8 C: epic boons and the Domestic Wonder. Ids are read from the
 * module's packs; played on the bench (tools/scenarios/faerun-f8-c-*.mjs).
 */

// Boon of the Furious Storm: the carried effect that makes the bearer Immune to Lightning and Thunder, and the activity that placed a copy by hand.
const STORM_IMMUNITY = "hMJCkTZ3VBtXPITy";
const STORM_ACTIVITY = "2qx7q14R1YiifaUF";
// Boon of Terror: the activity "Flee, Fools!" (a Wisdom save, one use per Short or Long Rest).
const TERROR_ACTIVITY = "DGw8ZZg9lLhPlqVq";
// Boon of Revelry: the advancement that grants Otto's Irresistible Dance (cast once per Long Rest without a slot, or with a slot).
const REVELRY_DANCE = "s7bFJGCaEPeZDgyi";

export const HEROES_OF_FAERUN_F8_C = Object.freeze({
  // Domestic Wonder (the creature), Mechanical Determination: Undead Fortitude's save at 0 Hit Points, Lightning skipping it instead of Radiant.
  // The creature's item has no identifier in the data: its key is the one the Core computes from the name (checked on the bench).
  "mechanical-determination": { fortitude: { breakers: ["lightning"] } },
  // Boon of Bountiful Health: Augmented Health (every gain of Temporary Hit Points is raised by 5, wherever the Core sees the gain: a healing
  // application, a potion, vitality, ammunition, species) and Superior Recuperation (a Hit Die spent to regain Hit Points is rolled at its
  // maximum). Q1, reading A: the maximum applies without asking (the player gains at least the roll: a window would have one answer); this adds
  // Superior Recuperation to the closed list of "you can" applied without asking: EXCEPTION ADDED, TO CONFIRM. PARTIEL: Temporary Hit
  // Points typed by hand on the sheet are not raised; the data's manual activities (+5, d6 to d12) stay and would count twice if clicked.
  "boon-of-bountiful-health": { tempHpBonus: 5, hitDiceMaximum: true },

  // Boon of Terror, Flee, Fools!: when ANOTHER creature that is Frightened starts its turn within 60 feet of the bearer, who sees it with no Total
  // Cover between them, the bearer is offered his Reaction ("No" allowed; the item's one use per Short or Long Rest is spent by the activity):
  // the creature makes the Wisdom save (DC 8 + Cha + proficiency, the item's own) and on a failure spends its turn moving away at once
  // (`fleeNow`: Dash, Action and Bonus Action, by the engine's path). The data's activity has no activation type: it is made a Reaction.
  // PARTIEL: "the fastest means" when it is not walking (flight, teleport) stays with the GM; the creature's own Reaction is untouched.
  "boon-of-terror": {
    triggers: [{ on: "creatureStartsTurn", if: { "source.hasStatus": "frightened", "source.nearSelf": { distance: 60, units: "ft" }, "self.seesSource": true, "self.lineToSource": true },
      do: [{ type: "use", activity: TERROR_ACTIVITY, target: "source" }] }],
    fleeNow: true,
    dataFixes: [{ path: `system.activities.${TERROR_ACTIVITY}.activation.type`, from: "", value: "reaction" }]
  },

  // Boon of the Furious Storm, Eye of the Storm: the Immunity is on while the bearer is Bloodied (0 Hit Points included, the F8 unification),
  // off otherwise. The activity that placed a copy by hand loses its link (same fix as the Boon of Desperate Resilience).
  "boon-of-the-furious-storm": {
    effectWhile: { [STORM_IMMUNITY]: { if: { bloodied: true } } },
    // Storm's Fury, Q3 reading A: only a spell whose damage is of one of the two types by itself (a spell that lets the caster pick the type,
    // Dragon's Breath or Chromatic Orb, gives no Disadvantage: the type is known only after the save).
    spellSaveDisadvantageTypes: ["lightning", "thunder"],
    dataFixes: [{ path: `system.activities.${STORM_ACTIVITY}.effects`, from: [{ _id: STORM_IMMUNITY }], value: [] }]
  },
  // Boon of Revelry, Inspire the Dance: the spell the boon grants needs no component and taking damage does not break its concentration.
  // The concentration rule is by item identifier: Otto's Irresistible Dance cast from another source (a scroll, another class) keeps it too.
  "boon-of-revelry": {
    spellComponents: { waive: ["vocal", "somatic", "material"], granted: REVELRY_DANCE },
    keepsConcentration: ["ottos-irresistible-dance"],
    // Make Them Sing, Q2 reading B: a creature charmed by the bearer's Dance (its Charmed effect) is refused a spell cast WITH a Verbal component
    // (forceable, with the reason); a spell cast without it (Subtle Spell, a waived component) is not. The singing itself stays narrative (the GM).
    effectNoVerbal: { item: "ottos-irresistible-dance", effect: "MpToumiJ2o3S16K7" }
  }
});
