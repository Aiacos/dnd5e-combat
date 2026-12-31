/**
 * Self-teleports on use (SPEC §16.10, `teleport` key of core/content/content.mjs): the distance that the text
 * of the rule gives and that the item's data does not carry. The system's SRD spells have a native
 * "teleport" activity (Misty Step, Dimension Door of spells24); those of the premium PHB module, which the table uses,
 * have none (utility, or damage for Dimension Door). The engine takes the native activity when it exists.
 *
 * Identifiers checked in the extraction of the PHB 2.2.0 (translation project, work/phb-en).
 */

export const TELEPORTS = Object.freeze({
  // "You teleport up to 9 m to an unoccupied space you can see" (Bonus Action).
  "misty-step": { distance: 30, units: "ft" },
  // "…up to 150 m"; §264: "a willing creature… within 1.50 m of you… to a space within 1.50 m of your destination".
  // C12-b: "a place you can see, or one you describe" — behind a wall, out of sight: allowed (`unseen`).
  "dimension-door": { distance: 500, units: "ft", passengers: { count: 1, within: 5, units: "ft" }, unseen: true },
  // Goliath, Cloud Giant's Jaunt: "up to 9 m to an unoccupied space you can see".
  "clouds-jaunt": { distance: 30, units: "ft" },
  // Boon of Dimensional Travel, Blinking Steps: "…after the Attack or Magic action, up to 9 m".
  "boon-of-dimensional-travel": { distance: 30, units: "ft" },
  // C12-d: Travel along the Tree (World Tree 10) — "as a Bonus Action, teleport up to 18 m to an unoccupied space you
  // can see" (the short activity; the long one, 45 m with six passengers, is left to the player).
  "travel-along-the-tree": { distance: 60, units: "ft", activity: "4e13OzT2UzbhQICL" },
  // §884, the Balor (SRD 5.2): itself or a willing demon within 10 feet of itself, at the range of the activity. Declared rather than read:
  // its text takes that clause from the activity, which a translation module translates without keeping the English.
  "mm-balor-teleport": { activity: "dnoRMdFzhUUku26D", mover: { within: 10, units: "ft", subtype: "demon" } },
  // §889: monsters' features read in their English text until then (§461-465), which takes « within… », « to a space… » from the activity's
  // target or range: translated on a French sheet, without the English being kept. Declared; the distance stays that of the activity.
  "warp-step": { activity: "xKCUfhoRUHj6f8TE", passengers: { count: 1, within: 5, units: "ft" } },
  "deathly-teleport": { activity: "zvj61Na7MlcIN2xw", area: "left" },
  "whirlwind-of-sand": { activity: "EsBmMUQMO4b0g6Yw", area: "arrival" },
  "pursuit": { activity: "blUXkjLhs9kD2ofo", destination: { near: "creature", within: 10, units: "ft", trigger: true } }
});
