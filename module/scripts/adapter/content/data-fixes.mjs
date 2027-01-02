/**
 * O1 (SPEC §335): the fix of an item's premium data (`dataFixes`, core/content/data-fixes.mjs) on a dnd5e document.
 */
import { MODULE_ID } from "../../constants.mjs";
import { dataFixPlan, planIsEmpty, castFixes, withDataFixes } from "../../core/content/data-fixes.mjs";
import { reachFixes } from "../../core/content/monster-reach.mjs";
import { MONSTER_REACHES } from "../../content/monster-reaches.mjs";
import { contentOf } from "./content.mjs";

export const DATA_FIXES_SETTING = "dataFixes";

/** Does this world want the premium data fixed on creation? */
export const dataFixesOn = () => game.settings.get(MODULE_ID, DATA_FIXES_SETTING) === true;

/** What names a creature in MONSTER_REACHES: its compendium source, or its id in the compendium. */
const creatureKeys = actor => ({ source: actor?._stats?.compendiumSource ?? actor?.flags?.dnd5e?.sourceId ?? null, id: actor?.id ?? null });

/** What the item that casts this spell copy declares for its "cast" activity (`spellFixes.<id d'activité>`), or null. */
function spellFixesFor(item) {
  const cached = item.flags?.dnd5e?.cachedFor;
  const m = (typeof cached === "string") ? cached.match(/Item\.([A-Za-z0-9]{16})\.Activity\.([A-Za-z0-9]{16})$/) : null;
  const caster = m ? item.actor?.items?.get(m[1]) : null;
  return caster ? (contentOf(caster).entry?.spellFixes?.[m[2]] ?? null) : null;
}

/** The corrections declared for this item, whatever they still change. */
function fixesOf(item, source) {
  // `spellFixes`: the copy of a spell that a "cast" activity casts (`flags.dnd5e.cachedFor`) also receives what the item that
  // casts it declares for that activity (Wand of Fear: "Fear (18 m Cone)").
  const own = castFixes(contentOf(item).entry?.dataFixes, spellFixesFor(item));
  // Core#523: a monster's attack whose reach is missing or wrong, by creature.
  return [...(own ?? []), ...((item.actor ? reachFixes(MONSTER_REACHES, source, creatureKeys(item.actor)) : null) ?? [])];
}

/** An item's correction plan, or `null` if there is nothing to fix. */
export function dataFixPlanOf(item) {
  if ( item?.documentName !== "Item" ) return null;
  const source = item.toObject();
  const fixes = fixesOf(item, source);
  if ( !fixes.length ) return null;
  const plan = dataFixPlan(source, fixes);
  return planIsEmpty(plan) ? null : plan;
}

/** The item's source data as its corrections make it. */
export function correctedData(item) {
  const source = item.toObject();
  return withDataFixes(source, fixesOf(item, source)).data;
}

/**
 * Core#523: the items of a form (source data), with the reaches of its creature missing or wrong in the compendium. A transformed actor keeps no trace of the
 * creature it became: nothing can be fixed once it exists.
 * @param {object[]} items
 * @param {Actor} creature  The creature whose form is taken.
 * @returns {object[]}  The same array when nothing changes.
 */
export function withFormReaches(items, creature) {
  let changed = false;
  const fixed = items.map(item => {
    const { data, fields } = withDataFixes(item, reachFixes(MONSTER_REACHES, item, creatureKeys(creature)));
    changed ||= fields.length > 0;
    return data;
  });
  return changed ? fixed : items;
}

/** Core#523: the creature to transform into — a copy in memory, never written, when one of its reaches is missing or wrong. */
export function formWithReaches(creature) {
  if ( !dataFixesOn() ) return creature;
  const { items } = creature.toObject();
  const fixed = withFormReaches(items, creature);
  return (fixed === items) ? creature : creature.clone({ items: fixed }, { keepId: true, pack: null });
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
