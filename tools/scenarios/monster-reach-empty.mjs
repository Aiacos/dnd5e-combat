/**
 * Core#523: a click attack made some monsters walk next to a target that is already within the reach of their stat block, because the
 * attack has no reach in the compendium (`system.range.reach` null: one square). The dragons; the other creatures: `monster-reach-others`.
 * Temporary scene, no wall, against a Commoner. For each attack: at exactly the printed reach it attacks without moving; from four squares
 * further it stops as soon as the target is within its reach. Controls: `monster-reach-right`.
 */
import { playReaches } from "../lib/monster-reach.mjs";

const REND = "mmRend0000000000";

export default {
  name: "Core#523: dragons whose reach is missing in the compendium attack from their printed reach",
  run: ctx => playReaches(ctx, [
    ["Adult Green", "mmAdultGreenDrag", REND, 10], ["Adult Brass", "mmAdultBrassDrag", REND, 10],
    ["Adult Silver", "mmAdultSilverDra", REND, 10], ["Dracolich", "mmDracolich00000", "KVgeVIHhqlrLNLD0", 10],
    ["Ancient Black", "mmAncientBlackDr", REND, 15], ["Ancient Green", "mmAncientGreenDr", REND, 15],
    ["Ancient Gold (dnd5e)", "mmAncientGoldDra", REND, 15, "Compendium.dnd5e.actors24.Actor.mmAncientGoldDra"],
    ["Dragon Turtle", "mmDragonTurtle00", "mmBite0000000000", 15]
  ])
};
