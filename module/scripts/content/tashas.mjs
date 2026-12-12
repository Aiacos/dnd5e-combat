/**
 * Content of Tasha's Cauldron of Everything (§594), keyed on the dnd5e identifiers the official Foundry premium module uses — rules
 * and values only, never the book's text (user's decision, Core#63). The premium module was not installed when this was written:
 * the identifier is the dnd5e one (`formatIdentifier` of the English name), and no activity or effect id is cited, so the same
 * rule holds for an imported or homebrew copy that carries the identifier (or reaches it through an alias, §579).
 *
 * The spell may come in two shapes, both handled:
 *  - an `enchant` activity on the caster's own weapon (the shape of True Strike 2024): `enchantTarget` + `oneAttack` offer the
 *    attack at once and drop the enchantment after it; the spell's `hit` declarations hold for the weapon it enchanted
 *    (`outcomeSourcesOf`, adapter/engine/usage.mjs);
 *  - an `attack` activity of the spell itself (a conversion from text): its `hit` declarations hold as for any item.
 *
 * Data fixes (Core#63), for the official premium module `dnd-tashas-cauldron` (read on 4.0.0, checked again on 4.1.1): values of
 * its items and spells that differ from the book, corrected by identifier (`dataFixes`, core/content/data-fixes.mjs). Every fix names the
 * value it expects to find (`from`): an item of the same identifier from another book, or one edited by hand, is left as it is.
 * Activity ids read in the packs `tcoe-magic-items` and `tcoe-character-options` of the module.
 */

/** The engine's mark placed on the creature hit; the willing-move rule is carried by it alone. */
const SHEATHED = "booming-blade";

/** A cast activity whose spell uses the item's fixed save DC. */
const fixedDc = (activity, dc) => ({ path: `system.activities.${activity}.spell.challenge`,
  from: { override: false }, value: { attack: null, save: dc, override: true } });

/** Charges that come back at dawn, written as coming back on a Long Rest. */
const atDawn = recovery => ({ path: "system.uses.recovery",
  from: [{ period: "lr", ...recovery }], value: [{ period: "dawn", ...recovery }] });

/** An item that requires attunement, written without it. */
const ATTUNED = Object.freeze([{ path: "system.attunement", from: "", value: "required" }]);

export const TASHAS = Object.freeze({
  // A melee weapon attack; on a hit the target carries a charge until the start of the caster's next turn. If it moves 5 ft or more
  // of its own accord meanwhile, it takes thunder damage — one d8 per cantrip step (1, 2, 3, 4 at character levels 1, 5, 11, 17) —
  // and the charge ends. From the second step the hit itself deals extra thunder: one d8 per step above the first, added to the
  // weapon's roll (so doubled on a critical hit), unless the attack already deals thunder (data that carries it: not twice).
  "booming-blade": {
    enchantTarget: "ownWeapon", oneAttack: true,
    effectEnds: { [`mark:${SHEATHED}`]: "casterTurnStart" },
    triggers: [
      { on: "hit", do: [{ type: "mark", mark: SHEATHED, label: "Marque.DegatsAuDeplacement", seconds: 6, ofItem: true }] },
      { on: "movesWillingly", via: "effect", fromMark: SHEATHED, distance: { value: 5, units: "ft" },
        do: [{ type: "damage", to: "bearer", formula: "(@scaling)d8", damageType: "thunder" }, { type: "remove" }] },
      { on: "preDamageRoll",
        if: { "activity.isMelee": true, any: [{ "activity.enchantedBy": "booming-blade" }, { "activity.identifier": "booming-blade" }],
          not: { "activity.dealsType": "thunder" } },
        do: [{ type: "damage", formula: "(@scaling.increase)d8", damageType: "thunder" }] }
    ]
  },

  /* Data fixes: magic items */

  // The six spells cast with charges use save DC 20 (Tasha's Hideous Laughter, cast at will, is not in that list).
  "demonomicon-of-iggwilv": {
    dataFixes: ["GnZ4T0k0U1ZsdSUB", "c2xNnWOnzi6EY9bg", "bqFmTlXGyO0D9DgX", "nio6lUMR0AmPh2il", "qObf2poBoLV5wxvB", "21JKQSToH8cPy7jV"]
      .map(activity => fixedDc(activity, 20))
  },
  "duplicitous-manuscript": { dataFixes: ATTUNED },
  "teeth-of-dahlver-nar": { dataFixes: ATTUNED },
  "atlas-of-endless-horizons": { dataFixes: [atDawn({ type: "formula", formula: "1d3" })] },
  "baba-yagas-pestle": { dataFixes: [atDawn({ type: "formula", formula: "12" })] },
  "ghost-step-tattoo": { dataFixes: [atDawn({ type: "recoverAll" })] },

  /* Data fixes: spells */

  // Duration: 6 hours (10 minutes is the casting time).
  "dream-of-the-blue-veil": { dataFixes: [{ path: "system.duration.value", from: "10", value: "6" }] }
});
