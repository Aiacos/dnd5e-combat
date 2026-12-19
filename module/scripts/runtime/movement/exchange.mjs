/**
 * Two creatures exchange their places in one go (a Foundry `blink` for both: no movement is spent, no opportunity attack is provoked, walls and
 * tokens are not in the way). Shared by the teleport swap of `swapPlaces` (runtime/characters/maneuver-dice.mjs) and the Help swap
 * (runtime/turn/help-swap.mjs). The table sees and hears it (a bubble over `self`).
 */

import { MODULE_ID } from "../../constants.mjs";
import { notice } from "../shared.mjs";

/**
 * @param {TokenDocument} self
 * @param {TokenDocument} other
 * @param {string} [bubble]  The bubble's lang key.
 */
export async function exchangePlaces(self, other, bubble="Retour.Teleporte") {
  const at = t => { const p = t._source; return { x: p.x, y: p.y, elevation: p.elevation ?? 0, level: p.level ?? null }; };
  const from = at(self), to = at(other);
  const options = { constrainOptions: { ignoreWalls: true, ignoreTokens: true }, [MODULE_ID]: { cleared: true } };
  await other.move([{ ...from, snapped: true, action: "blink" }], options);
  await self.move([{ ...to, snapped: true, action: "blink" }], options);
  notice(self, { key: bubble }, "gain", { all: true, action: "teleport", outcome: "success" });
}
