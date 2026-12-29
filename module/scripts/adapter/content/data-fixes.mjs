/**
 * O1 (SPEC §335): the fix of an item's premium data (`dataFixes`, core/content/data-fixes.mjs) on a dnd5e document.
 */
import { MODULE_ID } from "../../constants.mjs";
import { dataFixPlan, planIsEmpty, castFixes } from "../../core/content/data-fixes.mjs";
import { contentOf } from "./content.mjs";

/** What the item that casts this spell copy declares for its "cast" activity (`spellFixes.<id d'activité>`), or null. */
function spellFixesFor(item) {
  const cached = item.flags?.dnd5e?.cachedFor;
  const m = (typeof cached === "string") ? cached.match(/Item\.([A-Za-z0-9]{16})\.Activity\.([A-Za-z0-9]{16})$/) : null;
  const caster = m ? item.actor?.items?.get(m[1]) : null;
  return caster ? (contentOf(caster).entry?.spellFixes?.[m[2]] ?? null) : null;
}

/** An item's correction plan, or `null` if there is nothing to fix. */
export function dataFixPlanOf(item) {
  if ( item?.documentName !== "Item" ) return null;
  // `spellFixes`: the copy of a spell that a "cast" activity casts (`flags.dnd5e.cachedFor`) also receives what the item that
  // casts it declares for that activity (Wand of Fear: "Fear (18 m Cone)").
  const fixes = castFixes(contentOf(item).entry?.dataFixes, spellFixesFor(item));
  if ( !fixes ) return null;
  const plan = dataFixPlan(item.toObject(), fixes);
  return planIsEmpty(plan) ? null : plan;
}

/**
 * #362: the fixes in flight on this client, by item uuid. The creation hook (runtime/content/data-fixes.mjs) is not awaited by
 * whoever created the item: a world diagnostic that replaces an item, then fixes the same item in the same pass, used to create the
 * same effect id a second time, and the server refused it.
 */
const inFlight = new Map();

/** The server's refusal of an embedded document whose id the collection already holds. */
const isDuplicateId = err => /already exists within the parent collection/.test(String(err?.message ?? err));

/** The effects to create that the item does not hold yet. */
const missingEffects = (item, create) => create.filter(e => !item.effects?.has?.(e._id));

/**
 * Applies the plan: fields of the item, then fixed effects, then created effects (with their id). One fix at a time per item on
 * this client; an effect the item already holds when its turn comes is not created again (#362).
 */
export function applyDataFixes(item, plan) {
  const key = item.uuid ?? item;
  // The previous fix's own caller reports its failure: here it only has to be over.
  const next = () => writeDataFixes(item, plan);
  const run = (inFlight.get(key) ?? Promise.resolve()).then(next, next);
  inFlight.set(key, run);
  const release = () => { if ( inFlight.get(key) === run ) inFlight.delete(key); };
  run.then(release, release);
  return run;
}

async function writeDataFixes(item, plan) {
  const options = { [MODULE_ID]: { dataFix: true } };
  if ( Object.keys(plan.item).length ) await item.update(plan.item, options);
  if ( plan.effects.length ) await item.updateEmbeddedDocuments("ActiveEffect", plan.effects, options);
  // A name that is a translation key (DND5ECOMBAT.…) is written in the language of the client that creates the effect.
  const create = missingEffects(item, plan.create).map(e => (/^DND5ECOMBAT\./.test(e.name ?? "") ? { ...e, name: game.i18n.localize(e.name) } : e));
  if ( !create.length ) return;
  try {
    await item.createEmbeddedDocuments("ActiveEffect", create, { ...options, keepId: true });
  } catch(err) {
    // Another client (a second GM) created the same effect in the meantime: what we meant to create is there, nothing failed.
    if ( isDuplicateId(err) && !missingEffects(item, plan.create).length ) return;
    throw err;
  }
}
