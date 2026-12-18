/**
 * Heroes of Faerun F5: a reduction of one's own damage that needs no window and no Reaction (Spellfire Spark: "once per turn, when you
 * take damage from a spell or magical effect, reduce the total by 1d4"). The declaration is a `takesDamage` trigger with `passive: true`;
 * its condition (`if`) says which damage counts. Pure functions, no Foundry.
 */

import { stepsOf } from "../engine/triggers.mjs";
import { hurtsWith } from "../summons/summon-source.mjs";

/**
 * The passive reductions that apply to these damage parts, in declaration order.
 * @param {object[]} declarations  The `takesDamage` declarations that hold for this damage (runtime/engine/triggers.mjs `matching`).
 * @param {Array<{type: string, value: number}>} parts  The damage about to be applied.
 * @param {{spent?: (key: string) => boolean}} [options]  `spent`: the once-per-turn mark of that key is already set this turn.
 * @returns {Array<{key: string, name: string, formula: string, damageTypes: string[]|null, once: boolean}>}
 */
export function passiveReductions(declarations, parts, { spent=() => false }={}) {
  const out = [];
  for ( const d of declarations ?? [] ) {
    if ( d?.passive !== true ) continue;
    const key = passiveKeyOf(d);
    const once = d.oncePerTurn === true;
    if ( once && spent(key) ) continue;
    if ( !hurtsWith(parts, d.damageTypes ?? null) ) continue;
    for ( const step of stepsOf(d, "reduce").filter(s => s.formula) ) {
      out.push({ key, name: d.name ?? "", formula: step.formula, damageTypes: d.damageTypes ?? null, once });
    }
  }
  return out;
}

/** The key of a passive reduction's once-per-turn mark: the item's identifier, else its name. */
export const passiveKeyOf = d => `passive-${d.identifier ?? d.name ?? ""}`;
