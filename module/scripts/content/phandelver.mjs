/**
 * Phandelver and Below: The Shattered Obelisk, official premium module `dnd-phandelver-below` 3.1.0: values of its items that
 * differ from the book, corrected by identifier (`dataFixes`, core/content/data-fixes.mjs). Values only. Every fix names the value it
 * expects to find (`from`): an item of the same identifier from another book, or one edited by hand, is left as it is.
 */
import { untypedBase } from "./monsters.mjs";

/**
 * A property missing from an item's list. The list is replaced whole, so the fix is written twice: for the list as the module
 * ships it, and for the same list once dnd5e 6.1 has added "gear" to it (a physical item created on an NPC).
 */
const withProperty = (shipped, property) => [
  { path: "system.properties", from: shipped, value: [...shipped, property] },
  { path: "system.properties", from: [...shipped, "gear"], value: [...shipped, property, "gear"] }
];

export const PHANDELVER = Object.freeze({
  // Cape of Enlargement (the module gives it the identifier of its unidentified name): requires attunement.
  "silver-hemmed-cape": { dataFixes: [{ path: "system.attunement", from: "", value: "required" }] },
  // A +1 mace: the bonus and the magical property are missing, and the mace's own damage is written radiant (that is the type
  // of the extra damage it deals to Undead while glowing).
  lightbringer: {
    dataFixes: [
      { path: "system.magicalBonus", from: null, value: 1 },
      ...withProperty([], "mgc"),
      { path: "system.damage.base.types", from: ["radiant"], value: ["bludgeoning"] }
    ]
  },
  // A quarterstaff: Versatile (1d8) is missing; the charges come back at dusk, not on a Long Rest.
  "spider-staff": {
    dataFixes: [
      ...withProperty(["mgc"], "ver"),
      { path: "system.damage.versatile.number", from: null, value: 1 },
      { path: "system.damage.versatile.denomination", from: null, value: 8 },
      { path: "system.uses.recovery", from: [{ period: "lr", type: "formula", formula: "1d6 + 4" }],
        value: [{ period: "dusk", type: "formula", formula: "1d6 + 4" }] }
    ]
  },
  // #355: three attacks of its bestiary whose dice have no damage type (resistances and `activity.dealsType` see none). The type
  // is the one the item's own description and the stat block give: the Refraction of Ilvaash's Projected Claw (the book, p. 197),
  // the Troglodyte's Bite (Monster Manual 2014, p. 290), the Water Weird's Constrict (Monster Manual 2014, p. 299). `bite` and
  // `constrict` are shared identifiers and the dice are the weapon's own: these two are known by their source (content/sources.mjs).
  "projected-claw": { dataFixes: [untypedBase("psychic")] },
  "pbso-troglodyte-bite": { dataFixes: [untypedBase("piercing")] },
  "pbso-water-weird-constrict": { dataFixes: [untypedBase("bludgeoning")] }
});
