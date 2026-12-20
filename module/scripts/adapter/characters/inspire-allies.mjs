/**
 * Heroes of Faerun F8, lot B1 (Lords' Alliance Agent, Inspiring Strike): the allies a creature may give Heroic Inspiration to, and the
 * once-per-turn mark of that benefit. A creature qualifies when it is a character, is not hostile to the giver, is within reach, perceives
 * the giver (sees or hears) and lacks Heroic Inspiration.
 */
import { MODULE_ID } from "../../constants.mjs";
import { distanceBetween, turnKeyOf } from "../turn/turn.mjs";
import { lengthIn } from "../movement/units.mjs";
import { areEnemies } from "../table/factions.mjs";
import { samePlane } from "../vision/plane.mjs";
import { isObjectToken } from "../movement/bodies.mjs";

/** Inspiring Strike's once-per-turn key (read by the `self.inspiredThisTurn` fact and spent by runtime/engine/inspire-ally.mjs). */
export const INSPIRE_KEY = "inspiring-strike";

/**
 * @param {TokenDocument} giver
 * @param {{within: number, units: string, perceives?: boolean}} rule
 * @param {(ally: TokenDocument, giver: TokenDocument) => boolean|null} [perceivedBy]  Who perceives whom (adapter/vision/help-perceived.mjs,
 *   passed by the runtime: that file would close an import cycle from here). Without it the perception is not judged.
 * @returns {TokenDocument[]}
 */
export function inspirableAllies(giver, rule, perceivedBy=null) {
  if ( !giver?.parent || !rule ) return [];
  const reach = lengthIn(rule.within, rule.units, giver.parent.grid.units);
  return giver.parent.tokens.filter(t => (t !== giver) && (t.actor?.type === "character") && !isObjectToken(t) && !t.hidden
    && ((t.actor.system.attributes?.hp?.value ?? 0) > 0) && !t.actor.system.attributes?.inspiration
    && !areEnemies(giver, t) && samePlane(giver, t) && (distanceBetween(giver, t).value <= reach + 1e-6)
    && (!rule.perceives || !perceivedBy || (perceivedBy(t, giver) !== false)));
}

/** The turn key a once-per-turn mark is written with (null out of combat: no limit). */
const turnNow = () => (game.combat?.started ? turnKeyOf(game.combat) : null);

/** Was this benefit (`key`) already used by the actor this turn? */
export function spentThisTurn(actor, key) {
  const turn = turnNow();
  return !!key && !!turn && (actor?.getFlag(MODULE_ID, `oncePerTurn.${key}`) === turn);
}

/** Marks the benefit used for this turn (no-op out of combat). */
export async function spendThisTurn(actor, key) {
  const turn = turnNow();
  if ( turn && actor ) await actor.setFlag(MODULE_ID, `oncePerTurn.${key}`, turn);
}
