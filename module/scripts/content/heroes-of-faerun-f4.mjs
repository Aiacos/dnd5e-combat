/**
 * Forgotten Realms: Heroes of Faerûn (`dnd-heroes-faerun` 2.1.1), lot F4 (steps 1 and 2): once-per-turn on a retaliation (Death Armor) and
 * "after the use of an item" (`afterItem`, core/items/after-item.mjs). Ids are read from the module's packs; played on the bench
 * (tools/scenarios/faerun-f4-*.mjs). What waits for the ally Reaction window (step 3) is named in each entry and is not declared.
 */

// Death Armor: its effect (Advantage on death saves) carries the retaliation, its « Retaliate » activity rolls the damage.
const DEATH_ARMOR_EFFECT = "7SHyUO2S0yxtrn92";
const DEATH_ARMOR_RETALIATE = "XLHZl29jf5VvPgsb";

export const HEROES_OF_FAERUN_F4 = Object.freeze({
  // Group Recovery: right after the fighter's own Second Wind heal (not Tactical Mind's use of it), a list of the allies in the emanation is
  // offered, none preticked, as many as the Charisma modifier (at least one). One roll, the same total for every ally (reading A of the sheet).
  // The offer is not made once the feature is spent. The level 7 advantage effect and its end are the F1 entry (heroes-of-faerun.mjs).
  "group-recovery": {
    afterItem: { items: ["second-wind"], used: ["zumaUC11cpntqme1"], offers: { GKue41K0GkjUEzJk: "picked" } },
    pickTargets: { activities: ["GKue41K0GkjUEzJk"], radius: "@scale.group-recovery.range", units: "ft", check: "allies", max: "max(1, @abilities.cha.mod)" }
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
