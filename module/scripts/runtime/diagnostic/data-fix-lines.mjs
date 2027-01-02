/**
 * The "data-fixes" check of the world diagnostic. O1 (§335): the premium items whose data contradicts the rule and that the engine knows how
 * to fix (`dataFixes`, core/content/data-fixes.mjs) — what the active GM does at creation (runtime/content/data-fixes.mjs) for what already
 * existed. Only the fields of the plan change; a value edited by hand (different from the declared original) does not move.
 *
 * §885: a correction that gives the bearer a power at once (an effect missing from the compendium item, as on the Robe of Stars) has its own
 * line, not ticked: a GM may have written that bonus on the sheet by hand meanwhile. The other corrections of the item stay ticked.
 */
import { esc, loc } from "../shared.mjs";
import { rootOf } from "./backup.mjs";
import { fresh } from "./fresh.mjs";
import { markGiven, powerText } from "./powers.mjs";
import { applyDataFixes, correctedData, dataFixPlanOf } from "../../adapter/content/data-fixes.mjs";
import { newPowers, splitPlan } from "../../core/diagnostic/new-powers.mjs";

/** The item's corrections now, in two plans, and the effects that give a power. Null when there is nothing to correct. */
function partsOf(item) {
  const plan = dataFixPlanOf(item);
  if ( !plan ) return null;
  const powers = newPowers(item.toObject(), correctedData(item));
  return { ...splitPlan(plan, powers.map(e => e._id)), effects: powers };
}

/**
 * The tasks of the check over these items.
 * @param {Item[]} items
 * @param {(item: Item) => string} whereOf  The "sheet — item" label.
 */
export function dataFixTasks(items, whereOf) {
  const tasks = [];
  const add = (scanned, part, text, preselect) => tasks.push({ root: rootOf(scanned), where: whereOf(scanned), text, preselect,
    apply: async () => {
      const item = fresh(scanned);
      const now = partsOf(item)?.[part];
      if ( !now?.fields.length ) return text;
      await applyDataFixes(item, now);
      await markGiven(item, now.create.map(e => e._id));
      return text;
    } });
  for ( const scanned of items ) {
    const parts = partsOf(scanned);
    if ( !parts ) continue;
    const line = part => loc("Macro.DataFixes.Line", { name: esc(scanned.name), count: parts[part].fields.length });
    if ( parts.data.fields.length ) add(scanned, "data", line("data"), true);
    if ( parts.powers.fields.length ) add(scanned, "powers", `${line("powers")} — ${powerText(parts.effects)}`, false);
  }
  return tasks;
}
