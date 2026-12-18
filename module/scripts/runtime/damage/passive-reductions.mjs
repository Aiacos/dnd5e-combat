/**
 * Heroes of Faerun F5 (brick 2): before the engine applies damage to a creature, its `passive` reductions come off with no window and
 * no Reaction (Spellfire Spark: once per turn, 1d4 off damage from a spell or a magical effect, not while Incapacitated). Called by the
 * engine's damage step (runtime/engine/engine-commands.mjs) just before the `takesDamage` reaction window, on the active GM. The die is
 * rolled in clear, and a floating text with its sound tells every client.
 */

import { MODULE_ID } from "../../constants.mjs";
import { passiveReductions } from "../../core/damage/passive-reduction.mjs";
import { reduceParts } from "../../core/summons/summon-source.mjs";
import { rollInClear } from "../../adapter/engine/reactions.mjs";
import { bonusTurnKey } from "../../adapter/engine/triggers.mjs";
import { matching } from "../engine/triggers.mjs";
import { log, notice } from "../shared.mjs";

/**
 * @param {string|null} targetUuid  The token about to take the damage.
 * @param {string|null} sourceUuid  The token that deals it, when known.
 * @param {Activity|null} activity   What deals it.
 * @param {Array<{type: string, value: number}>} rolled  The damage parts about to be applied.
 * @returns {Promise<object[]|null>}  The reduced parts, or null when nothing came off.
 */
export async function applyPassiveReductions(targetUuid, sourceUuid, activity, rolled) {
  const hurtToken = await fromUuid(targetUuid ?? "");
  const target = hurtToken?.actor;
  if ( !target || ((target.system.attributes?.hp?.value ?? 0) <= 0) ) return null;
  const author = sourceUuid ? await fromUuid(sourceUuid) : null;
  const declared = matching("takesDamage", { actor: target, source: author?.actor ?? activity?.actor ?? null, target, activity, self: target,
    selfToken: hurtToken, sourceToken: author, targetToken: hurtToken });
  // Once per turn in combat; out of combat there is no turn, so nothing limits it (as for the once-per-turn bonus damage).
  const turn = bonusTurnKey();
  const spent = key => !!turn && (target.getFlag(MODULE_ID, `oncePerTurn.${key}`) === turn);
  const found = passiveReductions(declared, rolled, { spent });
  if ( !found.length ) return null;
  let parts = rolled;
  let total = 0;
  for ( const r of found ) {
    if ( r.once && turn ) await target.setFlag(MODULE_ID, `oncePerTurn.${r.key}`, turn);
    const amount = Math.max(0, await rollInClear(target, r.formula, "DND5ECOMBAT.Reduction", r.name));
    const { parts: next, reduced } = reduceParts(parts, r.damageTypes, amount);
    parts = next;
    total += reduced;
    log(`${hurtToken.name}: ${r.name} takes ${reduced} off the damage (${r.formula}: ${amount})`);
    notice(hurtToken, { key: "Retour.Reduit", data: { item: r.name, n: reduced } }, "gain", { all: true, action: "reduce", outcome: "success" });
  }
  return total > 0 ? parts : null;
}
