/** The line a range problem says (runtime/turn/turn.mjs, `rangeProblems`): too close, out of range (or of reach), or — a widened Help — not perceived. */
import { loc } from "../shared.mjs";

export function rangeLine(problem, outOfRange="Souci.outOfRange") {
  const name = problem.shown ?? problem.name;   // MNU-109: the name this user may read
  if ( problem.unheard ) return loc("Souci.helpUnheard", { name });
  return loc((problem.issue === "tooClose") ? "Souci.tooClose" : outOfRange, { name });
}
