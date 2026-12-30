/**
 * Core#523, third part of `monster-reach-empty`: creatures whose attack has a reach in the compendium, but not the one their stat block prints.
 * Same steps, same expectations. Controls: the same creatures of the other compendium when its value is right (Mimic of the Monster Manual,
 * Tyrannosaurus of dnd5e).
 */
import { playReaches } from "../lib/monster-reach.mjs";

const SRD = id => `Compendium.dnd5e.actors24.Actor.${id}`;
const TENTACLE = "mmTentacle000000", PSEUDOPOD = "mmPseudopod00000", TAIL = "mmTail0000000000";

export default {
  name: "Core#523: monsters whose reach is wrong in the compendium attack from their printed reach",
  run: ctx => playReaches(ctx, [
    ["Aboleth", "mmAboleth0000000", TENTACLE, 15], ["Dao", "mmDao00000000000", "mmEarthenMaul000", 5],
    ["Giant Octopus", "mmGiantOctopus00", "mmTentacles00000", 10], ["Kraken", "mmKraken00000000", TENTACLE, 30],
    ["Mimic (dnd5e)", "mmMimic000000000", PSEUDOPOD, 5, SRD("mmMimic000000000")], ["Mimic", "mmMimic000000000", PSEUDOPOD, 5],
    ["Tyrannosaurus", "mmTyrannosaurusR", TAIL, 15], ["Tyrannosaurus (dnd5e)", "mmTyrannosaurusR", TAIL, 15, SRD("mmTyrannosaurusR")]
  ])
};
