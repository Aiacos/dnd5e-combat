/**
 * Heroes of Faerun F8, lot B1 (Tyro of the Gauntlet, Stand as One): « when an ally within 5 feet of you is subjected to an effect that
 * would push or pull it, you can take a Reaction to prevent that ally from being pushed or pulled. The ally can't have the Incapacitated
 * condition. » Content key `blocksForcedMove: { within, units }`. Called before any push or pull is carried out (engine-commands.mjs,
 * `forcedMove`); the bearer's player decides, the Reaction is spent when accepted. Active GM.
 */
import { contentOf } from "../../adapter/content/content.mjs";
import { askChoice } from "../../adapter/engine/choices.mjs";
import { distanceBetween } from "../../adapter/turn/turn.mjs";
import { lengthIn, readUnitFactors } from "../../adapter/movement/units.mjs";
import { areEnemies } from "../../adapter/table/factions.mjs";
import { isObjectToken } from "../../adapter/movement/bodies.mjs";
import { INCAPACITATING } from "../../core/effects/conditions.mjs";
import { budgetIssues, spendBudget } from "../turn/neighbours.mjs";
import { log, loc } from "../shared.mjs";

/** Does this creature carry an item that blocks a push or pull on an ally, and which? */
function blockerItem(actor) {
  return Array.from(actor?.items ?? []).find(i => (i.system?.equipped !== false) && contentOf(i).entry?.blocksForcedMove) ?? null;
}

/**
 * @param {TokenDocument} target  The creature about to be pushed or pulled.
 * @param {"push"|"pull"} mode
 * @returns {Promise<boolean>}  true: an ally took its Reaction, the creature is not moved.
 */
export async function movePrevented(target, mode) {
  const actor = target?.actor;
  if ( !actor || !target.parent || INCAPACITATING.some(s => actor.statuses?.has(s)) ) return false;
  for ( const token of target.parent.tokens ) {
    const bearer = token.actor;
    if ( !bearer || (token === target) || isObjectToken(token) || areEnemies(token, target) ) continue;
    const item = blockerItem(bearer);
    if ( !item ) continue;
    const rule = contentOf(item).entry.blocksForcedMove;
    const reach = lengthIn(rule.within, rule.units, target.parent.grid.units, readUnitFactors());
    if ( (distanceBetween(token, target).value > reach + 1e-6) || ((bearer.system.attributes?.hp?.value ?? 0) <= 0) || budgetIssues(bearer, "reaction").length ) continue;
    const answer = await askChoice(bearer, { actor: bearer.uuid, item: item.name, prompt: loc("Bloc.Question", { ally: target.name }),
      options: [{ id: "keep", label: loc("Bloc.Non") }, { id: "block", label: loc("Bloc.Oui", { ally: target.name }) }] });
    if ( answer?.id !== "block" ) continue;
    await spendBudget(bearer, "reaction");
    log(`${item.name}: ${bearer.name} takes a Reaction, ${target.name} is not ${mode === "pull" ? "pulled" : "pushed"}`);
    return true;
  }
  return false;
}
