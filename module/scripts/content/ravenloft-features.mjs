/**
 * Ravenloft: The Horrors Within, official premium module `dnd-ravenloft-horrors-within` 2.0.0: a second lot on top of
 * content/ravenloft.mjs (the options) and content/monsters.mjs: one Domain feature, one Patron feature, two Dark Gifts and the
 * features of the module's creatures, keyed on the module's identifiers. Activity and effect ids are read from the module's packs
 * (`options`, `actors`); the creature features, whose items carry no identifier of their own or share one, are bound in
 * content/sources.mjs (prefix `rhw-`). Values and identifiers only: nothing of the book's text.
 */

export const RAVENLOFT_FEATURES = Object.freeze({
  // ---- Class and subclass features ----
  // Grave Domain 17, Divine Reaper: When a hostile creature the cleric sees drops to 0 within 60 feet, Keeper of Souls is offered at no Reaction cost
  // and heals the cleric, spending the feature's single use.
  "divine-reaper": {
    triggers: [
      {
        on: "seesDrop",
        free: true,
        if: { "target.allied": false, "source.nearSelf": { distance: 60, units: "ft" } },
        do: [{ type: "use", activity: "pUr8uamxX6DHwfFE", target: "self", free: true }]
      }
    ],
    dataFixes: [{ path: "system.activities.pUr8uamxX6DHwfFE.consumption.targets", from: [], value: [{ type: "itemUses", value: "1" }] }]
  },
  // Shadow Sorcery 6, Beasts of Ill Omen: A new beast summoned through one of this feature's casts dismisses the beast an earlier cast through that
  // same activity left on the scene.
  "beasts-of-ill-omen": { summon: { initiative: "after", replaces: true } },
  // ---- Magic items ----
  // Soul Trinkets: Right after Sneak Attack damage on the rogue's turn, offers the trinket's necrotic activity against a second creature within 30 ft
  // of the first, spending one trinket.
  "soul-trinkets": { afterSneak: { activity: "mikmeE5kQxnQ9IcN", radius: 30, units: "ft" } },
  // Wayfarer Spirit: The speed effect the spirit places is removed as soon as its bearer has no temporary hit points left.
  "wayfarer-spirit": { endsWhen: { tempHpGone: true } },
  // ---- Creature features ----
  // Ankhtepot, Hand of Fate: A creature bigger than Large is out of reach of the legendary grip: no save, no force damage.
  "rhw-ankhtepot-hand-of-fate": { targets: { unaffectedIf: { not: { "target.sizeAtMost": "lg" } } } },
  // Azalin Rex, Paralyzing Touch: The paralysis from a hit lasts until the start of the user's next turn.
  "rhw-azalin-rex-paralyzing-touch": { effectEnds: { iJxItmUMR6CXmeJJ: "casterTurnStart" } },
  // Bodytaker Plant, Entrapping Pod: The pod reaches only a Large or smaller creature the plant holds, and its conditions end when the plant falls to
  // 0 HP.
  "rhw-bodytaker-plant-entrapping-pod": {
    endsWhen: { zeroHp: "caster" },
    targets: { unaffectedIf: { any: [{ "target.grappledBySource": false }, { not: { "target.sizeAtMost": "lg" } }] } }
  },
  // Bodytaker Plant, Transfer Harm: Taking the reaction when struck cuts the plant's damage from that hit in two. Partial: the engine cannot tell
  // whether a podling stands within 5 feet, so the window opens on every hit; the GM declines it without a podling, and deals the other half to the
  // podling by hand.
  "rhw-bodytaker-plant-transfer-harm": { triggers: [{ on: "isHit", do: [{ type: "use", activity: "MYpxFvLvGJwnLPfa" }, { type: "halve" }] }] },
  // Boneless, Smother: The boneless holds a single victim: wrapping a new creature lets the earlier one go, its blinding, restraint and suffocation
  // ending with the hold.
  "rhw-boneless-smother": { grapples: { one: true } },
  // Carrion Stalker, Stinger: The stinger's own attack roll gains Advantage against a creature that carries the carrion stalker's attachment mark.
  "rhw-carrion-stalker-stinger": {
    triggers: [
      {
        on: "preAttackRoll",
        if: { all: [{ "target.hasMark": "rhw-carrion-stalker-attached" }, { "activity.id": "eqlTEhsT2bqaze89" }] },
        do: [{ type: "advantage" }]
      }
    ]
  },
  // Carrion Stalker, Tentacle: A tentacle hit leaves an engine mark for the stalker's hold on that creature; the mark drops once the two tokens stand
  // more than 5 feet apart.
  "rhw-carrion-stalker-tentacle": {
    endsWhen: { apart: { distance: 5, units: "ft", at: "move" } },
    triggers: [{ on: "hit", do: [{ type: "mark", mark: "rhw-carrion-stalker-attached", label: "Marque.Attache" }] }]
  },
  // Chakuna, Barbed Spear: A creature already wounded by a barbed spear gets no second wound from a later hit, and magical healing closes the wound.
  "rhw-chakuna-barbed-spear": { effectsIf: { not: { "target.hasEffect": "rhw-chakuna-barbed-spear" } }, endsWhen: { healedByMagic: true } },
  // Cthulhu, Multiattack: Declares the Multiattack plan: three claw strikes, one of which may be traded for the Tentacle, plus one spell cast on top.
  "rhw-cthulhu-multiattack": {
    multiattackPlan: {
      options: [[{ n: 3, refs: ["name:eldritch claw"] }]],
      replace: [{ n: 1, refs: ["name:tentacle"], of: ["name:eldritch claw"] }],
      extra: [{ refs: ["name:befuddlement", "name:mind spike"] }]
    }
  },
  // Cthulhu, Warp: A failed save knocks a creature Prone only when it is Large or smaller; Huge and Gargantuan ones just take the damage.
  "rhw-cthulhu-warp": { effectsIf: { "target.sizeAtMost": "lg" } },
  // Overhanging Branches: An ally of the tree standing inside its own squares carries the item's Half Cover effect, removed as soon as it steps out.
  "rhw-deaths-head-tree-overhanging-branches": { aura: { radius: 1, units: "ft", affects: "ally", includeSelf: false, effect: "HgyNwLjHtjsyLMl2" } },
  // Dullahan, Headless Wail: Construct and Undead creatures are left out of the wail: no save, no psychic damage, no fright.
  "rhw-dullahan-headless-wail": { targets: { unaffectedIf: { any: [{ "target.creatureType": "construct" }, { "target.creatureType": "undead" }] } } },
  // Ebonbane, Multiattack: Declares the Multiattack plan so one of the three slashes may be traded for the possession feature inside the same action.
  "rhw-ebonbane-multiattack": {
    multiattackPlan: { options: [[{ n: 3, refs: ["name:darkflame slash"] }]], replace: [{ n: 1, refs: ["name:possess dead"] }] }
  },
  // Ebonbane, Possess Dead: The speed boost the possession places on the sword is removed by the engine as soon as the sword itself falls to 0 Hit
  // Points.
  "rhw-ebonbane-possess-dead": { endsWhen: { zeroHp: "bearer" } },
  // Bolster Allies: The empty advantage effect now grants Advantage on the bearer's first attack roll and is spent by it; both options end when the
  // bearer's following turn ends.
  "rhw-ez-davenir-bolster-allies": {
    effectEnds: { SQnh04Wj6bMowLmU: "bearerTurnEnd", aBPveEpwmonjJeco: "bearerTurnEnd" },
    triggers: [
      {
        on: "preAttackRoll",
        via: "effect",
        fromEffect: "SQnh04Wj6bMowLmU",
        if: { "source.hasEffect": "rhw-ez-davenir-bolster-allies" },
        do: [{ type: "advantage" }, { type: "consume", side: "source" }]
      }
    ]
  },
  // Curse of the All-Seeing Eye: Using the curse activity again removes every curse it placed before, so only the newest target keeps its
  // vulnerability.
  "rhw-ez-davenir-curse-of-the-all-seeing-eye": { endsWhen: { reused: true } },
  // Gallows Speaker, Howling Wind: The fear-and-deafness effect also carries the silenced status, which the engine's legality check reads to stop
  // spells needing a Verbal component.
  "rhw-gallows-speaker-howling-wind": { effectStatuses: { "49rXXBWDl0SA9G5G": ["silenced"] } },
  // Gallows Speaker, Aura of Violence: When the speaker's turn ends, its Wisdom save activity is played on every hostile creature within the 30-foot
  // aura; its own side is spared.
  "rhw-gallows-speaker-aura-of-violence": { emanation: { on: "ownTurnEnd", affects: "enemy" } },
  // Greater Star Spawn Emissary, Unearthly Bile: A gibbering mouther placed by the item's summon activity joins the running combat with an initiative
  // just below the emissary's, so it acts right after it.
  "rhw-greater-star-spawn-emissary-unearthly-bile": { summon: { initiative: "after" } },
  // Gug, Chew: The Restrained and half-cover effect this action leaves on a chewed creature is removed once the gug is down to 0 Hit Points.
  "rhw-gug-chew": { endsWhen: { zeroHp: "caster" } },
  // Harkon Lukas, Bite (Dire Wolf or Hybrid Form Only): The Cursed effect of the bite's follow-up save lands only on a humanoid; a humanoid that
  // saves is marked for a day, and while marked a failed save leaves it uncursed.
  "rhw-harkon-lukas-bite-dire-wolf-or-hybrid-form-only": {
    effectsIf: { "target.creatureType": "humanoid", not: { "target.hasMark": "immune:harkon-lukas-curse" } },
    triggers: [
      {
        on: "savedSave",
        if: { "target.creatureType": "humanoid" },
        do: [{ type: "mark", mark: "immune:harkon-lukas-curse", label: "Marque.Immunite", seconds: 86400 }]
      }
    ]
  },
  // Harkon Lukas, Multiattack: Declares the Multiattack plan by the sheet's own feature names: two swipes, one of which may be traded for the bite or
  // the performance.
  "rhw-harkon-lukas-multiattack": {
    multiattackPlan: {
      options: [[{ n: 2, refs: ["name:swipe (dire wolf or hybrid form only)", "identifier:swipe"] }]],
      replace: [
        {
          n: 1,
          refs: [
            "name:bite (dire wolf or hybrid form only)",
            "identifier:bite",
            "name:enthralling performance (humanoid form only)",
            "identifier:enthralling-performance"
          ]
        }
      ]
    }
  },
  // Inquisitor of the Mind Fire, Multiattack: Declares the Multiattack plan: three sword strikes or three Mind Fire uses, with one slot tradable for
  // a Hold Monster cast.
  "rhw-inquisitor-of-the-mind-fire-multiattack": {
    multiattackPlan: {
      options: [[{ n: 3, refs: ["name:silvered longsword"] }], [{ n: 3, refs: ["name:mind fire"] }]],
      replace: [{ n: 1, refs: ["name:hold monster"] }]
    }
  },
  // Inquisitor of the Sword, Metabolic Control: When its turn begins with 1 HP or more, the inquisitor plays the item's own 10-point heal and drops
  // one condition it carries.
  "rhw-inquisitor-of-the-sword-metabolic-control": {
    endsOwnConditions: {
      statuses: [
        "petrified",
        "stunned",
        "paralyzed",
        "unconscious",
        "restrained",
        "incapacitated",
        "blinded",
        "frightened",
        "charmed",
        "grappled",
        "poisoned",
        "deafened",
        "prone"
      ],
      at: "turnStart"
    },
    turnStartHeal: { activity: "UmkjEVB0DzLjPOGJ" }
  },
  // Ivan Dilisnya, Deadly Contraption: Whatever the save, the target carries a device mark; a willing 5-foot move deals the item's 1d8 slashing and
  // ends it, else it ends when Ivan's turn starts.
  "rhw-ivan-dilisnya-deadly-contraption": {
    effectEnds: { "mark:deadly-contraption": "casterTurnStart" },
    triggers: [
      { on: "failedSave", do: [{ type: "mark", mark: "deadly-contraption", label: "Marque.DegatsAuDeplacement", seconds: 6 }] },
      { on: "savedSave", do: [{ type: "mark", mark: "deadly-contraption", label: "Marque.DegatsAuDeplacement", seconds: 6 }] },
      {
        on: "movesWillingly",
        via: "effect",
        fromMark: "deadly-contraption",
        distance: { value: 5, units: "ft" },
        do: [{ type: "damage", to: "bearer", activity: "0C0jsxkYopdxtG9M" }, { type: "remove" }]
      }
    ]
  },
  // Ivan Dilisnya, Trapped Ground: The caltrops square stays on the map for one round and replays the item's Dexterity save on a creature walking in
  // or ending its turn there, once per turn. Partial: an area cannot end with its creator's turn yet, so this one goes at the change of round and
  // not at the end of Ivan's next turn.
  "rhw-ivan-dilisnya-trapped-ground": { triggers: [{ on: ["enter", "turnEnd"], do: [{ type: "replay" }] }], zoneLasts: { seconds: 6 } },
  // Loup Garou, Bite (Dire Wolf or Hybrid Form Only): The Cursed effect of the bite's follow-up save lands only on a humanoid; a humanoid that saves
  // is marked for a day, and while marked a failed save leaves it uncursed.
  "rhw-loup-garou-bite-dire-wolf-or-hybrid-form-only": {
    effectsIf: { "target.creatureType": "humanoid", not: { "target.hasMark": "immune:loup-garou-curse" } },
    triggers: [
      {
        on: "savedSave",
        if: { "target.creatureType": "humanoid" },
        do: [{ type: "mark", mark: "immune:loup-garou-curse", label: "Marque.Immunite", seconds: 86400 }]
      }
    ]
  },
  // Loup Garou, Multiattack: Declares the plan by the sheet's own identifiers: a pair of blade or claw strikes mixed freely, one of them swappable
  // for the bite.
  "rhw-loup-garou-multiattack": {
    multiattackPlan: { options: [[{ n: 2, refs: ["identifier:longsword", "identifier:rend"] }]], replace: [{ n: 1, refs: ["id:dWHvHc8hlpgJDz3f", "identifier:bite"] }] }
  },
  // Madam Eva, Apocalyptic Visions: The fear placed by a failed save lasts until the start of the user's next turn.
  "rhw-madam-eva-apocalyptic-visions": { effectEnds: { BwGRvan6HCMUjzCs: "casterTurnStart" } },
  // Madam Eva, Radiant Flame: The blindness from a hit lasts until the start of the user's next turn.
  "rhw-madam-eva-radiant-flame": { effectEnds: { NqUK4BzZvxMA9sK9: "casterTurnStart" } },
  // Violent Leap: In combat, using the leap charges 10 feet against the monster's movement for the turn, refused (forceable) when less is left.
  "rhw-mordenheims-monster-violent-leap": { usageLimits: { psGtgMiQRb04VSAx: { movement: { distance: 10, units: "ft" } } } },
  // Necrichor, Blood Puppeteering: The possession only takes hold of a creature at half its hit points or fewer, and it ends as soon as the possessed
  // creature drops to 0 hit points.
  "rhw-necrichor-blood-puppeteering": { effectsIf: { "target.bloodied": true }, endsWhen: { zeroHp: "bearer" } },
  // Priest of Osybus, Soul Tattoo: The shadow joins the fight right after the priest, a new use dismisses the previous shadow, and it leaves when the
  // priest dies or when it is reduced to 0 HP.
  "rhw-priest-of-osybus-soul-tattoo": { summon: { initiative: "after", replaces: true, vanishesWithCaster: true, vanishesAtZero: true } },
  // Ramya Vasavadan, Illusory Disguise: A creature frightened by the burst also rolls every saving throw with Disadvantage for as long as that fear
  // lasts.
  "rhw-ramya-vasavadan-illusory-disguise": {
    effectChanges: {
      q7Dlvc0CvkhxS34Z: [
        { key: "system.abilities.str.save.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.dex.save.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.con.save.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.int.save.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.wis.save.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.cha.save.roll.mode", type: "add", value: "-1" }
      ]
    }
  },
  // Ramya Vasavadan, Words of Silence: The curse placed on a failed save lasts until the end of the target's next turn.
  "rhw-ramya-vasavadan-words-of-silence": { effectEnds: { o2pdaKPiO93JrHkI: "bearerTurnEnd" } },
  // Relentless Nightmare, Multiattack: Declares the Multiattack plan by identifier: two spear attacks, one of which may be traded for the exhausting
  // gaze, whatever apostrophe the spear's name is written with.
  "rhw-relentless-nightmare-multiattack": {
    multiattackPlan: {
      options: [[{ n: 2, refs: ["identifier:haunters-spear", "name:haunter’s spear", "name:haunter's spear"] }]],
      replace: [{ n: 1, refs: ["identifier:exhausting-gaze", "name:exhausting gaze"] }]
    }
  },
  // Rudolph van Richten, Silver Sword Cane: The cane's Poisoned effect lands only on a critical hit, and the bearer loses it when it completes a long
  // rest.
  "rhw-rudolph-van-richten-silver-sword-cane": { effectsExpire: "longRest", effectsIf: { "hit.critical": true } },
  // Multiattack: Declares the plan: three bursts per Multiattack, one of which may be traded for a casting from her Spellcasting feature.
  "rhw-saidra-dhonaire-multiattack": {
    multiattackPlan: { options: [[{ n: 3, refs: ["name:necrotic burst"] }]], replace: [{ n: 1, refs: ["name:spellcasting"] }] }
  },
  // Shoggoth, Suction Burst: Holds the stun and deafness effect on the target through its own next turn, ending it when that turn is over.
  "rhw-shoggoth-suction-burst": { effectEnds: { wpXDGfPuQMjlX3nY: "bearerTurnEnd" } },
  // Strahd von Zarovich, Multiattack: Declares the Multiattack plan: two Death Strikes, one of which may be traded for his bite or a Fireball cast,
  // all inside the same action.
  "rhw-strahd-von-zarovich-multiattack": {
    multiattackPlan: {
      options: [[{ n: 2, refs: ["name:death strike"] }]],
      replace: [{ n: 1, refs: ["name:bite (bat or vampire form only)", "identifier:bite", "name:fireball", "identifier:fireball"] }]
    }
  },
  // Strigoi, Protective Swarm: The mosquito cloud stays as a zone on the strigoi: a creature it reaches, that walks in or that ends its turn inside
  // rolls the Con save again, at most once a turn.
  "rhw-strigoi-protective-swarm": { triggers: [{ on: ["enter", "turnEnd"], do: [{ type: "replay" }] }] },
  // Vampire Mind Flayer, Sunlight Hypersensitivity: When its turn begins while standing in sunlight, the creature is hit by the trait's own radiant
  // damage activity.
  "rhw-vampire-mind-flayer-sunlight-hypersensitivity": {
    triggers: [
      { on: "preAttackRoll", if: { "source.inSunlight": true }, do: [{ type: "disadvantage" }] },
      { on: "startOfTurn", if: { "self.inSunlight": true }, do: [{ type: "damage", to: "self", activity: "rufjkuIgCP6hfvX5" }] }
    ]
  },
  // Vampire Nosferatu, Sunlight Hypersensitivity: When its turn begins while standing in sunlight, the creature is hit by the trait's own radiant
  // damage activity.
  "rhw-vampire-nosferatu-sunlight-hypersensitivity": {
    triggers: [
      { on: "preAttackRoll", if: { "source.inSunlight": true }, do: [{ type: "disadvantage" }] },
      { on: "startOfTurn", if: { "self.inSunlight": true }, do: [{ type: "damage", to: "self", activity: "rufjkuIgCP6hfvX5" }] }
    ]
  },
  // Viktra Mordenheim, Syringe: The necrotic serum's effect, empty in the item data, now stops its bearer from regaining hit points.
  "rhw-viktra-mordenheim-syringe": { blocksHealing: ["Ozopxf6OO4DyLdBk"] },
  // Viktra Mordenheim, Bolster Inventions: When Viktra's turn ends, her heal activity grants its temporary hit points to friendly Constructs within
  // its 5-foot radius; other creatures and every creature while she is incapacitated get none.
  "rhw-viktra-mordenheim-bolster-inventions": {
    emanation: { on: "ownTurnEnd", activity: "mDsy1WKnpta30Zzg" },
    targets: {
      types: ["construct"],
      unaffectedIf: {
        any: [{ "target.allied": false }, { "source.hasStatus": ["incapacitated", "paralyzed", "petrified", "stunned", "unconscious"] }]
      }
    }
  },
  // Vladeska Drakov, Dreadful Impaling: The Wisdom save area of the legendary action spares Vladeska and creatures on her side; hostile creatures in
  // it are offered, checked in advance.
  "rhw-vladeska-drakov-dreadful-impaling": { zoneAffects: "enemy" },
  // Waxwork, Meltable: On fire damage the waxwork gets the item slowing effect, now also with Disadvantage on all six saves, lasting through its
  // following turn.
  "rhw-waxwork-meltable": {
    effectChanges: {
      "3R2OJyxpf7nK3yfG": [
        { key: "system.abilities.str.save.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.dex.save.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.con.save.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.int.save.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.wis.save.roll.mode", type: "add", value: "-1" },
        { key: "system.abilities.cha.save.roll.mode", type: "add", value: "-1" }
      ]
    },
    effectEnds: { "3R2OJyxpf7nK3yfG": "bearerTurnEnd" },
    onDamageTaken: { types: ["fire"], effect: "3R2OJyxpf7nK3yfG" }
  },
  // Wereraven, Beak (Raven or Hybrid Form Only): The curse from the beak's follow-up save lands only on a humanoid; a humanoid that saves is marked
  // immune for a day, and while marked a failed save leaves it uncursed.
  "rhw-wereraven-beak-raven-or-hybrid-form-only": {
    effectsIf: { "target.creatureType": "humanoid", not: { "target.hasMark": "immune:wereraven-curse" } },
    triggers: [
      {
        on: "savedSave",
        if: { "target.creatureType": "humanoid" },
        do: [{ type: "mark", mark: "immune:wereraven-curse", label: "Marque.Immunite", seconds: 86400 }]
      }
    ]
  },
  // Wereraven, Multiattack: Declares the Multiattack plan by the sheet's own items: a pair of claw or bow strikes mixed freely, one of which may be
  // traded for the beak.
  "rhw-wereraven-multiattack": {
    multiattackPlan: {
      options: [
        [
          {
            n: 2,
            refs: [
              "id:tcbEFIdU16LqgcPa",
              "identifier:scratch",
              "name:scratch",
              "id:f7u9YhzSWUjlUqp9",
              "identifier:shortbow",
              "name:shortbow (humanoid or hybrid form only)"
            ]
          }
        ]
      ],
      replace: [
        {
          n: 1,
          refs: [
            "id:ZNTd4mGBAzqn7jkw",
            "identifier:beak",
            "identifier:rhw-wereraven-beak-raven-or-hybrid-form-only",
            "name:beak (raven or hybrid form only)"
          ]
        }
      ]
    }
  },
  // Yithian, Mind Swap: Only Humanoids receive the hold; the stun waits until the hold is removed. A host dropped to 0 HP is freed.
  "rhw-yithian-mind-swap": {
    dropsEffects: ["JlZ1oQFInMVDgE5H"],
    effectThen: { "85JrJnm2V1v8ByrJ": "JlZ1oQFInMVDgE5H" },
    effectsIf: { "target.creatureType": "humanoid" },
    endsWhen: { zeroHp: "bearer" }
  }
});
