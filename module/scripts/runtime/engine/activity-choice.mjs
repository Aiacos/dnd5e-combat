/**
 * The activity choice of dnd5e, answered when there is nothing to choose (SPEC §41.1, §42.1). `Item5e#use` opens
 * `ActivityChoiceDialog` for any item with several activities (documents/item.mjs:759 — no hook before it). At the render of the
 * window, if the rule of core/engine/activity-choice.mjs designates an activity, we click its button for the player
 * (templates/activity/activity-choices.hbs, `data-action="choose"`) and the window, rendered invisible, closes at once.
 * No patch: the render hook of the application and its own button. Shift + click (dnd5e: the first activity, without a
 * window) and the list of activities of the sheet remain there to reach the others.
 *
 * On the client of the one who uses the item.
 */

import { activityToUse } from "../../core/engine/activity-choice.mjs";
import { contentOf, withoutDasOf } from "../../adapter/content/content.mjs";
import { originItemOf, isWounded } from "../../adapter/engine/facts.mjs";
import { swallowOf } from "../../adapter/monsters/swallow.mjs";
import { slotLeft } from "../../adapter/characters/grimoire.mjs";
import { isPending } from "../../adapter/table/vanilla-state.mjs";
import { route } from "../router.mjs";
import { log } from "../shared.mjs";

/**
 * Is the spell already running for its caster? They concentrate on it, or an Active Effect from this item is in place — on
 * them (the flame of "Produce Flame", Armor of Agathys) or on a creature of the displayed scene (Hex, Hunter's Mark).
 */
function isRunning(item) {
  const actor = item.actor;
  if ( !actor ) return false;
  if ( actor.concentration?.items?.has?.(item) ) return true;
  const mine = effect => !effect.disabled && (originItemOf(effect) === item);
  if ( actor.effects.some(mine) ) return true;
  return (canvas?.scene?.tokens?.contents ?? []).some(t => t.actor && (t.actor !== actor) && t.actor.effects.some(mine));
}

/**
 * A free casting that remains: an activity that casts the spell without a slot on limited uses — its own,
 * or the item's for the "forward" activity that dnd5e creates (SpellConfigurationData#applySpellChanges; ForwardActivity#use
 * recasts without a slot).
 */
function freeCast(item, a) {
  if ( (a.consumption?.spellSlot !== false) && (a.type !== "forward") ) return false;
  // §230: a "forward" to an activity that asks for a higher spell level than the spell's (the flying mount of Find
  // Steed, level 4) is not a free casting: it casts at the base level.
  const minLevel = contentOf(item).entry?.summon?.minLevels?.[a.activity?.id ?? a.id];
  if ( Number.isFinite(minLevel) && ((item.system?.level ?? 0) < minLevel) ) return false;
  const left = u => (u?.max > 0) && (u.value > 0);
  const onItem = (a.consumption?.targets ?? []).some(t => (t.type === "itemUses") && !t.target);
  return onItem ? left(item.system.uses) : left(a.uses);
}

/**
 * The activity that creates the item's absorbing pool (`absorb.activeAfter`, Arcane Ward's "Create Ward"), while that pool does
 * not exist: the creating activity has no use spent since the last long rest (same test as adapter/damage/absorb.mjs `poolsOf`).
 * Null once created, or for an item without such a pool.
 */
function poolToCreate(item, entry) {
  const id = entry?.absorb?.activeAfter;
  const creator = id ? item.system.activities?.get(id) : null;
  if ( !creator ) return null;
  return (creator.uses?.spent > 0) ? null : id;
}

/** Casting times that cost something on the turn (§46) — not "special", "start / end of turn", nor none. */
const COSTS = new Set(["action", "bonus", "reaction", "legendary", "mythic", "lair"]);

function onRenderActivityChoice(app, element) {
  const item = app?.item;
  if ( !item ) return;
  // §611: "Use without DAS" — dnd5e's own choice, shown to the player as dnd5e alone would.
  // The same for an item on the world's "without DAS" list: every use of it is dnd5e's.
  if ( isPending(item.uuid) || withoutDasOf(item) ) return;
  const entry = contentOf(item).entry;
  const buttons = [...element.querySelectorAll('[data-action="choose"][data-activity-id]')];
  const activities = buttons.map(b => item.system.activities?.get(b.dataset.activityId)).filter(Boolean)
    .map(a => ({ id: a.id, timed: !!a.activation?.type, slot: (a.consumption?.spellSlot !== false) && (a.type !== "forward"), type: a.type,
      cost: COSTS.has(a.activation?.type ?? ""), free: freeCast(item, a) }));
  if ( activities.length < 2 ) return;
  const targets = Array.from(game.user.targets).map(t => t.actor).filter(Boolean);
  const wanted = activityToUse({
    activities, level: (item.type === "spell") ? (item.system.level ?? 0) : 0,
    known: !!entry && (Object.keys(entry).length > 0), running: isRunning(item),
    byWounds: entry?.byWounds ?? null, wounded: (targets.length > 0) && targets.every(isWounded),
    // §45: Swallow / Engulf — the activity that swallows; the others (damage each turn, exit from the corpse) are the engine's.
    entry: swallowOf(item)?.entry?.id ?? null,
    create: poolToCreate(item, entry),
    slotLeft: slotLeft(item)
  });
  const button = wanted ? buttons.find(b => b.dataset.activityId === wanted) : null;
  if ( !button ) return;
  log(`${item.name}: activity choice answered (${item.system.activities.get(wanted)?.name ?? wanted})`);
  element.style.visibility = "hidden";   // the window closes on click: so it does not flicker
  button.click();
}

export function registerActivityChoice() {
  route("renderActivityChoiceDialog", onRenderActivityChoice, { label: "activity choice answered" });
}
