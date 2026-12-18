/**
 * Arcana lot 8 (F8, F12, F13): hit-point moments, Exhaustion rules and the weapon's damage in a replacing save. Decisions in
 * core/health/hp-moments.mjs and core/damage/weapon-damage.mjs.
 *
 *  - On the active GM, any HP change (dnd5e keeps the HP before the update in `options.dnd5e.hp`): the creature that becomes Bloodied
 *    gets its `becomesBloodied` window; one that drops to 0 opens `seesDrop` for the creatures that see it (runtime/engine/reactions.mjs) and `dropsNear` for every other creature (drop-windows.mjs).
 *  - `locksExhaustion` (Iron Body): on the client that updates the actor, a raise of `system.attributes.exhaustion` is brought back to the
 *    current level while the actor carries an effect of such an item; everyone is told.
 *  - `exhaustionOnUse` (Grave Power): the Exhaustion the data makes the activity consume is left out of the consumption (dnd5e refuses the
 *    use at 0 Exhaustion otherwise), then one level is removed if there is one.
 *  - `weaponDamage` (Piercing Shot, Seeking Shot): the damage roll of the activity adds the base damage of the weapon (dnd5e's own damage
 *    configuration of its attack, ability modifier included).
 */

import { MODULE_ID } from "../../constants.mjs";
import { becameBloodied, droppedToZero, lockedExhaustion, exhaustionAfterUse, resourcesWithoutExhaustion } from "../../core/health/hp-moments.mjs";
import { shotWeapon } from "../../core/damage/weapon-damage.mjs";
import { contentOf, identifierOf } from "../../adapter/content/content.mjs";
import { originItemOf } from "../../adapter/engine/facts.mjs";
import { windowBecomesBloodied, windowSeesDrop } from "../engine/reactions.mjs";
import { windowDropsNear } from "../engine/drop-windows.mjs";
import { route } from "../router.mjs";
import { log, loc, notice } from "../shared.mjs";

// Arcana bench C6: `getActiveTokens(false, true)` already gives TokenDocuments — reading `.document` on one gave undefined, so a linked
// actor (a player character) never got its Bloodied / drop-to-0 window nor the Iron Body notice.
const tokenOfActor = actor => actor?.token ?? actor?.getActiveTokens?.(false, true)?.[0] ?? null;

/* -------------------------------------------- */
/*  Hit-point moments (F12)                     */
/* -------------------------------------------- */

function onUpdateActor(actor, changed, options) {
  if ( !foundry.utils.hasProperty(changed ?? {}, "system.attributes.hp") || options?.isRest || options?.isAdvancement ) return;
  const before = options?.dnd5e?.hp;
  const hp = actor.system?.attributes?.hp;
  if ( !before || !hp ) return;
  const token = tokenOfActor(actor);
  if ( !token?.parent ) return;
  const max = Number(hp.effectiveMax ?? hp.max);
  if ( becameBloodied(before, hp, max) ) windowBecomesBloodied(token.uuid);
  if ( droppedToZero(before, hp) ) { windowSeesDrop(token); windowDropsNear(token); }
}

/* -------------------------------------------- */
/*  Exhaustion (F8)                             */
/* -------------------------------------------- */

/** The item, among those whose effects the actor carries, that locks its Exhaustion, or null. */
export function exhaustionLockOf(actor) {
  for ( const effect of Array.from(actor?.appliedEffects ?? actor?.effects ?? []) ) {
    if ( effect.disabled || effect.isSuppressed ) continue;
    const item = originItemOf(effect);
    if ( item && (contentOf(item).entry?.locksExhaustion === true) ) return item;
  }
  return null;
}

function onPreUpdateActor(actor, changes) {
  const path = "system.attributes.exhaustion";
  if ( !foundry.utils.hasProperty(changes ?? {}, path) ) return true;
  const current = Number(actor.system?.attributes?.exhaustion) || 0;
  const asked = foundry.utils.getProperty(changes, path);
  const kept = lockedExhaustion(current, asked);
  if ( kept === asked ) return true;
  const item = exhaustionLockOf(actor);
  if ( !item ) return true;
  foundry.utils.setProperty(changes, path, kept);
  const token = tokenOfActor(actor);
  if ( token ) notice(token, { key: "Retour.EpuisementBloque", data: { item: item.name } }, "refused", { all: true, action: "stage", outcome: "failure" });
  log(`${actor.name}: no Exhaustion gained (${item.name})`);
  return true;
}

/** The `exhaustionOnUse` rule of the actor that covers this activity (its item's identifier), or null. */
function exhaustionRuleFor(activity) {
  const identifier = activity?.item ? identifierOf(activity.item).id : null;
  if ( !identifier ) return null;
  for ( const item of activity.actor?.items ?? [] ) {
    const rule = contentOf(item).entry?.exhaustionOnUse;
    if ( rule?.item === identifier ) return { ...rule, from: item };
  }
  return null;
}

function onPreActivityConsumption(activity, usageConfig) {
  if ( !exhaustionRuleFor(activity) || !usageConfig ) return true;
  const targets = Array.from(activity.consumption?.targets ?? []);
  const consume = usageConfig.consume;
  const chosen = (consume === true) ? true : (consume?.resources ?? true);
  if ( (consume === false) || (chosen === false) ) return true;
  const kept = resourcesWithoutExhaustion(targets, chosen);
  if ( !kept ) return true;
  usageConfig.consume = (consume === true) ? { action: true, spellSlot: true, resources: kept } : { ...(consume ?? {}), resources: kept };
  return true;
}

async function onPostUseActivity(activity) {
  const rule = exhaustionRuleFor(activity);
  const actor = activity?.actor;
  if ( !rule || !actor?.isOwner ) return;
  const current = Number(actor.system?.attributes?.exhaustion) || 0;
  if ( current <= 0 ) return;
  const next = exhaustionAfterUse(current, rule);
  await actor.update({ "system.attributes.exhaustion": next });
  const token = tokenOfActor(actor);
  if ( token ) notice(token, { key: "Retour.EpuisementRetire", data: { item: rule.from.name } }, "gain", { all: true, action: "stage", outcome: "success" });
  log(`${rule.from.name}: ${actor.name}'s Exhaustion ${current} -> ${next}`);
}

/* -------------------------------------------- */
/*  Weapon damage in a replacing save (F13)     */
/* -------------------------------------------- */

function onPreRollDamage(config) {
  const activity = config?.subject;
  const rule = activity?.item ? contentOf(activity.item).entry?.weaponDamage : null;
  if ( !rule || (rule.activity !== activity.id) || !config.rolls || !activity.actor ) return true;
  const weapons = (activity.actor.items ?? []).filter(i => i.type === "weapon");
  const id = shotWeapon(rule, weapons.map(w => ({ id: w.id, equipped: !!w.system?.equipped,
    hasAttack: !!w.system?.activities?.find?.(a => a.type === "attack"), ammunition: !!w.system?.properties?.has?.("amm") })));
  const weapon = id ? activity.actor.items.get(id) : null;
  const attack = weapon?.system?.activities?.find?.(a => a.type === "attack");
  if ( !attack ) {
    ui.notifications.warn(loc("DegatsArme.SansArme", { item: activity.item.name }));
    return true;
  }
  let base = null;
  try { base = attack.getDamageConfig({})?.rolls?.[0] ?? null; } catch ( err ) { console.warn(`${MODULE_ID} | ${weapon.name}: damage not read`, err); }
  if ( !base?.parts?.length ) return true;
  config.rolls.push({ data: base.data ?? attack.getRollData(), parts: [...base.parts],
    options: { type: base.options?.type, types: base.options?.types ?? [base.options?.type].filter(Boolean), properties: base.options?.properties ?? [] } });
  log(`${activity.item.name}: + ${weapon.name}'s damage (${base.parts.join(" + ")})`);
  return true;
}

export function registerHpMoments() {
  route("updateActor", onUpdateActor, { executor: true, label: "Bloodied / drop to 0 windows not opened" });
  route("preUpdateActor", onPreUpdateActor, { cancellable: true, label: "Exhaustion lock not applied" });
  route("dnd5e.preActivityConsumption", onPreActivityConsumption, { cancellable: true, label: "Exhaustion consumption not left out" });
  route("dnd5e.postUseActivity", activity => { onPostUseActivity(activity).catch(err => console.error(`${MODULE_ID} | Exhaustion on use`, err)); },
    { label: "Exhaustion not lowered on use" });
  route("dnd5e.preRollDamageV2", onPreRollDamage, { cancellable: true, label: "weapon damage not added to the shot" });
}
