#!/usr/bin/env node
/**
 * Core#358 step 1: builds (or puts back) the "Arène des frappes" of a test world, through the connector — the scene of the scenario
 * `choix-type-arme`: the bonus damage a weapon hit offers, its type chosen by the attacker.
 *
 *  - Frappeur: the Player's Handbook pre-made Fighter, a player character owned by `claude player`; 60 HP. The scenario lends it the
 *    class features it tests and takes them back.
 *  - Cible des frappes: the Monster Manual Ogre, hostile, next to the Frappeur; 999 HP, AC 1 (every attack but a natural 1 hits).
 *
 *   node tools/arene-frappes.mjs     creates what is missing, puts actors and tokens back to their reference state
 *
 * Positions in squares: `ARENE_FRAPPES` (tools/lib/stages.mjs), put back by the scenario runner before each scenario.
 */
import { buildArena } from "./lib/arena.mjs";
import { ARENE_FRAPPES } from "./lib/stages.mjs";

const ACTORS = {
  "Frappeur": { pack: "Compendium.dnd-players-handbook.actors.", base: "phbprgFighter000", keepItems: true, disposition: 1,
    owners: ["claude player"], system: { attributes: { hp: { value: 60, max: 60, temp: 0 } } } },
  "Cible des frappes": { base: "mmOgre0000000000", keepItems: true, disposition: -1,
    system: { attributes: { hp: { value: 999, max: 999, temp: 0 }, ac: { calc: "flat", flat: 1 } } } }
};

await buildArena({ stage: ARENE_FRAPPES, folder: "DAS · Arène des frappes", flag: "frappes", actors: ACTORS });
