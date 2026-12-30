/**
 * Core#523, controls of `monster-reach-empty`: monsters whose reach is right in the compendium — the Tarrasque, also reported on Discord as
 * walking next to its target, and the Dragon Turtle's Tail. Same steps, same expectations.
 */
import { playReaches } from "../lib/monster-reach.mjs";

export default {
  name: "Core#523, controls: monsters whose reach is right attack from their printed reach (Tarrasque, Dragon Turtle's Tail)",
  run: ctx => playReaches(ctx, [
    ["Tarrasque", "mmTarrasque00000", "mmBite0000000000", 15], ["Tarrasque", "mmTarrasque00000", "mmClaw0000000000", 15],
    ["Tarrasque", "mmTarrasque00000", "mmTail0000000000", 30], ["Dragon Turtle", "mmDragonTurtle00", "mmTail0000000000", 15]
  ])
};
