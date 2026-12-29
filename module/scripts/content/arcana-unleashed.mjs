/**
 * Arcana Unleashed, official premium module `dnd-arcana-unleashed` 1.0.2: rules for its spells, feats, subclass features, magic
 * items and creatures, keyed by their identifiers (user's rule, Core#63: the rules of an official premium module go to the Core,
 * never with the book's text). Values and declarations only.
 *
 * Lot 0 (groundwork): the module's documents that carry no `system.identifier`, or an identifier shared with an unrelated rule,
 * are pinned to an English identifier by their document id in `content/sources.mjs` (block "Arcana Unleashed"), so a rule written
 * here still finds them once the module is translated.
 *
 * Lot 1: what the module's data plays wrong. Mostly `dataFixes` (core/content/data-fixes.mjs), each naming the value it expects to find
 * (`from`): an item of the same identifier from another source, or one edited by hand, is left as it is. Ids of activities and
 * effects read from a copy of the module's LevelDB packs (1.0.2, dnd5e 6.1.2).
 *
 * Lot 2: declarations on the Core's existing keys only (repeated saves, hit riders, summons, auras, tethers, cures…). What needs a
 * new brick is left out and named in the comment of its entry; the full list is in the private notes.
 *
 * Lot 9 closed the module (6c, 2026-12-04): every part not played by the Core is either left to the GM by the user's decision (named
 * in its entry's comment, or in the block "Left to the GM" at the end of the table) or waits for another module's session (Thief's
 * Thimble, with Loot & Trade). Nothing waits for another lot.
 */

/** Lot 9 (6c): the ids the Core adds to the module's data — Waves of Exhaustion's cast activity, Spell Mimicry's lingering acid. */
const WAVES_CAST = "dasWavesCast0000";
const VITRIOL_ACID = "dasVitriolAcid00";

/** A saving throw repeated at the end of each of the bearer's turns: the save of the activity that placed the effect. */
const RESAVE_AT_TURN_END = Object.freeze({ on: "endOfTurn", via: "effect", do: [{ type: "resave" }] });

/**
 * An Arcane Shot option: offered on a hit with an attack that fires ammunition (lot 6; lot 2 read the ranged weapon kinds), paid with an
 * Arcane Shot use, its save played on the creature hit. Once per turn across all the options (lot 6: one shared mark, "arcane-shot").
 */
const arcaneShot = save => ({ pays: "arcane-shot", save, ammunition: true, oncePerTurn: "arcane-shot" });

/**
 * Magical sleep (as the Sleep spell): no effect on a creature immune to Exhaustion, that a feature keeps awake, or under a Potion of
 * Tirelessness (lot 9: its effect keeps the potion's identifier once the potion is drunk and gone).
 */
const SLEEPLESS = Object.freeze({ any: [{ "target.immuneTo": "exhaustion" }, { "target.hasFeature": "trance" },
  { "target.hasFeature": "grave-touched" }, { "target.hasFeature": "everlasting" }, { "target.hasEffect": "potion-of-tirelessness" }] });

/**
 * Lot 6 (F7): Dispelling and Goading Ammunition, five pieces each (arrow, bolt, sling bullet, firearm bullet, needle), the same activity
 * ids in every piece. On a hit that wounds, Dispelling Ammunition ends the spells of level 3 or lower on the creature (no check beyond);
 * Goading Ammunition plays its Charisma save on the creature hit, whose "No Reactions" effect then forbids Reactions.
 */
const AMMUNITION_PIECES = ["arrow", "bolt", "bullet-sling", "bullet-firearm", "needle"];
const AMMUNITION = Object.freeze(Object.fromEntries(AMMUNITION_PIECES.flatMap(piece => [
  [`dispelling-ammunition-${piece}`, { ammunitionHit: { activity: "RzZlVb6EX2tbSZsN", wounds: true }, dispel: { upTo: 3, beyond: "none" } }],
  [`goading-ammunition-${piece}`, { ammunitionHit: { activity: "ZmDXxcujlFLeb3de" }, noReactions: true }]
])));

/**
 * Lot 6 (F10): the eight mastered schools (Boon of Magic School Mastery), Rote Casting — the level 1 spell their advancement
 * `dmBX0iiHGU3WSvLT` grants is cast at will, without a slot or any component. Read on the granted spell (dnd5e `advancementOrigin`):
 * sheets made before this rule are covered too.
 */
const MASTERED_SCHOOLS = Object.freeze(Object.fromEntries(
  ["abjuration", "conjuration", "divination", "enchantment", "evocation", "illusion", "necromancy", "transmutation"].map(school =>
    [`mastered-${school}`, { spellComponents: { waive: ["vocal", "somatic", "material"], granted: "dmBX0iiHGU3WSvLT", atWill: true,
      costly: true } }])));

/** Lot 6 (F4): the Keyholes Dagger's weapon forms — the profile ids of its "Transform Weapon (Three / Ten / Many)" activities. */
const KEYHOLES_FORMS = Object.freeze(Object.fromEntries([
  "T0MhUhLbFRREMOTE", "9Idcs7RJmcREMOTE",
  "HtfaeaCAEQREMOTE", "Bq5T6BuI6vREMOTE", "4LYxXVHtbKREMOTE", "nq0zUetJDyREMOTE", "3195WCvhRaREMOTE", "KpLruX2MJlREMOTE",
  "X59EQGnkHAREMOTE", "gZWwK6fBbuREMOTE", "UeV5OTT6bdREMOTE",
  "tL566ZQH55REMOTE", "MGd8cZWlWhREMOTE", "i2MLGVpJgMREMOTE", "OPC4FH8plIREMOTE", "k1KxmSM96lREMOTE", "KfyJ7dwFv9REMOTE",
  "Px41Jz6uBNREMOTE", "TOkx3MJMLWREMOTE", "M86RsgDIDZREMOTE", "VKc7SGUy83REMOTE", "b434fyULymREMOTE", "z2NS7hDz36REMOTE",
  "25eXrF1FpbREMOTE", "KmM7LHWmx3REMOTE"
].map(id => [id, "casterTurnStart"])));

/** A change of an effect, in the dnd5e 6 format (V14: `system.changes`). */
const change = (key, type, value) => ({ key, type, value, phase: "initial", priority: null });

/** A dnd5e 6.1 change condition (a `Filter`, stored as JSON): the roll is one of the skills of the Influence action. */
const INFLUENCE_CHECKS = JSON.stringify({ k: "roll.skill", o: "in", v: ["dec", "itm", "prf", "per", "ani"] });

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

/** Lot 9: Prescient Intervention's reach — a creature the adept sees within 60 feet. */
const PRESCIENT_REACH = Object.freeze({ "source.nearSelf": { distance: 60, units: "ft" }, "self.seesSource": true });
/** Lot 9: Martialist's Quarterstaff, the Trip activity the data lacks and the mark it leaves until the end of the wielder's turn. */
const TRIP = "dasMartialTrip00";
const TRIP_MARK = "dasMartialTripMk";

/** Pact Bond of the vestige companions: proficiency on ability checks and saving throws (the effect of the three others). */
/** Family 5: the Vestige Companion's command, an activity the data lacks (added by a data fix, cited by `summon.commanded`). */
const VESTIGE_COMMAND = "dasVestigeComman";
const PACT_BOND = [change("system.rolls.ability.check.proficiency", "override", 1), change("system.rolls.ability.save.proficiency", "override", 1)];

/**
 * Undead Thralls (Necromancer 6): its ModifyItem advancement puts on Animate Dead the remote enchantment `WyUCK5w0TSWq7i7N`, whose
 * override of the summon profiles is not valid JSON (a comma is missing between the two profiles). And even valid, an override of a
 * whole array from a string does not work under Foundry V14 (`ArrayField#_castChangeDelta` wraps the string as one element, it does
 * not parse it): dnd5e left one empty profile and the spell animated nothing (bench, V3, 2026-12-04). The fix: the spell keeps its
 * own profiles (Skeleton and Zombie) and only their counts are overridden, one change per profile, 3 undead at a level 3 slot and 2
 * more per level above (the feature raises the spell's effective level by 1; the data's `2 + …` gave 2 and 4). Animate Dead (PHB
 * and SRD) has its two profiles in that order.
 */
const THRALLS_PROFILES_FROM = "[     {\"count\":\"2 + @scaling.increase * 2\",\"name\":\"Skeleton (bones)\",\"_id\": \"l3jb6CSvoMCwcgt6\",\"uuid\":\"Compendium.dnd5e.actors24.Actor.mmSkeleton000000\",\"types\": [],\"level\": {\"min\": null,\"max\": null}}     {\"count\":\"2 + @scaling.increase * 2\",\"name\":\"Zombie\",\"_id\": \"pZwDbNd78btaIk1A\",\"uuid\":\"Compendium.dnd5e.actors24.Actor.mmZombie00000000\",\"types\": [],\"level\": {\"min\": null,\"max\": null}} ]";
const THRALLS_COUNT = "3 + @scaling.increase * 2";
const THRALLS_CHANGE = (_id, key, type, value) => ({ key, type, value, phase: "initial", _id, conditions: "{}", priority: null });
const UNDEAD_THRALLS_FIX = Object.freeze({ effectSource: "WyUCK5w0TSWq7i7N", path: "system.changes",
  from: [{ key: "activities[summon].profiles", value: THRALLS_PROFILES_FROM }, { key: "activities[summon].bonuses.hp" },
    { key: "activities[summon].bonuses.attackDamage" }],
  value: [
    THRALLS_CHANGE("PV2hVc5dtRXKLe0X", "activities[summon].profiles.0.count", "override", THRALLS_COUNT),
    THRALLS_CHANGE("dasThrallsCount1", "activities[summon].profiles.1.count", "override", THRALLS_COUNT),
    THRALLS_CHANGE("fac2h4juQ87upznL", "activities[summon].bonuses.hp", "add", "@abilities.int.mod + floor(@classes.wizard.levels / 2)"),
    THRALLS_CHANGE("gfacPbTwdB3GP2JP", "activities[summon].bonuses.attackDamage", "add", "max(@abilities.int.mod,1)[necrotic]")
  ] });

export const ARCANA_UNLEASHED = Object.freeze({
  // --- Three additions (played on the module's items) ---
  // Transmuter 14, Master Transmuter: Panacea removes Poisoned or Petrified from the creature touched; the item's other activities remove
  // nothing. Partial: a creature both Poisoned and Petrified loses one of the two, chosen in a window, where the feature ends both
  // (`curesAll` has no activity filter).
  "master-transmuter": { cures: ["poisoned", "petrified"], curesOn: "Rjy8ZFJwwAu7F7LO" },
  // Illusory Dragon: a piloted summon with no turn of its own: for a Bonus Action on the caster's turn it moves up to 60 ft and uses one of
  // its activities (the breath); its use in the cast turn is free. Pinned in content/sources.mjs.
  // Partial: that free use is meant for the appearance; if the breath comes first it is the free one, and the appearance takes the Bonus Action.
  "au-illusory-dragon": { summon: { initiative: "after", pilot: { cost: "bonus", distance: 60, units: "ft", onCast: "use" } } },
  // Mage's Manacle: the binding save only reaches a creature of size Large or below that is Grappled or Incapacitated.
  "mages-manacle": {
    targets: {
      unaffectedIf: {
        any: [
          { not: { "target.sizeAtMost": "lg" } },
          { not: { "target.hasStatus": ["grappled", "incapacitated", "paralyzed", "petrified", "stunned", "unconscious"] } }
        ]
      }
    }
  },
  // --- Spells ---
  // Uncertain Footing: the effect adds 0.5 to the movement multiplier (Speed ×1.5) where it should halve it (as Entrancing Mirrors does).
  "uncertain-footing": {
    dataFixes: [{ effect: "AnCCtvz0Cgz1YOrj", path: "system.changes",
      from: [{ key: "system.attributes.movement.multiplier", type: "add", value: 0.5 }],
      value: [change("system.attributes.movement.multiplier", "multiply", 0.5)] }],
    // Lot 2: the Intelligence save repeated at the end of each of the target's turns. Family 3: no Dash while hampered (`noDash`:
    // a forceable refusal of the Dash action).
    triggers: [RESAVE_AT_TURN_END],
    noDash: "AnCCtvz0Cgz1YOrj"
  },
  // Zone of Amicability: its effect is a disabled passive one, and no activity places it. Placed by casting, on the caster (an
  // Emanation on self). Its d20 floor of 10 (a dnd5e 6.1 `dnd5e.minimum` rule on every check) is narrowed to influence checks by the
  // change's own condition, read by dnd5e when it rolls (`roll.skill` among Deception, Intimidation, Performance, Persuasion and
  // Animal Handling, the skills of the Influence action). "A creature in the Emanation" is left to the table: an influence check
  // names no target in Foundry.
  "zone-of-amicability": {
    dataFixes: [
      { effect: "xMfVFUtbWjFfsElv", path: "transfer", from: true, value: false },
      { effect: "xMfVFUtbWjFfsElv", path: "disabled", from: true, value: false },
      { path: "system.activities.pqmJKh0aNpDcsNW3.effects", from: [], value: [{ _id: "xMfVFUtbWjFfsElv" }] },
      { effect: "xMfVFUtbWjFfsElv", path: "system.changes", from: [{ key: "check", type: "dnd5e.minimum", value: 10, conditions: "{}" }],
        value: [{ ...change("check", "dnd5e.minimum", 10), _id: "0PD5nhnGmBpLzTxq", conditions: INFLUENCE_CHECKS, replacement: "" }] }
    ]
  },
  // Power Word Pain: the damage always lands; the effect (Charmed and the rest) only on a target with 100 Hit Points or fewer, read
  // before the damage. The two other activities (save to cast, repeated save) are left out of the tiers.
  // Lot 2: a Constitution save at the end of each of its turns ends the effect (placed by the damage activity: the save is declared,
  // as Power Word Stun's). The trigger names no effect id (#333): the spell has one effect, and Xanathar's copy brought by D&D Beyond
  // Importer carries the same identifier with an effect of another id, which a `fromEffect` would leave without its save. Family 3: a Constitution save to cast a spell while affected, against the caster's spell save DC
  // (`spellFailure.save`); failed, the spell is lost before anything is spent — slot kept, action lost (as a countered spell).
  "power-word-pain": {
    hpTiers: [{ atMost: 100, activities: ["ac0OI2jWxjQy6Rji"] }, { effects: [], activities: ["ac0OI2jWxjQy6Rji"] }],
    triggers: [{ on: "endOfTurn", via: "effect", do: [{ type: "resave", ability: "con" }] }],
    spellFailure: { save: "con" }
  },
  // Lot 2 — spells whose effect ends on a saving throw repeated at the end of each of the target's turns.
  // Inflict Doubt, Fractured Awareness, Entrancing Mirrors: the save of the casting activity.
  "inflict-doubt": { triggers: [RESAVE_AT_TURN_END] },
  "fractured-awareness": { triggers: [RESAVE_AT_TURN_END] },
  "entrancing-mirrors": { triggers: [RESAVE_AT_TURN_END] },
  // Festering Blast: the poisoned creature takes the "Ongoing Poison Damage" activity at the start of each of its turns, and repeats
  // the Constitution save at the end of each of them.
  "festering-blast": {
    triggers: [
      { on: "startOfTurn", via: "effect", fromEffect: "VSYf8zZcRZmPMPcI", do: [{ type: "damage", to: "bearer", activity: "RsCrFQCmliHaBpsa" }] },
      { on: "endOfTurn", via: "effect", fromEffect: "VSYf8zZcRZmPMPcI", do: [{ type: "resave" }] }
    ]
  },
  // Vision of Elapsing Eons: the paralysis ends on a successful save at the end of the turn, or when another creature shakes the target
  // out of it (an action, as waking a sleeper). Family 3: each failed save adds one level of Exhaustion (`resave.exhaustion`).
  "vision-of-elapsing-eons": {
    triggers: [{ on: "endOfTurn", via: "effect", fromEffect: "aZLt7tuRmlrHcqgx", do: [{ type: "resave", exhaustion: 1 }] }],
    actionEnds: { aZLt7tuRmlrHcqgx: { by: "other", verb: "wake" } }
  },
  // Disruptive Tune: a creature that fails the save loses the Concentration it holds (as Tavern Brawler's shove), on top of the
  // effect's Disadvantage.
  "disruptive-tune": { triggers: [{ on: "failedSave", do: [{ type: "breakConcentration" }] }] },
  // Wail of the Banshee: a creature with 50 Hit Points or fewer drops to 0 and dies, without damage; above, the save as written. A
  // creature that can't hear (Deafened) is not affected.
  "wail-of-the-banshee": {
    hpTiers: [{ atMost: 50, damage: false, statuses: ["dead"] }, {}],
    targets: { unaffectedIf: { "target.hasStatus": "deafened" } }
  },
  // Lightning Ring: the Emanation follows the caster; a creature entering it or ending its turn in it makes the "Emanation Save"
  // (once per turn, as Spirit Guardians). The Deafened condition lasts its minute outside the ring too: not zone-bound.
  // Bench C5: the spell has no activity that places its Emanation — "Emanation Save" (the one cast) inherits the item's 10-foot radius
  // but ships with `target.prompt: false`, so neither dnd5e nor the engine posed any area and nothing ever replayed. Made true: the
  // Emanation is posed on the caster at the cast (engine's self area, SPEC §47). "Lightning Line" (instantaneous in its own data) does not
  // override the spell's 10-minute duration: its line stayed on the map as a lasting area replaying the Emanation Save at whoever walked
  // into it. Its own duration made to count (`override`).
  "lightning-ring": {
    triggers: [{ on: ["enter", "turnEnd"], do: [{ type: "replay", activity: "Yhx2AFaGBY6MwU7K" }] }],
    dataFixes: [
      { path: "system.activities.Yhx2AFaGBY6MwU7K.target.prompt", from: false, value: true },
      { path: "system.activities.shTMZl9XHsTOkcmx.duration.override", from: false, value: true }
    ]
  },
  // Aura of Evasion: the effect (Advantage on Dexterity saves) on the caster and allies within 30 feet while the spell lasts (as Aura
  // of Purity). Evasion inside the aura: whoever bears the spell's effect or its aura copy has it (`evasion: "effect"`), not while
  // Incapacitated.
  "aura-of-evasion": {
    aura: { whileActive: true, includeSelf: true, affects: "ally", radius: 30, units: "ft", effect: "C0XlEAeomui5ugVN" },
    evasion: "effect"
  },
  // Enervation: the creature that the first activity targets stays tethered (out of 60 feet or behind Total Cover, the spell ends);
  // "Drain Life" targets it alone, offered at the start of each of the caster's turns; the spell ends when the first save succeeds
  // (nobody affected); the caster regains half the necrotic damage dealt (as Vampiric Touch).
  "enervation": {
    tether: { attack: "Wz1G6ehApCxRIGxV", activity: "nBroxslQNb4EYmwW", range: { value: 60, units: "ft" } },
    atTurnStart: { activity: "nBroxslQNb4EYmwW" },
    endsWhen: { unaffected: "failedSave" },
    lifesteal: { damageType: "necrotic", fraction: 0.5 }
  },
  // Summon Plant, Summon Dinosaur: the spirit acts right after the caster and vanishes at 0 Hit Points (as the Player's Handbook summons).
  "summon-plant": { summon: { initiative: "after", vanishesAtZero: true } },
  "summon-dinosaur": { summon: { initiative: "after", vanishesAtZero: true } },
  // Negative Energy Flood: "Raise Zombie" is aimed at the creature killed (as Finger of Death). Raising it at the start of the
  // caster's next turn: left to the caster.
  // The save is for a target that is not Undead, the Temporary Hit Points for one that is: each activity leaves the other kind
  // unaffected. Told by the activity's type, not by its id, so it holds on any copy of the spell (this book's, Xanathar's brought by
  // D&D Beyond Importer: same identifier, other ids).
  "negative-energy-flood": {
    targetedSummon: true,
    targets: { unaffectedIf: { any: [
      { "activity.type": "save", "target.creatureType": "undead" },
      { "activity.type": "heal", not: { "target.creatureType": "undead" } }
    ] } }
  },
  // Catnap: the sleep ends when the sleeper takes damage, or when another creature wakes it with an action (as Sleep). The Short Rest
  // after the full duration: left to the table.
  "catnap": {
    actionEnds: { f3Jeh6DvzX1HEpFL: { by: "other", verb: "wake" } },
    triggers: [{ on: "isDamaged", via: "effect", do: [{ type: "remove" }] }]
  },

  // --- Subclass features ---
  // Bursting Shot (Arcane Archer): the 10-foot area was placed around the archer (range "self"); it starts from the target. Range
  // "any": the area is placed by hand, centred on the creature hit (a 10-foot radius, close to the book's Emanation from it).
  "bursting-shot": {
    dataFixes: [{ path: "system.activities.3fRAWcVNR3YF3G69.range.units", from: "self", value: "any" }]
  },
  // Seeking Shot: part of the attack, not an action of its own (the other Arcane Shot options have no activation either).
  "seeking-shot": {
    dataFixes: [{ path: "system.activities.Bfjr6gQxrMknU9yG.activation.type", from: "action", value: "" }],
    weaponDamage: { activity: "Bfjr6gQxrMknU9yG", ammunition: true }   // lot 8 (F13): the weapon's damage in the save
  },
  // Focused Strike (Monk, Warrior of the Mystic Arts): the activity places an effect the item does not carry. Created here: the target
  // has Disadvantage on its saving throws against the monk's spells (`spellSaveDisadvantage`) until the start of the monk's next turn.
  "focused-strike": {
    dataFixes: [{ effect: "5tmVtEA1YGthZBlb", create: { name: "Focused Strike", type: "base", transfer: false, disabled: false,
      statuses: [], system: { changes: [] } } }],
    spellSaveDisadvantage: "5tmVtEA1YGthZBlb",
    effectEnds: { "5tmVtEA1YGthZBlb": "casterTurnStart" }
  },
  // Lot 2 — Arcane Shot options (Arcane Archer): offered on a hit with a ranged weapon, paid with an Arcane Shot use (as the Battle
  // Master's maneuvers), the option's save then played on the creature hit (its dice are in the save: no die added to the hit).
  // Lot 6: an attack that fires ammunition, and once per turn across the options. Bursting, Piercing and Seeking Shot are not riders
  // (an area centred on the creature hit, or a save that replaces the attack roll and adds the weapon's damage): see their own entries.
  "banishing-shot": { hitRider: arcaneShot("GapxhFx9rRDVJx6N"), banishes: ["ntOgCY2MQYnFamTw"] },
  // Beguiling Shot: the archer chooses the charmer, itself or an ally within 30 feet of the creature hit (`chosenOrigin`: the Charmed
  // effect then counts as coming from that creature). The charm ends early when the charmer attacks the charmed creature, damages it or
  // forces it to make a saving throw — that creature only (`breaksOnOrigin` with `against: "bearer"`; Friends ends on any creature).
  "beguiling-shot": { hitRider: arcaneShot("P0uGMIBD8jkL3KHH"), chosenOrigin: { distance: 30, units: "ft" },
    breaksOnOrigin: { on: ["attack", "damage", "forcesSave"], against: "bearer" } },
  // Enfeebling Shot: its four effects are filtered by level in the data (dnd5e `applicableEffects`).
  "enfeebling-shot": { hitRider: arcaneShot("pTMUeFzrvQANbp3t") },
  // Grasping Shot: the restrained creature escapes with an action (the item's "Escape Check"). A new use of the option ends the effect
  // of the former one (`endsWhen.reused`: the save activity used again; the Escape Check, another activity, does not count).
  "grasping-shot": { hitRider: arcaneShot("mobpmrt8tFt5gDPp"), actionEnds: { "4Jp3GPgCrdWibAr0": { by: "bearer", roll: "check" } },
    endsWhen: { reused: true } },
  "shadow-shot": { hitRider: arcaneShot("sCVI6TttohLcAngc") },
  // Masterful Shots (Arcane Archer 18): the Reaction is offered when a creature the archer sees misses it. Family 4: the archer then moves
  // away from the attacker, up to half its Speed, without provoking Opportunity Attacks (`withdraw`: as far as the engine's path reaches —
  // where exactly is not asked), then a ranged attack with its first held ranged weapon against the attacker if it is within that
  // weapon's range, long range included (`strike`).
  "masterful-shots": { triggers: [{ on: "isMissed", if: { "target.seesSource": true },
    do: [{ type: "use", activity: "mtTbIrpj3QeIsFPL" }, { type: "withdraw", fraction: 0.5 }, { type: "strike", attack: "ranged" }] }] },
  // Hypnotic Presence (Enchanter 3): the effect ends when the creature takes damage, when it is more than 10 feet from the wizard, or
  // when it can neither see nor hear the wizard (`endsWhen.unperceived`). Approximated: sight is the Core's vision at committed
  // positions (walls, light, senses, Invisible, Blinded), hearing its sound test (sound-blocking walls and surfaces, Deafened, Silence,
  // a hidden wizard), judged when either of them moves and at each turn change — not at the very moment a light goes out between turns.
  "hypnotic-presence": {
    triggers: [{ on: "isDamaged", via: "effect", fromEffect: "zLMsPn4iL2ErHfkb", do: [{ type: "remove" }] }],
    endsWhen: { apart: { distance: 10, units: "ft" }, unperceived: true }
  },
  // Necromancy Spellbook (Necromancer 3): the undead familiar enters combat as a familiar (as Find Familiar). Lot 3, Undead Vitality:
  // after a Necromancy spell cast with a slot, healing offered to an Undead the wizard sees within 60 feet, at the slot's level (the
  // data's formula is `@scaling + @classes.wizard.levels`).
  "necromancy-spellbook": {
    summon: { initiative: "own", familiar: true },
    afterCast: { activity: "pay6yoSHjWKNaGrI", school: "nec", slot: true, target: "creature", creatureTypes: ["undead"], scaling: "slot" }
  },
  // Animate Dead (Player's Handbook): the Undead Thralls enchantment's data fixed on the spell (see UNDEAD_THRALLS_FIX). The count DAS
  // offers then reads the fixed profiles (`summonCountFormula`: the profile's own count before the content's `chooseCount`).
  "animate-dead": { dataFixes: [UNDEAD_THRALLS_FIX] },
  // Grave Power (Necromancer 6), Overwhelming Necrosis: the necrotic damage of the wizard's spells ignores Resistance. "While holding
  // the spellbook" is not read. Its data fix and Exhaustion part: lot 8.
  // Grave Power, Resilience (lot 8, F8): Arcane Recovery removes one level of Exhaustion if there is one — not consumed as the data has
  // it (the use was refused at 0 Exhaustion). « While holding your spellbook »: left to the table.
  "grave-power": { ignoresResistance: { types: ["necrotic"], if: { "activity.classSpell": "wizard" } },
    exhaustionOnUse: { item: "arcane-recovery" } },
  // Harvest Undead (lot 8, F12): the Reaction when the wizard becomes Bloodied (heals by the wizard level). Reducing a controlled
  // undead to 0 Hit Points, the cost of it: left to the table.
  "harvest-undead": { triggers: [{ on: "becomesBloodied", do: [{ type: "use", activity: "yNLxr1dWbnuQfz7Z", target: "self" }] }] },
  // Curving Shot (lot 8, F12): right after an attack with ammunition misses, a Bonus Action — the attack again against another
  // creature seen within 60 feet of the original target.
  "curving-shot": { triggers: [{ on: "attackMisses", free: true, if: { "activity.hasProperty": "amm" },
    do: [{ type: "use", activity: "TKCw9zTHRTkIqnAB", cost: "bonus" }, { type: "retarget", within: 60, units: "ft" }] }] },
  // Piercing Shot (lot 8, F13): the weapon's damage too, in the save that replaces the attack roll.
  "piercing-shot": { weaponDamage: { activity: "4T2fd50VRxYAoUdm", ammunition: true } },
  // Vestige Companion (Vestige patron 3): acts right after the warlock, a new one replaces the former, vanishes at 0 Hit Points or with
  // the warlock (as the Primal Companion). Family 5, its orders: its only action is Dodge unless the warlock commands it this round with
  // a Bonus Action (`commanded`, as the Primal Companion) — the data has no command activity: one is added ("Command", Bonus Action).
  // Sacrificing an attack for the Vestige's Strike, and acting freely while the warlock is Incapacitated: the player's.
  "vestige-companion": {
    summon: { initiative: "after", replaces: true, vanishesAtZero: true, vanishesWithCaster: true, commanded: { activity: VESTIGE_COMMAND } },
    dataFixes: [{ path: `system.activities.${VESTIGE_COMMAND}`, value: {
      _id: VESTIGE_COMMAND, type: "utility", name: "Command", sort: 100000,
      activation: { type: "bonus", value: null, override: false, condition: "" },
      consumption: { scaling: { allowed: false }, spellSlot: true, targets: [] }, uses: { spent: 0, recovery: [], max: "" },
      range: { override: false, units: "self" },
      target: { template: { contiguous: false, units: "ft", type: "" }, affects: { choice: false, count: "", type: "" }, override: false, prompt: false },
      duration: { units: "inst", concentration: false, override: false }, effects: [],
      roll: { prompt: false, visible: false, name: "", formula: "" }
    } }]
  },
  // Mystic Fighting Style (Warrior of the Mystic Arts 6): a Sorcerer cantrip of one action instead of one attack of the Attack action
  // (as War Magic; the book names an Unarmed Strike, the Core any attack).
  "mystic-fighting-style": { spellsInAttack: { maxLevel: 0, class: "sorcerer" } },

  // Lot 3 — after casting one's own spell (`afterCast`, family F1).
  // Modify Magic (Arcana Domain 3), Fortifying Spell: Temporary Hit Points offered to one of the spell's targets, paid with Channel
  // Divinity by the activity. Family 3, Tenacious Spell (`lowersSave`): when a creature the cleric sees succeeds on the save of the
  // cleric's spell, the "Tenacious Spell" activity (Channel Divinity) subtracts its 1d6 from that save, once per cast. Not checked:
  // that Fortifying Spell was not already used on the same cast (one change per spell).
  "modify-magic": { afterCast: { activity: "ZR5vb5qEtDJMKLE6", target: "spellTarget" }, lowersSave: { activity: "1zzz89hBFGmH3XRl" } },
  // Dispelling Recovery (Arcana Domain 6): right after a spell cast with a slot that restores Hit Points or ends a condition, Dispel
  // Magic offered (the item's "cast" activity, once per Short Rest), on one of that spell's targets.
  "dispelling-recovery": { afterCast: { activity: "bEenmR1UsBlHEDBf", slot: true, does: ["heal", "cure"], target: "spellTarget" } },
  // Instinctive Charm (Enchanter 10): its expended use comes back when the wizard casts an Enchantment spell with a slot. Family 4: when
  // a creature the wizard sees within 30 feet hits it, the Reaction (the item's save activity, once per Long Rest) makes the attacker
  // save; failed, the attack misses (`miss.ifSourceFails`) and lands on another creature within the attack's range, the wizard's choice
  // (`deflect`), with the same natural d20 — a die added to the first roll is rolled again; nobody else in range: the attack is lost.
  "instinctive-charm": { afterCast: { regain: true, school: "enc", slot: true },
    triggers: [{ on: "isHit", if: { "target.within": { distance: 30, units: "ft" }, "target.seesSource": true },
      do: [{ type: "use", activity: "JdC3A5X7ka74d5oH", target: "source" }, { type: "miss", ifSourceFails: true }, { type: "deflect" }] }] },

  // --- Feats ---
  // Spell Subterfuge: its uses are 0. The book counts the modifier of the score the feat increased (Intelligence, Wisdom or Charisma),
  // which no formula can read: the highest of the three, the caster's own as a rule.
  // Lot 3: after a spell of one action cast with a slot, Shrouding Spells offered (its Bonus Action: Dash and Hide together). Family 4,
  // Sneaky Casting (`hiddenCasting`): hidden, a spell with a Verbal component or a spell attack keeps the hidden state; at the end of the
  // turn it needs Three-Quarters or Total Cover from every living enemy on the scene (judged as the Rogue's Stealth Attack), or it ends.
  "spell-subterfuge": {
    hiddenCasting: true,
    dataFixes: [{ path: "system.uses.max", from: "0", value: "max(@abilities.int.mod, @abilities.wis.mod, @abilities.cha.mod, 0)" }],
    afterCast: { activity: "royV4grZQK516z6j", slot: true, castTime: "action" },
    basicActions: { royV4grZQK516z6j: ["dash", "hide"] }
  },
  // Lot 3 — origin and general feats answering one's own spells (`afterCast`).
  // Arcane Artist, Inspiring Magic: after an Illusion spell (cantrips too), offered to an ally the caster sees within 30 feet. The Heroic
  // Inspiration it gives: `givesInspiration` (lot 9, F15).
  "arcane-artist": { afterCast: { activity: "A0knmPb3QQHbFO5C", school: "ill", target: "creature" }, givesInspiration: { activity: "A0knmPb3QQHbFO5C" } },
  // Abjuration Adept, Protective Ward: after an Abjuration spell cast with a slot, Temporary Hit Points (twice the slot's level) offered
  // to the caster or a creature it sees within 30 feet.
  "abjuration-adept": { afterCast: { activity: "fnMTCyaHQHia4qsV", school: "abj", slot: true, target: "creature", scaling: "slot" } },
  // Divination Adept: Prescient Intervention's use comes back after a Divination spell cast with a slot. Lot 9, the Reaction itself: on a
  // creature the adept sees within 60 feet, before its attack roll or a saving throw the engine requests — Advantage for an ally,
  // Disadvantage for an enemy. Ability checks (no pause possible before them) are left to the table.
  "divination-adept": { afterCast: { regain: true, school: "div", slot: true }, triggers: [
    ...[["allyAttacks", "advantage"], ["enemyAttacks", "disadvantage"], ["allySaves", "advantage"], ["enemySaves", "disadvantage"]]
      .map(([on, mode]) => ({ on, if: PRESCIENT_REACH, do: [{ type: "use", activity: "by2JLzKfAEQAb3Bx", target: "source" }, { type: mode }] }))
  ] },
  // Necromancy Adept, Life Manipulation: after a Necromancy spell cast with a slot, Hit Dice spent to heal (smallest or largest, one
  // question); family 5, the slot's level added to that healing (`healBonus`, absent from the data). The activity is used without its
  // window: one Hit Point Die, not "up to two".
  "necromancy-adept": { afterCast: { activity: ["Jfp93ByzrF0FbARE", "ZQY4aoUzOWHsJ6Bc"], school: "nec", slot: true, healBonus: "slot" } },
  // Transmutation Adept, Magical Augmentation: on the caster's turn, after a Transmutation spell cast with a slot, +5 feet of Speed per
  // slot level until the end of the turn (the effect's `@scaling * 5`).
  "transmutation-adept": { afterCast: { activity: "BmtWEXRxnysWQCYy", school: "trs", slot: true, ownTurn: true, scaling: "slot" } },
  // Lot 2 — Arcane Overload, Power Surge: the Proficiency Bonus added to one damage roll of an Evocation spell, once per cast, asked
  // before the roll and paid with the activity's use (once per Long Rest), at the spell's damage type (as Empowered Evocation).
  "arcane-overload": {
    triggers: [{ on: "preDamageRoll", oncePerCast: true, ask: { uses: "nxDZvcsS6wIcEVXJ" }, if: { "activity.isSpell": true, "activity.school": "evo" },
      do: [{ type: "damage", formula: "@prof", damageType: "weapon" }] }]
  },
  // Arcane Omens, Helpful Premonition: 1d4 added to a failed save, by Reaction — the feat holder's own, or (lot 5) that of a creature
  // it sees within 30 feet.
  "arcane-omens": { rollBonus: { activity: "MBWXpknHLq8lJqfW", on: ["save"], others: { range: 30, units: "ft" } } },
  // Transmuted Anatomy, Resilient Anatomy: 1d4 added to a failed Constitution save, by Reaction.
  "transmuted-anatomy": { rollBonus: { activity: "7xhPWk70XHRpFMlp", on: ["save"], abilities: ["con"] } },
  // Portal Jumper, Portal Step: once per turn, and it costs 15 feet of the turn's movement (lot 7, F6).
  "portal-jumper": { usageLimits: { Fc2kkq313ZM4xd7K: { oncePerTurn: true, movement: { distance: 15, units: "ft" } } } },

  // --- Magic items ---
  "potion-of-dragons-breath-black": dragonBreath(DRAGON_BREATH.black),
  "potion-of-dragons-breath-blue": dragonBreath(DRAGON_BREATH.blue),
  "potion-of-dragons-breath-green": dragonBreath(DRAGON_BREATH.green),
  "potion-of-dragons-breath-red": dragonBreath(DRAGON_BREATH.red),
  "potion-of-dragons-breath-white": dragonBreath(DRAGON_BREATH.white),
  // Mage Breaker: the attack placed an endless effect on every creature hit. The Disadvantage on the Concentration save of a creature
  // it damages is the Core's (`concentrationBreaker: "item"`, as the Mage Slayer feat), the effect is dropped.
  "mage-breaker": { concentrationBreaker: "item", dropsEffects: ["zyLTMfmrrP8ceB7Q"] },
  // Namer's Needle: the 24-hour immunity follows a successful save, not a failed one. Family 5, Named Target (`crit`): on a hit with the
  // needle's attack, before the damage roll, its wielder may turn the hit into a Critical Hit, paid with the "Named Target" activity's
  // use (the item's, once per dawn). Saying the target's name is the player's.
  "namers-needle": { savedEffects: ["oLg9Mqd8qOPet8yA"],
    triggers: [{ on: "preDamageRoll", ask: { uses: "ChyuAZKFIpEACmYs" }, if: { "activity.id": "1dtpibOzLkKSeZjc" }, do: [{ type: "crit" }] }] },
  // Prismatic Rune: its conversion lasts one casting — the enchantment it puts on the spell is removed once that casting is settled
  // (the module's data note says so; user's decision after bench C4). The damage rolled in that casting keeps the converted type.
  "prismatic-rune": { enchantmentSpent: true },
  // Staff of the Lost: a quarterstaff whose damage has no type.
  "staff-of-the-lost": {
    dataFixes: [{ path: "system.damage.base.types", from: [], value: ["bludgeoning"] }]
  },
  // Martialist's Quarterstaff: the staff already has Thrown, so "Make Throwable" (an enchantment that adds it) changed nothing and the
  // staff could always be thrown. The range 20/60 stays, for the enchantment.
  // Lot 9, Trip: before an attack roll with the staff, a charge for Advantage — offered in the attacker's own window (`attacks`); the
  // data has no activity for it: one is added ("Trip", one charge, marks the wielder until the end of its turn). A hit while marked
  // offers Trip Save (Strength DC 13 or Prone) on the creature hit, its charge already paid. The mark lasts the turn: a second hit that
  // turn offers the save again (the player declines).
  "martialists-quarterstaff": {
    dataFixes: [...withoutProperty(["foc", "mgc", "thr", "ver"], "thr"),
      { effect: TRIP_MARK, create: { name: "Trip", type: "base", transfer: false, disabled: false, statuses: [], system: { changes: [] } } },
      { path: `system.activities.${TRIP}`, value: {
        _id: TRIP, type: "utility", name: "Trip", sort: 100000,
        activation: { type: "special", value: null, override: false, condition: "" },
        consumption: { scaling: { allowed: false }, spellSlot: true, targets: [{ type: "itemUses", value: "1", target: "", scaling: {} }] },
        uses: { spent: 0, recovery: [], max: "" }, range: { override: false, units: "self" },
        target: { template: { contiguous: false, units: "ft", type: "" }, affects: { choice: false, count: "", type: "self" }, override: false, prompt: false },
        duration: { units: "inst", concentration: false, override: false }, effects: [{ _id: TRIP_MARK }],
        roll: { prompt: false, visible: false, name: "", formula: "" }
      } }],
    // Bench C3: "currentTurnEnd" — the mark ends with the turn it was placed in ("bearerTurnEnd" waited for the wielder's NEXT turn).
    effectEnds: { [TRIP_MARK]: "currentTurnEnd" },
    triggers: [
      { on: "attacks", free: true, if: { "activity.id": "eu63YZWkNRH8HtRa" },
        do: [{ type: "use", activity: TRIP, target: "self", free: true }, { type: "advantage" }] },
      { on: "attackHits", free: true, if: { "activity.id": "eu63YZWkNRH8HtRa", "self.hasEffect": { item: "martialists-quarterstaff", effect: TRIP_MARK } },
        do: [{ type: "use", activity: "26xBb5chqoRcepbZ", target: "source", free: true, consume: false }] }
    ]
  },
  // Lot 2 — Bellows of Strangulation: the Incapacitated creature repeats the Constitution save at the end of each of its turns.
  "bellows-of-strangulation": { triggers: [RESAVE_AT_TURN_END] },
  // Diamond Staff, Stunning Hit: offered on a melee hit with the staff, for 2 of its charges; the Constitution save then played.
  "diamond-staff": { hitRider: { pays: "diamond-staff", cost: 2, save: "Z9F6LU9LgiiCdB2m", item: "diamond-staff", melee: true } },
  // Dissuader, Dissuading Aura: a creature entering the Emanation or ending its turn in it makes the Wisdom save (once per turn).
  // Repel: when a hostile creature enters a space within 5 feet of the bearer, its move stops there and the Reaction is offered
  // (`onApproach`); the 30-foot Emanation is posed on the bearer (its range, 5 feet in the data, is the trigger's: made "self"), the
  // Strength save played by the creatures of the bearer's choice, and a failure pushes the creature 30 feet away (up to).
  "dissuader": {
    triggers: [
      { on: ["enter", "turnEnd"], do: [{ type: "replay", activity: "4ONLGaqWtXgAdhUH" }] },
      { on: "failedSave", if: { "activity.id": "KvHAPfJlexViNI2O" }, do: [{ type: "move", mode: "push", distance: 30, units: "ft", upTo: true }] }
    ],
    onApproach: { activity: "KvHAPfJlexViNI2O", distance: 5, units: "ft" },
    dataFixes: [{ path: "system.activities.KvHAPfJlexViNI2O.range", from: { units: "ft", value: "5" }, value: { units: "self", override: true, special: "" } }]
  },
  // Blossom Rod (Somniferous), Sleep-Inducing Pollen: the sleep ends on damage or when another creature wakes the sleeper, and the
  // pollen doesn't put to sleep a creature that magic can't put to sleep (as Sleep).
  "blossom-rod": {
    actionEnds: { twZvAYRkNW9k9Qnb: { by: "other", verb: "wake" } },
    triggers: [{ on: "isDamaged", via: "effect", fromEffect: "twZvAYRkNW9k9Qnb", do: [{ type: "remove" }] }],
    targets: { unaffectedIf: SLEEPLESS }
  },

  // --- Creatures ---
  // Go to Ground (Groundlings): the reaction was offered and spent without reducing anything. Hit by an attack: the reaction, then half
  // the damage (as Toxic Escape). "While on the ground" is left to the one who answers.
  "go-to-ground": { triggers: [{ on: "isHit", do: [{ type: "use", activity: "EHT0Ar5z5r6afDOu" }, { type: "halve" }] }] },
  // Lot 2 — Frightening Appearance (the six Illusory Dragons): a creature that fails the save drops what it holds; the Frightened
  // creature repeats the save at the end of its turns only when it can't see the dragon (as Fear: the origin is the dragon).
  "frightening-appearance": {
    triggers: [
      { on: "failedSave", do: [{ type: "disarm" }] },
      { on: "endOfTurn", via: "effect", fromEffect: "JF2964X94UBJOuZ5", do: [{ type: "resave", unlessSeesOrigin: true }] }
    ]
  },
  // Superior Magic Resistance (Spellguard): Advantage on saves against magic, Disadvantage on spell attacks against it (as the
  // Spellguard Shield).
  "superior-magic-resistance": {
    saveAdvantage: ["magic"],
    triggers: [{ on: "preAttackRoll", defends: true, if: { "activity.isSpell": true }, do: [{ type: "disadvantage" }] }]
  },
  // Banishing Blast (Abjurer Archmage): the creature that fails is sent to a demiplane — token hidden until the effect ends at the
  // start of the archmage's next turn, back in the space it left (as Banishment).
  "banishing-blast": { banishes: ["ultNxraIdpobsS2r"] },
  // Overwhelming Radiance (Baelnorn): Undead make the save with Disadvantage.
  "overwhelming-radiance": { saveDisadvantageFor: ["undead"] },
  // Magic-Binding Chains (Venger): the restrained creature can't cast spells or take the Magic action.
  "magic-binding-chains": { noSpells: true },
  // Recuperative Teleport (Baelnorn): the teleport (range of the activity), then the healing on arrival.
  "recuperative-teleport": { teleport: { activity: "OKgvnqHKGFdxGbGX", then: "icCchVlCMFtRBHLr" } },
  // Healing Touch (Celestial and generic Vestige, under the shared `divine-power`): the healing ends one condition among Blinded,
  // Deafened and Poisoned, for that activity only (another module's "Divine Power" has no such activity).
  // Fiendish Swap (Fiendish and generic Vestige, same item): the vestige and the creature targeted with it swap places by teleport (lot 7, F6).
  // Cursed Invocation (Undead and generic Vestige, same item; lot 9, 6c): the creature cursed by the vestige has Disadvantage on attacks
  // against the vestige and against its warlock.
  "divine-power": { cures: ["blinded", "deafened", "poisoned"], curesOn: "RgLGwyjSIVJY9JkJ",
    swapPlaces: { activity: "5PvwWn8gYFEYvlRb", teleport: true },
    triggers: [{ on: "preAttackRoll", via: "effect", fromEffect: "88izIamYdf7hlzLq",
      if: { "source.hasEffectFromTargetOrSummon": { item: "divine-power", effect: "88izIamYdf7hlzLq" } }, do: [{ type: "disadvantage" }] }] },
  // Benign Transposition (Conjuration subclass, one teleport activity per level band): or swap places with a creature targeted at use,
  // at most Medium (lot 7, F6). The Conjurer Archmage's (its own identifier, content/sources.mjs): no size in its stat block.
  "benign-transposition": { swapPlaces: { activity: ["XGlCM8g2WBOVrBsa", "X0xlrwpdQWfBfJTv"], teleport: true, maxSize: "med" } },
  "aun-benign-transposition": { swapPlaces: { activity: "FM1jx9iCe8ufCsfg", teleport: true } },
  // Grave Ground: difficult terrain for the caster's enemies only (the data's activity behavior applies to every creature), the save
  // again on entering and at the end of a turn, once per turn across the four squares of the cast (lot 7, F11).
  "grave-ground": { difficultTerrain: { enemiesOnly: true }, zoneGroup: true,
    triggers: [{ on: ["enter", "turnEnd"], do: [{ type: "replay", activity: "jwIXpaU9TwBpzu84" }] }] },
  // Pact Bond of the Celestial Vestige: the three other vestiges' feature carries its effect, this one has none (its own identifier,
  // content/sources.mjs).
  "celestial-pact-bond": {
    dataFixes: [{ effect: "dasPactBondCeles", create: { name: "Pact Bond", type: "base", transfer: true, disabled: false, statuses: [],
      system: { changes: PACT_BOND } } }]
  },

  // --- Lot 4 (F2: summons and familiars) ---
  // The number of attacks of Battle Familiar, Summon Plant and Summon Dinosaur follows the summon level: read in their Multiattack
  // text (core/monsters/multiattack.mjs `atSummonLevel`), nothing to declare.
  // Battle Familiar: its own Initiative; one at a time (a new one sends the previous one back); it vanishes at 0 Hit Points and when
  // its caster dies. Strengthening an existing Find Familiar familiar instead: left to the GM (user's decision, lot 9).
  "battle-familiar": { summon: { initiative: "own", replaces: true, vanishesAtZero: true, vanishesWithCaster: true } },
  // Durable Summons (Conjurer 6): each creature a Conjuration spell cast with a slot summons gets the Temporary Hit Points and the
  // Resistances on arrival; the Resistances end when the Temporary Hit Points run out.
  "durable-summons": { onSummon: { activity: "DtYfx2U0H0qg3kz1", school: "con", slot: true }, endsWhen: { tempHpGone: true } },
  // Elemental Familiar: Energy Pulse knocks Prone only a Medium or smaller creature. Lot 9 (6b): its 5-foot emanation is laid on the
  // familiar (`summonZone`), refused (forceable) when the familiar is absent, more than 120 feet away or without its Reaction, which the
  // pulse spends.
  "elemental-familiar": { effectsIf: { "target.sizeAtMost": "med" },
    summonZone: { t5cMcYfW4Cq6gy1N: { carrier: "familiar", within: { distance: 120, units: "ft" }, reaction: true } } },

  // --- Lot 5 (F3: d20 windows; F5: concentration) ---
  // Lucky Foot: a 1 on the d20 of a check or a save — reroll it, the new roll stands; the item's one use pays it. Bench C3: then the
  // foot disintegrates (`destroys`; dnd5e's `autoDestroy` exists on consumables only, the foot is equipment).
  "lucky-foot": { rollBonus: { activity: "0OM65R2LfmOAeqKx", on: ["check", "save"], reroll: { natural: 1 }, destroys: true } },
  // Keyholes Dagger (third evolution): a missed attack made with the dagger is rerolled, once per dawn (its "Reroll Miss" activity).
  "keyholes-dagger": { rollBonus: { activity: "qfmc0Sg3JfofU8f4", on: ["attack"], reroll: {}, withItem: true },
    // Lot 6 (F4): each weapon form (the enchantment profiles of its three "Transform Weapon" activities) ends at the start of the
    // wielder's next turn; the data gives them no duration. The two "Evolve" enchantments are permanent and not listed.
    effectEnds: KEYHOLES_FORMS },
  // Moment of Prescience: after the caster fails a d20 test, the d20 becomes a 20. Family 4, the second use: when an attack hits the
  // caster, the Reaction (the same activity, its 8th-level slot) — the attack misses (`miss`). Approximated: an automatic miss, not a
  // natural 1 (what answers a natural 1 — a riposte on a fumble — does not follow).
  "moment-of-prescience": { rollBonus: { activity: "HEiET7mobxKzYYfF", on: ["attack", "check", "save"], reroll: { sets: 20 } },
    triggers: [{ on: "isHit", do: [{ type: "use", activity: "HEiET7mobxKzYYfF" }, { type: "miss" }] }] },
  // Reweave Fate: a creature the caster sees within 60 feet fails a d20 test — it rerolls with Advantage and must use the new roll;
  // if it then succeeds, it gains the Temporary Hit Points of "Strengthened Fate".
  "reweave-fate": { rollBonus: { activity: "hdtTKLPgZ5afXwZ1", on: ["attack", "check", "save"], reroll: { advantage: true },
    others: { range: 60, units: "ft" }, then: "lBoe8BJsaaF3iNPQ" } },
  // Indomitable Teleport (Fighter): when Indomitable's reroll succeeds, the teleport of up to 60 feet is offered.
  "indomitable-teleport": { afterRollBonus: { item: "indomitable", activity: "Qxkm4V8hWyaPedUk" } },
  // Spell Resistant: 1d6 added to a failed save against a spell or a magical effect.
  "spell-resistant": { rollBonus: { activity: "3hHMWJwBlFk01osh", on: ["save"], magic: true } },
  // Ring of Dedicated Focus: after a failed Concentration save, Hit Dice spent and rolled, added to the save (the largest Hit Die;
  // the activity for the smallest stays on the sheet).
  "ring-of-dedicated-focus": { rollBonus: { activity: "htzz9YEvVe8r1c94", on: ["concentration"] } },
  // Scholar's Anchoring Bangle, Single-Minded Focus: a failed Concentration save succeeds instead, by Reaction, once per dawn.
  "scholars-anchoring-bangle": { rollBonus: { activity: "FWKcXIQmN0TqolAD", on: ["concentration"], succeed: true } },
  // Boon of the Iron Mind: damage can't break the bearer's concentration (no saving throw).
  "boon-of-the-iron-mind": { keepsConcentration: true },
  // Focused Conjuration (Conjurer 10): damage can't break the concentration on a Conjuration spell.
  "focused-conjuration": { keepsConcentration: { school: "con" } },
  // Conjuration Adept: the Concentration bonus of the ability the feat raised, only while concentrating on a Conjuration spell.
  "conjuration-adept": { effectWhile: {
    WJfdyURr8FrC18XC: { if: { concentratingOn: ["con"], boosted: "int" } },
    XkoHVPJbLjYx61qU: { if: { concentratingOn: ["con"], boosted: "wis" } },
    wPIPil5BMBLyC8cY: { if: { concentratingOn: ["con"], boosted: "cha" } }
  } },

  // --- Lot 6 (F7: ammunition; F10: components) ---
  // Ever-Ready Shot (Arcane Archer): no entry. Its ModifyItem advancement already gives Arcane Shot a dnd5e recovery on Initiative
  // (+1); a `regainOnInitiative` here gave a second use on the same roll (bench, V4, 2026-12-04: 0 use left → 2 back).
  // Enchantment / Illusion Adept: spells of the school cast with a slot need no Verbal, Somatic or Material component (a Material
  // component with a cost, or consumed, stays).
  "enchantment-adept": { spellComponents: { waive: ["vocal", "somatic", "material"], school: "enc", slot: true } },
  "illusion-adept": { spellComponents: { waive: ["vocal", "somatic", "material"], school: "ill", slot: true } },
  // Spell Duelist's Trophy (attuned): a spell cast with a slot needs no Somatic component; and (lot 8, F12) Dispelling Touch offered
  // when a melee spell attack hits, on the creature hit.
  "spell-duelists-trophy": { spellComponents: { waive: ["somatic"], slot: true },
    triggers: [{ on: "attackHits", free: true, if: { "activity.isSpell": true, "activity.isMelee": true },
      do: [{ type: "use", activity: "7gtG4FmzNdUmm5JY", target: "source", free: true }] }] },
  // Blood Amulet (lot 8, F12): a charge offered when the wearer deals damage — the creature damaged makes the save.
  "blood-amulet": { triggers: [{ on: "dealsDamage", free: true, do: [{ type: "use", activity: "6YuTh2XgNq7F2fpA", target: "source", free: true }] }] },
  // Iron Body (lot 8, F8): the creature under the spell gains no Exhaustion level.
  "iron-body": { locksExhaustion: true },
  // Lot 9 — F14, F15, bastions.
  // Evocation Sculptor (Evoker Archmage, F14): the archmage and five creatures it chooses are spared by its area spells.
  "evocation-sculptor": { sculptSpells: { school: null, count: 5, self: true, area: true } },
  // Boon Companions' Bands (F14): an area spell or feature of one wearer spares the other wearer; a use spent on both bands.
  "boon-companions-bands": { sculptSpells: { school: null, area: true, features: true, bonded: true } },
  // Arcane Safeguard (F15): when the wearer gives the Help action to an ally's check, Sheltering Aid's Temporary Hit Points offered to
  // that ally.
  "arcane-safeguard": { triggers: [{ on: "helpsCheck", free: true, do: [{ type: "use", activity: "Byu4B3HZFwd56nuW", target: "source", free: true }] }] },
  // Arcane Undertaker (F15): Understanding of Death gives its user Heroic Inspiration. Stabilizing with the Help action is not played by
  // the Core: the player uses the activity when it happens.
  "arcane-undertaker": { givesInspiration: { activity: "tTJUeXT9SioiENdC", self: true } },
  // Heist Planning Chamber (bastion): the six Advantage effects (from dnd5e's effects compendium) last 7 days. The one-mile limit: GM.
  "heist-planning-chamber": { effectDurations: Object.fromEntries(["5HlJv9a1SWS0VAgk", "7JnP4TMIbonHe8bY", "1KYRLxls2nXAaKPk",
    "diFA6M9qKuhlvR1S", "DSYSCP3ffRtZLezA", "s4VzIMyPYq0UNmbB"].map(id => [id, { seconds: 604800 }])) },
  // Lot 9 — items to decide.
  // Familiar Friend, Helpful Friend: a check with a skill or tool the bearer is proficient in, while one of its familiars is within 5
  // feet — the roll's dialog preselects Advantage, and a use is spent if the check is made with it.
  "familiar-friend": { rollAdvantage: { on: ["check"], proficient: true, uses: "kZXZPVtaZFN11gvM",
    if: { "self.familiarNear": { distance: 5, units: "ft" } } } },
  // Spellguard, Defensive Divination: an ally within 5 feet is hit by an attack — the attacker's roll is rerolled and the lower one stands;
  // an ally within 5 feet fails a saving throw against magic — a d20 rerolled, the better one stands (the Reaction is spent).
  "defensive-divination": {
    triggers: [{ on: "allyIsHit", if: { "target.nearSelf": { distance: 5, units: "ft" }, "target.isSelf": false },
      do: [{ type: "use", activity: "qV9PCczh8BQfHtag" }, { type: "reroll", keep: "lower" }] }],
    rollBonus: { activity: "qV9PCczh8BQfHtag", on: ["save"], luck: true, magic: true, others: { range: 5, units: "ft", allies: true } }
  },
  // Boon of Erupting Spellpower, Spell Overload: offered before the damage roll of a spell cast with a spell slot, paid with the
  // feature's use: every damage die counts 1 and 2 as 3, and each creature that roll damages falls Prone. One damage roll per use.
  "boon-of-erupting-spellpower": { greatWeaponFighting: { spells: "slot", uses: "vVqhSmWBRTawJwTJ", status: "prone" } },
  // Detonate: once the target's save is resolved and it took damage, the explosion (Dexterity save) is played on every other creature
  // within 60 feet of it, with Disadvantage when the target fell to 0 Hit Points. A target that took no damage (immune) sets nothing off.
  "detonate": { burst: { activity: "d6Ijp0rgJgYpV8gc", radius: 60, units: "ft", from: ["gzd1pO9UqWXZQjmv"], excludesOrigin: true,
    fallenDisadvantage: true } },

  // --- Lot 9, sub-session 6b (a summon as the source; "would drop to 0"; reducing one's own damage) ---
  // Vestige Recovery (Vestige patron 10): the vestige would drop to 0 Hit Points — it is held at 1 while the warlock decides; with its
  // Reaction and the "heal" activity (a Pact Magic slot), the vestige goes to its Hit Point maximum, then may teleport within 30 feet
  // (its controller picks the space). Declined: the rest of the damage is applied.
  "vestige-recovery": { wardsAtZero: { activity: "6sSoAqztnXEkZfz5", for: "summon", summonedBy: "vestige-companion",
    teleport: { distance: 30, units: "ft" } } },
  // Vestige Power (Vestige patron 6): within 30 feet of its vestige, the warlock has the vestige's damage Resistances (copied when the aura
  // is laid on, not refreshed if the vestige's change later).
  "vestige-power": { aura: { carrier: "summon", summonedBy: "vestige-companion", radius: 30, units: "ft", affects: "summoner",
    copiesResistances: true } },
  // Warlike Familiar, Intercept Attack: a creature within 5 feet of the familiar (or of a Battle Familiar) is hit — the familiar takes its
  // Reaction, the bonus to AC (the master's Proficiency Bonus) is taken off the attack roll. The master's activity is used, the familiar's
  // Reaction spent.
  "warlike-familiar": {
    triggers: ["familiar", "summon"].map(reactor => ({ on: "allyIsHit", reactor, ...(reactor === "summon" ? { summonedBy: "battle-familiar" } : {}),
      if: { "target.nearSelf": { distance: 5, units: "ft" }, "target.isSelf": false },
      do: [{ type: "use", activity: "65EGMTI3WhPdRg1M", target: "target" }, { type: "penalty", formula: "@prof" }] }))
  },
  // Soothing Familiar, Healing Beacon: a 5-foot emanation on the familiar while it is within 120 feet of its master; an ally in it treats
  // 1s and 2s on its healing dice as 3s (healing rolls of "heal" activities).
  "soothing-familiar": { aura: { carrier: "familiar", within: { distance: 120, units: "ft" }, radius: 5, units: "ft", affects: "ally",
    healingDiceMin: 3 } },
  // Arcanist's Bestiary (bench C2, N12): the Charm Monster it casts — a target that isn't a Humanoid makes the save with Disadvantage. Read
  // on the spell's copy through the item that cast it (adapter/rolls/saves.mjs, `castItemOf`).
  "arcanists-bestiary": { saveDisadvantageFor: ["aberration", "beast", "celestial", "construct", "dragon", "elemental", "fey", "fiend", "giant",
    "monstrosity", "ooze", "plant", "undead"] },
  // Geothermal Vent, Heat Tolerant: the bearer of the facility's effect is about to take Fire damage — with its Reaction, 1d4 plus its level
  // comes off the Fire damage (before saves, Resistances and Vulnerabilities; damage the engine applies only).
  "geothermal-vent": { triggers: [{ on: "takesDamage", via: "effect", fromEffect: "RpGILXK4HSplSubE", damageTypes: ["fire"],
    do: [{ type: "reduce", formula: "1d4 + @details.level" }] }] },

  // --- Lot 9, sub-session 6c (the last items to decide) ---
  // Death's Master, Extinguish Undead: an Undead the wizard sees drops to 0 Hit Points — it explodes (the save activity on each creature
  // in 10 feet of it, not it; half its unexpended Hit Dice in d6, rounded up, at least 1d6: its `@scaling` is those Hit Dice). Free for
  // an Undead the wizard summoned (approximation of "you control"); any other costs the Reaction and a level 5+ slot (the item's
  // "Expend Reaction/Slot"). Holding the spellbook is not checked. A creature that fails can't take Reactions until its next turn.
  "deaths-master": { noReactions: true, triggers: [
    { on: "seesDrop", free: true, if: { "source.creatureType": "undead", "source.summonedByTarget": true },
      do: [{ type: "explode", activity: "OaOwBzkJrZOGVUsK" }] },
    { on: "seesDrop", if: { "source.creatureType": "undead", "source.summonedByTarget": false },
      do: [{ type: "use", activity: "jixCMOH0vsVcMDkk", target: "self" }, { type: "explode", activity: "OaOwBzkJrZOGVUsK" }] }
  ] },
  // Waves of Exhaustion: the spell is cast with a Bonus Action (an added "Cast Spell" activity: the slot and the concentration); each wave
  // is a Magic action that spends no slot and starts no concentration. A wave can't raise Exhaustion above 4, and the levels it gave are
  // taken back when the concentration ends.
  "waves-of-exhaustion": { temporaryExhaustion: { max: 4 },
    dataFixes: [
      { path: `system.activities.${WAVES_CAST}`, value: {
        _id: WAVES_CAST, type: "utility", name: "Cast Spell", sort: 0,
        activation: { type: "bonus", value: null, override: false, condition: "" },
        consumption: { scaling: { allowed: false }, spellSlot: true, targets: [] }, uses: { spent: 0, recovery: [], max: "" },
        range: { override: false, units: "self" },
        target: { template: { contiguous: false, units: "ft", type: "" }, affects: { choice: false, count: "", type: "" }, override: true, prompt: false },
        duration: { override: false }, effects: [],
        roll: { prompt: false, visible: false, name: "", formula: "" }
      } },
      { path: "system.activities.GRYAmtjbmqTjVCtA.activation", from: { type: "bonus", override: true },
        value: { type: "action", value: null, override: true, condition: "" } },
      { path: "system.activities.GRYAmtjbmqTjVCtA.consumption.spellSlot", from: true, value: false },
      { path: "system.activities.GRYAmtjbmqTjVCtA.duration", from: { units: "inst", override: false },
        value: { units: "inst", concentration: false, override: true } }
    ] },
  // Evocation Adept, Fueled Evocation: once per turn, before the damage roll of an Evocation spell, up to two unexpended Hit Point Dice
  // added to it (one die size per use; the data's two activities stay for a roll made by hand).
  "evocation-adept": { hitDiceDamage: { school: "evo", max: 2, oncePerTurn: true } },
  // Spirit Lantern: an enemy that drops to 0 Hit Points (not "dies": a creature with death saves counts too) within the lantern's 60-foot
  // Dim Light, while it is lit, gives a soul fragment back (Capture Soul). Ward Ally: Disadvantage on attacks against the warded
  // creature. Repair Undead heals an Undead only. The fragments left when the spell ends: the table's.
  "spirit-lantern": {
    onFell: { activity: "zdxmL8SDXy3CoYio", radius: 60, units: "ft", whileEffect: "FJXl8MeHlYXfromV", nearOnly: true },
    triggers: [{ on: "preAttackRoll", via: "effect", fromEffect: "QaUMr6W5LmvlKejb",
      if: { "target.hasEffect": { item: "spirit-lantern", effect: "QaUMr6W5LmvlKejb" } }, do: [{ type: "disadvantage" }] }],
    targets: { unaffectedIf: { "activity.id": "ES0ZDNTqVOnWYJDi", not: { "target.creatureType": "undead" } } }
  },
  // Taisus, Brain Drain: a creature that fails the save loses its highest unexpended spell slot.
  "brain-drain": { triggers: [{ on: "failedSave", if: { "activity.id": "EDnYhkZo9t8uEw1d" }, do: [{ type: "drainSlot" }] }] },
  // Living Vitriolic Sphere, Spell Mimicry: as the spell, a failed save leaves acid that deals the follow-up damage at the end of the
  // target's next turn — the data has no such effect: one is added to the save, played like the spell's.
  "spell-mimicry-vitriolic-sphere": {
    dataFixes: [
      { effect: VITRIOL_ACID, create: { name: "Lingering Acid", type: "base", transfer: false, disabled: false, statuses: [],
        duration: { value: 1, units: "turns", expiry: "turnStart" }, system: { changes: [] } } },
      { path: "system.activities.CvW0tKkSbKydWPqF.effects", from: [], value: [{ _id: VITRIOL_ACID, onSave: false }] }
    ],
    triggers: [{ on: "endOfTurn", via: "effect", fromEffect: VITRIOL_ACID,
      do: [{ type: "damage", to: "bearer", activity: "uiyCDT7ZnaPoiKrz" }, { type: "remove" }] }]
  },

  // --- Left to the GM (user's decision, lot 9): no entry, or only what the Core plays above ---
  // Splintered Summons (several summons from one cast), Semblance of Life, the effective spell level of Split Enchantment and
  // Empowered Transmutation (F9), Distorted Distance, Dueling Ground: left to the GM. Battle Familiar on an existing familiar: see its
  // entry. Mordenkainen's Lucubration (slots back at rest), Wither and Bloom (another creature's Hit Dice), Workshop Wrecker (size back
  // at turn start), Master Transmuter's Panacea, Wondrous Alteration, Catnap's Short Rest, Negative Energy Flood's activity by creature
  // type, Seeking Shot's "seen in the last minute", Grave Ground's contiguous squares, Harvest Undead on a controlled Undead, "holding
  // the spellbook" (Grave Power, Death's Master), Otherworldly Familiar's spectral walk, Spore Spray, the vestige's Divine Power back at
  // a Short Rest, Ring of Dedicated Focus's die choice, Arcane Undertaker's "stabilize with Help" moment, Heist Planning Chamber's mile,
  // Evocation Barrage, Mounted Adept, Mage's Manacle's follow, Dream Weaver's distance, Darkening Ammunition's area: left to the GM.
  // Necklaces of the Beastly Familiar: the familiar's transformation works (dnd5e); its return to its own form when the temporary Hit
  // Points are gone or after 10 minutes is done by neither dnd5e nor DAS — left to the GM (user's decision, bench C2).
  // (Coded since the lot 9 notes, see their entries: Uncertain Footing's "no Dash", Beguiling and Grasping Shot's endings, Hypnotic
  // Presence's end on senses, Power Word Pain's save to cast, the Vestige Companion's command.)
  // Thief's Thimble: to decide with the Loot & Trade session (stealing belongs to that module).
  ...MASTERED_SCHOOLS,
  ...AMMUNITION
});
