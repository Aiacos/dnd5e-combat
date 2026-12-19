/** The line a range problem says (runtime/turn/turn.mjs, `rangeProblems`): too close, out of range (or of reach), or — a widened Help — not perceived. */
import { loc } from "../shared.mjs";

export function rangeLine(problem, outOfRange="Souci.outOfRange") {
  if ( problem.unheard ) return loc("Souci.helpUnheard", { name: problem.name });
  return loc((problem.issue === "tooClose") ? "Souci.tooClose" : outOfRange, { name: problem.name });
}
