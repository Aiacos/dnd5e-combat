/**
 * Heroes of Faerun F8, lot B1 (Harper Teamwork, Inspiring Willpower): a creature succeeds on a saving throw that ends Frightened or Paralyzed
 * on itself; if one of its items declares `sharesCondition: { conditions, within, units }`, the player may pick an ally it sees within reach
 * that has the same condition, and that condition ends on the ally at once. A choice, never automatic. Active GM, called by the repeated
 * save's resolution (runtime/engine/engine-commands.mjs).
 */
import { contentOf } from "../../adapter/content/content.mjs";
import { askChoice } from "../../adapter/engine/choices.mjs";
import { perceives } from "../../adapter/vision/help-perceived.mjs";
import { distanceBetween } from "../../adapter/turn/turn.mjs";
import { lengthIn, readUnitFactors } from "../../adapter/movement/units.mjs";
import { areAllies } from "../../adapter/table/factions.mjs";
import { log, loc } from "../shared.mjs";

/** Allies (not the bearer) that the bearer sees within reach and that hold this condition. */
function candidates(bearer, rule, status) {
  const reach = lengthIn(rule.within, rule.units, bearer.parent.grid.units, readUnitFactors());
  return Array.from(bearer.parent?.tokens ?? []).filter(t => t.actor && (t !== bearer) && !t.hidden
    && areAllies(bearer, t) && t.actor.statuses?.has(status) && (distanceBetween(bearer, t).value <= reach + 1e-6) && perceives(bearer, t));
}

/**
 * @param {TokenDocument} bearer  The creature that just ended a condition on itself with its saving throw.
 * @param {Set<string>} statuses The statuses the ended effect carried (read before it is deleted).
 * @param {string} [effectName]   For the log.
 */
export async function shareEndedCondition(bearer, statuses, effectName="") {
  for ( const item of bearer.actor?.items ?? [] ) {
    const rule = contentOf(item).entry?.sharesCondition;
    if ( !rule ) continue;
    const status = rule.conditions.find(c => statuses?.has(c));
    if ( !status ) continue;
    const allies = candidates(bearer, rule, status);
    if ( !allies.length ) continue;
    const options = [...allies.map((t, i) => ({ id: `t${i}`, label: t.name })), { id: "no", label: loc("Partage.Non") }];
    const answer = await askChoice(bearer.actor, { actor: bearer.actor.uuid, item: item.name, prompt: loc("Partage.Question", { name: item.name, condition: status }), options });
    const ally = allies[Number(String(answer?.id ?? "no").slice(1))];
    if ( !ally ) continue;
    const ids = ally.actor.effects.filter(e => e.statuses?.has(status)).map(e => e.id);
    if ( ids.length ) await ally.actor.deleteEmbeddedDocuments("ActiveEffect", ids);
    log(`${item.name}: ${bearer.name} ends ${status} on ${ally.name} (its save ended "${effectName}")`);
  }
}
