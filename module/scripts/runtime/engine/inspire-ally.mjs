/**
 * Heroes of Faerun F8, lot B1 (Lords' Alliance Agent, Inspiring Strike): after the window's use, the creature picks an ally within reach
 * that perceives it and lacks Heroic Inspiration, and gives it Heroic Inspiration — once per turn. Active GM.
 */
import { log, loc } from "../shared.mjs";
import { askChoice } from "../../adapter/engine/choices.mjs";
import { perceives } from "../../adapter/vision/help-perceived.mjs";
import { giveHeroic } from "../rolls/heroic.mjs";
import { inspirableAllies, spendThisTurn } from "../../adapter/characters/inspire-allies.mjs";

/** The benefit's once-per-turn key (read by the `self.inspiredThisTurn` fact). */
export const INSPIRE_KEY = "inspiring-strike";   // keep equal to facts-f8-b1.mjs

/**
 * @param {TokenDocument} giver
 * @param {{within: number, units: string, perceives?: boolean}} rule
 * @param {string} name  The item's name.
 */
export async function inspireAlly(giver, rule, name) {
  const allies = inspirableAllies(giver, rule, perceives);
  if ( !allies.length ) { log(`${name}: no ally in reach to inspire`); return; }
  let ally = allies[0];
  if ( allies.length > 1 ) {
    const answer = await askChoice(giver.actor, { actor: giver.actor.uuid, item: name, prompt: loc("Inspire.Question", { name }),
      options: allies.map((t, i) => ({ id: `t${i}`, label: t.name })) });
    ally = allies[Number(String(answer?.id ?? "t0").slice(1))] ?? allies[0];
  }
  if ( await giveHeroic(ally.actor, name) ) await spendThisTurn(giver.actor, INSPIRE_KEY);
}
