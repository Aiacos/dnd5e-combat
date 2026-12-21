/**
 * Two creatures exchange their places in one go (a Foundry `blink` for both: no movement is spent, no opportunity attack is provoked, walls and
 * tokens are not in the way). Shared by the teleport swap of `swapPlaces` (runtime/characters/maneuver-dice.mjs) and the Help swap
 * (runtime/turn/help-swap.mjs). The table sees and hears it (a bubble over `self`), but only when both moves really happened.
 *
 * Creatures of different sizes do not take each other's corner (core/movement/exchange.mjs). A move Foundry cancels is not a success; if the second
 * one fails, the first creature goes back, so there is never a half swap.
 */

import { MODULE_ID } from "../../constants.mjs";
import { exchangeSpots } from "../../core/movement/exchange.mjs";
import { log, notice } from "../shared.mjs";

/**
 * @param {TokenDocument} self
 * @param {TokenDocument} other
 * @param {string} [bubble]  The bubble's lang key.
 * @returns {Promise<boolean>}  true when both creatures moved.
 */
export async function exchangePlaces(self, other, bubble="Retour.Teleporte") {
  // Both creatures are read again from the scene: a document kept from before a long question may be gone.
  const scene = self.parent;
  const a = scene?.tokens.get(self.id), b = scene?.tokens.get(other.id);
  if ( !a || !b || (a === b) ) return false;
  const at = t => { const p = t._source; return { x: p.x, y: p.y, elevation: p.elevation ?? 0, level: p.level ?? null }; };
  const from = at(a), to = at(b);
  const size = t => ({ w: (t.width ?? 1) * scene.grid.sizeX, h: (t.height ?? 1) * scene.grid.sizeY });
  const spots = exchangeSpots({ x: from.x, y: from.y, ...size(a) }, { x: to.x, y: to.y, ...size(b) });
  const options = { constrainOptions: { ignoreWalls: true, ignoreTokens: true }, [MODULE_ID]: { cleared: true } };
  const move = (token, spot) => token.move([{ ...spot, snapped: true, action: "blink" }], options);
  if ( !(await move(b, { x: spots.b.x, y: spots.b.y, elevation: from.elevation, level: from.level })) ) return false;
  let second = false;
  try { second = await move(a, { x: spots.a.x, y: spots.a.y, elevation: to.elevation, level: to.level }); }
  catch(err) { log(`exchange: ${a.name} could not move (${err.message})`); }
  if ( !second ) {
    await move(b, { x: to.x, y: to.y, elevation: to.elevation, level: to.level });   // the first creature goes back
    log(`exchange: ${a.name} did not move, ${b.name} put back`);
    return false;
  }
  notice(a, { key: bubble }, "gain", { all: true, action: "teleport", outcome: "success" });
  return true;
}
