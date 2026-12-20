/**
 * Forgotten Realms: Heroes of Faerûn (`dnd-heroes-faerun` 2.1.1), lot F8, batch B1: feats with new moments and reaction windows.
 * Ids are read from the module's packs; played on the bench (tools/scenarios/faerun-f8-b1-*.mjs).
 */

// Lords' Alliance Agent: the two activities and the mark the data lacks. Inspiring Strike gives Heroic Inspiration to an ally (the
// `inspire` step); Reassert Honor's mark sits on the enemy that hurt an ally and gives the bearer Advantage on its next attack roll.
const STRIKE = "dasInspireStrik0";
const HONOR = "dasReassertHonr0";
const HONOR_MARK = "dasHonorMark0001";

/** A utility activity with no cost, used by a declaration. `affects` is the target type ("self" or one creature). */
const utility = (_id, name, affects, effects=[]) => ({
  _id, type: "utility", name, sort: 100000,
  activation: { type: "special", value: null, override: false, condition: "" },
  consumption: { scaling: { allowed: false }, spellSlot: false, targets: [] },
  uses: { spent: 0, recovery: [], max: "" }, range: { override: false, units: (affects === "self") ? "self" : "any" },
  target: { template: { contiguous: false, units: "ft", type: "" }, affects: (affects === "self") ? { choice: false, count: "", type: "self" }
    : { choice: false, count: "1", type: "creature", special: "" }, override: false, prompt: false },
  duration: { units: "inst", concentration: false, override: false }, effects: effects.map(_id => ({ _id })),
  roll: { prompt: false, visible: false, name: "", formula: "" }
});

// Tyro of the Gauntlet: the effect of Vigilant (written transferred and disabled in the data; the engine places it when Ready is taken).
const VIGILANT = "zpSGM6XvTaDTCMFw";

// Cult of the Dragon Initiate: Dragon's Terror (its activity and its Frightened effect), Inspired by Fear, and the shared 24-hour immunity.
const CULT_TERROR = "rAHXfll0UUPCdO7e";
const CULT_FRIGHTENED = "jSQuIMh5gK6vbvk2";
const CULT_FEAR_GIFT = "k8lZ0OQqHr9En6Rm";
const CULT_IMMUNE = "cdTerrorImmune01";
const TERROR_MARK = "immune:dragons-terror";

export const HEROES_OF_FAERUN_F8_B1 = Object.freeze({
  // Lords' Alliance Agent.
  //  - Inspiring Strike: once per turn, on a Critical Hit, the character may choose an ally within 30 feet who sees or hears it and lacks
  //    Heroic Inspiration, who gains it. A player's choice (a window, then the ally). The Critical Hit is read on the attack that just
  //    hit; the once-per-turn mark is the character's own, kept for any turn (not only its own: a reaction attack counts).
  //  - Reassert Honor: with no question (the text names no « can »), when a creature hostile to the character that it sees damages an ally
  //    within 5 feet of it, the enemy takes a mark; the character's next attack roll against it has Advantage and uses the mark up. The
  //    mark ends at the end of the character's next turn.
  "lords-alliance-agent": {
    dataFixes: [
      { path: `system.activities.${STRIKE}`, value: utility(STRIKE, "Inspiring Strike", "self") },
      { effect: HONOR_MARK, create: { name: "Reasserted Honor", type: "base", transfer: false, disabled: false, statuses: [], system: { changes: [] } } },
      { path: `system.activities.${HONOR}`, value: utility(HONOR, "Reassert Honor", "creature", [HONOR_MARK]) }
    ],
    effectEnds: { [HONOR_MARK]: "casterTurnEnd" },
    triggers: [
      { on: "attackHits", free: true, if: { "hit.isCritical": true, "self.inspiredThisTurn": false, "self.canInspire": true },
        do: [{ type: "use", activity: STRIKE, target: "self", free: true }, { type: "inspire", within: 30, units: "ft", perceives: true }] },
      { on: "allyIsDamaged", free: true, silent: true,
        if: { "source.hostileToSelf": true, "self.seesSource": true, "target.nearSelf": { distance: 5, units: "ft" }, "target.isSelf": false },
        do: [{ type: "use", activity: HONOR, target: "source", free: true }] },
      { on: "preAttackRoll", via: "effect", if: { "target.hasEffectFrom": "lords-alliance-agent" }, do: [{ type: "advantage" }, { type: "consume", side: "target" }] }
    ]
  },

  // Cult of the Dragon Initiate (and what it finishes on Dragonscarred, heroes-of-faerun-f3.mjs: the same mark).
  //  - Dragon's Terror: the Frightened effect lasts until the end of the character's next turn (the data ended it at the start of the target's).
  //    On a success, and when the effect ends, the creature is immune to the character's Terror for 24 hours: a mark named by the creature that
  //    frightened (`target.hasMarkFrom`), so another creature's Terror still works; an immune creature is not a target (no save). The same mark
  //    serves both Terror activities (Cult's Magic action, Dragonscarred's Bonus Action).
  //  - Inspired by Fear: when the character causes a creature to be Frightened and is the source of its fear (an effect carrying Frightened
  //    that comes from one of its items or activities: Terror, but also a spell), a window offers the benefit if it lacks Heroic Inspiration; one
  //    use until a Short or Long Rest (the activity's own use). The Draconic language is dnd5e's advancement.
  "cult-of-the-dragon-initiate": {
    dataFixes: [{ effect: CULT_IMMUNE, create: { name: "Dragon's Terror: immune", type: "base", transfer: false, disabled: false, statuses: [], system: { changes: [] },
      flags: { "dnd5e-combat": { mark: TERROR_MARK } } } }],
    effectEnds: { [CULT_FRIGHTENED]: "casterTurnEnd" },
    effectThen: { [CULT_FRIGHTENED]: CULT_IMMUNE },
    effectDurations: { [CULT_IMMUNE]: { seconds: 86400 } },
    targets: { unaffectedIf: { "target.hasMarkFrom": TERROR_MARK } },
    givesInspiration: { activity: CULT_FEAR_GIFT, self: true },
    triggers: [
      { on: "savedSave", if: { "activity.id": CULT_TERROR }, do: [{ type: "mark", mark: TERROR_MARK, label: "Marque.Immunite", seconds: 86400 }] },
      { on: "frightens", free: true, if: { "self.hasInspiration": false }, do: [{ type: "use", activity: CULT_FEAR_GIFT, target: "self", free: true }] }
    ]
  },

  // Harper Teamwork: the F0 fix (heroes-of-faerun.mjs) gave the effect its Disadvantage on saves. Withering Wordplay: the Help action on an enemy
  // puts that effect on it (`helpEffect`); it ends before the start of the helper's next turn (`effectEnds`) and after the enemy's first
  // saving throw (`breaksOn`, as Mind Sliver). Inspiring Willpower: a repeated save that ends Frightened or Paralyzed on the bearer offers to
  // end it on an ally it sees within 30 feet (`sharesCondition`). The entry's F0 `dataFixes` stay (the layers merge entry by entry, and this
  // table declares none of them).
  "harper-teamwork": {
    helpEffect: { effect: "BaE0kAZ4BsdIqdx6" },
    effectEnds: { BaE0kAZ4BsdIqdx6: "casterTurnStart" },
    breaksOn: ["save"],
    sharesCondition: { conditions: ["frightened", "paralyzed"], within: 30, units: "ft" }
  },

  // Tyro of the Gauntlet.
  //  - Stand as One: when an ally within 5 feet who is not Incapacitated is about to be pushed or pulled, the character may take a Reaction to
  //    prevent it (a window to the character's player; the whole push or pull is cancelled). A random move is not a push or a pull.
  //  - Vigilant: with no question (the text names no « can »), taking the Ready action places the effect; the next attack roll against the
  //    character before the start of its next turn has Disadvantage and uses it up.
  "tyro-of-the-gauntlet": {
    blocksForcedMove: { within: 5, units: "ft" },
    onReady: { effect: VIGILANT },
    effectEnds: { [VIGILANT]: "casterTurnStart" },
    triggers: [{ on: "preAttackRoll", via: "effect", if: { "target.hasEffectFrom": "tyro-of-the-gauntlet" }, do: [{ type: "disadvantage" }, { type: "consume", side: "target" }] }]
  }
});
