/**
 * Core#523, second half of `monster-reach-empty`: the creatures other than dragons whose attack has no reach in the compendium while their
 * stat block prints 10 ft. Same steps, same expectations. Control: the Wolf, whose Bite shares its id with several of them and whose
 * missing reach is really 5 ft.
 */
import { playReaches } from "../lib/monster-reach.mjs";

const BITE = "mmBite0000000000";

export default {
  name: "Core#523: the other monsters whose reach is missing in the compendium attack from their printed reach",
  run: ctx => playReaches(ctx, [
    ["Bugbear Stalker", "mmBugbearStalker", "YFpjAATelvlz5oyb", 10], ["Giant Constrictor", "mmGiantConstrict", BITE, 10],
    ["Giant Venomous (dnd5e)", "mmGiantVenomousS", BITE, 10, "Compendium.dnd5e.actors24.Actor.mmGiantVenomousS"],
    ["Grick Ancient", "mmGrickAncient00", "mmBeak0000000000", 10], ["Grick Ancient", "mmGrickAncient00", "mmSlam0000000000", 10],
    ["Guardian Naga", "mmGuardianNaga00", BITE, 10], ["Spirit Naga", "mmSpiritNaga0000", BITE, 10],
    ["Pit Fiend", "mmPitFiend000000", BITE, 10], ["Plesiosaurus", "mmPlesiosaurus00", BITE, 10],
    ["Umber Hulk", "mmUmberHulk00000", "mmRend0000000000", 10], ["Yuan-ti Malison 2", "mmYuantiMalison2", BITE, 10],
    ["Wolf", "mmWolf0000000000", BITE, 5]
  ])
};
