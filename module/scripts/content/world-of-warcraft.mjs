/**
 * Dungeons & Dragons: World of Warcraft, official premium module `dnd-world-warcraft`: declarations for its feats, its class and
 * subclass features, its species traits, its spells, its magic items and the features of its creatures, keyed on the module's
 * identifiers. Activity and effect ids are read from the module's packs; the features whose items carry no identifier of their
 * own or share one are bound in content/sources.mjs (prefix `wow-`). Values and identifiers only: nothing of the book's text.
 */

export const WORLD_OF_WARCRAFT = Object.freeze({
  // ---- Feats ----
  // Fingers of Frost: Cold damage from the bearer's spells is applied by the engine with the target's cold resistance set aside.
  "fingers-of-frost": { ignoresResistance: { types: ["cold"], if: { "activity.isSpell": true } } },
  // Hot Streak: Fire damage from any spell the bearer casts is applied in full to a creature that resists fire.
  "hot-streak": { ignoresResistance: { types: ["fire"], if: { "activity.isSpell": true } } },
  // ---- Class and subclass features ----
  // Path of the Elements 10, Primordial Bond: The item's three elemental resistances are placed on the barbarian when Rage starts and removed when it
  // ends.
  "primordial-bond": { duringRage: { post: ["8BrCWtH3kYbkESmD"], copiesEnd: true } },
  // Discipline Domain 3, Atonement: Right after the cleric casts a healing spell of level 1 or higher, the engine offers the feature's blessing
  // activity on one of that spell's targets.
  "atonement": { afterCast: { activity: "xM7giGeGAAUktZYS", target: "spellTarget", does: "heal", minLevel: 1 } },
  // Shadow Domain 3, Devouring Plague: The cleric heals by the full Necrotic damage the feature's 1d10 actually deals to its target, resistances
  // counted.
  "devouring-plague": { lifesteal: { damageType: "necrotic" } },
  // Shadow Domain 3, Shadowform: The shadowy form the feature switches on for itself is switched off as soon as its cleric becomes Incapacitated.
  "shadowform": { endsWhen: { incapacitated: "bearer" } },
  // Warrior of Mystic Brews 17, Intoxicated Frenzy: A failed Dexterity save after one of the granted strikes leaves the creature prone.
  "intoxicated-frenzy": { triggers: [{ on: "failedSave", do: [{ type: "status", status: "prone" }] }] },
  // Warrior of Mystic Brews 3, Drunken Technique: The extra 10 feet of Speed the technique places on the monk is removed when the turn it was placed
  // in ends.
  "wow-drunken-technique": { effectEnds: { pUNElObXZsCxFNdS: "currentTurnEnd" } },
  // Oath of the Ebon Blade 7, Aura of Deathly Endurance: The paladin and allies inside the paladin's aura radius gain cold, necrotic and psychic
  // Resistance, kept up as they move in and out.
  "aura-of-deathly-endurance": {
    aura: {
      includeSelf: true,
      affects: "ally",
      radiusFormula: "@scale.paladin.aura",
      radius: 10,
      units: "ft",
      changes: [
        { key: "system.traits.dr.value", value: "cold", type: "add" },
        { key: "system.traits.dr.value", value: "necrotic", type: "add" },
        { key: "system.traits.dr.value", value: "psychic", type: "add" }
      ]
    }
  },
  // Oath of the Holy 7, Lightbringer's Aura: After the paladin casts any spell that restores hit points, the feature's own d6 heal is offered on one
  // of that spell's targets.
  "lightbringers-aura": { afterCast: { activity: "E4ZbFUrCN4oEHVvR", does: "heal", target: "spellTarget" } },
  // Demon Hunter 15, Soul Shatter: At the bearer's first Initiative of a combat, Soul Fragments with no use left gets one use back; with one or more
  // left, nothing.
  "soul-shatter": { regainOnInitiative: { item: "soul-fragments", upTo: 1 } },
  // Demon Hunter 3, Soul Fragments: A hostile creature the bearer sees drop to 0 HP within 30 ft offers the item's regain activity as a Reaction; the
  // extra +1 fragment the data gave back at every Initiative is removed.
  "soul-fragments": {
    dataFixes: [
      {
        path: "system.uses.recovery",
        from: [{ period: "lr", type: "recoverAll" }, { period: "initiative", type: "formula", formula: "1" }],
        value: [{ period: "lr", type: "recoverAll" }]
      }
    ],
    triggers: [
      {
        on: "seesDrop",
        if: { "target.allied": false, "source.nearSelf": { distance: 30, units: "ft" } },
        do: [{ type: "use", activity: "DQB8FITq9o0UjzBh", target: "self" }]
      }
    ]
  },
  // ---- Class options ----
  // Expendable Minions: When a creature the warlock summoned drops to 0 HP, a free prompt offers the item's heal, aimed at the warlock
  "expendable-minions": {
    triggers: [
      {
        on: "seesDrop",
        free: true,
        if: { "source.summonedByTarget": true },
        do: [{ type: "use", target: "self", activity: "3JAVMSE6NX9YDzuO", free: true }]
      }
    ]
  },
  // Pact of the Legion: The pact's Fel Imp is a familiar to the engine: it joins the running combat on its own Initiative, gets no attacking basic
  // actions, sees, and can go to and come back from its pocket.
  "pact-of-the-legion": { summon: { initiative: "own", familiar: true } },
  // Warding Maneuver: Reaction window when the bearer, or a seen creature beside it, is hit: one Superiority Die spent, a d8 raised on the AC against
  // that blow, and half damage if it still lands.
  "wow-warding-maneuver": {
    triggers: [
      { on: "isHit", do: [{ type: "use", activity: "aYHl0JEVE8QADein", target: "self" }, { type: "penalty", formula: "1d8" }, { type: "halve" }] },
      {
        on: "allyIsHit",
        if: {
          "target.nearSelf": { distance: 5, units: "ft" },
          "target.isSelf": false,
          "self.seesTarget": true,
          any: [{ "self.hasShield": true }, { "self.wieldsWeapon": true }]
        },
        do: [{ type: "use", activity: "aYHl0JEVE8QADein", target: "target" }, { type: "penalty", formula: "1d8" }, { type: "halve" }]
      }
    ]
  },
  // ---- Species traits ----
  // Forsaken, Touch of the Grave: After the bearer deals damage with an engine-resolved activity, the item's Necrotic activity is offered on that
  // creature at no action cost, and the bearer regains the Necrotic hit points it deals.
  "touch-of-the-grave": {
    triggers: [
      {
        on: "dealsDamage",
        free: true,
        if: { not: { "activity.id": "H8XsRGtdupPpVDjS" } },
        do: [{ type: "use", activity: "H8XsRGtdupPpVDjS", target: "source", free: true }]
      }
    ],
    lifesteal: { damageType: "necrotic" }
  },
  // Goblin, Fury of the Small: On an attack or spell attack that hits a creature bigger than the goblin, the engine offers the Proficiency Bonus as
  // extra damage of the hit's own type, once per turn, spending the activity's use.
  "fury-of-the-small": {
    triggers: [
      {
        on: "preDamageRoll",
        oncePerTurn: true,
        ask: { uses: "6YtFBetbUYWlL1Ud" },
        if: { all: [{ any: [{ "activity.isAttack": true }, { "activity.isSpell": true }] }, { not: { "target.sizeAtMost": "source" } }] },
        do: [{ type: "damage", formula: "@prof", damageType: "weapon" }]
      }
    ]
  },
  // Mechagnome, Built for Success: After a failed attack or save, any ability check, or initiative, the bearer is offered a d4 added to the total;
  // the trait's utility activity pays one use.
  "built-for-success": { rollBonus: { activity: "zaqNXlt4BWVqagDV", on: ["attack", "save", "check", "initiative"], formula: "1d4" } },
  // Tauren, Highmountain Tauren: The trample action's save now deals proficiency plus Strength bludgeoning on a failure and nothing on a success,
  // knocks Prone, and frees the turn from Opportunity Attacks.
  "highmountain-tauren-lineage": {
    noOpportunity: "afterUse",
    saveDamage: { P4phBA7a93gt7XKG: "none" },
    triggers: [{ on: "failedSave", if: { "activity.id": "P4phBA7a93gt7XKG" }, do: [{ type: "status", status: "prone" }] }],
    dataFixes: [
      {
        path: "system.activities.P4phBA7a93gt7XKG.damage.parts",
        from: [{ custom: { enabled: true, formula: "@prof + @abilities.str.mod" }, types: ["bludgeoning"] }],
        value: [{ bonus: "@prof+@abilities.str.mod", types: ["bludgeoning"] }]
      }
    ]
  },
  // Troll, Bloodied Frenzy: The troll's attack rolls get Advantage only while it carries the Bloodied status; the always-on effect of the item is
  // switched off.
  "bloodied-frenzy": {
    triggers: [{ on: "preAttackRoll", if: { "source.hasStatus": "bloodied" }, do: [{ type: "advantage" }] }],
    dataFixes: [{ effect: "QtlWSr21GxUoat4k", path: "disabled", from: false, value: true }]
  },
  // ---- Spells ----
  // Blistering Scales: The bearer of the scales effect, hit by a melee attack, sends the item's 1d8 fire damage activity back at the attacker.
  "blistering-scales": {
    triggers: [
      {
        on: "isHit",
        via: "effect",
        fromEffect: "wlql2Mgtg11yXIUe",
        if: { "activity.isMelee": true },
        do: [{ type: "damage", to: "source", activity: "EY7MEHArgBcyHrrL" }]
      }
    ]
  },
  // Consecration: The cast places a 15 ft zone on the caster, and each enemy that begins its turn inside is hit by the item's radiant damage
  // activity.
  "consecration": {
    selfZone: { Ej7hAqis4LkQMmUk: { type: "radius", size: 15, units: "ft" } },
    zoneAffects: "enemy",
    triggers: [{ on: "turnStart", do: [{ type: "replay", activity: "9lOyuFmsKH1AUpgl" }] }]
  },
  // Curse of Agony: The cursed creature rolls the Constitution save again when each of its turns ends, and the Cursed effect is removed when it
  // succeeds.
  "curse-of-agony": { triggers: [{ on: "endOfTurn", via: "effect", fromEffect: "pmIT8UTOgSb3kLf7", do: [{ type: "resave" }] }] },
  // Demon Spikes: While the spell's armor effect is on the caster, an adjacent attacker landing a melee hit on it takes a flat 10 piercing back.
  "demon-spikes": {
    triggers: [
      {
        on: "isHit",
        via: "effect",
        fromEffect: "A90ayf5vMs0Dbg78",
        if: { "activity.isMelee": true, "target.within": { distance: 5, units: "ft" } },
        do: [{ type: "damage", to: "source", formula: "10", damageType: "piercing" }]
      }
    ]
  },
  // Divine Shield: While the shield's effect is on the caster, a magical effect placed on it afterwards arrives without its Speed reductions.
  "divine-shield": { keepsSpeed: true },
  // Emerald Blossom: Conjure Bulb lays a lasting 10-foot area at a chosen point; each time the caster's turn ends, Healing Pulse heals the caster's
  // allies standing in it.
  "emerald-blossom": {
    selfZone: { "4dEvWEKyxOB2L6ED": { type: "radius", size: 10, units: "ft" } },
    zoneAffects: "ally",
    casterPulse: { at: "turnEnd", by: [{ from: 1, to: 600, activity: "XwmhknjrVSQqqHFs" }] }
  },
  // Entropic Embrace: Casting leaves a trace of the spell on the caster; while it lasts, damage the caster deals offers Touch Damage on the creature
  // hurt, paid by the item's per-turn use.
  "entropic-embrace": {
    trace: { activity: "WQ9inkHmgdVqJ2rW" },
    triggers: [
      {
        on: "dealsDamage",
        free: true,
        if: { "self.hasEffect": "entropic-embrace", not: { "activity.id": ["I3SOH0EKoV8W5AHr", "BzToNaX8EKUQw3av"] } },
        do: [{ type: "use", activity: "I3SOH0EKoV8W5AHr", target: "source", free: true }]
      }
    ]
  },
  // Flurry: One cast fires as many ice shards as the slot level (three at 3rd), each its own spell attack chained by the engine; the item's
  // Restrained lands only on a shard that scores a critical hit.
  "flurry": { projectiles: { count: "@item.level", attack: true }, effectsIf: { "hit.critical": true } },
  // Freezing Trap: Using Detonate ends the caster's concentration on the trap, and the Restrained it places drops as soon as its bearer loses hit
  // points from any source.
  "freezing-trap": {
    endsOnUse: ["qjNZXNuEYVm0x6nP"],
    triggers: [{ on: "isDamaged", via: "effect", fromEffect: "9CWmqCXmVgGyxwcm", do: [{ type: "remove" }] }]
  },
  // Guided Prayer: The cast leaves a mark on the caster that gives Advantage to its first attack roll and is spent by it; unused, the mark goes when
  // the caster's following turn ends.
  "guided-prayer": {
    trace: true,
    triggers: [
      {
        on: "preAttackRoll",
        via: "effect",
        if: { "source.hasEffect": "guided-prayer" },
        do: [{ type: "advantage" }, { type: "consume", side: "source" }]
      },
      { on: "endOfTurn", via: "effect", do: [{ type: "remove" }] }
    ]
  },
  // Mass Polymorph: Targets whose creature type is outside Beast, Giant, Humanoid and Monstrosity pass the Wisdom save at once, with no roll.
  "wow-mass-polymorph": {
    saveAutoSuccess: { types: ["aberration", "celestial", "construct", "dragon", "elemental", "fey", "fiend", "ooze", "plant", "undead"] }
  },
  // Metamorphosis: While the Havoc effect is on the caster, each hit with a melee weapon attack adds 1d6 fire to the damage roll by itself.
  "metamorphosis": {
    triggers: [
      {
        on: "preDamageRoll",
        via: "effect",
        fromEffect: "brX1xoLYHNZ10oXV",
        if: { "activity.isAttack": true, "activity.weaponKind": ["simpleM", "martialM"] },
        do: [{ type: "damage", formula: "1d6", damageType: "fire" }]
      }
    ]
  },
  // Regrowth: At the start of each caster turn while concentration on the spell holds, the engine opens targeting for the item's own ongoing 1d8 heal
  // activity.
  "regrowth": { atTurnStart: { activity: "bVxDp4OaKrp2pj4z" } },
  // Remorseless Winter: The 10-foot speed effect is applied to every creature caught, on a success as well as on a failure; the item's own expiry
  // ends it after the bearer's next turn.
  "remorseless-winter": {
    dataFixes: [
      {
        path: "system.activities.5sfrMohdMMW3ExmV.effects",
        from: [{ _id: "sIPukNxn5pV3VEFE", onSave: false }],
        value: [{ _id: "sIPukNxn5pV3VEFE", onSave: true }]
      }
    ]
  },
  // Sigil of Chains: Each creature that fails the Dexterity save is dragged 10 ft in a line toward the centre of the sigil's area.
  "sigil-of-chains": { triggers: [{ on: "failedSave", do: [{ type: "move", mode: "pull", distance: 10, units: "ft", toward: "area" }] }] },
  // Sigil of Flame: When the marked creature starts its next turn it makes the Constitution save again and, if it fails, takes the Heat Burst fire
  // damage at the cast level.
  "sigil-of-flame": {
    triggers: [
      {
        on: "startOfTurn",
        via: "effect",
        fromEffect: "iWJiRAhKJhfLVKwX",
        do: [{ type: "resave", keep: true }, { type: "damage", to: "bearer", activity: "LRqDj37P38hcltvF" }]
      }
    ]
  },
  // Soul Reap: The spell's ranged attack is judged as if the target had no Half or Three-Quarters Cover; Total Cover still blocks it.
  "soul-reap": { attackIgnoresCover: true },
  // Starfall: The field lasts a round: whoever walks in or finishes a turn inside is struck once per turn for radiant damage matching the caster's
  // Druid level.
  "starfall": {
    triggers: [
      { on: ["enter", "turnEnd"], do: [{ type: "replay", activity: "0eslIFVTQGNcpHrT" }] },
      {
        on: "preDamageRoll",
        if: { "activity.id": "0eslIFVTQGNcpHrT" },
        do: [{ type: "damage", formula: "@classes.druid.levels", damageType: "radiant" }]
      }
    ],
    zoneLasts: { seconds: 6 },
    dataFixes: [
      {
        path: "system.activities.0eslIFVTQGNcpHrT.damage.parts",
        from: [{ custom: { enabled: true, formula: "@classes.druid.levels" }, types: ["radiant"] }],
        value: [{ bonus: "0", types: ["radiant"] }]
      }
    ]
  },
  // Tree of Life: While the caster carries an effect of this spell, its attack rolls with Druid spells are made with Advantage.
  "tree-of-life": {
    triggers: [{ on: "preAttackRoll", if: { "source.hasEffect": "tree-of-life", "activity.classSpell": "druid" }, do: [{ type: "advantage" }] }]
  },
  // Upheaval: Supplies a 20-foot ground circle when the item has no area of its own, and leaves that ground as difficult terrain until the caster's
  // following turn is over.
  "upheaval": { selfZone: { "5AGOMBNKfYf0moKp": { type: "circle", size: 20, units: "ft" } }, difficultTerrain: { lingers: "casterNextTurnEnd" } },
  // ---- Magic items ----
  // Cinnamon Dragon: A creature failing the save against the fiery exhalation becomes Poisoned, and the condition drops when its following turn ends.
  "cinnamon-dragon": {
    triggers: [{ on: "failedSave", do: [{ type: "status", status: "poisoned" }] }],
    effectEnds: { "status:poisoned": "bearerTurnEnd" }
  },
  // Crown of the Ogre King: A failed Strength save shoves the creature 20 feet away and knocks it prone.
  "crown-of-the-ogre-king": {
    triggers: [{ on: "failedSave", do: [{ type: "move", mode: "push", distance: 20, units: "ft" }, { type: "status", status: "prone" }] }]
  },
  // Doomhammer: The doubled-speed effect is put on the bearer when a Rage starts and removed when it ends; copies placed outside Rage are cleared.
  "doomhammer": { duringRage: { post: ["ebxMhGm0o3Iai3kk"], disable: ["ebxMhGm0o3Iai3kk"], copiesEnd: true } },
  // Drunkard's Luck: Using the plain Drink activity gives the drinker Heroic Inspiration when it has none.
  "drunkards-luck": { givesInspiration: { activity: "R2iRjI8MfcNTCMeO", self: true } },
  // Flask of the Titans: The drink's raised maximum lands before its fixed healing, so a drinker already at full health still gains the 30 points.
  "flask-of-the-titans": { effectsFirst: true },
  // Frostmourne: A creature the blade drops to 0 hit points is dead at once; a paladin wielder's allies within the paladin aura radius carry the cold
  // immunity copy.
  "frostmourne": {
    killsAtZero: true,
    aura: { affects: "ally", includeSelf: false, effect: "crqMpilHQ6BfNjqx", radiusFormula: "@scale.paladin.aura", units: "ft" }
  },
  // Judgment Armor: While the armor is worn, attacks against its wearer by aberrations, celestials, elementals, fey, fiends and undead have
  // Disadvantage.
  "judgment-armor": {
    triggers: [
      {
        on: "preAttackRoll",
        defends: true,
        if: { "source.creatureType": ["aberration", "celestial", "elemental", "fey", "fiend", "undead"] },
        do: [{ type: "disadvantage" }]
      }
    ]
  },
  // Rod of the Sleepwalker: The rod's domination casting has no hold on a creature immune to Exhaustion or one that trances instead of sleeping
  // (elves).
  "rod-of-the-sleepwalker": {
    spellTargets: { ZcPOgZzdlv1FXyvX: { unaffectedIf: { any: [{ "target.immuneTo": "exhaustion" }, { "target.hasFeature": "trance" }] } } }
  },
  // ---- Creature features ----
  // Caustic Bile: A creature that fails the save carries an engine mark; when its following turn ends the item's own 1d8 acid activity hits it and
  // the mark goes.
  "wow-akumai-caustic-bile": {
    triggers: [
      { on: "failedSave", do: [{ type: "mark", mark: "wow-akumai-caustic-bile", label: "Lecture.Mecanique.turnDamage", seconds: 12 }] },
      {
        on: "endOfTurn",
        via: "effect",
        fromMark: "wow-akumai-caustic-bile",
        do: [{ type: "damage", to: "bearer", activity: "IJqgEgJahs3ha0OP" }, { type: "remove" }]
      }
    ]
  },
  // Multiattack: Declares the Multiattack plan as three Bite strikes, the head count the stat block gives, instead of the open-ended count the engine
  // reads.
  "wow-akumai-multiattack": { multiattackPlan: { options: [[{ n: 3, refs: ["name:bite", "identifier:bite"] }]] } },
  // Song of Ny’alotha: The sleep the song places ends when its bearer takes damage, and a creature beside the sleeper can spend its action to wake
  // it.
  "wow-akumai-song-of-nyalotha": {
    actionEnds: { "status:unconscious": { by: "other", verb: "wake" } },
    triggers: [{ on: "isDamaged", via: "effect", do: [{ type: "remove" }] }]
  },
  // Alleria Windrunner, Void Stealth: The native teleport is refused when the start or the chosen square is brighter than dim light.
  "wow-alleria-windrunner-void-stealth": { teleport: { activity: "auHpV3odJmCfUhjB", maxLight: "dim" } },
  // Alleria Windrunner, Spatial Rift: Taking the reaction when struck cuts that attack's damage in half, on top of the hit window and short teleport
  // the engine already reads.
  "wow-alleria-windrunner-spatial-rift": { triggers: [{ on: "isHit", do: [{ type: "use", activity: "dfJudeVGQGnOyivh" }, { type: "halve" }] }] },
  // Alzzin the Wildshaper, Multiattack: Declares the Multiattack plan: two Fel Claw strikes, where one slot may go to Enervation and the other to
  // Wither, both inside one action.
  "wow-alzzin-the-wildshaper-multiattack": {
    multiattackPlan: {
      options: [[{ n: 2, refs: ["name:fel claw", "identifier:fel-claw"] }]],
      replace: [{ n: 1, refs: ["name:enervation", "identifier:enervation"] }, { n: 1, refs: ["name:wither", "identifier:wither"] }]
    }
  },
  // Ancient of War, Nature’s Fury: Blindness and deafness from the storm end when the ancient's next turn starts.
  "wow-ancient-of-war-natures-fury": { effectEnds: { aXBUs1m8sNdpZUhP: "casterTurnStart" } },
  // Anti-Spell Tome, Anti-Spell Field: Hostile creatures within the tome's 10-foot template carry a copy of the field, and while they do the engine
  // flags their spells and action-activated magic items as a forceable legality issue.
  "wow-anti-spell-tome-anti-spell-field": {
    aura: { affects: "enemy", changes: [{ key: "flags.das-rulepack.antiSpellField", value: "1", type: "override" }] },
    noSpells: true
  },
  // Submerge: While Anub'arak carries the Total Cover effect of his reaction, the engine plays the item's 30-point heal on him whenever his turn
  // begins.
  "wow-anubarak-submerge": {
    triggers: [
      { on: "isDamaged", do: [{ type: "use", activity: "wtlL54hPDGsFzI2S" }] },
      { on: "startOfTurn", via: "effect", do: [{ type: "damage", to: "bearer", activity: "jPGrNy2Z2aiV2prc" }] }
    ]
  },
  // Arcanist Doan, Arcane Bubble: At 0 Hit Points the engine holds the mage up and asks; yes plays the trait's activity on him (use spent, Legendary
  // Resistance refilled, both effects placed) and sets him to his Hit Point maximum.
  "wow-arcanist-doan-arcane-bubble": { atZero: { activity: "r6KfwuuzKhKVxKC5" }, revivesFull: true },
  // Baron Ashbury, Dark Archangel Form: At 0 Hit Points the engine holds the baron up and asks; yes spends the trait's use and sets him back to his
  // Hit Point maximum instead of dying.
  "wow-baron-ashbury-dark-archangel-form": { atZero: { activity: "t3j5f74M3jRJvPvc" }, revivesFull: true },
  // Baron Silverlaine, Odo’s Blinding Shadows: A failed Constitution save leaves the target Blinded, removed when the baron's following turn ends.
  "wow-baron-silverlaine-odos-blinding-shadows": {
    effectEnds: { "status:blinded": "casterTurnEnd" },
    triggers: [{ on: "failedSave", do: [{ type: "status", status: "blinded" }] }]
  },
  // Baron Silverlaine, Rethilgore’s Soul Drain: A creature that fails the Charisma save is Restrained, and the engine lifts it once the baron's
  // following turn is over.
  "wow-baron-silverlaine-rethilgores-soul-drain": {
    effectEnds: { "status:restrained": "casterTurnEnd" },
    triggers: [{ on: "failedSave", do: [{ type: "status", status: "restrained" }] }]
  },
  // Bear Form, Growl: When a hostile creature it sees attacks someone else standing beside the bear, the bear is offered its Reaction before the
  // roll, and taking it gives that roll Disadvantage.
  "wow-bear-form-growl": {
    triggers: [
      {
        on: "enemyAttacks",
        if: { "target.nearSelf": { distance: 5, units: "ft" }, "target.isSelf": false, "self.seesSource": true },
        do: [{ type: "use", activity: "VsP8d9X0pQ5njoUX" }, { type: "disadvantage" }]
      }
    ]
  },
  // Black Dragonflight Dragon, Pyroclastic Eruption: The cylinder left on the ground by the eruption becomes difficult terrain for as long as the
  // area stays (one minute from the activity's data).
  "wow-black-dragonflight-dragon-pyroclastic-eruption": { difficultTerrain: {} },
  // Bloodmage Thalnos, Spirit Gale: A failed save leaves the target restrained.
  "wow-bloodmage-thalnos-spirit-gale": { triggers: [{ on: "failedSave", do: [{ type: "status", status: "restrained" }] }] },
  // Blue Dragonflight Dragon, Spellfreeze Breath: A creature carrying the breath's Spellfrozen effect is warned off casting spells and off magic item
  // actions while the effect lasts.
  "wow-blue-dragonflight-dragon-spellfreeze-breath": { noSpells: true },
  // Blue Dragonflight Drake, Spellfreeze Breath: A creature carrying the drake breath's Spellfrozen effect is warned off casting spells and off magic
  // item actions while the effect lasts.
  "wow-blue-dragonflight-drake-spellfreeze-breath": { noSpells: true },
  // Blue Dragonflight Whelp, Spellfreeze Breath: A creature carrying the whelp breath's Spellfrozen effect is warned off casting spells and off magic
  // item actions while the effect lasts.
  "wow-blue-dragonflight-whelp-spellfreeze-breath": { noSpells: true },
  // Cat Form, Pounce: On a hit with this attack the engine's on-hit window offers Pounce; taken, a Large or smaller target is knocked Prone.
  "wow-cat-form-pounce": { hitRider: { status: "prone", sizeAtMost: "lg", item: "wow-cat-form-pounce" } },
  // Commander Springvale, Aura of Desecration: Every non-Undead creature within 20 feet carries the aura (off while he is Incapacitated) and takes
  // the item's necrotic damage when its own turn ends there.
  "wow-commander-springvale-aura-of-desecration": {
    aura: {
      radius: 20,
      units: "ft",
      affects: "any",
      types: [
        "aberration",
        "beast",
        "celestial",
        "construct",
        "dragon",
        "elemental",
        "fey",
        "fiend",
        "giant",
        "humanoid",
        "monstrosity",
        "ooze",
        "plant"
      ],
      changes: [{ key: "flags.das-rulepack.auraOfDesecration", value: "1", type: "override" }]
    },
    triggers: [{ on: "endOfTurn", via: "effect", do: [{ type: "damage", to: "bearer", activity: "2BEeN2QsgwF176Uj" }] }]
  },
  // Crimson Proto-Whelp, Sting: The poison effect of a failed save also knocks the target out; damage to it, or a neighbour spending its action, ends
  // the effect.
  "wow-crimson-proto-whelp-sting": {
    actionEnds: { q8stMoNP0ENULsOn: { by: "other", verb: "wake" } },
    effectStatuses: { q8stMoNP0ENULsOn: ["unconscious"] },
    triggers: [{ on: "isDamaged", via: "effect", fromEffect: "q8stMoNP0ENULsOn", do: [{ type: "remove" }] }]
  },
  // Edwin VanCleef, Scimitar: A hit chains the wound save; a foe already wounded gets no second wound; each turn start the wound drains 2d6 via the
  // item's own activity.
  "wow-edwin-vancleef-scimitar": { effectsIf: { not: { "target.hasEffect": "wow-edwin-vancleef-scimitar" } }, onHit: { save: "uIRE4hOy3ZItytPu" } },
  // Felhound, Drink Magic: A creature failing the save carries an engine mark of this feature; while marked, its spells and magic item actions are
  // flagged, and the mark drops as the felhound starts its next turn.
  "wow-felhound-drink-magic": {
    effectEnds: { "mark:wow-felhound-drink-magic": "casterTurnStart" },
    noSpells: true,
    triggers: [{ on: "failedSave", do: [{ type: "mark", mark: "wow-felhound-drink-magic", label: "Marque.MagieDrainee", seconds: 6 }] }]
  },
  // Felhound, Smell Magic: The felhound knows where any creature carrying magic (a magical effect, or a magic item on it) stands within 120 ft,
  // without seeing it.
  "wow-felhound-smell-magic": { sense: { kind: "locate", range: 120, units: "ft", detects: { "target.carriesMagic": true } } },
  // Whirlwind Maul: Those who fail are shoved 10 feet away and fall prone.
  "wow-foreman-rhahkzor-whirlwind-maul": {
    triggers: [{ on: "failedSave", do: [{ type: "move", mode: "push", distance: 10, units: "ft" }, { type: "status", status: "prone" }] }]
  },
  // Gelihast, Multiattack: Declares the Multiattack plan: four blade strikes, or two strikes plus one net, so the net fits the same action in place
  // of two strikes.
  "wow-gelihast-multiattack": {
    multiattackPlan: {
      options: [
        [{ n: 4, refs: ["name:scimitar", "identifier:scimitar"] }],
        [{ n: 2, refs: ["name:scimitar", "identifier:scimitar"] }, { n: 1, refs: ["name:sticky net", "identifier:sticky-net"] }]
      ]
    }
  },
  // Gelihast, Sticky Net: A Huge or bigger creature succeeds on the net's Dexterity save without rolling, so only Large or smaller targets get held.
  "wow-gelihast-sticky-net": { saveAutoSuccess: { sizeAtLeast: "huge" } },
  // Gelihast, Intercept: The move made with this legendary action draws no opportunity attacks.
  "wow-gelihast-intercept": { noOpportunity: "afterUse" },
  // Gilnid, Repair Prototype: The repair heals only a Construct: any other creature targeted is left unaffected and regains nothing.
  "wow-gilnid-repair-prototype": { targets: { types: ["construct"] } },
  // Green Dragonflight Dragon, Dream Banishment: A creature that fails the save vanishes from the battlefield (token and combatant hidden) and comes
  // back on its square when the effect ends at the dragon's next turn.
  "wow-green-dragonflight-dragon-dream-banishment": { banishes: ["8J39GOTQNSoSSCYC"] },
  // Hadronox, Leech Poison: A creature left Poisoned by this action takes the item's own 4d6 poison activity at the start of each of its turns while
  // it stays Poisoned.
  "wow-hadronox-leech-poison": {
    triggers: [
      { on: "endOfTurn", via: "effect", do: [{ type: "resave" }] },
      { on: "failedSave", do: [{ type: "status", status: "poisoned" }] },
      { on: "startOfTurn", via: "effect", do: [{ type: "damage", to: "bearer", activity: "8kKpAlNdLARdSlVo" }] }
    ]
  },
  // Houndmaster Loksey, Aura of Loyalty: Copies the item's save-advantage effect onto Beasts within 30 feet while the bearer is not incapacitated; a
  // Beast carrying it gains the temp HP roll at turn start and adds 1d10 to attack damage.
  "wow-houndmaster-loksey-aura-of-loyalty": {
    aura: { affects: "any", types: ["beast"], effect: "DXbQojl2JL3t8SvI" },
    triggers: [
      { on: "startOfTurn", via: "effect", do: [{ type: "damage", to: "bearer", activity: "O7RLCbY3bDeTJhp7" }] },
      { on: "preDamageRoll", via: "effect", if: { "activity.isAttack": true }, do: [{ type: "damage", formula: "1d10", damageType: "weapon" }] }
    ]
  },
  // Illidan Stormrage, Multiattack: Declares the Multiattack plan: one Flame Crash and two Warglaive strikes, where Shadow Blast may take the Flame
  // Crash slot only.
  "wow-illidan-stormrage-multiattack": {
    multiattackPlan: {
      options: [[{ n: 1, refs: ["name:flame crash", "identifier:flame-crash"] }, { n: 2, refs: ["name:warglaive", "identifier:warglaive"] }]],
      replace: [{ n: 1, refs: ["name:shadow blast", "identifier:shadow-blast"], of: ["name:flame crash", "identifier:flame-crash"] }]
    }
  },
  // Illidan Stormrage, Agile Movement: Opportunity Attacks offered against the holder are rolled with Disadvantage, as the engine does for Speedy.
  "wow-illidan-stormrage-agile-movement": { opportunityDisadvantage: true },
  // Jaina Proudmoore, Master of Frost: Cold damage from her staff, Ice Shard, Shattering Lance and Frost Nova is applied in full to a creature that
  // resists cold.
  "wow-jaina-proudmoore-master-of-frost": {
    ignoresResistance: { types: ["cold"], if: { "activity.identifier": ["staff-of-antonidas", "ice-shard", "shattering-lance", "frost-nova"] } }
  },
  // Multiattack: Declares the Multiattack plan: one Bite and two Claw strikes, where Mind Web may take one Claw slot.
  "wow-krikthir-the-gatewatcher-multiattack": {
    multiattackPlan: {
      options: [[{ n: 1, refs: ["name:bite", "identifier:bite"] }, { n: 2, refs: ["name:claw", "identifier:claw"] }]],
      replace: [{ n: 1, refs: ["name:mind web", "identifier:mind-web"], of: ["name:claw", "identifier:claw"] }]
    }
  },
  // Curse of Fatigue: The curse this legendary action places ends on every bearer as soon as Krik'thir drops to 0 HP, instead of lasting with no end.
  "wow-krikthir-the-gatewatcher-curse-of-fatigue": { endsWhen: { zeroHp: "caster" } },
  // Lich King Arthas, Defile: The curse is removed at the close of the bearer's following turn, and its removal fires the burst activity at every
  // creature within 10 feet of the bearer.
  "wow-lich-king-arthas-defile": {
    effectEnds: { "4Me0ktecGhhqzE0c": "bearerTurnEnd" },
    endActivity: { "4Me0ktecGhhqzE0c": { activity: "EqONPihMH9zboMam", radius: 10, units: "ft" } }
  },
  // Lord Godfrey, Cursed Bullet: A hit poisons the target, who saves again at the end of each turn to shake it off.
  "wow-lord-godfrey-cursed-bullet": {
    triggers: [
      { on: "startOfTurn", via: "effect", do: [{ type: "damage", to: "bearer", activity: "1jZ4cXUPX4ECYjJP" }] },
      { on: "hit", do: [{ type: "status", status: "poisoned" }] },
      { on: "endOfTurn", via: "effect", do: [{ type: "resave" }] }
    ]
  },
  // Nerubian Warrior, Multiattack: Declares the Multiattack plan: a bite and two claw strikes in one action, where Web Strand may take the place of
  // one claw strike.
  "wow-nerubian-warrior-multiattack": {
    multiattackPlan: {
      options: [[{ n: 1, refs: ["name:bite", "identifier:bite"] }, { n: 2, refs: ["name:claw", "identifier:claw"] }]],
      replace: [{ n: 1, refs: ["name:web strand", "identifier:web-strand"], of: ["name:claw", "identifier:claw"] }]
    }
  },
  // Nightmare-Corrupted Green Dragon, Dream Banishment: A creature that fails the save vanishes from the battlefield (token and combatant hidden) and
  // comes back on its square when the effect ends at the dragon's next turn.
  "wow-nightmare-corrupted-green-dragon-dream-banishment": { banishes: ["8J39GOTQNSoSSCYC"] },
  // Draining Whispers: Only creatures that are currently Stunned are touched by the area; any other creature in it makes no save and gains nothing.
  "wow-nraqi-faceless-general-draining-whispers": { targets: { unaffectedIf: { not: { "target.hasStatus": "stunned" } } } },
  // Old Ironbark, Nature’s Fury: The blinding and deafening from a failed save end as the user's next turn begins.
  "wow-old-ironbark-natures-fury": { effectEnds: { aXBUs1m8sNdpZUhP: "casterTurnStart" } },
  // Prince Tortheldrin, Fel Rush: His movement from this action provokes no opportunity attacks.
  "wow-prince-tortheldrin-fel-rush": { noOpportunity: "afterUse" },
  // Prince Tortheldrin, Fel Metamorphosis: When damage would drop the prince to 0 HP he stays up at 1 HP instead, spends the trait's once-per-rest
  // use and gains the item's Fel Form effect (Large fiend, fly speed).
  "wow-prince-tortheldrin-fel-metamorphosis": { endurance: { effect: "TiXcs0qXSTpBQNoM" } },
  // Ragnaros, Magma Blast: A creature that succeeds on the save against the blast is set burning as well, not only one that fails.
  "wow-ragnaros-magma-blast": { triggers: [{ on: "savedSave", do: [{ type: "status", status: "burning" }] }] },
  // Ragnaros, Submerge: While Ragnaros carries the Submerged effect of his reaction, the engine plays the item's fixed 30-point heal on him each time
  // his turn begins.
  "wow-ragnaros-submerge": {
    triggers: [
      { on: "isDamaged", do: [{ type: "use", activity: "oFAuuaf4LbvUTQv2" }] },
      { on: "startOfTurn", via: "effect", do: [{ type: "damage", to: "bearer", activity: "fC6U99U5hu4JBeZt" }] }
    ]
  },
  // Ragnaros, Master of Flames: Fire damage from Wrath of Ragnaros, Magma Blast, his aura, his hammer smash and his elemental fire lands in full on
  // fire-resistant creatures.
  "wow-ragnaros-master-of-flames": {
    ignoresResistance: {
      types: ["fire"],
      if: { "activity.identifier": ["fire-aura", "sulfuras-smash", "elemental-fire", "wrath-of-ragnaros", "wow-ragnaros-magma-blast"] }
    }
  },
  // Red Dragonflight Dragon, Renewing Flame: After the legendary heal, one listed condition present on the targeted creature is removed, the dragon's
  // owner picking it when several apply.
  "wow-red-dragonflight-dragon-renewing-flame": { cures: ["blinded", "deafened", "paralyzed", "poisoned"] },
  // Scarlet Champion Herod, Heroic Leap: The bonus action leaves a mark on Herod: while it lasts his jump reaches 30 feet for 10 feet of movement,
  // and his first attack roll gains Advantage and spends it; it ends with his turn.
  "wow-scarlet-champion-herod-heroic-leap": {
    jump: { fixed: { distance: 30, cost: 10, from: "effect" } },
    trace: { activity: "Ryw1bHmI3613xJDe", show: true },
    triggers: [
      {
        on: "preAttackRoll",
        via: "effect",
        if: { "source.hasEffect": "wow-scarlet-champion-herod-heroic-leap" },
        do: [{ type: "advantage" }, { type: "consume", side: "source" }]
      },
      { on: "endOfTurn", via: "effect", do: [{ type: "remove", currentTurn: true }] }
    ]
  },
  // Screams of the Past: Each creature that fails the specter's Constitution save has its Concentration ended by the engine, on top of the psychic
  // damage the item already deals.
  "wow-springvales-specter-screams-of-the-past": { triggers: [{ on: "failedSave", do: [{ type: "breakConcentration" }] }] },
  // Thrall, Spirit Wolf Strike: A creature failing the save carries an engine mark of this feature; Thrall's attack rolls against a marked creature
  // get Advantage, and the mark drops when his next turn ends.
  "wow-thrall-spirit-wolf-strike": {
    effectEnds: { "mark:wow-thrall-spirit-wolf-strike": "casterTurnEnd" },
    triggers: [
      { on: "failedSave", do: [{ type: "mark", mark: "wow-thrall-spirit-wolf-strike", label: "Marque.Designe", seconds: 12 }] },
      { on: "preAttackRoll", if: { "target.hasMark": "wow-thrall-spirit-wolf-strike" }, do: [{ type: "advantage" }] }
    ]
  }
});
