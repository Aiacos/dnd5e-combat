/**
 * §884: Fey Step of the three spirits of Summon Fey (Player's Handbook) — the jump, then the effect of the spirit's mood, one sheet per
 * mood. Their items share the identifier "fey-step" with the steeds: each gets its own (content/sources.mjs), whatever the language.
 * The distance is the range of the sheet's activity. Each stays magical (Antimagic Field), as "fey-step" is (content/antimagic.mjs).
 */

const NEXT_ATTACK = "fey-step-fuming";

export const FEY_STEP = Object.freeze({
  // Advantage on its next attack roll before the end of this turn: the trace on the spirit, spent by the attack (as Moonlight Step).
  "fey-step-fuming": {
    magical: true,
    teleport: { activity: "dnd5eactivity000" },
    trace: { activity: "dnd5eactivity000", show: true },
    triggers: [
      { on: "preAttackRoll", via: "effect", if: { "source.hasEffect": NEXT_ATTACK }, do: [{ type: "advantage" }, { type: "consume", side: "source" }] },
      { on: "endOfTurn", via: "effect", do: [{ type: "remove", currentTurn: true }] }
    ]
  },
  // The save of one creature it can see within 10 feet of its new space; Charmed until it takes damage.
  "fey-step-mirthful": {
    magical: true,
    teleport: { activity: "cRYHpBJkW2GMHiKq", targets: { count: 1, within: 10, units: "ft" } },
    triggers: [{ on: "isDamaged", via: "effect", fromEffect: "EiXyxkdcQN9Ui6pd", do: [{ type: "remove" }] }]
  },
  // A 10-foot Cube of magical darkness within 5 feet of its new space, until the end of its next turn.
  "fey-step-tricksy": {
    magical: true,
    teleport: { activity: "dnd5eactivity000", area: { near: 5, units: "ft" } },
    light: { on: "area", darkness: true },
    zoneLasts: { seconds: 6, until: "nextTurnEnd" }
  },
  // The sheet with no mood has the jump alone; the GM applies the mood chosen when the spirit was summoned.
  "fey-step-any-mood": { magical: true, gmAlert: { key: "HumeurFee" } }
});
