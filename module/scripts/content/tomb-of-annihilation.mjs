/**
 * Tomb of Annihilation, official premium module `dnd-tomb-annihilation` 2.0.0: values of its items that differ from the rules,
 * corrected by identifier (`dataFixes`, core/content/data-fixes.mjs). Values only. Both items share their identifier with the Dungeon
 * Master's Guide's own copy: every fix names the value it expects to find (`from`), so a copy that is already right, or one
 * edited by hand, is left as it is.
 *
 * #355: attacks of its creatures whose dice have no damage type, so resistances, immunities and `activity.dealsType` see none.
 * The type is the stat block's (book and page per line). These identifiers are shared by many items (`bite`, `claws`, `spear`): a
 * fix on an activity is read only by the item that has that activity, and each names the untyped dice it expects.
 */
import { untypedBase, untypedPart } from "./monsters.mjs";

/** Charges that come back at dawn, written as coming back on a Long Rest. */
const atDawn = formula => [{ path: "system.uses.recovery", from: [{ period: "lr", type: "formula", formula }],
  value: [{ period: "dawn", type: "formula", formula }] }];

export const TOMB_OF_ANNIHILATION = Object.freeze({
  "robe-of-scintillating-colors": { dataFixes: atDawn("1d3") },
  "wand-of-fear": { dataFixes: atDawn("1d6 + 1") },
  // The Mace of the adventure's six priests (Priest, Monster Manual 2014, p. 348): its own 1d6.
  mace: { dataFixes: [untypedBase("bludgeoning")] },
  // The dice of a second attack activity. Orc War Chief's Spear held in two hands (Monster Manual 2014, p. 246); the Kobold
  // Inventor's flask of Alchemist's Fire (Volo's Guide to Monsters, p. 166); the Lizardfolk Shaman's Bite in crocodile form (Monster
  // Manual 2014, p. 205).
  spear: { dataFixes: [untypedPart("xCDB21ybYScW5tzl", 2, 8, "piercing", "@mod")] },
  "alchemists-fire": { dataFixes: [untypedPart("erzSHKfY4j0DRfaW", 1, 4, "fire")] },
  bite: { dataFixes: [untypedPart("HGj6XiyMgBSN8Qmt", 1, 10, "piercing", "@mod")] },
  // Claws: the Su-monster hanging by its tail (Tomb of Annihilation, p. 232), the Shadow Demon attacking with Advantage (Monster
  // Manual 2014, p. 64).
  claws: { dataFixes: [untypedPart("yYbc38KYisJ2OkHf", 4, 4, "slashing", "@mod"), untypedPart("rzS3e8lmTSDy9BFj", 4, 6, "psychic", "@mod")] },
  // Swarm of Bats (Monster Manual 2014, p. 337): the Bites, and the Bites at half its Hit Points or fewer.
  bites: { dataFixes: [untypedPart("dnd5eactivity000", 2, 4, "piercing"), untypedPart("KvQp71XohnYEr2jP", 1, 4, "piercing")] }
});
