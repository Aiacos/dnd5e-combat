/**
 * Core#327: a neighbour module's own reasons against a use, read with the engine's (runtime/turn/turn.mjs `useIssues`). They go
 * through the same forceable legality window ("do it anyway", the GM told through `forced`) and grey the same interface buttons.
 * The engine names no neighbour: it only publishes the hook below and reads back the strings pushed into `reasons`.
 */
import { MODULE_ID } from "../../constants.mjs";
import { basicActionOf } from "../../adapter/turn/basics.mjs";

/**
 * The translated reasons listeners give against this use; empty when none.
 * @param {Activity} activity
 * @param {{inCombat?: boolean}} [options]
 * @returns {string[]}
 */
export function neighbourIssues(activity, { inCombat=false }={}) {
  const reasons = [];
  // Core#327: on the client that checks a use (legality window, interface buttons), before the use: `({ activity, actor, basicAction, inCombat, reasons })`. A listener pushes translated strings into `reasons`; each becomes a forceable refusal ("do it anyway"). Synchronous, called often: keep it cheap.
  Hooks.callAll(`${MODULE_ID}.useIssues`, { activity, actor: activity?.actor ?? null, basicAction: basicActionOf(activity?.item), inCombat, reasons });
  return reasons.filter(r => (typeof r === "string") && r);
}
