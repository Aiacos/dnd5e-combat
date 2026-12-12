/**
 * #33: the cover preview before an attack — what the badge at the cursor displays (ui/hitchance.mjs) and what
 * `api.ui.cover` publishes. The calculation is the verdict's (`coverFor`, `coverAgainst`); three differences, all of display:
 *  - "Clear" is a result (degree "none"), not a silence;
 *  - a cover condition on the target (`coverNone`, `coverHalf`…) is shown as such, source "manual" (§624: it replaces the
 *    calculation, in the verdict too; "No cover" reads degree "none" with `manual: true`);
 *  - an ignored cover (Sharpshooter…) is returned with what ignores it.
 * On the player side, only the creatures this client sees count (`seenOnly`): the preview does not betray an invisible
 * or hidden creature. It can then differ from the verdict, which remains the truth (computed by the active GM). The GM sees all.
 */

import { coverFor, conditionCoverOf, canJudgeCover } from "./cover.mjs";
import { coverIgnoredBy } from "../effects/conditions.mjs";

/**
 * @typedef {object} CoverPreview
 * @property {"none"|"half"|"threeQuarters"|"total"} degree
 * @property {number|null} bonus        AC bonus; null: Total Cover (untouchable).
 * @property {string[]} sources         "wall", "surface", "creature", "zone", "grapple", "manual".
 * @property {string|null} zone         The name of the spell that gives the cover, when the source is "zone".
 * @property {boolean} manual           The cover comes from a condition placed by hand.
 * @property {{degree: string, by: string}|null} ignored  A cover that this attack ignores, and what ignores it.
 */

/**
 * The cover of `target` against an attack by `attacker` with `activity`, as this client can show it; null outside an attack or
 * when the canvas cannot judge it (other scene, redraw).
 * @param {TokenDocument} attacker
 * @param {TokenDocument} target
 * @param {Activity} activity
 * @param {object} [options]
 * @param {object} [options.posA]        The attacker's position at the end of its approach.
 * @param {string} [options.attackMode]
 * @returns {CoverPreview|null}
 */
export function coverPreviewOf(attacker, target, activity, { posA, attackMode=null }={}) {
  if ( (activity?.type !== "attack") || !attacker?.parent || (attacker.parent !== target?.parent) ) return null;
  const base = { degree: "none", bonus: 0, sources: [], zone: null, manual: false, ignored: null };
  // §624: a cover condition needs no canvas; the calculation does.
  const stated = conditionCoverOf(target);
  if ( !stated && !canJudgeCover(attacker.parent) ) return null;
  const cover = stated ?? coverFor(attacker, target, { posA, quiet: true, activity, attackMode, seenOnly: !game.user?.isGM });
  if ( !cover ) return base;
  const manual = cover.manual === true;
  const by = !["total", "none"].includes(cover.degree) ? coverIgnoredBy(attacker, target, activity, attackMode, cover.degree) : null;
  if ( by ) return { ...base, manual, ignored: { degree: cover.degree, by } };
  return { ...base, degree: cover.degree, bonus: cover.bonus, sources: cover.sources, zone: cover.zone, manual };
}
