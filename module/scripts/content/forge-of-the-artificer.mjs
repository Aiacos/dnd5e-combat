/**
 * Eberron: Forge of the Artificer, official premium module `dnd-forge-artificer` 2.0.0: declarations for its feats, the Artificer's
 * features and those of its subclasses, two species traits, one spell, two magic items and the features of its creatures, keyed
 * on the module's identifiers. Activity and effect ids are read from the module's packs (`options`, `items`, `actors`); the
 * creature features, whose items carry no identifier of their own or share one, are bound in content/sources.mjs (prefix `efa-`).
 * Values and identifiers only: nothing of the book's text.
 */

export const FORGE_OF_THE_ARTIFICER = Object.freeze({
  // ---- Feats ----
  // Aberrant Dragonmark: After a failed Constitution save the bearer is offered the feat's reaction die, added to the total; the feat's one long-rest
  // use pays for it.
  "aberrant-dragonmark": {
    rollBonus: { activity: "YX4AZokwMKxkmXs6", on: ["save"], abilities: ["con"] },
    dataFixes: [
      { path: "system.activities.YX4AZokwMKxkmXs6.consumption.targets", from: [], value: [{ type: "itemUses", value: "1" }] },
      {
        path: "system.activities.aK8PGlVRd7LqK0gE.consumption.targets",
        from: [{ type: "itemUses", value: "1" }, { type: "hitDice", target: "largest", value: "1" }],
        value: [{ type: "hitDice", target: "largest", value: "1" }]
      },
      {
        path: "system.activities.sgkP7k9KXARWFCRd.consumption.targets",
        from: [{ type: "itemUses", value: "1" }, { type: "hitDice", target: "smallest", value: "1" }],
        value: [{ type: "hitDice", target: "smallest", value: "1" }]
      }
    ]
  },
  // Greater Aberrant Mark: The use of the Aberrant Dragonmark feat comes back on a Short Rest too.
  "greater-aberrant-mark": { regainOnShortRest: ["aberrant-dragonmark"] },
  // Greater Mark of Handling: The command takes only a Beast or a Monstrosity.
  "greater-handling": { targets: { types: ["beast", "monstrosity"] } },
  // Greater Mark of Warding: Before a hostile attack roll aimed at the bearer, or at a creature the bearer sees within 30 ft, the bearer may spend a
  // use and its Reaction for Disadvantage on it.
  "greater-warding": {
    triggers: [
      {
        on: "enemyAttacks",
        if: { any: [{ "target.isSelf": true }, { "target.nearSelf": { distance: 30, units: "ft" }, "self.seesTarget": true }] },
        do: [{ type: "use", activity: "OCRu1ygKpnRDNk2P" }, { type: "disadvantage" }]
      }
    ]
  },
  // Mark of Sentinel: When an adjacent ally takes damage from an attack, the bearer may spend the guardian reaction: the two trade squares and the
  // bearer takes that damage.
  "mark-sentinel": {
    triggers: [
      {
        on: "allyIsDamaged",
        if: { "activity.isAttack": true, "target.nearSelf": { distance: 5, units: "ft" }, "target.isSelf": false, "self.seesTarget": true },
        do: [{ type: "use", activity: "w3tGc2nw2JehIbXc", target: "target" }, { type: "interpose" }]
      }
    ],
    swapPlaces: { activity: "w3tGc2nw2JehIbXc", teleport: true }
  },
  // ---- Class and subclass features ----
  // Artificer 11, Spell-Storing Item: The stored-spell cast activity gets a use count of two per point of the artificer's Intelligence modifier,
  // two at least, instead of a flat ten.
  "spell-storing-item": { dataFixes: [{ path: "system.activities.366lWSoyJhOQVMR1.uses.max", from: "10", value: "max(2, 2 * @abilities.int.mod)" }] },
  // Artificer 20, Soul of Artifice: Dropping to 0 Hit Points without dying, the artificer is asked whether to use Cheat Death; yes plays its heal and
  // the artificer stands at 20 Hit Points.
  "soul-of-artifice": { atZero: { activity: "k3npdfdvnyNijhx8" } },
  // Artificer 7, Flash of Genius: Offers the artificer, after a failed save or check by itself or a creature within 30 ft, the feature's Reaction
  // adding its roll to the total.
  "flash-of-genius": { rollBonus: { activity: "bNm07lCl2t08mOyh", on: ["save", "check"], others: { range: 30, units: "ft" } } },
  // Alchemist 15, Chemical Mastery: on its own turn, once, 2d8 Force added to an Artificer spell's acid, fire or poison damage roll without an
  // area. The Resistances and the Poisoned Immunity come from the item's own Trait advancement.
  "chemical-mastery": {
    triggers: [
      {
        on: "preDamageRoll",
        oncePerTurn: true,
        if: {
          "activity.classSpell": "artificer",
          "activity.dealsType": ["acid", "fire", "poison"],
          "source.onOwnTurn": true,
          "activity.areaShape": null
        },
        do: [{ type: "damage", formula: "2d8", damageType: "force" }]
      }
    ]
  },
  // Alchemist 5, Alchemical Savant: Adds the Intelligence modifier (at least 1) as one extra part, once per cast, to the first acid, fire or poison
  // damage roll of a spell the artificer casts.
  "alchemical-savant": {
    triggers: [
      {
        on: "preDamageRoll",
        oncePerCast: true,
        if: { "activity.isSpell": true, "activity.dealsType": ["acid", "fire", "poison"], not: { "activity.enchantedBy": "alchemical-savant" } },
        do: [{ type: "damage", formula: "max(1, @abilities.int.mod)", damageType: "weapon" }]
      }
    ]
  },
  // Artillerist 3, Eldritch Cannon: The cannon stays out of the turn order, is removed at 0 Hit Points, and goes after one hour.
  "eldritch-cannon": { summon: { initiative: "none", vanishesAtZero: true, lasts: { value: 1, units: "hour" } } },
  // Artillerist 5, Arcane Firearm: A d8 of the spell's own damage type joins one damage roll of each Artificer spell its bearer casts, once per cast.
  "arcane-firearm": {
    triggers: [
      {
        on: "preDamageRoll",
        oncePerCast: true,
        if: { "activity.isSpell": true, "activity.classSpell": "artificer" },
        do: [{ type: "damage", formula: "1d8", damageType: "weapon" }]
      }
    ]
  },
  // Battle Smith 15, Improved Defender: The summoned defender gets an upgraded deflect option: its Reaction gives the foe's roll Disadvantage and
  // hits that foe with the feature's Force damage.
  "improved-defender": {
    triggers: [
      {
        on: "enemyAttacks",
        reactor: "summon",
        summonedBy: "steel-defender",
        if: { "source.nearSelf": { distance: 5, units: "ft" }, "target.isSelf": false, "self.seesSource": true },
        do: [{ type: "use", activity: "088GWwOazZFEahqh", target: "source" }, { type: "disadvantage" }]
      }
    ],
    untypedDamage: "force"
  },
  // Battle Smith 3, Steel Defender: The defender joins a running combat right after its maker, a new one sends the earlier away, and it goes if the
  // maker dies.
  "steel-defender": { summon: { initiative: "after", replaces: true, vanishesWithCaster: true } },
  // Battle Smith 9, Arcane Jolt: On an attack that hits, the artificer is offered the extra Force damage for one use of the feature, once per turn.
  "arcane-jolt": { hitRider: { damage: "0hcKJHtmBWEpsMcJ", oncePerTurn: true } },
  // Cartographer 3, Adventurer's Atlas: Making a new set of maps removes every map the previous use handed out, on all creatures of the scene.
  "adventurers-atlas": { endsWhen: { reused: true } },
  // Cartographer 3, Mapping Magic: The jump takes its bearer to a free space up to 10 feet away, and no farther.
  "mapping-magic": { teleport: { distance: 10, units: "ft" } },
  // Cartographer 5, Guided Precision: Damage taken asks for no Concentration save while Faerie Fire is the only spell the artificer concentrates on.
  "guided-precision": { keepsConcentration: ["faerie-fire"] },
  // Cartographer 9, Ingenious Movement: Using the feature's reaction opens the engine's 30-foot self-teleport, checked for range, a free square and
  // sight.
  "ingenious-movement": { teleport: { distance: 30, units: "ft", activity: "aTFKuncx16tOHiMD" } },
  // ---- Species traits ----
  // Khoravar, Lethargy Resilience: A failed engine-resolved save whose effect would make the bearer Unconscious, or keep it so, is offered as a
  // success, paid with the trait's use.
  "lethargy-resilience": { rollBonus: { activity: "oKnBduKxskIea7te", on: ["save"], statuses: ["unconscious"], succeed: true } },
  // Warforged, Construct Resilience: The bearer rolls with Advantage a saving throw against anything that would give the Poisoned condition.
  "construct-resilience": { saveAdvantage: ["poisoned"] },
  // ---- Spells ----
  // Homunculus Servant: The homunculus joins a running combat right after its caster, and casting again removes the earlier one.
  "homunculus-servant": { summon: { initiative: "after", replaces: true } },
  // ---- Magic items ----
  // Boots of the Winding Path: Using the boots lets the wearer pick a destination at once and teleports them there, up to 15 feet away.
  "boots-of-the-winding-path": { teleport: { distance: 15, units: "ft" } },
  // Repulsion Shield: When a melee attack from an adjacent creature hits the bearer of the held shield, its Repulse reaction is offered and spends a
  // charge.
  "repulsion-shield": {
    triggers: [
      {
        on: "isHit",
        if: { "activity.isMelee": true, "target.within": { distance: 5, units: "ft" } },
        do: [{ type: "use", activity: "3gSdu9dIv7WqWQI4", target: "source" }]
      }
    ]
  },
  // ---- Creature features ----
  // Cannith Artificer, Battering Mace: The mace's Prone effect lands only on a creature of Large size or below; Huge and Gargantuan ones just take
  // the damage.
  "efa-cannith-artificer-battering-mace": { effectsIf: { "target.sizeAtMost": "lg" } },
  // Daask Bruiser, Smackback: Hurt by an adjacent creature, the bruiser may spend its Reaction on a melee strike with its own attack against that
  // attacker.
  "efa-daask-bruiser-smackback": {
    triggers: [
      { on: "isDamaged", if: { "target.within": { distance: 5, units: "ft" } }, do: [{ type: "use", target: "source", weapon: true }] },
      { on: "isDamaged", do: [{ type: "use", activity: "j3fUGsDS8HiP3s8O" }] }
    ]
  },
  // Dreaming Dark Infiltrator, Mind Curse: A creature carrying the item's Cursed effect rolls its attacks against the infiltrator that placed it with
  // Disadvantage.
  "efa-dreaming-dark-infiltrator-mind-curse": {
    triggers: [
      {
        on: "preAttackRoll",
        via: "effect",
        fromEffect: "10BIFpH7mRVbppNi",
        if: { "source.hasEffectFromTarget": "efa-dreaming-dark-infiltrator-mind-curse" },
        do: [{ type: "disadvantage" }]
      }
    ]
  },
  // Dreaming Dark Mindkiller, Primal Fear: While this fear lasts the target may use its action or its Bonus Action on a turn, never both.
  "efa-dreaming-dark-mindkiller-primal-fear": { actionOrBonus: ["5ldz7PrCaeBRLFrv"] },
  // Emerald Claw Commander, Flail: The hit's marker effect on the target lasts until the start of the user's next turn.
  "efa-emerald-claw-commander-flail": { effectEnds: { "5tU8QIJ1KsF9mHgV": "casterTurnStart" } },
  // Emerald Claw Knight, Flail: The hit's marker effect on the target lasts until the start of the user's next turn.
  "efa-emerald-claw-knight-flail": { effectEnds: { c8HN3vGkZvO9asBp: "casterTurnStart" } },
  // Kundarak Warden, Arcane Whip: A whip hit knocks its target Prone only when that target is Medium or smaller; a Large or bigger one keeps
  // standing.
  "efa-kundarak-warden-arcane-whip": { effectsIf: { "target.sizeAtMost": "med" } },
  // Lyrandar Scion, Thunderbolt: The Deafened effect of the attack lands only when the hit is a critical one; an ordinary hit deals its damage alone.
  "efa-lyrandar-scion-thunderbolt": { effectsIf: { "hit.critical": true } },
  // Medani Inquisitive, Crooked Staff: The variant attack carrying the extra radiant dice is refused (forceable) against a target that is not already
  // lying Prone.
  "efa-medani-inquisitive-crooked-staff": {
    targets: { requires: { any: [{ not: { "activity.id": "s3vzbCzZmeEwxgJE" } }, { "target.hasStatus": "prone" }] } }
  },
  // Medani Inquisitive, Inquisitive Eye: The inquisitive rolls its attacks with Advantage against a creature carrying its mark, that creature cannot
  // hide from it nor use Invisible against it, and a new use ends the old mark.
  "efa-medani-inquisitive-inquisitive-eye": {
    endsWhen: { reused: true },
    knownToOrigin: true,
    triggers: [{ on: "preAttackRoll", if: { "target.hasEffectFrom": "efa-medani-inquisitive-inquisitive-eye" }, do: [{ type: "advantage" }] }]
  },
  // Medani Inquisitive, Spontaneous Barrier: When the medani or a seen ally is hit, the reaction is offered; taken, it spends the use and the hit is
  // judged again with 2 more AC.
  "efa-medani-inquisitive-spontaneous-barrier": {
    triggers: [
      { on: "isHit", do: [{ type: "use", activity: "MD4aICoWG0wDP78Q" }, { type: "penalty", formula: "2" }] },
      {
        on: "allyIsHit",
        if: { "target.isSelf": false, "self.seesTarget": true },
        do: [{ type: "use", activity: "MD4aICoWG0wDP78Q", target: "target" }, { type: "penalty", formula: "2" }]
      }
    ]
  },
  // Orien Enforcer, Lightning Cage: A creature that fails the save gets an engine mark barring its Reactions; the mark ends when the enforcer's
  // following turn ends.
  "efa-orien-enforcer-lightning-cage": {
    effectEnds: { "mark:efa-orien-enforcer-lightning-cage": "casterTurnEnd" },
    triggers: [
      { on: "failedSave", do: [{ type: "mark", mark: "efa-orien-enforcer-lightning-cage", label: "Marque.SansReaction", seconds: 12 }] }
    ]
  },
  // Sentinel Marshal, Longsword: A creature the longsword hits rolls its own next attack with Disadvantage, which spends the effect; left unspent,
  // the effect is removed as the marshal's turn begins.
  "efa-sentinel-marshal-longsword": {
    effectEnds: { IzI1zdIszog5y8Ct: "casterTurnStart" },
    triggers: [
      {
        on: "preAttackRoll",
        via: "effect",
        fromEffect: "IzI1zdIszog5y8Ct",
        if: { "source.hasEffect": "efa-sentinel-marshal-longsword" },
        do: [{ type: "disadvantage" }, { type: "consume", side: "source" }]
      }
    ]
  },
  // Sivis Scribe, Words of Reason: Allies within 10 feet of the scribe carry an aura copy that gives them Advantage on saves against Charmed or
  // Frightened; the copy is lifted while the scribe is Incapacitated.
  "efa-sivis-scribe-words-of-reason": {
    aura: {
      radius: 10,
      units: "ft",
      affects: "ally",
      includeSelf: false,
      changes: [
        { key: "flags.dnd5e-combat.saveAdvantage.charmed", value: "true", type: "override" },
        { key: "flags.dnd5e-combat.saveAdvantage.frightened", value: "true", type: "override" }
      ]
    }
  },
  // Steel Defender, Deflect Attack: When a hostile creature beside the defender attacks someone else, the defender is offered its Reaction before the
  // roll, and taking it gives that roll Disadvantage.
  "efa-steel-defender-deflect-attack": {
    triggers: [
      {
        on: "enemyAttacks",
        if: { "source.nearSelf": { distance: 5, units: "ft" }, "target.isSelf": false, "self.seesSource": true },
        do: [{ type: "use", activity: "11kJk1v3IUKw2UvM" }, { type: "disadvantage" }]
      }
    ]
  },
  // Tarkanan Marauder, Aberrant Strike: On a hit with this attack the engine offers the item's 6d6 force activity in its on-hit window; taken, those
  // dice join the hit's damage roll.
  "efa-tarkanan-marauder-aberrant-strike": { hitRider: { damage: "u6ZdgEsZ8pNqL2hz", item: "efa-tarkanan-marauder-aberrant-strike" } },
  // Tharashk Hunter, Mark of Tharashk: Hunter rolls with Advantage against the creature it marked, Invisible does not shield that creature from it,
  // and a new mark ends the old one.
  "efa-tharashk-hunter-mark-of-tharashk": {
    endsWhen: { reused: true },
    knownToOrigin: true,
    triggers: [{ on: "preAttackRoll", if: { "target.hasEffectFrom": "efa-tharashk-hunter-mark-of-tharashk" }, do: [{ type: "advantage" }] }]
  },
  // Vadalis Heir, Lunar Wisp: A creature struck by the wisp carries an engine mark that makes it glow dimly for 10 ft and suspends any invisibility
  // it has; the mark drops when the heir's following turn is over.
  "efa-vadalis-heir-lunar-wisp": {
    effectEnds: { "mark:efa-vadalis-heir-lunar-wisp": "casterTurnEnd" },
    light: { on: "effect", dim: 10, units: "ft" },
    revealsInvisible: true,
    triggers: [{ on: "hit", do: [{ type: "mark", mark: "efa-vadalis-heir-lunar-wisp", label: "Marque.Lueur", seconds: 12 }] }]
  },
  // Vadalis Heir, Spur Beast: Using the feature on a Beast records an order in its turn budget: its next weapon attack during this turn is paid with
  // its Reaction rather than an action; a non-Beast target raises a type warning.
  "efa-vadalis-heir-spur-beast": { commandStrike: { activity: "qQU6m36m5S6FPTIn" }, targets: { types: ["beast"] } },
  // Vulkoori Venom Priest, Intensify Poison: Inside the priest's area only creatures currently Poisoned take the poison damage; every other creature
  // caught in it is left unaffected.
  "efa-vulkoori-venom-priest-intensify-poison": { targets: { unaffectedIf: { not: { "target.hasStatus": "poisoned" } } } }
});
