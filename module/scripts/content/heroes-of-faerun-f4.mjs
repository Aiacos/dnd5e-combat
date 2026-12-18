/**
 * Forgotten Realms: Heroes of Faerûn (`dnd-heroes-faerun` 2.1.1), lot F4 (steps 1 and 2): once-per-turn on a retaliation (Death Armor) and
 * "after the use of an item" (`afterItem`, core/items/after-item.mjs). Ids are read from the module's packs; played on the bench
 * (tools/scenarios/faerun-f4-*.mjs). What waits for the ally Reaction window (step 3) is named in each entry and is not declared.
 */

// Death Armor: its effect (Advantage on death saves) carries the retaliation, its « Retaliate » activity rolls the damage.
const DEATH_ARMOR_EFFECT = "7SHyUO2S0yxtrn92";
const DEATH_ARMOR_RETALIATE = "XLHZl29jf5VvPgsb";
const ECLIPSE = "BDvndpGS01CsGOUP";
const NEW_MOON = "nS98WvyYTL92hQqQ";
const [DAO, DJINN, EFREET, MARID] = ["csOPXyBgbuK3D3wh", "DmXwETSKLiE7cMwb", "6WxqQ31Gb4q53zhZ", "fxMpNYe6o3Uro14z"];

export const HEROES_OF_FAERUN_F4 = Object.freeze({
  // Group Recovery: right after the fighter's own Second Wind heal (not Tactical Mind's use of it), a list of the allies in the emanation is
  // offered, none preticked, as many as the Charisma modifier (at least one), allies only (an enemy of the emanation is not in the list). PARTIEL on one term: the
  // Core rolls the heal for each ally (1d4 + level, one roll each: reading B of the sheet), not one total shared by all (reading A) — the
  // shared heal engine is not changed here. The offer is not made once the feature is spent. The level 7 advantage effect and its end are the F1 entry (heroes-of-faerun.mjs).
  "group-recovery": {
    afterItem: { items: ["second-wind"], used: ["zumaUC11cpntqme1"], offers: { GKue41K0GkjUEzJk: "picked" } },
    pickTargets: { activities: ["GKue41K0GkjUEzJk"], radius: "@scale.group-recovery.range", units: "ft", check: "allies", max: "max(1, @abilities.cha.mod)" }
  },

  // Moon's Inspiration, Inspired Eclipse (levels 3 to 13): right after the bard's use of Bardic Inspiration paid by a Bonus Action, he may become
  // Invisible and teleport up to 30 feet (the Core's aim and checks). In a combat the cost really paid is read from the spending recorded on the
  // usage card (`castTime`: a die paid by an Action or a Reaction is not offered); out of a combat the declared activation counts. NOT covered: a die that costs no budget at all (the engine writes no spending on the card for a free use, so the reading waits 3 s, finds none and falls back to the declared Bonus Action: it is offered). The die
  // the Core lets a creature be given through the test-aid window is charged a Bonus Action by the Core itself, so it is offered (played).
  // The Invisibility ends at the start of his next turn, or when he makes an attack roll, deals damage or casts a spell (only for the effects of this activity: the Speed effect of Lunar Vitality is not touched).
  // Not ported: Lunar Vitality (the heal after a healing spell, needs `afterCast` on the spell's target), Shadow of the New Moon and the
  // Reaction of the creature given the die (levels 14+, the ally Reaction window of step 3), Vibrance of the Full Moon.
  // Data fixes: the Eclipse names two targets (the bard and the creature inspired) where this reading keeps the bard alone; the dead effect link
  // of Vibrance of the Full Moon is kept removed (lot F0) and the Speed effect of Lunar Vitality ends at the end of the creature's next turn.
  "moons-inspiration": {
    // Level 14 (Eventide's Splendor, Shadow of the New Moon): the same offer; once the bard used it, the creature that received the die may use its
    // own Reaction (`ally`, see below). Each activity is shown at its level only (levelHidden), so one of the two rules asks.
    afterItem: [
      { items: ["bardic-inspiration"], used: ["dnd5eactivity000"], castTime: "bonus", offers: { [ECLIPSE]: "self" }, places: [ECLIPSE] },
      { items: ["bardic-inspiration"], used: ["dnd5eactivity000"], castTime: "bonus", offers: { [NEW_MOON]: "self" }, places: [NEW_MOON],
        ally: { activity: NEW_MOON, teleport: { distance: 30, units: "ft" }, ends: "bearerTurnStart" } }
    ],
    teleport: { activity: ECLIPSE, distance: 30, units: "ft" },   // one activity per rule: Shadow of the New Moon's own teleport is not ported (the bard keeps his Invisible)
    effectEnds: { QUmDKA6mnK7HoASC: "casterTurnStart", h2fM3EvwoZhWsulF: "bearerTurnEnd" },
    breaksOnActivity: { [ECLIPSE]: ["attack", "damage", "spell"], [NEW_MOON]: ["attack", "damage", "spell"] },
    dataFixes: [
      { path: "system.activities.r5uxsrRfriTV142Q.effects", from: [{ _id: "ndVlhZQOg940ezfr" }], value: [] },
      { path: "system.activities.BDvndpGS01CsGOUP.target.affects.count", from: "2", value: "1" },
      { path: "system.activities.BDvndpGS01CsGOUP.target.affects.special", from: "self and Bardic Inspiration target", value: "" }
    ]
  },

  // Eventide's Splendor (College of the Moon, level 14): two parts, both carried by the Moon's Inspiration entry above (the item has no activity of
  // its own). New Moon: at level 14 the bard's offer is Shadow of the New Moon (Invisible and teleport 30 feet as the Eclipse, kept by the bard's
  // `breaksOnActivity`), and right after he used it the creature that received the die is asked, by the GM, in its own window (reading Q1 = A: one
  // offer, to that creature): yes spends ITS Reaction, makes it Invisible until the start of ITS next turn (not broken by its attacks, damage or
  // spells: the sheet says so for the bard only) and lets it aim a teleport up to 30 feet; no Reaction left, or no answer: nothing is asked or
  // spent. PARTIEL on two terms: (1) the Reaction is spent, the Invisible placed and the token moved together once the ally has answered and
  // aimed (not Invisible first, aiming next), so that the GM can check the space before moving anything; (2) Full Moon (1d6 instead of a spent die
  // for Lunar Vitality) is NOT ported, with the rest of Lunar Vitality (needs `afterCast` on the spell's target).
  // (No entry of its own: the item has no activity, effect or rule; the 2.1.1 pack puts all of it on Moon's Inspiration, whose entry is above.)

  // Elemental Smite (Oath of the Noble Genies): right after the Core's Divine Smite (or one cast from the sheet), the paladin may spend a Channel
  // Divinity use on one of four effects, each a question to the player: Dao's Crush (the target is Grappled and Restrained), Djinni's Escape (a
  // teleport up to 30 feet, then the semi-incorporeal form until the end of his next turn), Efreeti's Fury (2d4 fire on the target and one more
  // creature seen within 30 feet, a roll for each) and Marid's Surge (a Strength save for the target and the creatures ticked within 10 feet, a
  // failure pushes 15 feet away and knocks Prone). The effects of Dao's Crush and Djinni's Escape are placed by the GM (`places`: dnd5e leaves
  // a check and a teleport to their card). Efreeti's Fury rolls the 2d4 for each creature (the Core's way), where the settled reading was one roll for
  // both: PARTIEL on that term. Not done: the Dao's escape check (two skills to choose from) and the Grappled state without a grappler, listed in the
  // sheet; the Djinn's effect is written carried and off in the data, fixed here.
  "elemental-smite": {
    afterItem: { items: ["divine-smite"], offers: { [DAO]: "usedTarget", [DJINN]: "self", [EFREET]: "usedTarget+creature", [MARID]: "usedTarget+picked" }, places: [DAO, DJINN] },
    pickTargets: { activities: [MARID], radius: 10, units: "ft", check: "enemies" },
    teleport: { activity: DJINN, distance: 30, units: "ft" },
    effectEnds: { NrCdUkcfS1EuXE7v: "casterTurnEnd" },
    triggers: [{ on: "failedSave", if: { "activity.id": MARID }, do: [{ type: "move", mode: "push", distance: 15, units: "ft" }] }],
    dataFixes: [
      { effect: "NrCdUkcfS1EuXE7v", path: "transfer", from: true, value: false },
      { effect: "NrCdUkcfS1EuXE7v", path: "disabled", from: true, value: false }
    ]
  },

  // Rallying Surge (Purple Dragon Knight, level 10): right after the fighter's Action Surge, a list of the allies in the emanation is offered
  // (the Group Recovery list: none preticked, as many as the Charisma modifier and at least one, allies only, the fighter himself left out).
  // PARTIEL, two terms. (1) The text lets each ally attack once "immediately" with its Reaction: not held. The Commander's Strike way is used
  // (`strikes`): each ally chosen that still has a Reaction gets an order noted in its turn budget, and its next weapon or Unarmed Strike this
  // turn is paid by its Reaction; the player decides when to attack, until the end of the fighter's turn, no later. An ally with no Reaction left is
  // not ordered. (2) The other option of the text, a move of half the Speed without Opportunity Attacks, is NOT ported (it is the GM's); no
  // choice between the two is asked.
  "rallying-surge": {
    afterItem: { items: ["action-surge"], used: ["jtpVG47zPBUI0CZ5"], offers: { f2S9cHcG1bVxZVeE: "picked" }, strikes: ["f2S9cHcG1bVxZVeE"] },
    pickTargets: { activities: ["f2S9cHcG1bVxZVeE"], radius: "@scale.group-recovery.range", units: "ft", check: "allies", max: "max(1, @abilities.cha.mod)" }
  },

  // Death Armor: a creature that hits the bearer with a melee attack roll from within 5 feet takes 2d4 necrotic damage, once per turn
  // (any creature's turn; the mark sits on the effect, `oncePerTurn` of a retaliation). The limit is read for the armor, not for each
  // attacker: two attackers in one turn, only the first takes the damage (reading chosen in the term sheet, no question needed).
  // A thrown weapon is not a melee attack; a reach weapon from 10 feet is out of range. The material component follows dnd5e's setting.
  "death-armor": {
    triggers: [{ on: "isHit", via: "effect", fromEffect: DEATH_ARMOR_EFFECT, oncePerTurn: true,
      if: { "activity.isMelee": true, "target.within": { distance: 5, units: "ft" } },
      do: [{ type: "damage", to: "source", activity: DEATH_ARMOR_RETALIATE }] }]
  }
});
