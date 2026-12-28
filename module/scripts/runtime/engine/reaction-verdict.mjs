/**
 * Core#452: what a reaction that raises the AC (`use` step with `acBonus`: Shield) would change to the hit that opened its window.
 */
import { currentAc } from "../../adapter/engine/reactions.mjs";
import { coverAcBonus } from "../../core/attack/cover.mjs";
import { missesAc, raisedAc } from "../../core/attack/attack.mjs";

/**
 * Adds `stops` (true: the hit will miss) to the options that raise the AC; the others are left as they are. The AC is read as it will be
 * once the reaction is taken (`askHitReactions`): the sheet's with the bonus (`raisedAc`), and the cover of the verdict.
 * @param {object[]} options
 * @param {object} resolution
 * @param {object} target      The target's entry in the resolution.
 * @param {Actor} actor
 * @returns {Promise<object[]>}
 */
export async function withAcVerdict(options, resolution, target, actor) {
  if ( !options.some(o => o.acBonus) || !resolution.attack?.roll ) return options;
  const sheet = await currentAc(target.token, { sheet: target.cover?.manual === true });
  const cover = coverAcBonus(target.cover) ?? 0;
  const after = bonus => (sheet === null) ? null : raisedAc(actor.system?.attributes?.ac, sheet, bonus) + cover;
  return options.map(o => o.acBonus
    ? { ...o, stops: missesAc(resolution.attack.roll, after(o.acBonus)) } : o);
}
