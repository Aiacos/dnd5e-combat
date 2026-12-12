/**
 * Tomb of Annihilation, official premium module `dnd-tomb-annihilation` 2.0.0: values of its items that differ from the rules,
 * corrected by identifier (`dataFixes`, core/content/data-fixes.mjs). Values only. Both items share their identifier with the Dungeon
 * Master's Guide's own copy: every fix names the value it expects to find (`from`), so a copy that is already right, or one
 * edited by hand, is left as it is.
 */

/** Charges that come back at dawn, written as coming back on a Long Rest. */
const atDawn = formula => [{ path: "system.uses.recovery", from: [{ period: "lr", type: "formula", formula }],
  value: [{ period: "dawn", type: "formula", formula }] }];

export const TOMB_OF_ANNIHILATION = Object.freeze({
  "robe-of-scintillating-colors": { dataFixes: atDawn("1d3") },
  "wand-of-fear": { dataFixes: atDawn("1d6 + 1") }
});
