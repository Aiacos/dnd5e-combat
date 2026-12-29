/**
 * Player's Handbook 2024, official premium module `dnd-players-handbook`, second lot: declarations for class and subclass features and
 * spells that the per-class tables do not carry, keyed on the module's identifiers. Activity and effect ids are read from the
 * module's packs; the one feature whose item shares an identifier is bound in content/sources.mjs (prefix `xphb-`). Values and
 * identifiers only: nothing of the book's text.
 */

export const PLAYERS_HANDBOOK_SECOND_LOT = Object.freeze({
  // ---- Class and subclass features ----
  // Wild Heart 14, Power of the Wilds: The option taken lasts only while the barbarian rages, and a second option in the same Rage is warned against.
  "power-of-the-wilds": { duringRage: { copiesEnd: true, oneOption: true } },
  // Zealot 14, Rage of the Gods: The divine form can only be taken while the barbarian rages (forceable warning otherwise) and its effect is removed
  // when the barbarian falls to 0 HP.
  "rage-of-the-gods": { usageLimits: { L33U6oEzv0vPpPHj: { whileEffect: "rage" } }, endsWhen: { zeroHp: "bearer" } },
  // Dance 6, Inspiring Movement: The bard is offered this reaction as soon as a visible adjacent foe finishes a turn.
  "inspiring-movement": {
    triggers: [
      {
        on: "enemyTurnEnd",
        if: { "source.nearSelf": { distance: 5, units: "ft" }, "self.seesSource": true },
        do: [{ type: "use", activity: "dnd5eactivity000" }]
      }
    ]
  },
  // Dance 6, Tandem Footwork: When the bard first gets an Initiative value, the engine offers the item's activity: it spends a Bardic Inspiration
  // use, rolls the die and adds it to the bard's Initiative. Partial: the allies' own bonus is left to the table.
  "tandem-footwork": { rollBonus: { activity: "dnd5eactivity000", on: ["initiative"] } },
  // Glamour 14, Unbreakable Majesty: While the presence is on the bard, a hit on the bard offers the Recoil Save to the attacker at no Reaction cost;
  // a failed save turns the hit into a miss; Incapacitated ends the presence. Partial: the save is asked on every hit, not only on a creature's first
  // one of a turn, and it is offered to the bard as a choice.
  "unbreakable-majesty": {
    endsWhen: { incapacitated: "bearer" },
    triggers: [
      {
        on: "isHit",
        free: true,
        if: { "target.hasEffect": "unbreakable-majesty" },
        do: [{ type: "use", activity: "dnd5eactivity000", target: "source", free: true }, { type: "miss", ifSourceFails: true }]
      }
    ]
  },
  // Valor 14, Battle Magic: Right after the bard casts a one-action spell on its turn, the feature's Bonus Action is offered; taken, it opens one
  // free weapon attack.
  "battle-magic": {
    flurry: { activity: "CDIUzE7hwD60Lwrl", strikes: 1, weapons: true },
    afterCast: { activity: "CDIUzE7hwD60Lwrl", castTime: "action", ownTurn: true }
  },
  // Light 3, Radiance of the Dawn: The flash dispels the magical darkness its area covers.
  "radiance-of-the-dawn": { light: { on: "area", dim: 30, units: "ft", dispels: 9 } },
  // Trickery 17, Improved Duplicity: The cleric's attacks get Advantage against a foe standing next to the Invoke Duplicity illusion, wherever the
  // cleric is. Partial: the allies' attacks do not get it.
  "improved-duplicity": {
    triggers: [
      { on: "preAttackRoll", if: { "source.summonNearTarget": { item: "invoke-duplicity", distance: 5, units: "ft" } }, do: [{ type: "advantage" }] }
    ]
  },
  // Eldritch Knight 15, Arcane Charge: Using the feature lets the fighter pick a destination at once and teleports them there, up to 30 feet away.
  "arcane-charge": { teleport: { distance: 30, units: "ft" } },
  // Psi Warrior 15, Bulwark of Force: The cover the feature gives ends at once when the psi warrior who gave it becomes Incapacitated.
  "bulwark-of-force": { endsWhen: { incapacitated: "caster" } },
  // Mercy 3, Hand of Harm: On an Unarmed Strike that hits, the monk is offered the extra Necrotic damage for 1 Focus Point, once per turn.
  "hand-of-harm": { hitRider: { pays: "monks-focus", damage: "3LBCmLni9BQUpgcv", unarmed: true, oncePerTurn: true } },
  // Shadow 17, Cloak of Shadows: The shroud can only be raised in Dim Light or Darkness, and it ends when the monk becomes Incapacitated.
  "cloak-of-shadows": { usageLimits: { PCabpSdfoEUocWya: { light: ["dim", "dark"] } }, endsWhen: { incapacitated: "bearer" } },
  // Shadow 6, Shadow Step: The teleport is only allowed from and to a space in Dim Light or Darkness, up to 60 feet away.
  "shadow-step": { teleport: { distance: 60, units: "ft", activity: "Q1ZC1so4EDE9EyV7", maxLight: "dim" } },
  // Ancients 15, Undying Sentinel: At 0 Hit Points the paladin is asked whether to rise; the feature then spends its use and heals them.
  // The healing starts from 0 where the feature first leaves the paladin at 1 Hit Point: that point is added to the formula.
  "undying-sentinel": {
    atZero: { activity: "bRIROEIDYNYI8XFQ" },
    dataFixes: [{
      path: "system.activities.bRIROEIDYNYI8XFQ.healing.custom.formula",
      from: "3 * @classes.paladin.levels",
      value: "1 + 3 * @classes.paladin.levels"
    }]
  },
  // Glory 15, Glorious Defense: The paladin is offered this reaction on a hit against itself or a seen creature within 10 feet; the attack loses its
  // Charisma modifier.
  "glorious-defense": {
    triggers: [
      { on: "isHit", do: [{ type: "use", activity: "PN4GTZbhMC6Qn20K" }, { type: "penalty", formula: "max(1, @abilities.cha.mod)" }] },
      {
        on: "allyIsHit",
        if: { "target.nearSelf": { distance: 10, units: "ft" }, "target.isSelf": false, "self.seesTarget": true },
        do: [{ type: "use", activity: "PN4GTZbhMC6Qn20K", target: "target" }, { type: "penalty", formula: "max(1, @abilities.cha.mod)" }]
      }
    ]
  },
  // Vengeance 7, Relentless Avenger: An Opportunity Attack of the paladin that hits puts the feature's Speed 0 effect on the creature hit. Partial: it is not
  // asked, and the paladin's own move of half its Speed is left to the table.
  "relentless-avenger": { haltOnReaction: { effect: "RZNe5HYKKOHYjJ3w" } },
  // Arcane Trickster 17, Spell Thief: When a spell attack hits the rogue, its reaction is offered: the caster rolls the feature's Intelligence save,
  // and a failure turns the hit into a miss. Partial: spells with an attack roll only, and the spell is not stolen.
  "spell-thief": {
    triggers: [
      {
        on: "isHit",
        if: { "activity.isSpell": true },
        do: [{ type: "use", activity: "7I3f9ys0j2gdTnMs", target: "source" }, { type: "miss", ifSourceFails: true }]
      }
    ]
  },
  // Aberrant 18, Warping Implosion: Using Implode teleports the sorcerer up to 120 ft, its area stays on the vacated space, foes failing the save are
  // pulled toward it; it costs the action and the use. Implode is used alone: the item's Warp activity would spend the only use before it.
  "warping-implosion": {
    teleport: { activity: "vzZYiRx2QTrcZ2gY", distance: 120, units: "ft", area: "left" },
    usageLimits: { vzZYiRx2QTrcZ2gY: { cost: "action" } },
    triggers: [
      {
        on: "failedSave",
        if: { "activity.id": "vzZYiRx2QTrcZ2gY" },
        do: [{ type: "move", mode: "pull", distance: 30, units: "ft", toward: "area" }]
      }
    ],
    dataFixes: [{ path: "system.activities.vzZYiRx2QTrcZ2gY.consumption.targets", from: [], value: [{ type: "itemUses", value: "1" }] }]
  },
  // Wild Magic 3, Tides of Chaos: Before each of its own attack rolls the holder is offered the feature's use, costing no Reaction, for Advantage; a
  // leveled spell cast with a slot then gives the spent use back. Partial: attack rolls only, not checks and saves, and no surge roll.
  "tides-of-chaos": {
    triggers: [{ on: "attacks", free: true, do: [{ type: "use", activity: "VwxyNnyFJvpQKxmx", target: "self", free: true }, { type: "advantage" }] }],
    afterCast: { regain: true, slot: true }
  },
  // Wild Magic 6, Bend Luck: When a seen attacker hits the sorcerer or another creature, the reaction is offered: paid with a Sorcery Point, a d4 is
  // subtracted and the hit rejudged.
  "bend-luck": {
    triggers: [
      { on: "isHit", if: { "target.seesSource": true }, do: [{ type: "use", activity: "8Q7zyRRAkbJ1D7kl" }, { type: "penalty", formula: "1d4" }] },
      {
        on: "allyIsHit",
        if: { "self.seesSource": true, "target.isSelf": false },
        do: [{ type: "use", activity: "8Q7zyRRAkbJ1D7kl" }, { type: "penalty", formula: "1d4" }]
      }
    ]
  },
  // Great Old One 10, Thought Shield: The bearer resists Psychic damage, and whoever deals it some takes as much as the bearer took.
  "thought-shield": {
    grantsResistances: ["psychic"],
    triggers: [{ on: "isDamaged", via: "effect", if: { "damage.hasType": "psychic" }, do: [{ type: "damage", to: "source", same: "resisted" }] }]
  },
  // Diviner 6, Expert Divination: After a Divination spell cast from a slot of level 2 or higher, the engine offers the item's slot-refund activity.
  // "spent": a cast that took no slot (a free cast) gives nothing back. Partial: the slot given back is always a level 1 slot.
  "expert-divination": { afterCast: { activity: "HZIR8HHHfIskUV5P", school: "div", slot: "spent", minLevel: 2 } },
  // ---- Spells ----
  // Magic Jar: The casting activity puts the Catatonic effect on the caster with no target picked; while it lasts the caster has Speed 0 and cannot
  // react.
  "magic-jar": {
    ranges: { rWrSlmlxvdtAcieq: { units: "self" } },
    noReactions: ["JUeiirjbzslhBtNL"],
    effectChanges: { JUeiirjbzslhBtNL: [{ key: "system.attributes.movement.multiplier", type: "override", value: "0" }] }
  },
  // ---- Creature features ----
  // Beast of the Land, Beast's Strike: The Charge attack knocks a target Prone only when it is Large or smaller; Huge and Gargantuan targets keep
  // standing.
  "xphb-beast-of-the-land-beasts-strike": { effectsIf: { any: [{ "target.sizeAtMost": "lg" }, { not: { "activity.id": "YDTFH2Wfs5q1HOSu" } }] } }
});
