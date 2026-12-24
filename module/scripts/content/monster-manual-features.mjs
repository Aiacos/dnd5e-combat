/**
 * Monster Manual 2024, official premium module `dnd-monster-manual`, second lot: declarations for the features of its creatures
 * that content/monsters.mjs does not carry. Activity and effect ids are read from the module's packs; every feature is bound in
 * content/sources.mjs under an identifier of its own (prefix `xmm-`), because its item shares an identifier or carries none.
 * Values and identifiers only: nothing of the book's text.
 */

export const MONSTER_MANUAL_FEATURES = Object.freeze({
  // ---- Creature features ----
  // Abominable Yeti, Fear of Fire: Fire damage taken puts the trait's effect on the yeti, filled with Disadvantage on its attacks and checks, ending
  // when its next turn ends.
  "xmm-abominable-yeti-fear-of-fire": {
    effectChanges: {
      DlLIQcFMyuDN66X0: [
        { key: "system.abilities.str.attack.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.str.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.dex.attack.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.dex.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.con.attack.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.con.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.int.attack.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.int.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.wis.attack.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.wis.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.cha.attack.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.cha.check.roll.mode", type: "add", value: "-1" }
      ]
    },
    effectEnds: { DlLIQcFMyuDN66X0: "bearerTurnEnd" },
    onDamageTaken: { types: ["fire"], effect: "DlLIQcFMyuDN66X0" }
  },
  // Adult Brass Dragon, Blazing Light: After the legendary use, the next spell up to level 3 the dragon casts that turn needs no slot and no action,
  // so the out-of-turn cast raises no budget issue.
  "xmm-adult-brass-dragon-blazing-light": { freeCast: { activity: "nDYA7LhyZoOMrX6k", maxLevel: 3 } },
  // Adult Copper Dragon, Giggling Magic: A failed save now places the item's d6 penalty effect on the target, lasting until the end of the target's
  // next turn.
  "xmm-adult-copper-dragon-giggling-magic": {
    choice: { pool: { Ttrajc4RC5Ut7pkj: ["kJRvXVPZ8vkRrrsa"] } },
    effectEnds: { kJRvXVPZ8vkRrrsa: "bearerTurnEnd" }
  },
  // Adult Gold Dragon, Banish: A creature that fails the save is taken off the battlefield until the dragon's next turn starts, then comes back.
  "xmm-adult-gold-dragon-banish": { banishes: ["u5H85me3idut0t3u"] },
  // Air Elemental, Whirlwind: A failed save also shoves the target 20 feet away from the elemental; a success halves the damage.
  "xmm-air-elemental-whirlwind": {
    saveDamage: { GQzr4EMMm6kkZVdC: "half" },
    triggers: [{ on: "failedSave", do: [{ type: "move", mode: "push", distance: 20, units: "ft" }] }]
  },
  // Ancient Black Dragon, Cloud of Insects: The effect of the failed save gives its Disadvantage on rolls to keep Concentration, and lasts through
  // the target's next turn.
  "xmm-ancient-black-dragon-cloud-of-insects": {
    effectChanges: { owuEyJBslYKvxqeX: [{ key: "system.attributes.concentration.roll.mode", type: "add", value: "-1" }] }
  },
  // Ancient Brass Dragon, Sleep Breath: The sleep lasts ten minutes rather than the item's one, and a neighbour can spend its action to wake the
  // sleeper.
  "xmm-ancient-brass-dragon-sleep-breath": { effectDurations: { eiPsvHBjVi4pRHqJ: { seconds: 600 } } },
  // Ancient Copper Dragon, Giggling Magic: A failed Charisma save now places the Giggling effect, with a d8 penalty in place of the data's d6, kept
  // until the bearer's following turn is over.
  "xmm-ancient-copper-dragon-giggling-magic": {
    choice: { pool: { Ttrajc4RC5Ut7pkj: ["3W5EIHf9CRJQ3NyK"] } },
    effectChanges: {
      "3W5EIHf9CRJQ3NyK": [
        { key: "system.bonuses.abilities.check", type: "add", value: "-1d8", replace: true },
        { key: "system.bonuses.msak.attack", type: "add", value: "-1d8", replace: true },
        { key: "system.bonuses.mwak.attack", type: "add", value: "-1d8", replace: true },
        { key: "system.bonuses.rsak.attack", type: "add", value: "-1d8", replace: true },
        { key: "system.bonuses.rwak.attack", type: "add", value: "-1d8", replace: true }
      ]
    },
    effectEnds: { "3W5EIHf9CRJQ3NyK": "bearerTurnEnd" }
  },
  // Ancient Gold Dragon, Banish: A creature that fails the save is taken off the battlefield until the dragon's next turn starts, then comes back.
  "xmm-ancient-gold-dragon-banish": { banishes: ["u5H85me3idut0t3u"] },
  // Animal Lord, Animal Spirit: Asks which single rider goes on, gives the lord Advantage against its marked prey, gives the swarm rider Disadvantage
  // on attacks and checks, and times each rider end.
  "xmm-animal-lord-animal-spirit": {
    choice: { effects: "one" },
    effectChanges: {
      EaYfvxJPLJ2Ko434: [
        { key: "system.abilities.str.attack.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.str.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.dex.attack.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.dex.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.con.attack.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.con.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.int.attack.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.int.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.wis.attack.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.wis.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.cha.attack.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.cha.check.roll.mode", type: "add", value: "-1" }
      ]
    },
    effectEnds: { ERS5n6nHszCnoySl: "casterTurnStart", EaYfvxJPLJ2Ko434: "bearerTurnEnd" },
    triggers: [
      {
        on: "preAttackRoll",
        via: "effect",
        fromEffect: "ERS5n6nHszCnoySl",
        if: { "target.hasEffectFrom": { item: "xmm-animal-lord-animal-spirit", effect: "ERS5n6nHszCnoySl" } },
        do: [{ type: "advantage" }]
      }
    ]
  },
  // Animated Rug of Smothering, Smother: The rug holds a single victim: smothering a new creature releases the earlier one, its blinding and
  // restraint ending with the hold.
  "xmm-animated-rug-of-smothering-smother": { grapples: { one: true } },
  // Arch-hag, Witch Strike: Witch Strike spares any designated creature that carries none of this hag's three curses (Crackling Wave, Tongue
  // Twister, Spiteful Escape).
  "xmm-arch-hag-witch-strike": {
    targets: {
      unaffectedIf: {
        not: {
          any: [
            { "target.hasEffectFrom": "crackling-wave" },
            { "target.hasEffectFrom": "tongue-twister" },
            { "target.hasEffectFrom": "xmm-arch-hag-tongue-twister" },
            { "target.hasEffectFrom": "spiteful-escape" },
            { "target.hasEffectFrom": "xmm-arch-hag-spiteful-escape" }
          ]
        }
      }
    }
  },
  // Arch-hag, Spiteful Escape: The curse the escape leaves behind now imposes Disadvantage on every ability check and saving throw of each creature
  // it lands on.
  "xmm-arch-hag-spiteful-escape": {
    effectChanges: {
      WP7LXEByRHwDlUE8: [
        { key: "system.abilities.str.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.str.save.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.dex.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.dex.save.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.con.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.con.save.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.int.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.int.save.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.wis.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.wis.save.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.cha.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.cha.save.roll.mode", type: "add", value: "-1" }
      ]
    }
  },
  // Arch-hag, Tongue Twister: A creature under this curse fails every spell that needs a Verbal component; the curse lasts through its next turn.
  "xmm-arch-hag-tongue-twister": { effectEnds: { OkNZyIHwZr7dfnSZ: "bearerTurnEnd" }, spellFailure: { chance: 100, component: "vocal" } },
  // Balor, Lightning Blade: A landed blade leaves an engine mark on the target that bars its Reactions; the mark falls away when the balor's next
  // turn begins.
  "xmm-balor-lightning-blade": {
    effectEnds: { "mark:xmm-balor-lightning-blade": "casterTurnStart" },
    noReactions: true,
    triggers: [{ on: "hit", do: [{ type: "mark", mark: "xmm-balor-lightning-blade", label: "Lecture.Mecanique.restrictions", seconds: 6 }] }]
  },
  // Bandit Crime Lord, Deadly Aim: Using the bonus action leaves a mark on the crime lord that gives Advantage to its first attack roll, spent by
  // that roll and gone at the end of the turn.
  "xmm-bandit-crime-lord-deadly-aim": {
    trace: { activity: "oI8gFVB2khxtZ9Mg", show: true },
    triggers: [
      {
        on: "preAttackRoll",
        via: "effect",
        if: { any: [{ "source.hasEffect": "deadly-aim" }, { "source.hasEffect": "xmm-bandit-crime-lord-deadly-aim" }] },
        do: [{ type: "advantage" }, { type: "consume", side: "source" }]
      },
      { on: "endOfTurn", via: "effect", do: [{ type: "remove", currentTurn: true }] }
    ]
  },
  // Banshee, Deathly Wail: A Deafened creature in the area is left out of the wail, beside the Constructs and Undead the engine already spares.
  "xmm-banshee-deathly-wail": {
    targets: {
      unaffectedIf: { any: [{ "target.creatureType": "construct" }, { "target.creatureType": "undead" }, { "target.hasStatus": "deafened" }] }
    }
  },
  // Bearded Devil, Infernal Glaive: A failed Con save after a glaive hit leaves an engine wound mark (one minute) on a creature not already wounded;
  // at each start of its turn the bearer takes the item's 1d10 wound activity.
  "xmm-bearded-devil-infernal-glaive": {
    triggers: [
      {
        on: "failedSave",
        if: { not: { "target.hasMark": "xmm-bearded-devil-infernal-wound" } },
        do: [{ type: "mark", mark: "xmm-bearded-devil-infernal-wound", label: "Lecture.Mecanique.turnDamage", seconds: 60 }]
      },
      {
        on: "startOfTurn",
        via: "effect",
        fromMark: "xmm-bearded-devil-infernal-wound",
        do: [{ type: "damage", to: "bearer", activity: "IS4utGV80LpDrjvt" }]
      }
    ]
  },
  // Black Pudding, Dissolving Pseudopod: The armor penalty is placed only on a target that wears armor.
  "xmm-black-pudding-dissolving-pseudopod": { effectsIf: { "target.wearsArmor": true } },
  // Black Pudding, Split: Offers the Split reaction also the moment the pudding drops to half its hit points, beside the damage-type window the
  // engine reads from the text.
  "xmm-black-pudding-split": {
    triggers: [
      { on: "isDamaged", if: { "damage.hasType": ["lightning", "slashing"] }, do: [{ type: "use", activity: "zoXFSgzmWq8frUjI" }] },
      { on: "becomesBloodied", do: [{ type: "use", activity: "zoXFSgzmWq8frUjI" }] }
    ]
  },
  // Blob of Annihilation, Decay: Only creatures carrying the swallow effect of this blob's own Engulf are hurt; any other creature aimed at is left
  // untouched.
  "xmm-blob-of-annihilation-decay": { targets: { unaffectedIf: { not: { "target.hasEffectFrom": "engulf" } } } },
  // Bugbear Stalker, Abduct: The creature moves a creature it is grappling, whatever its size, at no extra cost of movement.
  "xmm-bugbear-stalker-abduct": { grappleSize: { dragFree: 5 } },
  // Bugbear Warrior, Abduct: The creature moves a creature it is grappling, whatever its size, at no extra cost of movement.
  "xmm-bugbear-warrior-abduct": { grappleSize: { dragFree: 5 } },
  // Bulette Pup, Leap: Once on each of its turns the creature may jump up to 30 feet for 10 feet of movement, whatever its Strength.
  "xmm-bulette-pup-leap": { jump: { fixed: { distance: 30, cost: 10 } } },
  // Bulette, Leap: Once on each of its turns the creature may jump up to 30 feet for 10 feet of movement, whatever its Strength.
  "xmm-bulette-leap": { jump: { fixed: { distance: 30, cost: 10 } } },
  // Bullywug Bog Sage, Leap: Once on each of its turns the creature may jump up to 30 feet for 10 feet of movement, whatever its Strength.
  "xmm-bullywug-bog-sage-leap": { jump: { fixed: { distance: 30, cost: 10 } } },
  // Bullywug Warrior, Leap: Once on each of its turns the creature may jump up to 30 feet for 10 feet of movement, whatever its Strength.
  "xmm-bullywug-warrior-leap": { jump: { fixed: { distance: 30, cost: 10 } } },
  // Chain Devil, Unnerving Gaze: The fear ends at the end of the turn it was imposed in.
  "xmm-chain-devil-unnerving-gaze": { effectEnds: { BheOE4RU2wcG94yl: "currentTurnEnd" } },
  // Clay Golem, Hasten: After using it, the golem's movement provokes no opportunity attacks.
  "xmm-clay-golem-hasten": { noOpportunity: "afterUse" },
  // Cloaker, Attach: The attached creature can spend its action on a DC 14 Strength (Athletics) check to remove the cloaker's Blinded attachment.
  "xmm-cloaker-attach": { actionEnds: { m1rBdxxAM8FGk5gI: { by: "bearer", roll: "check" } }, escapeCheck: { ability: "str", skill: "ath", dc: 14 } },
  // Couatl, Constrict: A creature larger than Medium is left unaffected by the constriction: no save, no damage, no grapple.
  "xmm-couatl-constrict": { targets: { unaffectedIf: { not: { "target.sizeAtMost": "med" } } } },
  // Darkmantle, Crush: The covered creature can spend its action on a DC 13 Strength (Athletics) check to pull the darkmantle off, removing the
  // Blinded and suffocating effect.
  "xmm-darkmantle-crush": { actionEnds: { xoOyjbkZSz44HMbD: { by: "bearer", roll: "check" } }, escapeCheck: { ability: "str", skill: "ath", dc: 13 } },
  // Darkmantle, Darkness Aura: The aura's zone carries magical darkness of its own radius, which goes when the zone goes.
  "xmm-darkmantle-darkness-aura": { light: { on: "area", darkness: true }, magical: true },
  // Death Slaad, Chaos Blade: Whichever rolled condition lands ends as the slaad's next turn starts.
  "xmm-death-slaad-chaos-blade": {
    effectEnds: {
      "1vrQDUhLrUP4jRKw": "casterTurnStart",
      Nx6syaxPX3i62Lja: "casterTurnStart",
      ccUmT0yvSuG8yECl: "casterTurnStart",
      Cqw097SSxXrnYYKh: "casterTurnStart"
    }
  },
  // Dire Worg, Dreadful Howl: The fear ends when the worg's following turn begins; a save halves the damage.
  "xmm-dire-worg-dreadful-howl": { saveDamage: { xToMbcg9i9oSf06f: "half" } },
  // Dracolich, Terrifying Presence: The fear ends when the target's following turn ends; a save avoids the damage.
  "xmm-dracolich-terrifying-presence": { saveDamage: { SVb8yS9ewkeZpP2R: "none" } },
  // Dracolich, Life Suppression: Every other creature within the item's 60-foot template of the dracolich carries a marker copy and cannot regain hit
  // points while it stays there.
  "xmm-dracolich-life-suppression": {
    aura: { affects: "any", includeSelf: false, changes: [{ key: "flags.das-rulepack.lifeSuppression", value: "1", type: "override" }] },
    blocksHealing: true
  },
  // Elemental Cataclysm, Cataclysmic Event: The Freezing Waves speed loss ends when the victim's own next turn ends, instead of lingering after it.
  "xmm-elemental-cataclysm-cataclysmic-event": { effectEnds: { YxxqpVEPwR9cjFhe: "bearerTurnEnd" } },
  // Elemental Cultist, Elemental Claw: When the claw hits a Medium or smaller creature, the cultist may shove it as far as 10 feet directly away, the
  // distance picked in the engine's window.
  "xmm-elemental-cultist-elemental-claw": {
    triggers: [{ on: "hit", if: { "target.sizeAtMost": "med" }, do: [{ type: "move", mode: "push", distance: 10, units: "ft", upTo: true }] }]
  },
  // Elephant, Trample: A creature that is not Prone is left unaffected by the trample: no save, no damage.
  "xmm-elephant-trample": { targets: { unaffectedIf: { not: { "target.hasStatus": "prone" } } } },
  // Ettercap, Web Strand: A creature larger than Large is left unaffected by the web strand: no save, no restraint.
  "xmm-ettercap-web-strand": { targets: { unaffectedIf: { not: { "target.sizeAtMost": "lg" } } } },
  // Ettin, Morningstar: The marker placed by a hit expires when the target's following turn ends.
  "xmm-ettin-morningstar": { effectEnds: { "1SUTrOeGym7HuWxB": "bearerTurnEnd" } },
  // Faerie Dragon Youth, Euphoria Breath: The Incapacitated condition lasts until the end of the target's next turn.
  "xmm-faerie-dragon-youth-euphoria-breath": { effectEnds: { hv7my3sOURYES70U: "bearerTurnEnd" } },
  // Flumph, Prone Deficiency: While the trait's Incapacitated effect is on the flumph, it repeats the item's Dexterity save at each of its turn ends;
  // a success removes the effect.
  "xmm-flumph-prone-deficiency": { triggers: [{ on: "endOfTurn", via: "effect", fromEffect: "SUf1iDoWmclRnYZf", do: [{ type: "resave" }] }] },
  // Galeb Duhr, Avalanche Slam: A hit with the charge variant of the slam knocks a Large or smaller target Prone.
  "xmm-galeb-duhr-avalanche-slam": {
    triggers: [{ on: "hit", if: { "activity.id": "M8ntOH8iSnEUaYhj", "target.sizeAtMost": "lg" }, do: [{ type: "status", status: "prone" }] }]
  },
  // Giant Ape, Leap: Once on each of its turns the creature may jump up to 30 feet for 10 feet of movement, whatever its Strength.
  "xmm-giant-ape-leap": { jump: { fixed: { distance: 30, cost: 10 } } },
  // The four Rampage entries read Bloodied at the hit (`attackHits`), before the damage: read after it (`dealsDamage`), a blow that takes the
  // foe under half its Hit Points would open the offer too.
  // Giant Hyena, Rampage: After the hyena damages a foe that carries Bloodied, it is offered the feature for its Bonus Action; using it spends the
  // daily use and grants half its Speed of extra movement.
  "xmm-giant-hyena-rampage": {
    movesAfter: { item: "xmm-giant-hyena-rampage", disengage: false },
    triggers: [
      {
        on: "attackHits",
        free: true,
        if: { "source.hasStatus": "bloodied" },
        do: [{ type: "use", activity: "BnHr5C9OxhQv8tBC", target: "self", cost: "bonus" }]
      }
    ]
  },
  // Giant Octopus, Tentacles: The octopus holds a single creature at a time: a fresh grapple by its tentacles releases whoever they held before.
  "xmm-giant-octopus-tentacles": { grapples: { one: true } },
  // Giant Octopus, Ink Cloud: The ink zone laid by the reaction blocks sight through it and is removed after one minute of world time.
  "xmm-giant-octopus-ink-cloud": { obscures: true, zoneLasts: { seconds: 60 } },
  // Gibbering Mouther, Aberrant Ground: The zone the feature lays around the creature is Difficult Terrain.
  "xmm-gibbering-mouther-aberrant-ground": { difficultTerrain: {} },
  // Gnoll Demoniac, Rampage: When the gnoll demoniac hurts a foe that carries Bloodied, it is offered the feature on its Bonus Action; taking it
  // spends one daily use and grants half its Speed as extra movement.
  "xmm-gnoll-demoniac-rampage": {
    movesAfter: { item: "xmm-gnoll-demoniac-rampage", disengage: false },
    triggers: [
      {
        on: "attackHits",
        free: true,
        if: { "source.hasStatus": "bloodied" },
        do: [{ type: "use", activity: "BnHr5C9OxhQv8tBC", target: "self", cost: "bonus" }]
      }
    ]
  },
  // Gnoll Fang of Yeenoghu, Rampage: When the gnoll fang hurts a foe that carries Bloodied, it is offered the feature on its Bonus Action; taking it
  // spends one daily use and grants half its Speed as extra movement.
  "xmm-gnoll-fang-of-yeenoghu-rampage": {
    movesAfter: { item: "xmm-gnoll-fang-of-yeenoghu-rampage", disengage: false },
    triggers: [
      {
        on: "attackHits",
        free: true,
        if: { "source.hasStatus": "bloodied" },
        do: [{ type: "use", activity: "BnHr5C9OxhQv8tBC", target: "self", cost: "bonus" }]
      }
    ]
  },
  // Gnoll Pack Lord, Incite Rampage: Using the action on a targeted creature lets that creature's next weapon attack this turn be paid with its
  // Reaction instead of its action.
  "xmm-gnoll-pack-lord-incite-rampage": { commandStrike: { activity: "KFhSwaFqmCUTBUTF" } },
  // Gnoll Pack Lord, Rampage: When the pack lord hurts a foe carrying Bloodied, it is offered the feature on its Bonus Action; taking it spends one
  // of the two daily uses and grants half its Speed as extra movement.
  "xmm-gnoll-pack-lord-rampage": {
    movesAfter: { item: "xmm-gnoll-pack-lord-rampage", disengage: false },
    triggers: [
      {
        on: "attackHits",
        free: true,
        if: { "source.hasStatus": "bloodied" },
        do: [{ type: "use", activity: "BnHr5C9OxhQv8tBC", target: "self", cost: "bonus" }]
      }
    ]
  },
  // Goblin Hexer, Jinx: When a visible attacker hits the hexer, its Reaction forces the attacker's Wisdom save; on a failure the hit is turned into a
  // miss.
  "xmm-goblin-hexer-jinx": {
    triggers: [
      {
        on: "isHit",
        if: { "target.seesSource": true },
        do: [{ type: "use", activity: "02KFzL9fElzyHOIT", target: "source" }, { type: "miss", ifSourceFails: true }]
      }
    ]
  },
  // Gray Slaad, Chaos Claw: Whichever condition the hit leaves fades when the slaad begins its next turn.
  "xmm-gray-slaad-chaos-claw": {
    effectEnds: {
      Ev7mKTcyL79IvYBB: "casterTurnStart",
      GG2jzWkmTiuYWWe3: "casterTurnStart",
      HH52pF3Z9b4C4iZI: "casterTurnStart",
      W0SCayTqq4bANpBF: "casterTurnStart"
    }
  },
  // Green Slaad, Chaos Staff: Whichever condition the hit leaves fades when the slaad begins its next turn.
  "xmm-green-slaad-chaos-staff": {
    effectEnds: {
      "9CkIM0lfUxFcSVdQ": "casterTurnStart",
      DUCZE6k2kWwLpGrC: "casterTurnStart",
      RwBlO4hYb5kHF0mi: "casterTurnStart",
      XvK15FUAxn9Piwpm: "casterTurnStart"
    }
  },
  // Grell, Abduct: The creature moves a creature it is grappling, whatever its size, at no extra cost of movement.
  "xmm-grell-abduct": { grappleSize: { dragFree: 5 } },
  // Gulthias Blight, Life-Draining Root: A Gargantuan creature is out of reach of the roots: the use leaves it unaffected, with no save, damage,
  // grapple or drain.
  "xmm-gulthias-blight-life-draining-root": { targets: { unaffectedIf: { not: { "target.sizeAtMost": "huge" } } } },
  // Haunting Revenant, Invitation: A creature that fails the save is moved into the revenant's space, carried along whenever the revenant moves, and
  // let out when the revenant dies.
  "xmm-haunting-revenant-invitation": { swallow: true },
  // Haunting Revenant, Object Slam: The slam is rolled with Advantage against a target standing inside the revenant's own space.
  "xmm-haunting-revenant-object-slam": {
    triggers: [{ on: "preAttackRoll", if: { "target.sharesSpaceWithSource": true }, do: [{ type: "advantage" }] }]
  },
  // Haunting Revenant, Haunted Zone: When a hostile caster stands in the revenant's own squares, the spell gate offers the trait's Constitution save
  // against that caster, at no Reaction cost; a failed save wastes the spell.
  "xmm-haunting-revenant-haunted-zone": {
    triggers: [
      {
        on: "castsSpell",
        if: { "target.sharesSpaceWithSource": true },
        free: true,
        do: [{ type: "use", activity: "xmF8v1o2HyVyepb6", target: "source", free: true }]
      }
    ]
  },
  // Hook Horror, Hook: A hook hit shoves a Large or smaller creature one square away from the hook horror.
  "xmm-hook-horror-hook": {
    triggers: [
      {
        on: "hit",
        if: { "activity.id": "HP0PRe5sNXTOzaD1", "target.sizeAtMost": "lg" },
        do: [{ type: "move", mode: "push", distance: 5, units: "ft" }]
      }
    ]
  },
  // Horned Devil, Infernal Tail: A failed save gives an unwounded target a one-minute engine mark; while it lasts, each of its turns opens with the
  // item's own 3d6 hit point loss activity.
  "xmm-horned-devil-infernal-tail": {
    triggers: [
      {
        on: "failedSave",
        if: { not: { "target.hasMark": "xmm-horned-devil-infernal-wound" } },
        do: [{ type: "mark", mark: "xmm-horned-devil-infernal-wound", label: "Lecture.Mecanique.turnDamage", seconds: 60 }]
      },
      {
        on: "startOfTurn",
        via: "effect",
        fromMark: "xmm-horned-devil-infernal-wound",
        do: [{ type: "damage", to: "bearer", activity: "zZfCQ0IeJZCjPLzE" }]
      }
    ]
  },
  // Incubus, Nightmare: A target at 20 hit points or fewer that fails the save sleeps and takes no damage; above that it takes the damage and does
  // not sleep. Another creature can spend its action to wake the sleeper.
  "xmm-incubus-nightmare": {
    actionEnds: { Di6rSDXgFkxAGsFE: { by: "other", verb: "wake" } },
    hpTiers: [{ atMost: 20, damage: false }, { effects: [] }]
  },
  // Intellect Devourer, Steal Body: Only an incapacitated Small or Medium humanoid or beast at 10 hit points or less is affected; any other creature
  // gets no save and no effect.
  "xmm-intellect-devourer-steal-body": {
    targets: {
      types: ["humanoid", "beast"],
      unaffectedIf: {
        any: [
          { not: { "target.hasStatus": ["incapacitated", "paralyzed", "petrified", "stunned", "unconscious"] } },
          { not: { "target.hpAtMost": 10 } },
          { not: { "target.sizeAtMost": "med" } },
          { "target.sizeAtMost": "tiny" }
        ]
      }
    }
  },
  // Invisible Stalker, Vortex: At the start of each stalker turn every creature it holds takes 2d6 thunder; the held creature also carries Silenced,
  // so the engine refuses its verbal spells until the grapple ends.
  "xmm-invisible-stalker-vortex": { effectStatuses: { fWPQye4Mr7VNbX9J: ["silenced"] }, grappleDamage: { formula: "2d6", damageType: "thunder" } },
  // Juvenile Shadow Dragon, Living Shadow: The trait's resistances turn on only while the juvenile dragon's token stands in dim light or darkness,
  // and off in bright light.
  "xmm-juvenile-shadow-dragon-living-shadow": {
    effectWhile: { boNhrUtzyo91oCNw: { if: { light: ["dim", "dark"] } } },
    drawsOnEnd: { MmYLSlBTwu1FC8UR: "Compendium.dnd-ravenloft-horrors-within.tables.RollTable.rhwShadowsWillqh" },
    effectEnds: { MmYLSlBTwu1FC8UR: "bearerTurnStart" },
    gmAlert: { key: "OmbreVivante" },
    onNatural1: { activity: "zitGmITljzBRXTkm" }
  },
  // Kraken, Fling: The engine's legality window flags (forceable) a Fling aimed at a creature the kraken is not grappling, or one bigger than Large.
  "xmm-kraken-fling": { targets: { requires: { "target.grappledBySource": true, "target.sizeAtMost": "lg" } } },
  // Kraken, Toxic Ink: The blinding and poisoning end when the kraken's next turn ends.
  "xmm-kraken-toxic-ink": { effectEnds: { "6eeusiffMtDU3C3c": "casterTurnEnd" } },
  // Lacedon Ghoul, Claw: The paralysis is placed only on a target that is neither an Undead nor an elf.
  "xmm-lacedon-ghoul-claw": {
    effectsIf: { not: { any: [{ "target.creatureType": "undead" }, { "target.creatureSubtype": "elf" }, { "target.hasFeature": "elf" }] } }
  },
  // Lizardfolk Sovereign, Charge: Used, the feature gives the creature its Speed again for the turn, as a Dash does.
  "xmm-lizardfolk-sovereign-charge": { basicActions: { Y2IncZu5BjB42z7l: "dash" } },
  // Magmin, Ignited Illumination: Used, the feature sets the creature ablaze: bright light for 10 feet and dim light for 10 more; used again, it puts
  // the light out.
  "xmm-magmin-ignited-illumination": { carriedLight: { bright: 10, dim: 20, units: "ft" } },
  // Marilith, Constrict: A creature bigger than Medium cannot be taken by the tail at all: no save, no damage and no grapple.
  "xmm-marilith-constrict": { targets: { unaffectedIf: { not: { "target.sizeAtMost": "med" } } } },
  // Mimic, Pseudopod: Ability checks made to escape the mimic's grapple are rolled with Disadvantage.
  "xmm-mimic-pseudopod": { inescapable: true },
  // Mimic, Adhesive (Object Form Only): A Gargantuan creature is left out when the mimic's adhesion places its Grappled effect; Huge or smaller ones
  // are held.
  "xmm-mimic-adhesive-object-form-only": { targets: { unaffectedIf: { not: { "target.sizeAtMost": "huge" } } } },
  // Myconid Adult, Sun Sickness: In sunlight the creature has Disadvantage on its attack rolls, ability checks and saving throws.
  "xmm-myconid-adult-sun-sickness": {
    rollDisadvantage: { on: ["check", "save"], if: { "self.inSunlight": true } },
    triggers: [{ on: "preAttackRoll", if: { "source.inSunlight": true }, do: [{ type: "disadvantage" }] }]
  },
  // Myconid Sovereign, Sun Sickness: In sunlight the creature has Disadvantage on its attack rolls, ability checks and saving throws.
  "xmm-myconid-sovereign-sun-sickness": {
    rollDisadvantage: { on: ["check", "save"], if: { "self.inSunlight": true } },
    triggers: [{ on: "preAttackRoll", if: { "source.inSunlight": true }, do: [{ type: "disadvantage" }] }]
  },
  // Myconid Sprout, Sun Sickness: In sunlight the creature has Disadvantage on its attack rolls, ability checks and saving throws.
  "xmm-myconid-sprout-sun-sickness": {
    rollDisadvantage: { on: ["check", "save"], if: { "self.inSunlight": true } },
    triggers: [{ on: "preAttackRoll", if: { "source.inSunlight": true }, do: [{ type: "disadvantage" }] }]
  },
  // Ochre Jelly, Split: Offers the jelly's Split reaction also when its hit points first fall to half or less, next to the damage-type window the
  // engine already reads from the text.
  "xmm-ochre-jelly-split": {
    triggers: [
      { on: "isDamaged", if: { "damage.hasType": ["lightning", "slashing"] }, do: [{ type: "use", activity: "zoXFSgzmWq8frUjI" }] },
      { on: "becomesBloodied", do: [{ type: "use", activity: "zoXFSgzmWq8frUjI" }] }
    ]
  },
  // Octopus, Ink Cloud: The octopus is offered its reaction as soon as an adjacent foe finishes a turn.
  "xmm-octopus-ink-cloud": {
    triggers: [{ on: "enemyTurnEnd", if: { "source.nearSelf": { distance: 5, units: "ft" } }, do: [{ type: "use", activity: "1MiIPcVuCpfgBIkS" }] }]
  },
  // Phase Spider, Bite: The poison is placed only on a target the bite reduces to 0 hit points, and that target is stable.
  "xmm-phase-spider-bite": {
    effectsIf: { "target.atZero": true },
    stableAtZero: true,
    dataFixes: [
      {
        path: "system.activities.HGj6XiyMgBSN8Qmt.damage.parts",
        from: [{ number: 1, denomination: 10, bonus: "@mod", types: [] }],
        value: [{ custom: { enabled: false, formula: "" }, number: 1, denomination: 10, bonus: "@mod", types: ["piercing"], scaling: { number: 1 } }]
      }
    ],
    drain: true
  },
  // Piercer, Drop: A creature that passes the Dexterity save against the falling piercer takes no damage at all.
  "xmm-piercer-drop": { saveDamage: { yaKOcl4gDETLWHTE: "none" } },
  // Pixie Wonderbringer, Faerie Dust: Whichever of the two conditions lands on a hit now drops off as soon as the wonderbringer begins its following
  // turn.
  "xmm-pixie-wonderbringer-faerie-dust": { effectEnds: { CfdgxlE2FD4F1rL6: "casterTurnStart", IYnaRAbPSikYHp99: "casterTurnStart" } },
  // Pixie, Faerie Dust: Whichever of the two conditions lands on a hit now drops off as soon as the pixie begins its following turn.
  "xmm-pixie-faerie-dust": { effectEnds: { CfdgxlE2FD4F1rL6: "casterTurnStart", IYnaRAbPSikYHp99: "casterTurnStart" } },
  // Poltergeist, Telekinetic Thrust: A failed save also shoves the target 30 feet away from the user.
  "xmm-poltergeist-telekinetic-thrust": {
    saveDamage: { qHeMp7n2VPHtGbDS: "none" },
    triggers: [{ on: "failedSave", do: [{ type: "move", mode: "push", distance: 30, units: "ft" }] }],
    magical: true
  },
  // Psychic Gray Ooze, Pseudopod: The effect of the hit gives its Disadvantage on Intelligence saves, and lasts through the ooze's next turn.
  "xmm-psychic-gray-ooze-pseudopod": {
    effectChanges: { uAcaFivCVfeE0M25: [{ key: "system.abilities.int.save.roll.mode", type: "add", value: "-1" }] }
  },
  // Red Slaad, Injecting Claw: The curse from the chained save lands only on a Humanoid that does not already carry a curse from this claw.
  "xmm-red-slaad-injecting-claw": { effectsIf: { "target.creatureType": "humanoid", not: { "target.hasEffect": "xmm-red-slaad-injecting-claw" } } },
  // Revenant, Vow of Revenge: A new use of the curse activity removes the Cursed effect the revenant placed earlier, so only the newest target stays
  // cursed.
  "xmm-revenant-vow-of-revenge": { endsWhen: { reused: true } },
  // Roper, Tentacle: The grappled target is also poisoned for as long as the grapple holds.
  "xmm-roper-tentacle": { effectStatuses: { KxcWsIHohpNmagLJ: ["poisoned"] } },
  // Sahuagin Baron, Fiendish Blood: The curse placed on a failed save ends at its bearer's rest, and while it lasts the bearer gets nothing from
  // being Invisible.
  "xmm-sahuagin-baron-fiendish-blood": { effectsExpire: "shortRest", revealsInvisible: true },
  // Scout Captain, Aim: After aiming, the creature's next attack roll of the turn is rolled with Advantage, once; the aim is lost when its turn ends.
  "xmm-scout-captain-aim": {
    trace: { activity: "MzsKDH0S7g3jTm6M", show: true },
    triggers: [
      { on: "preAttackRoll", via: "effect", do: [{ type: "advantage" }, { type: "consume", side: "source" }] },
      { on: "endOfTurn", via: "effect", do: [{ type: "remove" }] }
    ]
  },
  // Shadow Demon, Light Sensitivity: In bright light the creature has Disadvantage on its ability checks.
  "xmm-shadow-demon-light-sensitivity": { rollDisadvantage: { on: ["check"], if: { "self.inBrightLight": true } } },
  // Shadow Dragon, Veil of Shadow: Using the feature also takes the Hide action for the dragon, as its Shadow Stealth would.
  "xmm-shadow-dragon-veil-of-shadow": { basicActions: { ODogaJU4TRqxPSNo: "hide" } },
  // Shadow Dragon, Living Shadow: The trait's Resistance is in force only while the creature stands in dim light or darkness.
  "xmm-shadow-dragon-living-shadow": {
    effectWhile: { vWSmU9Sd32bvyapm: { if: { light: ["dim", "dark"] } } },
    drawsOnEnd: { MmYLSlBTwu1FC8UR: "Compendium.dnd-ravenloft-horrors-within.tables.RollTable.rhwShadowsWillqh" },
    effectEnds: { MmYLSlBTwu1FC8UR: "bearerTurnStart" },
    gmAlert: { key: "OmbreVivante" },
    onNatural1: { activity: "zitGmITljzBRXTkm" }
  },
  // Sphinx of Secrets, Curse of the Riddle: A cursed creature rolls ability checks and attack rolls with Disadvantage, and can spend an action on a
  // check to end the curse.
  "xmm-sphinx-of-secrets-curse-of-the-riddle": {
    actionEnds: { o3kMU2qdbpxqwgk3: { by: "bearer", roll: "check" } },
    effectChanges: {
      o3kMU2qdbpxqwgk3: [
        { key: "system.abilities.str.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.dex.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.con.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.int.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.wis.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.cha.check.roll.mode", type: "add", value: "-1" }
      ]
    },
    triggers: [{ on: "preAttackRoll", via: "effect", fromEffect: "o3kMU2qdbpxqwgk3", do: [{ type: "disadvantage" }] }]
  },
  // Sphinx of Wonder, Burst of Ingenuity: The sphinx is offered a flat +2 for its own checks and failed saves, and for a failed save or check of any
  // creature it sees within 30 ft; its Reaction and a daily use are spent.
  "xmm-sphinx-of-wonder-burst-of-ingenuity": {
    rollBonus: { activity: "AyYipNx3cFaXA0LU", on: ["save", "check"], formula: "2", others: { range: 30, units: "ft" } }
  },
  // Swarm of Stirges, Swarm of Proboscises: The hit grapples only a Medium or smaller target that stands in the swarm's own space.
  "xmm-swarm-of-stirges-swarm-of-proboscises": { effectsIf: { "target.sizeAtMost": "med", "target.sharesSpaceWithSource": true } },
  // Tarrasque, World-Shaking Movement: The shock wave knocks Prone only creatures of Medium size or below; Large and bigger ones in the emanation
  // keep standing.
  "xmm-tarrasque-world-shaking-movement": { targets: { unaffectedIf: { not: { "target.sizeAtMost": "med" } } } },
  // Treant, Animate Trees: An animated tree acts right after the treant in combat, and stops being animate when the treant dies or after a day.
  "xmm-treant-animate-trees": { summon: { initiative: "after", vanishesWithCaster: true, lasts: { value: 1, units: "day" } }, magical: true },
  // Tree Blight, Grasping Root: On a failed save the victim is dragged two squares toward the blight, and while held it takes the root damage as each
  // of its turns begins.
  "xmm-tree-blight-grasping-root": {
    triggers: [
      { on: "startOfTurn", via: "effect", do: [{ type: "damage", to: "bearer", activity: "ZfTdvK7PuLzxKtZw" }] },
      { on: "failedSave", do: [{ type: "move", mode: "pull", distance: 10, units: "ft" }] }
    ]
  },
  // Triceratops, Gore: After a straight run of 20 ft or more at a Large or Huge target, a gore hit adds 2d8 piercing and knocks it Prone.
  "xmm-triceratops-gore": {
    triggers: [
      {
        on: "hit",
        if: { "source.chargedFeet": 20, "target.sizeAtMost": "huge", not: { "target.sizeAtMost": "med" } },
        do: [{ type: "damage", formula: "2d8", damageType: "piercing" }, { type: "status", status: "prone" }]
      }
    ]
  },
  // Ultroloth, Hypnotic Gaze: The stun lasts until the ultroloth begins its next turn; a successful save takes no damage.
  "xmm-ultroloth-hypnotic-gaze": { saveDamage: { Sc5RbdImboeEd4zt: "none" } },
  // Umber Hulk, Confusing Gaze: A creature carrying the gaze's effect has no Bonus Action in its turn budget while the effect lasts.
  "xmm-umber-hulk-confusing-gaze": { noBonus: "gzHNXahLJHrxZ6Wd" },
  // Vampire Nightbringer, Sunlight Hypersensitivity: When its turn begins while standing in sunlight, the vampire is hit by the trait's own radiant
  // damage activity.
  "xmm-vampire-nightbringer-sunlight-hypersensitivity": {
    triggers: [
      { on: "preAttackRoll", if: { "source.inSunlight": true }, do: [{ type: "disadvantage" }] },
      { on: "startOfTurn", if: { "self.inSunlight": true }, do: [{ type: "damage", to: "self", activity: "rufjkuIgCP6hfvX5" }] }
    ]
  },
  // Vampire Spawn, Bite: A creature that is not Grappled, Incapacitated or Restrained is left unaffected by the bite: no save, no damage, no drain.
  "xmm-vampire-spawn-bite": {
    targets: {
      unaffectedIf: {
        not: { any: [{ "target.hasStatus": "grappled" }, { "target.hasStatus": "incapacitated" }, { "target.hasStatus": "restrained" }] }
      }
    },
    dataFixes: [
      {
        path: "system.activities.HGj6XiyMgBSN8Qmt.damage.parts",
        from: [{ number: 1, denomination: 10, bonus: "@mod", types: [] }],
        value: [{ custom: { enabled: false, formula: "" }, number: 1, denomination: 10, bonus: "@mod", types: ["piercing"], scaling: { number: 1 } }]
      }
    ]
  },
  // Vampire, Bite (Bat or Vampire Form Only): The bite's save activity leaves a creature that is not Grappled, Incapacitated or Restrained
  // unaffected: no save, no damage, no drain.
  "xmm-vampire-bite-bat-or-vampire-form-only": {
    targets: { unaffectedIf: { "activity.id": "ngPzlEI5pVSdBv86", not: { "target.hasStatus": ["grappled", "incapacitated", "restrained"] } } },
    dataFixes: [
      {
        path: "system.activities.HGj6XiyMgBSN8Qmt.damage.parts",
        from: [{ number: 1, denomination: 10, bonus: "@mod", types: [] }],
        value: [{ custom: { enabled: false, formula: "" }, number: 1, denomination: 10, bonus: "@mod", types: ["piercing"], scaling: { number: 1 } }]
      }
    ]
  },
  // Violet Fungus Necrohulk, Spore Bomb: Half damage on a save; the poison lasts until the necrohulk begins its next turn.
  "xmm-violet-fungus-necrohulk-spore-bomb": { saveDamage: { cmFbJQhqZiLBF9Ij: "half" } },
  // Violet Fungus Necrohulk, Absorb Body: The grafting save spares a creature bigger than Medium or smaller than Small, and the graft effect gives
  // Disadvantage on Constitution saves.
  "xmm-violet-fungus-necrohulk-absorb-body": {
    effectChanges: { Z9dVR5kgA8vzELCo: [{ key: "system.abilities.con.save.roll.mode", type: "add", value: "-1" }] },
    targets: { unaffectedIf: { "activity.id": "YqWqaRXxaKFCH6P8", any: [{ not: { "target.sizeAtMost": "med" } }, { "target.sizeAtMost": "tiny" }] } }
  },
  // Warrior Commander, Greatsword: A creature the sword hits rolls its next attack with Disadvantage, once, until the warrior's next turn starts.
  "xmm-warrior-commander-greatsword": {
    effectEnds: { DPJJ4qoB0tc83kMg: "casterTurnStart" },
    triggers: [
      { on: "preAttackRoll", via: "effect", fromEffect: "DPJJ4qoB0tc83kMg", do: [{ type: "disadvantage" }, { type: "consume", side: "source" }] }
    ]
  },
  // Warrior Commander, Counterattack: The +4 to AC of this reaction holds for the triggering attack only, not for the rest of the round.
  "xmm-warrior-commander-counterattack": { forOneAttack: true },
  // Will-o'-Wisp, Vanish: The invisibility placed by this feature also ends right after the wisp uses an activity that imposes a saving throw, as its
  // life-draining bonus action does.
  "xmm-will-o-wisp-vanish": { breaksOn: ["attack", "forcesSave"] },
  // Worg, Bite: A bite that lands marks its victim; whoever next rolls to attack that creature gets Advantage and uses the mark up, and an unused
  // mark is gone once the worg's turn comes back.
  "xmm-worg-bite": {
    effectEnds: { "mark:xmm-worg-bite": "casterTurnStart" },
    triggers: [
      { on: "hit", do: [{ type: "mark", mark: "xmm-worg-bite", label: "Marque.Designe", seconds: 6 }] },
      {
        on: "preAttackRoll",
        via: "effect",
        fromMark: "xmm-worg-bite",
        if: { "target.hasMark": "xmm-worg-bite" },
        do: [{ type: "advantage" }, { type: "consume", side: "target" }]
      }
    ],
    dataFixes: [
      {
        path: "system.activities.HGj6XiyMgBSN8Qmt.damage.parts",
        from: [{ number: 1, denomination: 10, bonus: "@mod", types: [] }],
        value: [{ custom: { enabled: false, formula: "" }, number: 1, denomination: 10, bonus: "@mod", types: ["piercing"], scaling: { number: 1 } }]
      }
    ],
    drain: true
  },
  // Yeti, Fear of Fire: Taking fire damage puts the trait's effect on the yeti, filled with Disadvantage on its attacks and ability checks, and it
  // lasts until its next turn is over.
  "xmm-yeti-fear-of-fire": {
    effectChanges: {
      DlLIQcFMyuDN66X0: [
        { key: "system.abilities.str.attack.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.str.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.dex.attack.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.dex.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.con.attack.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.con.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.int.attack.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.int.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.wis.attack.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.wis.check.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.cha.attack.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.cha.check.roll.mode", type: "add", value: "-1" }
      ]
    },
    effectEnds: { DlLIQcFMyuDN66X0: "bearerTurnEnd" },
    onDamageTaken: { types: ["fire"], effect: "DlLIQcFMyuDN66X0" }
  }
});
