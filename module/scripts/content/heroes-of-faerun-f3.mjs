/**
 * Forgotten Realms: Heroes of Faerûn (`dnd-heroes-faerun` 2.1.1), lot F3: general feats, epic boons, three objects and two creatures.
 * Declarations on the Core's bricks (some new in this lot: `silent`, `dropsNear`, `standsWithReaction: "moving"`, `wardsConditions`
 * without types, `carriedLight.hands` / `.worn`, `summon.wakes`, `use.choose`), played on the bench (tools/scenarios/faerun-f3-*.mjs).
 * Ids are read from the module's packs. What stays with the GM or waits for lot F8 is named in each entry.
 */

/** A change of an effect, in the dnd5e 6 format (V14: `system.changes`). */
const change = (_id, key, type, value) => ({ _id, key, type, value, priority: null, phase: "initial", conditions: "{}", replacement: "" });

// Cold Caster: the effect the data lacks, linked to its activity.
const COLD_ACTIVITY = "fwB1rhhu4Zad0w5k";
const COLD_EFFECT = "ccNegateDefens01";

// Dragonscarred: the mark that allows the Bonus Action version of Dragon's Terror, and the activity that places it.
const TERROR = "6C9A5iicR111v7El";
const TERROR_FRIGHTENED = "1nBVBMyc9aJceZPe";
const FEAR_ACTIVITY = "dasFearsomePower";
const FEAR_MARK = "dsPowerMark00001";
// The 24-hour immunity to Dragon's Terror, shared with Cult of the Dragon Initiate (heroes-of-faerun-f8-b1.mjs): ONE mark for both activities.
const TERROR_MARK = "immune:dragons-terror";
const TERROR_IMMUNE = "dsTerrorImmune01";

// Boon of Bloodshed: Killer's Fortune and its effect (emptied and disabled in the data).
const KILLERS_ACTIVITY = "3gyjbKRgDdAwgylP";
const KILLERS_EFFECT = "ocEMVTgsH9KIajRG";

// Lordly Resolve.
const BOLSTERED = "FC1005JDR7WAuF0D";

export const HEROES_OF_FAERUN_F3 = Object.freeze({
  // Cold Caster, Negate Creature's Defense: after an attack roll that dealt Cold damage (a Frost Ray, or a weapon with Cold added),
  // the character may spend the feat's use (once per turn) to give the creature -1d4 on its next save, until the end of the character's
  // next turn. The data's activity had no effect and no target: the effect (-1d4 on saves, as Mind Sliver's) is created and linked, and
  // the activity aims at a creature. The Cold must be among the damage dealt (`damage.hasType`, read on the damage the engine applied).
  // The learned cantrip and its ability stay a choice of the player at creation (dnd5e).
  "cold-caster": {
    dataFixes: [
      { effect: COLD_EFFECT, create: { name: "Negate Creature’s Defense", type: "base", transfer: false, disabled: false, statuses: [],
        system: { changes: [change("ccNegateChg00001", "system.bonuses.abilities.save", "add", "-1d4")] } } },
      { path: `system.activities.${COLD_ACTIVITY}.effects`, from: [], value: [{ _id: COLD_EFFECT }] },
      { path: `system.activities.${COLD_ACTIVITY}.target.affects`, from: { choice: false, type: "" }, value: { choice: false, type: "creature", count: "1", special: "" } }
    ],
    breaksOn: ["save"],
    effectEnds: { [COLD_EFFECT]: "casterTurnEnd" },
    effectDurations: { [COLD_EFFECT]: { seconds: 12 } },
    triggers: [{ on: "dealsDamage", free: true, if: { "activity.isAttack": true, "damage.hasType": "cold" },
      do: [{ type: "use", activity: COLD_ACTIVITY, target: "source", free: true }] }]
  },

  // Dragonscarred, Fearsome Power: when the character damages a creature on its own turn as part of the Attack or Magic action, the
  // Bonus Action version of Dragon's Terror is allowed until the end of that turn. A mark is placed with no question (`silent`) by a
  // self activity the data lacks; `usageLimits` refuses Terror without the mark (forceable). The Frightened effect lasts until the end
  // of the character's next turn. Left out: the 24-hour immunity after a success and « Inspired by Fear » (lot F8, shared with the
  // Cult of the Dragon Initiate feat). The Constitution-or-Charisma choice: Charisma was locked in the data.
  "dragonscarred": {
    dataFixes: [
      { path: "system.advancement.v1EPmPE0rI7wlOYj.configuration.locked", from: ["str", "dex", "int", "wis", "cha"], value: ["str", "dex", "int", "wis"] },
      { effect: FEAR_MARK, create: { name: "Fearsome Power", type: "base", transfer: false, disabled: false, statuses: [], system: { changes: [] } } },
      { effect: TERROR_IMMUNE, create: { name: "Dragon's Terror: immune", type: "base", transfer: false, disabled: false, statuses: [], system: { changes: [] },
        flags: { "dnd5e-combat": { mark: TERROR_MARK } } } },
      { path: `system.activities.${FEAR_ACTIVITY}`, value: {
        _id: FEAR_ACTIVITY, type: "utility", name: "Fearsome Power", sort: 100000,
        activation: { type: "special", value: null, override: false, condition: "" },
        consumption: { scaling: { allowed: false }, spellSlot: false, targets: [] },
        uses: { spent: 0, recovery: [], max: "" }, range: { override: false, units: "self" },
        target: { template: { contiguous: false, units: "ft", type: "" }, affects: { choice: false, count: "", type: "self" }, override: false, prompt: false },
        duration: { units: "inst", concentration: false, override: false }, effects: [{ _id: FEAR_MARK }],
        roll: { prompt: false, visible: false, name: "", formula: "" }
      } }
    ],
    usageLimits: { [TERROR]: { whileEffect: FEAR_MARK } },
    effectEnds: { [FEAR_MARK]: "currentTurnEnd", [TERROR_FRIGHTENED]: "casterTurnEnd" },
    // F8 (B1): « If the target succeeds on the save or when the effect ends for a target, the target is immune to this effect for 24 hours »: the
    // same mark as the feat's own Terror, held per creature that frightened (read from its origin), placed on a success and when the effect ends.
    effectThen: { [TERROR_FRIGHTENED]: TERROR_IMMUNE },
    effectDurations: { [TERROR_IMMUNE]: { seconds: 86400 } },
    targets: { unaffectedIf: { "target.hasMarkFrom": TERROR_MARK } },
    triggers: [{ on: "savedSave", if: { "activity.id": TERROR }, do: [{ type: "mark", mark: TERROR_MARK, label: "Marque.Immunite", seconds: 86400 }] },
      { on: "dealsDamage", free: true, silent: true, if: { "usage.cost": "action", "self.onOwnTurn": true },
      do: [{ type: "use", activity: FEAR_ACTIVITY, target: "self", free: true }] }]
  },

  // Lordly Resolve, Standard Bearer: the three creatures cannot be Charmed or Frightened (`wardsConditions` without types, instead of
  // the immunity the data wrote); one already Charmed or Frightened has Advantage on new saves against the effect (the marks the
  // engine reads); each Prone creature may stand up with its Reaction if its Speed is not 0; the effect ends when the character is
  // Incapacitated. Left to the GM: the possession, and « who can see you ».
  "lordly-resolve": {
    standsWithReaction: "moving",
    wardsConditions: { statuses: ["charmed", "frightened"] },
    endsWhen: { incapacitated: "caster" },
    dataFixes: [{ effect: BOLSTERED, path: "system.changes",
      from: [{ key: "system.traits.ci.value", type: "add", value: "charmed" }, { key: "system.traits.ci.value", type: "add", value: "frightened" }],
      value: [change("lrSaveCharmed001", "flags.dnd5e-combat.saveAdvantage.charmed", "override", true),
        change("lrSaveFrighten01", "flags.dnd5e-combat.saveAdvantage.frightened", "override", true)] }]
  },

  // Purple Dragon Commandant, Inspiring Presence: Advantage on attack rolls while Bloodied (read on the Hit Points, so the dnd5e
  // « Bloodied Status » setting does not matter). The Encourage versions and their uses are the module's own (F0); which one fits the
  // raised ability is the player's.
  "purple-dragon-commandant": { triggers: [{ on: "preAttackRoll", if: { "source.bloodied": true }, do: [{ type: "advantage" }] }] },

  // Zhentarim Tactics: a creature within 5 feet hits the character with a melee attack (a thrown weapon is not): the character may make an
  // Opportunity Attack against it, with the weapon it picks, for its Reaction. Offered when the hit lands, before damage (as Sentinel).
  // Left to the player: Versatile Merc (the day's Expertise).
  "zhentarim-tactics": { triggers: [{ on: "isHit", if: { "activity.isMelee": true, "target.within": { distance: 5, units: "ft" } },
    do: [{ type: "use", target: "source", weapon: true, choose: true }] }] },

  // Boon of Bloodshed. Killer's Fortune: an enemy the character sees drops to 0: its next attack roll before the end of its next turn has
  // Advantage (the mark is placed with no question, `silent`; the effect the data left empty and disabled is switched on). Power from
  // Pain: once per turn, an attack roll made while Bloodied: the player may add the proficiency bonus in damage of the attack's type,
  // asked before the damage roll, and only on a hit (the damage is rolled only then). The data's own Power from Pain effect stays off.
  "boon-of-bloodshed": {
    dataFixes: [{ effect: KILLERS_EFFECT, path: "disabled", from: true, value: false }],
    effectEnds: { [KILLERS_EFFECT]: "bearerTurnEnd" },
    triggers: [
      { on: "seesDrop", free: true, silent: true, if: { "target.allied": false }, do: [{ type: "use", activity: KILLERS_ACTIVITY, target: "self", free: true }] },
      { on: "preAttackRoll", via: "effect", if: { "source.hasEffect": { item: "boon-of-bloodshed", effect: KILLERS_EFFECT } },
        do: [{ type: "advantage" }, { type: "consume", side: "source" }] },
      { on: "preDamageRoll", oncePerTurn: true, ask: true, if: { "activity.isAttack": true, "source.bloodied": true },
        do: [{ type: "damage", formula: "@prof", damageType: "weapon" }] }
    ]
  },

  // Boon of Fortune's Favor: a failed saving throw may be rerolled (the new roll is kept), once until the start of the character's next
  // turn (the item's use). Concentration saves count. Not carried: a save the GM asks of a group, and death saving throws.
  "boon-of-fortunes-favor": { rollBonus: { activity: "cxUusaGrqSj5pmFo", on: ["save", "concentration"], reroll: {} } },

  // Boon of the Soul Drinker: an enemy within 120 feet drops to 0, seen or not: the character may spend its Reaction to regain 50 Hit
  // Points (once until a Short or Long Rest: the item's use).
  "boon-of-the-soul-drinker": { triggers: [{ on: "dropsNear", if: { "target.allied": false, "target.within": { distance: 120, units: "ft" } },
    do: [{ type: "use", activity: "ZbAvOPqYaoo6k7QZ", target: "self" }] }] },

  // Adventurer's Ring: a flame with no heat and no fuel, bright 20 feet and dim 20 more; it takes no hand (the point of the ring).
  "adventurers-ring": { carriedLight: { bright: 20, dim: 40, units: "ft", hands: false } },
  // Bright Fungal Cloak: bright 5 feet and dim 5 more, only while worn; no hand. The fungi to eat are the GM's.
  "bright-fungal-cloak": { carriedLight: { bright: 5, dim: 10, units: "ft", hands: false, worn: true } },

  // Domestic Wonder: the creature joins right after its owner in combat, is destroyed at 0 Hit Points, and arrives wound up (the data's
  // Unconscious until wound up is switched off at the summoning). Left to the GM: the winding itself, the 10 days of walking, the default
  // behaviour with no order, the object destroyed at 0.
  "domestic-wonder": { summon: { initiative: "after", vanishesAtZero: true, wakes: true } },

  // Boon of Fluid Forms, Shapechanger: dnd5e transforms and gives the temporary Hit Points; the proficiencies with gear are kept too
  // (the data's list missed them). The end after 1 hour or at 0 temporary Hit Points, and the equipment, are the GM's.
  "boon-of-fluid-forms": {
    dataFixes: [{ path: "system.activities.tnz42h5Qh1tTK9dt.settings.keep", from: ["mental", "saves", "skills", "languages", "class", "spells", "type", "hp"],
      value: ["mental", "saves", "skills", "languages", "class", "spells", "type", "hp", "gearProf"] }]
  }
  // Sled Dog: nothing to declare (Bite's Prone by size and Pack Tactics are the Core's own); played only.
});
