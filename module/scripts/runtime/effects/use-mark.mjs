/**
 * Issue #409 — `useMark` (core/effects/use-mark.mjs): using a listed activity puts the engine's own timed effect on the user (the
 * previous mark of the item replaced); the token menu ends it (`endMark`), with the other effects that item left on the user. Its
 * time spent, the active GM removes it: in combat the core neither deletes nor marks it expired (seen 2026-12-13, scenario issue-409:
 * `remaining` -1, `expired` false, still applied after a turn change).
 */

import { MODULE_ID } from "../../constants.mjs";
import { USE_MARK_FLAG, markSpent, marksUse, useMarkData } from "../../core/effects/use-mark.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { originItemOf } from "../../adapter/engine/facts.mjs";
import { route } from "../router.mjs";
import { log } from "../shared.mjs";

/** The marks the actor carries: `{ effect, item, name }` (item: the item that put it, null once gone). */
export function marksOf(actor) {
  return (actor?.effects ?? []).filter(e => e.flags?.[MODULE_ID]?.[USE_MARK_FLAG]).map(effect => {
    const item = fromUuidSync(effect.flags[MODULE_ID][USE_MARK_FLAG].item ?? "", { strict: false }) ?? null;
    return { effect, item, name: item?.name ?? effect.name };
  });
}

async function onPostUse(activity) {
  const item = activity?.item;
  const actor = activity?.actor;
  const rule = item ? contentOf(item).entry?.useMark : null;
  if ( !marksUse(rule, activity.id) || !actor?.isOwner ) return;
  const previous = marksOf(actor).filter(m => m.effect.flags[MODULE_ID][USE_MARK_FLAG].item === item.uuid).map(m => m.effect.id);
  if ( previous.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", previous);
  await actor.createEmbeddedDocuments("ActiveEffect", [useMarkData({ rule, item, activityId: activity.id, moduleId: MODULE_ID })], { keepId: true });
  log(`${actor.name}: ${item.name} marked (${activity.name}, ${rule.duration.value} ${rule.duration.units})`);
}

/**
 * Ends a mark from the token menu: the mark, and the effects its item left on the same actor (Heavenly Wings' flying speed). What
 * the item put on other creatures keeps its own end.
 * @param {Actor} actor
 * @param {{ effect: ActiveEffect, item: Item|null, name: string }} mark
 */
export async function endMark(actor, mark) {
  const uuid = mark.effect.flags[MODULE_ID][USE_MARK_FLAG].item;
  const ids = (actor?.effects ?? []).filter(e => (e.id === mark.effect.id) || (e.origin === uuid) || (originItemOf(e)?.uuid === uuid)).map(e => e.id);
  await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
  log(`${actor.name}: ${mark.name} ended from the token menu (${ids.length} effect(s))`);
}

/** Removes the spent marks of the given actors (active GM). */
async function sweep(actors) {
  for ( const actor of new Set(actors) ) {
    const spent = marksOf(actor).filter(m => markSpent(m.effect.duration?.secondsRemaining ?? m.effect.duration?.remaining)).map(m => m.effect.id);
    if ( !spent.length ) continue;
    await actor.deleteEmbeddedDocuments("ActiveEffect", spent);
    log(`${actor.name}: ${spent.length} mark(s) ended, their time spent`);
  }
}
const combatActors = () => (game.combat?.combatants ?? []).map(c => c.actor).filter(Boolean);

export function registerUseMarks() {
  route("dnd5e.postUseActivity", activity => onPostUse(activity), { label: "use mark: effect not put" });
  route("updateCombat", (combat, changes) => ((("turn" in (changes ?? {})) || ("round" in (changes ?? {}))) ? sweep(combat.combatants.map(c => c.actor).filter(Boolean)) : null),
    { executor: true, label: "use mark: spent mark not removed" });
  route("updateWorldTime", () => sweep([...combatActors(), ...(canvas?.tokens?.placeables ?? []).map(t => t.actor).filter(Boolean)]),
    { executor: true, label: "use mark: spent mark not removed" });
}
