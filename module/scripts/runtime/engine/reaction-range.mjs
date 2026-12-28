/**
 * Core#475: the range question of a reaction's weapon attack (Riposte, Retaliation, Sentinel…), asked before anything is spent. The
 * attack roll alone would ask it too late: the paying activity's dice and the Reaction would be gone on « Cancel ».
 * Runs on the client of the creature that reacts (adapter/engine/reactions.mjs, `handleReactionQuery`).
 */

import { MODULE_ID } from "../../constants.mjs";
import { canBeThrown, usageTokenOf as usageToken } from "../../adapter/turn/turn.mjs";
import { forcedReasons } from "../../core/engine/forced.mjs";
import { assessRange, rangeProblems, confirmDialog, rememberForced } from "../turn/turn.mjs";
import { rangeLine } from "../turn/range-lines.mjs";
import { reportForced } from "./forced.mjs";
import { loc } from "../shared.mjs";

/** An attack that cannot reach, as opposed to the long-range reminder. */
const blocks = problem => ["outOfRange", "tooClose"].includes(problem.issue);

/**
 * @param {Activity} weapon  The attack activity about to be made as a reaction.
 * @param {string} [target]  The uuid of the token it answers: designated again here, as an earlier resolution may have released it.
 * @param {() => boolean} [late]  Whether the asking side has given up: then nothing is made, and nobody is told of an override.
 * @returns {Promise<boolean>}  false: given up, nothing must be spent. True: in range, or « attack anyway » (the GM and the table are
 *   told, and the attack roll that follows does not ask again).
 */
export async function confirmReactionRange(weapon, target, late) {
  if ( target ) (await fromUuid(target))?.object?.setTarget(true, { releaseOthers: true });
  const range = assessRange(weapon);
  if ( !range.blocking.length ) return true;
  // The attack roll turns a throwable weapon into a throw by itself and asks nothing while the throw reaches: left as it was.
  if ( canBeThrown(weapon) && !rangeProblems(weapon, "thrown").problems.some(blocks) ) return true;
  const lines = range.blocking.map(problem => rangeLine(problem));
  const choice = await confirmDialog(`${weapon.item.name} — ${weapon.actor?.name ?? ""}`, lines,
    [{ action: "go", label: loc("AttaquerQuandMeme"), default: true }, { action: "cancel", label: loc("Renoncer") }], weapon.actor ?? null);
  if ( (choice !== "go") || late?.() ) return false;
  rememberForced(range.key, range.blocking);
  reportForced({ actor: weapon.actor, item: weapon.item, reasons: forcedReasons({ lines, action: choice }),
    targets: range.blocking.map(problem => problem.name), token: usageToken(weapon) })
    .catch(err => console.error(`${MODULE_ID} | forced: alert`, err));
  return true;
}
