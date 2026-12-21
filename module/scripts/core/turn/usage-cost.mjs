/**
 * What a use cost the budget, as a rule reads it ("damage dealt as part of the Attack or Magic action"): the cost the engine charged
 * (`action`, `bonus`, `reaction`, `free`), with the off-hand weapon attack counted as a Bonus Action unless the weapon's Nick mastery
 * makes it part of the Attack action. Pure.
 * @param {{cost: string|null, offhand?: boolean, nick?: boolean}} request  The budget request of the use (adapter/turn/turn.mjs `requestFor`).
 * @returns {string|null}
 */
export function usageCost({ cost=null, offhand=false, nick=false }={}) {
  if ( offhand && !nick && ((cost === "action") || !cost) ) return "bonus";
  return cost ?? null;
}
