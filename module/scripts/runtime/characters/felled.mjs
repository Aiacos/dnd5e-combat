/**
 * Felled enemy (SPEC §16.25, key `onFell`): Dark One's Blessing. On the active GM, at the engine's output hook
 * `dnd5e-combat.resolution`, once the resolution is closed: each target that went from more than 0 to 0 HP. Each creature in the
 * scene that carries an `onFell` item and is hostile to it benefits if it is the one that made it fall, or if it is within
 * `radius` of the victim: the item's activity plays (Temporary Hit Points, which dnd5e does not stack).
 * Limit: damage applied outside the engine (the system's board, the token bar) is not seen.
 */

import { STEPS } from "../../core/engine/action.mjs";
import { contentOf, identifierOf } from "../../adapter/content/content.mjs";
import { comesFromItemEffect } from "../../adapter/engine/facts.mjs";
import { distanceBetween } from "../../adapter/turn/turn.mjs";
import { maximizeDialogConfig } from "../../adapter/damage/maximize.mjs";
import { MODULE_ID } from "../../constants.mjs";
import { route } from "../router.mjs";
import { enqueue } from "../queue.mjs";
import { log, notice } from "../shared.mjs";
import { isObjectToken } from "../../adapter/movement/bodies.mjs";
import { isUnpilotedObject } from "../../adapter/table/unpiloted-object.mjs";
import { areEnemies } from "../../adapter/table/factions.mjs";
import { lengthIn } from "../../adapter/movement/units.mjs";

const seen = new Set();

/**
 * The `onFell` items of the actor and their rules — one per identifier (a sheet may carry two copies of the same item), but every
 * distinct item plays (Arcana lot 9: Dark One's Blessing and a Spirit Lantern on one creature).
 */
function fellRulesOf(actor) {
  const found = new Map();
  for ( const item of actor?.items ?? [] ) {
    const rule = contentOf(item).entry?.onFell;
    const key = identifierOf(item).id ?? item.id;
    if ( rule && !found.has(key) ) found.set(key, { item, rule });
  }
  return [...found.values()];
}

/**
 * Arcana lot 9 (6c): `whileEffect` — does the bearer carry that effect of the item, enabled? Only what is applied to the actor counts
 * (`appliedEffects`: a copy on the actor, or the item's own effect when it really transfers). Arcana bench C6: the item's own effect
 * was enough before, but a spell's is never applied and reads `disabled: false` — Spirit Lantern counted as lit as soon as the
 * spell was on the sheet.
 */
function carriesItemEffect(actor, item, id) {
  return Array.from(actor?.appliedEffects ?? actor?.effects ?? []).some(e => !e.disabled && !e.isSuppressed && comesFromItemEffect(e, id));
}

async function onResolution(resolution) {
  if ( (resolution?.step !== STEPS.DONE) || seen.has(resolution.id) ) return;
  const fallen = (resolution.log ?? []).filter(l => (l.at === "applyDamage") && !l.kind && (l.before?.value > 0) && (l.after?.value === 0));
  if ( !fallen.length ) return;
  seen.add(resolution.id);
  for ( const entry of fallen ) {
    const victim = fromUuidSync(entry.token, { strict: false });
    if ( !victim?.parent || isUnpilotedObject(victim) ) continue;   // REA-117: a destroyed trap is no enemy brought down
    for ( const token of victim.parent.tokens ) {
      if ( (token === victim) || !token.actor || isObjectToken(token) || ((token.actor.system.attributes?.hp?.value ?? 0) <= 0) ) continue;
      for ( const found of fellRulesOf(token.actor) ) {
        if ( !areEnemies(token, victim) ) continue;
        if ( found.rule.whileEffect && !carriesItemEffect(token.actor, found.item, found.rule.whileEffect) ) continue;
        const mine = !found.rule.nearOnly && !!resolution.source && (token.actor.uuid === resolution.source);
        const limit = lengthIn(found.rule.radius, found.rule.units, victim.parent.grid.units);
        if ( !mine && !(distanceBetween(token, victim).value <= limit + 1e-6) ) continue;
        const activities = found.item.system.activities;
        const activity = activities?.get(found.rule.activity ?? "") ?? activities?.find(a => a.type === "heal");
        if ( !activity ) continue;
        log(`${found.item.name}: ${victim.name} falls ${mine ? "to the blows of" : "near"} ${token.name}`);
        // The heal is rolled here, without a window: dnd5e's chained action (heal.mjs:60) would open the roll window on the
        // GM's side, for lack of an event. Attached to its card (`system.origin`), it follows the engine's common path.
        const used = await activity.use({ subsequentActions: false, [MODULE_ID]: { confirmed: true } }, { configure: false },
          { data: { speaker: ChatMessage.getSpeaker({ token }) } });
        // Arcana lot 9 (6c): an activity without a damage or healing roll (Spirit Lantern's Capture Soul gives a use back) is only used.
        if ( used?.message && (typeof activity.rollDamage === "function") ) {
          await activity.rollDamage({}, maximizeDialogConfig(null, activity.actor) ?? { configure: false }, { data: { system: { origin: used.message.id } } });
        } else if ( used ) {
          notice(token, { key: "Retour.ActiviteJouee", data: { item: found.item.name, activity: activity.name || found.item.name } }, "gain",
            { all: true, action: "stage", outcome: "success" });
        }
      }
    }
  }
}

export function registerFelled() {
  route(`${MODULE_ID}.resolution`, resolution => enqueue(`felled:${resolution?.id}`, () => onResolution(resolution)),
    { executor: true, label: "felled enemy: blessing not played" });
}
