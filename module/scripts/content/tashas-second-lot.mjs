/**
 * Tasha's Cauldron of Everything, official premium module `dnd-tashas-cauldron`, second lot: declarations for its feats, class
 * and subclass features, class options, spells, magic items and creature features that content/tashas.mjs does not carry, keyed
 * on the module's identifiers. Activity and effect ids are read from the module's packs; the features whose items carry no
 * identifier of their own or share one are bound in content/sources.mjs (prefix `tce-`). Values and identifiers only: nothing of
 * the book's text.
 */

export const TASHAS_SECOND_LOT = Object.freeze({
  // ---- Feats ----
  // Gunner: The feat's holder shoots with ranged weapons at no penalty when a foe stands next to them.
  "gunner": { rangedFeat: { kind: "weapon", closeCombat: true } },
  // ---- Class and subclass features ----
  // Alchemist 15, Chemical Mastery: While the feature is on the sheet the actor resists Acid and Poison damage and cannot be Poisoned; the item
  // itself carries no effect for these.
  "tce-chemical-mastery": { grantsResistances: ["acid", "poison"], grantsConditionImmunities: ["poisoned"] },
  // Alchemist 5, Alchemical Savant: Once per cast, an Artificer spell dealing acid, fire, necrotic or poison damage gets an extra part of the
  // Intelligence modifier (at least 1) on its damage roll.
  "tce-alchemical-savant": {
    triggers: [
      {
        on: "preDamageRoll",
        oncePerCast: true,
        if: { "activity.classSpell": "artificer", "activity.dealsType": ["acid", "fire", "necrotic", "poison"] },
        do: [{ type: "damage", formula: "max(1, @abilities.int.mod)", damageType: "weapon" }]
      }
    ]
  },
  // Artillerist 3, Eldritch Cannon: The created cannon takes no place in the turn order, is removed when its hit points reach 0, and is gone once an
  // hour of world time has passed.
  "tce-eldritch-cannon": { summon: { initiative: "none", vanishesAtZero: true, lasts: { value: 1, units: "hour" } } },
  // Artillerist 5, Arcane Firearm: Each Artificer spell its holder casts gets one extra d8, of the spell's own damage type, on a single damage roll
  // of that cast.
  "tce-arcane-firearm": {
    triggers: [
      {
        on: "preDamageRoll",
        oncePerCast: true,
        if: { "activity.isSpell": true, "activity.classSpell": "artificer" },
        do: [{ type: "damage", formula: "1d8", damageType: "weapon" }]
      }
    ]
  },
  // Battle Smith 3, Steel Defender: The summoned defender acts right after its maker in a running combat, a fresh summon removes the earlier one, and
  // it is gone when the maker dies.
  "tce-steel-defender": { summon: { initiative: "after", replaces: true, vanishesWithCaster: true } },
  // Battle Smith 9, Arcane Jolt: When the artificer lands an attack, the engine offers the item's force dice for one of its uses, at most once in a
  // turn.
  "tce-arcane-jolt": { hitRider: { damage: "zQ5cebwS7cvqyhBW", oncePerTurn: true } },
  // Beast 14, Call the Hunt: A creature marked by the Hunting Party effect adds 1d6 of the weapon's type to its first attack damage roll on each of
  // its own turns; the marking use is refused outside Rage.
  "call-the-hunt": {
    usageLimits: { Dz19KRzWnKWKW9xn: { whileEffect: "rage" } },
    triggers: [
      {
        on: "preDamageRoll",
        via: "effect",
        fromEffect: "2H2oZFQ1fjbnuQ4U",
        oncePerTurn: true,
        if: { "activity.isAttack": true, "source.onOwnTurn": true },
        do: [{ type: "damage", formula: "1d6", damageType: "weapon" }]
      }
    ]
  },
  // Beast 3, Form of the Beast: The bite, claw and tail attacks are refused (forceable) unless the barbarian carries the Rage effect.
  "form-of-the-beast": {
    usageLimits: { NNlzWCLqW12iWUrf: { whileEffect: "rage" }, va1EB0JJHZiNb26z: { whileEffect: "rage" }, TIPLrpLB6igzjr9o: { whileEffect: "rage" } }
  },
  // Beast 6, Bestial Soul: The rest activity places only the one adaptation chosen; the aquatic one gives a swim speed and the arboreal one a climb
  // speed equal to walking speed; it ends at the next rest.
  "bestial-soul": {
    choice: { effects: "one" },
    effectChanges: {
      CgjFC0BXGqeW5dUL: [{ key: "system.attributes.movement.swim", type: "upgrade", value: "@walk" }],
      YQFHCSrTE8Ljoj7n: [{ key: "system.attributes.movement.climb", type: "upgrade", value: "@walk" }]
    },
    effectsExpire: "shortRest"
  },
  // Creation 6, Animating Performance: The animated object joins a running combat right after the bard, a new animation dismisses the earlier one,
  // and it is gone after one hour, at 0 hit points or when the bard dies.
  "animating-performance": {
    summon: { initiative: "after", replaces: true, vanishesAtZero: true, vanishesWithCaster: true, lasts: { value: 1, units: "hour" } }
  },
  // Eloquence 3, Silver Tongue: The feature's passive effect now sets a d20 floor of 10 on the bearer's Persuasion and Deception checks, which dnd5e
  // applies when the check is rolled.
  "silver-tongue": {
    dataFixes: [
      {
        effect: "o6Ysa3KmoPAUqtl9",
        path: "system.changes",
        from: [],
        value: [{ key: "system.skills.per.roll.min", value: 10, type: "upgrade" }, { key: "system.skills.dec.roll.min", value: 10, type: "upgrade" }]
      }
    ]
  },
  // Order 6, Embodiment of the Law: Using the feature holds a quickening for the cleric's next spell: a one-action spell then costs the Bonus Action.
  "embodiment-of-the-law": { metamagic: { activity: "2gWFIUSEq9NVIxGc", kind: "quickened" } },
  // Peace 1, Emboldening Bond: A new use of the bond ends the bond effects the former use placed, on every creature of the scene.
  "emboldening-bond": { endsWhen: { reused: true } },
  // Twilight 6, Steps of Night: Its bonus-action use is refused (forceable) unless the cleric stands in dim light or darkness.
  "steps-of-night": { usageLimits: { DCllxOV2vMMuQXGD: { light: ["dim", "dark"] } } },
  // Spores 14, Fungal Body: The holder is immune to the Blinded, Deafened, Frightened and Poisoned conditions, which the official item carries no
  // effect for.
  "fungal-body": { grantsConditionImmunities: ["blinded", "deafened", "frightened", "poisoned"] },
  // Spores 2, Symbiotic Entity: The awakened-spores effect the feature places on the druid ends as soon as the druid's temporary hit points reach
  // zero.
  "symbiotic-entity": { endsWhen: { tempHpGone: true } },
  // Spores 6, Fungal Infestation: A beast or humanoid seen falling to 0 HP within 10 feet opens a reaction window offering the item's zombie summon;
  // in a running combat the zombie acts right after the druid.
  "fungal-infestation": {
    triggers: [
      {
        on: "seesDrop",
        if: { "source.creatureType": ["beast", "humanoid"], "source.nearSelf": { distance: 10, units: "ft" } },
        do: [{ type: "use", activity: "sf4hqYiQAVeIFtdr", target: "self" }]
      }
    ],
    summon: { initiative: "after" }
  },
  // Stars 2, Chalice: Right after the druid casts a healing spell from a slot, the engine asks which seen creature within 30 feet, the druid
  // included, receives the item's 1d8 plus Wisdom heal.
  "chalice": { afterCast: { activity: "FIYleIizuNqhO5T3", target: "creature", slot: true, does: "heal" } },
  // Stars 2, Dragon: The constellation effect the Dragon activity places now gives a d20 floor of 10 to Intelligence and Wisdom checks and to
  // concentration saves, applied by dnd5e at the roll.
  "dragon": {
    dataFixes: [
      {
        effect: "UgnBfC6Iibi7Nvdj",
        path: "system.changes",
        from: [],
        value: [
          { key: "system.abilities.int.check.roll.min", value: 10, type: "upgrade" },
          { key: "system.abilities.wis.check.roll.min", value: 10, type: "upgrade" },
          { key: "system.attributes.concentration.roll.min", value: 10, type: "upgrade" }
        ]
      }
    ]
  },
  // Wildfire 14, Blazing Revival: Dropping to 0 Hit Points without dying, the druid is asked whether to revive; yes spends the long-rest use and
  // plays the item's heal for half the maximum, standing.
  "blazing-revival": { atZero: { activity: "9k3qpQgr3cZ2DPnY" } },
  // Psi Warrior 15, Bulwark of Force: The half cover this feature put on its chosen creatures is removed at once when the psi warrior who granted it
  // becomes Incapacitated.
  "tce-bulwark-of-force": { endsWhen: { incapacitated: "caster" } },
  // Psi Warrior 3, Protective Field: Before damage lands on the psi warrior, or when a seen ally within 30 feet is hit, the reaction is offered: its
  // heal roll comes off the damage and one Psionic Energy die is spent.
  "protective-field": {
    triggers: [
      { on: "takesDamage", do: [{ type: "use", activity: "Et7gfRbBAX0A1li6", target: "self" }, { type: "reduce" }] },
      {
        on: "allyIsHit",
        if: { "target.nearSelf": { distance: 30, units: "ft" }, "target.isSelf": false, "self.seesTarget": true },
        do: [{ type: "use", activity: "Et7gfRbBAX0A1li6", target: "target" }, { type: "reduce" }]
      }
    ]
  },
  // Psi Warrior 3, Psionic Strike: A weapon hit opens the engine's on-hit offer once per turn; taken, one use of the Psionic Power pool is spent and
  // the item's own Force damage roll joins the hit's damage.
  "psionic-strike": {
    hitRider: {
      pays: "psionic-power",
      damage: "dnd5eactivity000",
      oncePerTurn: true,
      weapons: ["simpleM", "simpleR", "martialM", "martialR", "improv"]
    }
  },
  // Psi Warrior 7, Psi-Powered Leap: The paid leap activity is stopped by the engine's forceable warning while the feature's own free rest use is
  // still unspent.
  "psi-powered-leap": { usageLimits: { "2H3JFDOVAoderq89": { whenEmpty: "psi-powered-leap" } } },
  // Rune Knight 3, Giant's Might: While the rune knight carries the item's effect, its first weapon or unarmed hit on its own turn adds a die of the
  // weapon's type: d6, d8 with Great Stature, d10 with Runic Juggernaut.
  "giants-might": {
    triggers: [
      {
        on: "preDamageRoll",
        oncePerTurn: true,
        if: {
          "activity.isAttack": true,
          "activity.isWeapon": true,
          "source.onOwnTurn": true,
          "source.hasEffect": "giants-might",
          not: { any: [{ "source.hasFeature": "great-stature" }, { "source.hasFeature": "runic-juggernaut" }] }
        },
        do: [{ type: "damage", formula: "1d6", damageType: "weapon" }]
      },
      {
        on: "preDamageRoll",
        oncePerTurn: true,
        if: {
          "activity.isAttack": true,
          "activity.isWeapon": true,
          "source.onOwnTurn": true,
          "source.hasEffect": "giants-might",
          "source.hasFeature": "great-stature",
          not: { "source.hasFeature": "runic-juggernaut" }
        },
        do: [{ type: "damage", formula: "1d8", damageType: "weapon" }]
      },
      {
        on: "preDamageRoll",
        oncePerTurn: true,
        if: {
          "activity.isAttack": true,
          "activity.isWeapon": true,
          "source.onOwnTurn": true,
          "source.hasEffect": "giants-might",
          "source.hasFeature": "runic-juggernaut"
        },
        do: [{ type: "damage", formula: "1d10", damageType: "weapon" }]
      }
    ]
  },
  // Rune Knight 7, Runic Shield: When a creature the knight sees within 60 feet is hit, the engine offers the feature's reaction; taken, the attack
  // roll is rolled again and the new total decides the hit.
  "runic-shield": {
    triggers: [
      {
        on: "allyIsHit",
        if: { "target.nearSelf": { distance: 60, units: "ft" }, "target.isSelf": false, "self.seesTarget": true },
        do: [{ type: "use", activity: "Rgx0fGGb6ygXDHoc", target: "target" }, { type: "reroll" }]
      }
    ]
  },
  // Astral Self 6, Visage of the Astral Self: While the visage effect lasts: a 120 ft sight that works in dark and magical darkness in place of
  // Truesight, advantage on Insight and Intimidation, and the effect ends on Incapacitated.
  "visage-of-the-astral-self": {
    dataFixes: [
      {
        effect: "R6JJ8IScwXNbppLJ",
        path: "system.changes",
        from: [{ key: "system.attributes.senses.truesight", value: 120 }],
        value: [{ key: "system.skills.ins.roll.mode", type: "add", value: 1 }, { key: "system.skills.itm.roll.mode", type: "add", value: 1 }]
      }
    ],
    sense: { kind: "sight", range: 120, units: "ft", via: "effect", fromEffect: "R6JJ8IScwXNbppLJ", through: ["darkness"], needs: "sight" },
    endsWhen: { incapacitated: "bearer" }
  },
  // Mercy 3, Hand of Harm: An unarmed strike that hits offers the feature once per turn: one Ki use is spent and the item's own Necrotic damage roll
  // joins the hit's damage.
  "tce-hand-of-harm": { hitRider: { pays: "monks-focus", damage: "8kT7HYNwBUKvLnjZ", unarmed: true, oncePerTurn: true } },
  // Glory 15, Glorious Defense: When an attack hits the paladin or a seen creature within 10 feet, the reaction is offered; taken, the Charisma
  // modifier (minimum 1) joins that AC and the roll is judged again.
  "tce-glorious-defense": {
    triggers: [
      { on: "isHit", do: [{ type: "use", activity: "3WTJIePN0OEsedx0" }, { type: "penalty", formula: "max(1, @abilities.cha.mod)" }] },
      {
        on: "allyIsHit",
        if: { "target.nearSelf": { distance: 10, units: "ft" }, "target.isSelf": false, "self.seesTarget": true },
        do: [{ type: "use", activity: "3WTJIePN0OEsedx0", target: "target" }, { type: "penalty", formula: "max(1, @abilities.cha.mod)" }]
      }
    ]
  },
  // Glory 20, Living Legend: The one-minute effect the official item places, empty in its data, now gives Advantage on the bearer's Charisma ability
  // checks.
  "living-legend": { effectChanges: { U3fCZBYRT5ED425i: [{ key: "system.abilities.cha.check.roll.mode", type: "add", value: "1" }] } },
  // Watchers 20, Mortal Bulwark: Under the bulwark's effect: Advantage against five extraplanar creature types; a damaging attack offers the item's
  // Charisma save, a failure banishes, a success gives a day of immunity.
  "mortal-bulwark": {
    triggers: [
      {
        on: "preAttackRoll",
        if: { "source.hasEffect": "mortal-bulwark", "target.creatureType": ["aberration", "celestial", "elemental", "fey", "fiend"] },
        do: [{ type: "advantage" }]
      },
      {
        on: "dealsDamage",
        free: true,
        if: { "activity.isAttack": true, "self.hasEffect": "mortal-bulwark" },
        do: [{ type: "use", activity: "H9F22YdjxhpHDFB7", target: "source", free: true }]
      },
      { on: "failedSave", if: { "activity.id": "H9F22YdjxhpHDFB7" }, do: [{ type: "banish" }] },
      {
        on: "savedSave",
        if: { "activity.id": "H9F22YdjxhpHDFB7" },
        do: [{ type: "mark", mark: "immune:mortal-bulwark", label: "Marque.Immunite", seconds: 86400 }]
      }
    ],
    targets: { unaffectedIf: { "activity.id": "H9F22YdjxhpHDFB7", "target.hasMark": "immune:mortal-bulwark" } }
  },
  // Watchers 7, Aura of the Sentinel: The paladin and allies within 10 feet (30 from paladin level 18) carry the item's initiative effect, fixed at
  // the paladin's proficiency bonus; off while the paladin is Incapacitated.
  "aura-of-the-sentinel": {
    aura: {
      includeSelf: true,
      affects: "ally",
      radius: 10,
      units: "ft",
      radiusFormula: "10 + 20 * min(1, floor(@classes.paladin.levels / 18))",
      effect: "dxvZIzmOG5wZLOZH"
    }
  },
  // Ranger 1, Favored Foe: On the ranger's turn, the first attack damage roll against its marked foe gains one die of the attack's type (d4; d6 at
  // ranger 6, d8 at 14); the mark's own roll uses up that turn.
  "favored-foe": {
    triggers: [
      {
        on: "preDamageRoll",
        oncePerTurn: true,
        if: { "activity.isAttack": true, "source.onOwnTurn": true, "target.hasEffectFrom": "favored-foe" },
        do: [
          {
            type: "damage",
            formula: "1d(4 + 2 * min(1, floor(@classes.ranger.levels / 6)) + 2 * min(1, floor(@classes.ranger.levels / 14)))",
            damageType: "weapon"
          }
        ]
      },
      {
        on: "preDamageRoll",
        oncePerTurn: true,
        if: { "activity.id": "Sltzj5dNESmsWXZs" },
        do: [{ type: "damage", formula: "0d4", damageType: "force" }]
      }
    ]
  },
  // Swarmkeeper 7, Writhing Tide: The flying and hovering effect placed by the bonus action ends as soon as its bearer becomes Incapacitated.
  "writhing-tide": { endsWhen: { incapacitated: "bearer" } },
  // Phantom 9, Tokens of the Departed: When a creature the phantom sees falls to 0 HP within 30 ft, a reaction window offers the item's trinket
  // activity; taking it spends the Reaction and counts one trinket on the item's uses.
  "tokens-of-the-departed": {
    triggers: [
      {
        on: "seesDrop",
        if: { "source.nearSelf": { distance: 30, units: "ft" } },
        do: [{ type: "use", activity: "f2NnmpNFl40cIXOW", target: "self" }]
      }
    ]
  },
  // Soulknife 3, Psi-Bolstered Knack: After an ability check that misses its known DC, the engine offers the knack's Psionic Energy die; if the total
  // still falls short, the spent pool use is given back.
  "psi-bolstered-knack": { rollBonus: { activity: "XyMqIMhALh8AoDDN", on: ["check"], failRefund: true } },
  // Soulknife 9, Homing Strikes: On a missed attack the engine offers the item's activity: a Psionic Energy die is spent, rolled and added, and given
  // back when the attack still misses.
  "homing-strikes": { rollBonus: { activity: "HPqYEBnKF1Bbld9O", on: ["attack"], failRefund: true } },
  // Sorcerer 5, Magical Guidance: After a failed ability check whose DC the roll carries, the engine offers a d20 reroll paid by one sorcery point;
  // the new roll replaces the old one.
  "magical-guidance": { rollBonus: { activity: "SCGrFfyBmAPunQRP", on: ["check"], reroll: {} } },
  // Fathomless 1, Tentacle of the Deeps: A hit by the tentacle's attack places the item's 10 ft speed penalty, removed at the warlock's next turn
  // start; the tentacle stays out of initiative and a new one dismisses the old.
  "tentacle-of-the-deeps": {
    dataFixes: [{ path: "system.activities.vogig2zFkNBwRk72.effects", from: [], value: [{ _id: "exyeWOvVhTafsDDJ" }] }],
    effectEnds: { exyeWOvVhTafsDDJ: "casterTurnStart" },
    summon: { initiative: "none", replaces: true }
  },
  // Fathomless 10, Grasping Tentacles: While the warlock's only concentration is on Black Tentacles, taking damage asks for no Concentration save.
  "grasping-tentacles": { keepsConcentration: ["evards-black-tentacles", "black-tentacles"] },
  // Genie 1, Genie's Wrath: The first attack hit the warlock lands on its own turn adds damage equal to its proficiency bonus, of a type picked
  // before the roll among the four genie kinds.
  "genies-wrath": {
    triggers: [
      {
        on: "preDamageRoll",
        oncePerTurn: true,
        if: { "activity.isAttack": true, "source.onOwnTurn": true },
        do: [{ type: "damage", formula: "@prof", damageType: ["bludgeoning", "thunder", "fire", "cold"] }]
      }
    ]
  },
  // Genie 14, Limited Wish: Using the feature holds a free cast: the next spell of level 6 or lower the warlock casts that turn spends no slot and no
  // further action.
  "limited-wish": { freeCast: { activity: "dnd5eactivity000", maxLevel: 6 } },
  // Genie 6, Elemental Gift: Each use of the bonus action spends one of the item's proficiency-bonus uses, and the flight effect it places also lets
  // the warlock hover.
  "elemental-gift": {
    dataFixes: [{ path: "system.activities.tny42J8P90AiHMjs.consumption.targets", from: [], value: [{ type: "itemUses", value: "1" }] }],
    effectChanges: { "1n5h7rmZUzjU2X4W": [{ key: "system.attributes.movement.hover", type: "override", value: true }] }
  },
  // Scribes 2, Awakened Spellbook: Before the damage roll of a damaging wizard spell, the engine offers the spell's own type first and every other
  // damage type, and rolls the one picked.
  "awakened-spellbook": {
    spellDamageTypes: {
      class: "wizard",
      types: [
        "acid",
        "bludgeoning",
        "cold",
        "fire",
        "force",
        "lightning",
        "necrotic",
        "piercing",
        "poison",
        "psychic",
        "radiant",
        "slashing",
        "thunder"
      ]
    }
  },
  // Scribes 6, Manifest Mind: The spectral mind stays out of initiative, spell range is also measured from its square, a bonus-action command moves
  // it 30 ft (no space taken, kept within 300 ft), and it goes when the wizard dies.
  "manifest-mind": {
    summon: {
      initiative: "none",
      castFrom: true,
      vanishesWithCaster: true,
      pilot: { cost: "bonus", distance: 30, units: "ft", occupies: false, tether: { distance: 300, units: "ft" } }
    }
  },
  // ---- Class options ----
  // Homunculus Servant: The summoned homunculus joins a running combat right after its artificer, and its token is removed when it drops to 0 HP or
  // the artificer dies.
  "tce-homunculus-servant": { summon: { initiative: "after", vanishesAtZero: true, vanishesWithCaster: true } },
  // Pact of the Talisman: Right after one of its ability checks, offers the warlock the talisman's activity: one use (proficiency bonus per long
  // rest) is spent and its die is rolled and added to the total.
  "pact-of-the-talisman": { rollBonus: { activity: "dnd5eactivity000", on: ["check"] } },
  // Protection of the Talisman: After a save the engine judges failed, Concentration saves included, offers the warlock the talisman's activity: one
  // use is spent and its die added to the total, which may make it a success.
  "protection-of-the-talisman": { rollBonus: { activity: "SHdM3kSPKEH35fBa", on: ["save", "concentration"] } },
  // Rebuke of the Talisman: When the warlock or a non-hostile creature is hit by a seen attacker within 30 ft of the warlock, the reaction is offered
  // and deals the warlock's proficiency bonus as psychic damage to it.
  "rebuke-of-the-talisman": {
    triggers: [
      {
        on: "isHit",
        if: { "target.within": { distance: 30, units: "ft" }, "target.seesSource": true },
        do: [{ type: "use", activity: "ovWSSSwhcriNpTcF", target: "source" }]
      },
      {
        on: "allyIsHit",
        if: { "target.isSelf": false, "source.nearSelf": { distance: 30, units: "ft" }, "self.seesSource": true },
        do: [{ type: "use", activity: "ovWSSSwhcriNpTcF", target: "source" }]
      }
    ],
    dataFixes: [{ path: "system.activities.ovWSSSwhcriNpTcF.damage.parts", from: [{ types: [] }], value: [{ bonus: "@prof", types: ["psychic"] }] }]
  },
  // ---- Spells ----
  // Lightning Lure: On a failed save the target is pulled up to 10 ft toward the caster. The imported item's target (a "0-foot emanation" that never
  // contains anyone) is corrected to one creature.
  "lightning-lure": {
    dataFixes: [
      { path: "system.target.template.type", from: "radius", value: "" },
      { path: "system.target.affects.type", from: "", value: "creature" }
    ],
    triggers: [{ on: "failedSave", do: [{ type: "move", mode: "pull", distance: 10, units: "ft", upTo: true }] }]
  },
  // Tasha's Mind Whip: No reactions until the end of the target's next turn; on that turn, an action or a bonus action, not both.
  "tashas-mind-whip": { noReactions: true, actionOrBonus: true, effectEnds: { cX99599Nv7wRWKFn: "bearerTurnEnd" } },
  // Tasha's Caustic Brew: No damage on the cast; 2d4 acid at the start of each of the target's turns; an action ends it.
  "tashas-caustic-brew": {
    noDamage: ["saveTashCausBrew"],
    actionEnds: { "2LQhIQp9u4KZrcSj": { by: "bearer" } },
    triggers: [
      { on: "startOfTurn", via: "effect", fromEffect: "2LQhIQp9u4KZrcSj", do: [{ type: "damage", to: "bearer", activity: "saveTashCausBrew" }] }
    ]
  },
  // ---- Magic items ----
  // +1 Moon Sickle: A healing roll of a spell its bearer casts gets an extra 1d4 healing part.
  "moon-sickle-1": {
    triggers: [
      {
        on: "preDamageRoll",
        if: { "activity.isSpell": true, "activity.type": "heal" },
        do: [{ type: "damage", formula: "1d4", damageType: "healing" }]
      }
    ]
  },
  // +2 Moon Sickle: A healing roll of a spell its bearer casts gets an extra 1d4 healing part.
  "moon-sickle-2": {
    triggers: [
      {
        on: "preDamageRoll",
        if: { "activity.isSpell": true, "activity.type": "heal" },
        do: [{ type: "damage", formula: "1d4", damageType: "healing" }]
      }
    ]
  },
  // +3 Moon Sickle: A healing roll of a spell its bearer casts gets an extra 1d4 healing part.
  "moon-sickle-3": {
    triggers: [
      {
        on: "preDamageRoll",
        if: { "activity.isSpell": true, "activity.type": "heal" },
        do: [{ type: "damage", formula: "1d4", damageType: "healing" }]
      }
    ]
  },
  // +3 Rhythm-Maker's Drum: Corrects the official +3 drum's carried effect, which grants only +1, so spell DCs and spell attacks rise by 3.
  "rhythm-makers-drum-3": {
    dataFixes: [
      {
        effect: "y7TgdqtXJ5zppR54",
        path: "system.changes",
        from: [
          { key: "system.bonuses.spell.dc", value: 1 },
          { key: "system.bonuses.rsak.attack", value: 1 },
          { key: "system.bonuses.msak.attack", value: 1 }
        ],
        value: [
          { key: "system.bonuses.spell.dc", type: "add", value: 3 },
          { key: "system.bonuses.rsak.attack", type: "add", value: 3 },
          { key: "system.bonuses.msak.attack", type: "add", value: 3 }
        ]
      }
    ]
  },
  // Astromancy Archive: When a seen attacker within 30 ft hits the bearer or a creature on its side, the bearer may spend a charge and its Reaction
  // to cut a d4 from that attack roll.
  "astromancy-archive": {
    triggers: [
      {
        on: "isHit",
        if: { "target.within": { distance: 30, units: "ft" }, "target.seesSource": true },
        do: [{ type: "use", activity: "ZW6CFbMvBNG4s3Cz", target: "source" }, { type: "penalty", formula: "1d4" }]
      },
      {
        on: "allyIsHit",
        if: { "target.isSelf": false, "source.nearSelf": { distance: 30, units: "ft" }, "self.seesSource": true },
        do: [{ type: "use", activity: "ZW6CFbMvBNG4s3Cz", target: "source" }, { type: "penalty", formula: "1d4" }]
      }
    ]
  },
  // Guardian Emblem: When the wearer is hit, the emblem's reaction is offered; taken, a critical hit against the wearer is judged as an ordinary hit
  // and one charge goes.
  "guardian-emblem": { triggers: [{ on: "isHit", do: [{ type: "use", activity: "dnd5eactivity000" }, { type: "uncrit" }] }] },
  // Heart Weaver's Primer: Before a hostile creature saves against an Enchantment spell, the bearer may spend a charge, without its Reaction, to give
  // that save Disadvantage.
  "heart-weavers-primer": {
    triggers: [
      {
        on: "enemySaves",
        free: true,
        if: { "activity.isSpell": true, "activity.school": "enc" },
        do: [{ type: "use", activity: "dnd5eactivity000", free: true }, { type: "disadvantage" }]
      }
    ]
  },
  // Nature's Mantle: The cloak bonus-action activity takes the Hide action, and outside dim light or darkness the engine warns before it is used.
  "natures-mantle": { basicActions: { dnd5eactivity000: "hide" }, usageLimits: { dnd5eactivity000: { light: ["dim", "dark"] } } },
  // Planecaller's Codex: The Planecalled effect the charge activity places now gives its bearer Advantage on attack rolls.
  "planecallers-codex": {
    effectChanges: {
      uO4mXpzWnTwghox8: [
        { key: "system.abilities.str.attack.roll.mode", type: "add", value: "1" },
        { key: "system.abilities.dex.attack.roll.mode", type: "add", value: "1" },
        { key: "system.abilities.con.attack.roll.mode", type: "add", value: "1" },
        { key: "system.abilities.int.attack.roll.mode", type: "add", value: "1" },
        { key: "system.abilities.wis.attack.roll.mode", type: "add", value: "1" },
        { key: "system.abilities.cha.attack.roll.mode", type: "add", value: "1" }
      ]
    }
  },
  // Protective Verses: Right after its bearer casts an Abjuration spell, the engine offers the book's temporary hit point activity on a seen creature
  // in its range, paid with one charge.
  "protective-verses": { afterCast: { activity: "dnd5eactivity000", school: "abj", target: "creature" } },
  // Shadowfell Shard: The curse activity places only the one ability curse chosen, that curse gives Disadvantage on the ability's checks and saves,
  // and it lasts until the bearer's next turn ends.
  "shadowfell-shard": {
    choice: { effects: "one" },
    effectChanges: {
      nhjneZTfpgRwmace: [
        { key: "system.abilities.str.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.str.save.roll.mode", type: "add", value: "-1" }
      ],
      iAc2Fe16jXphdJwI: [
        { key: "system.abilities.dex.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.dex.save.roll.mode", type: "add", value: "-1" }
      ],
      "6DW6R5Rnhy798YDp": [
        { key: "system.abilities.con.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.con.save.roll.mode", type: "add", value: "-1" }
      ],
      xtSGArF3DQkwe4Ep: [
        { key: "system.abilities.int.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.int.save.roll.mode", type: "add", value: "-1" }
      ],
      f18efpVeupGEwedx: [
        { key: "system.abilities.wis.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.wis.save.roll.mode", type: "add", value: "-1" }
      ],
      dyn6QTgQxmn1U5lf: [
        { key: "system.abilities.cha.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.cha.save.roll.mode", type: "add", value: "-1" }
      ]
    },
    effectEnds: {
      nhjneZTfpgRwmace: "casterTurnEnd",
      iAc2Fe16jXphdJwI: "casterTurnEnd",
      "6DW6R5Rnhy798YDp": "casterTurnEnd",
      xtSGArF3DQkwe4Ep: "casterTurnEnd",
      f18efpVeupGEwedx: "casterTurnEnd",
      dyn6QTgQxmn1U5lf: "casterTurnEnd"
    }
  },
  // ---- Creature features ----
  // Beast of the Land, Charge: A Maul hit offers the feature: its d6 of slashing joins the hit's damage, then its Strength save is played and a
  // failure leaves the target Prone.
  "tce-beast-of-the-land-charge": {
    hitRider: { damage: "dnd5eactivity000", save: "dnd5eactivity000", item: "maul" },
    noDamage: ["dnd5eactivity000"],
    triggers: [{ on: "failedSave", do: [{ type: "status", status: "prone" }] }]
  },
  // Dancing Item, Irrepressible Dance: Each creature that begins its turn within the item's 10 ft reach gets the item's speed card, and the item
  // picks the faster or the slower of its two effects; off while the item is Incapacitated.
  "tce-dancing-item-irrepressible-dance": { choice: { effects: "one" }, emanation: { on: "turnStart", activity: "dnd5eactivity000" } },
  // Steel Defender, Deflect Attack: When a hostile creature next to the defender is about to attack someone else, the defender is offered its
  // Reaction, and taking it puts Disadvantage on that roll.
  "tce-steel-defender-deflect-attack": {
    triggers: [
      {
        on: "enemyAttacks",
        if: { "source.nearSelf": { distance: 5, units: "ft" }, "target.isSelf": false, "self.seesSource": true },
        do: [{ type: "use", activity: "dnd5eactivity000" }, { type: "disadvantage" }]
      }
    ]
  },
  // Wildfire Spirit, Fiery Teleportation: Using the action teleports the spirit up to the activity's 15 ft range, with the fire burst laid on the
  // square it vacates (spirit excluded); a passed save takes no damage.
  "tce-wildfire-spirit-fiery-teleportation": { saveDamage: { dnd5eactivity000: "none" }, teleport: { activity: "dnd5eactivity000", area: "left" } }
});
