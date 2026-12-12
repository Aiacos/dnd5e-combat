/**
 * `hitInstead` (Energy Bow, Arrow of Restraint): the question asked when the attack is used, before it is rolled.
 *
 *  - Author's client (`dnd5e.preUseActivity`, registered before the legality check): the use is suspended, the author chooses
 *    between the damage and the sibling activity, and the use starts again with the answer
 *    (`usageConfig["dnd5e-combat"].hitInstead`, which an intent may also give in advance). The answer goes on the usage card.
 *  - The sibling chosen where the rule does not apply (not a ranged attack, not exactly one target, a target that is not a
 *    creature): the reasons leave with the use (`issues`), so the legality window shows them with "Use anyway"; forced, the GM and
 *    the table are told and the card is marked, like any other refusal.
 *  - Active GM's client: the plan of the attack then carries no damage and the sibling's save, chained to the hit
 *    (adapter/engine/usage.mjs); when the save is requested, every client sees and hears the notice on the target
 *    (runtime/engine/engine-commands.mjs).
 */

import { MODULE_ID } from "../../constants.mjs";
import { hitInsteadSiblingOf } from "../../adapter/engine/usage.mjs";
import { isRangedWeaponAttack } from "../../adapter/attack/cover.mjs";
import { usageTokenOf } from "../../adapter/turn/turn.mjs";
import { timedWait } from "../../adapter/table/dialogs.mjs";
import { hitInsteadChoice, hitInsteadRefusals } from "../../core/attack/hit-instead.mjs";
import { mergeIssues } from "../../core/engine/forced.mjs";
import { route } from "../router.mjs";
import { relaunchUse } from "../engine/relaunch.mjs";
import { log, loc, locEsc } from "../shared.mjs";

/** The question. Closed, or left unanswered until the window's delay: the damage. */
function ask(activity, sibling) {
  return timedWait({
    window: { title: `${activity.item.name} — ${activity.actor?.name ?? ""}`, icon: "fa-solid fa-bullseye" },
    content: `<p>${locEsc("HitInstead.Question", { item: activity.item.name, activity: sibling.name })}</p>`,
    buttons: [
      { action: "damage", icon: "fa-solid fa-burst", label: loc("HitInstead.Damage"), default: true },
      { action: "instead", icon: "fa-solid fa-link", label: sibling.name }
    ]
  }, { fallback: "damage", awaiting: { actor: activity.actor, kind: "choice" } });
}

/** The reasons why the sibling does not apply to this use, translated (empty: it applies). */
function refusals(activity, usageConfig) {
  const origin = usageTokenOf(activity);
  const targets = Array.from(game.user.targets).filter(t => t.document !== origin).map(t => ({ creature: !!t.actor }));
  const ranged = isRangedWeaponAttack(activity, usageConfig?.[MODULE_ID]?.attackMode ?? null);
  return hitInsteadRefusals({ targets, ranged }).map(key => loc(`Souci.hitInstead.${key}`, { item: activity.item.name }));
}

/** `dnd5e.preUseActivity`: the choice (given in advance, or asked) and, for the sibling, what stands in its way. */
function onPreUse(activity, usageConfig, dialogConfig, messageConfig) {
  const sibling = hitInsteadSiblingOf(activity);
  if ( !sibling ) return true;
  const ours = (usageConfig[MODULE_ID] ??= {});
  const choice = hitInsteadChoice(ours.hitInstead);
  if ( !choice ) {
    // The targets of the suspended use leave again with the relaunch (a caller may have released them meanwhile).
    const targets = Array.from(game.user.targets);
    ask(activity, sibling).then(picked => {
      if ( !game.user.targets.size ) for ( const t of targets ) t.setTarget(true, { releaseOthers: false });
      relaunchUse(activity, { ...usageConfig, [MODULE_ID]: { ...ours, hitInstead: hitInsteadChoice(picked) ?? "damage" } },
        dialogConfig, messageConfig);
    }).catch(err => console.error(`${MODULE_ID} | hitInstead`, err));
    return false;
  }
  if ( messageConfig ) foundry.utils.setProperty(messageConfig, `data.flags.${MODULE_ID}.hitInstead`, choice);
  if ( choice !== "instead" ) return true;
  // Once confirmed in the legality window, the reasons are already on the card (`overridden`).
  if ( !ours.confirmed ) {
    const reasons = refusals(activity, usageConfig);
    if ( reasons.length ) ours.issues = mergeIssues(ours.issues ?? [], reasons);
  }
  log(`${activity.item.name}: ${activity.actor?.name ?? "?"} chooses ${sibling.name} instead of the damage`);
  return true;
}

export function registerHitInstead() {
  route("dnd5e.preUseActivity", onPreUse, { cancellable: true, label: "hitInstead: damage or sibling activity not chosen" });
}
