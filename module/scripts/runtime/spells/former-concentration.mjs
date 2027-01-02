/**
 * #532 (owner's decision of 2026-12-30): the Concentration a cast replaces ends only when that cast is really applied.
 *
 * dnd5e ends the former Concentration while it pays the use (documents/activity/mixin.mjs, `use`: `beginConcentrating`, then
 * `endConcentration(usageConfig.concentration.end)`), before what the use still asks: the place of a summoned creature
 * (`_finalizeUsage`), the arrival of a teleportation, the roll window (`_triggerSubsequentActions`). Given up there, the use gives
 * back what it spent (runtime/engine/cancel.mjs) — but the former spell, its areas and its effects were already gone.
 *
 * So, for a use that may still be given up after it is paid, the end dnd5e asks is refused (`dnd5e.preEndConcentration`), and asked
 * again here once the use is applied; given up, the former Concentration simply stays. The caster holds both for that moment only.
 * Never for a recast of the spell already held: its two Concentrations could not be told apart (what the new cast summons is tied to
 * « the Concentration on this item », adapter/summons/summons.mjs), so dnd5e ends the old one as it pays, as before.
 * On the client that uses the activity. The rule is in core/spells/former-concentration.mjs.
 */

import { createFormerKeeper, keepsFormer } from "../../core/spells/former-concentration.mjs";
import { localPrompts } from "../../adapter/table/dialogs.mjs";
import { currentTeleport } from "../movement/teleport.mjs";
import { route } from "../router.mjs";
import { log } from "../shared.mjs";

const keeper = createFormerKeeper();

/** A use that shows nothing open for this long after its card is taken as applied (a roll made without window, an exit nobody told). */
const WATCH_MS = 2000;
/** Beyond that, a use is no longer « in progress » (as runtime/engine/cancel.mjs). */
const KEPT_MS = 300000;

/** caster uuid → { activity, timer, since, used, idle } */
const watched = new Map();

/** What the interface knows of what a use asks after it is paid: `(activity, usageConfig) => ({ teleports, rollWindow })`. */
let asksAfter = () => ({});

/** The same reading, for what else waits until a use is applied (runtime/health/hp-cost.mjs). */
export const askedAfterPayment = (activity, usageConfig) => asksAfter(activity, usageConfig) ?? {};

/** The interface gives its reader before the registration (runtime/ never imports ui/, nor reads its settings). */
export function formerConcentrationSource(read) {
  asksAfter = read;
}

function unwatch(caster) {
  const entry = watched.get(caster);
  if ( entry ) clearInterval(entry.timer);
  watched.delete(caster);
}

/** A failed end is told in the console: the caster then holds both, which the GM sees on the token. */
const notEnded = actor => err => log(`${actor.name}: former concentration not ended`, err);

async function endFormer(actor, effectId, why) {
  const effect = effectId ? actor?.effects.get(effectId) : null;
  if ( !effect ) return;
  log(`${actor.name}: former concentration (${effect.name}) ended, ${why}`);
  await actor.endConcentration(effect);
}

/**
 * Is something of this use still open on this client: its roll window, its teleportation being aimed — or a question (a reaction
 * offered, a refusal to force, a choice of the roll) that may come before them, as runtime/engine/lifecycle.mjs reads a use in progress?
 */
export function stillOpen(actor, activityUuid) {
  const jump = currentTeleport();
  // §884: the creature that jumps may be another than the user (« itself or a willing demon »).
  if ( jump && [jump.token?.actor, jump.user].includes(actor) ) return true;
  if ( localPrompts().length ) return true;
  const Dialog = globalThis.dnd5e?.applications?.dice?.RollConfigurationDialog;
  const { DialogV2 } = foundry.applications.api;
  for ( const app of foundry.applications.instances.values() ) {
    if ( !app.rendered ) continue;
    if ( app instanceof DialogV2 ) return true;
    if ( Dialog && (app instanceof Dialog) && (app.config?.subject?.uuid === activityUuid) ) return true;
  }
  return false;
}

/** The safety net: a use whose exit nobody told is applied once nothing of it is open any more (two looks in a row). */
function watch(actor, activity) {
  const caster = actor.uuid;
  unwatch(caster);
  const entry = { activity: activity.uuid, since: Date.now(), used: false, idle: 0, timer: null };
  entry.timer = setInterval(() => {
    const old = (Date.now() - entry.since) > KEPT_MS;
    // Until the card exists, dnd5e is still working on the use (the creature being placed).
    if ( !old && (!entry.used || stillOpen(actor, entry.activity)) ) { entry.idle = 0; return; }
    if ( !old && (++entry.idle < 2) ) return;
    settleFormer(activity, true).catch(notEnded(actor));
  }, WATCH_MS);
  watched.set(caster, entry);
}

/**
 * The use of this activity is settled: applied (`true`), the former Concentration it replaced ends now; given up, it stays.
 * Nothing when this use kept none.
 */
export async function settleFormer(activity, applied) {
  const actor = activity?.actor;
  if ( !actor?.uuid || (keeper.keptBy(actor.uuid) !== activity.uuid) ) return;
  unwatch(actor.uuid);
  const effect = keeper.settle(actor.uuid, activity.uuid, applied);
  if ( effect ) await endFormer(actor, effect, "its replacement is applied");
  else if ( !applied ) log(`${actor.name}: ${activity.item?.name ?? "use"} given up, the former concentration stays`);
}

/** Does this use keep a former Concentration of its caster for now? */
export function keepsFormerOf(activity) {
  const actor = activity?.actor;
  return !!actor?.uuid && (keeper.keptBy(actor.uuid) === activity.uuid);
}

/** `dnd5e.postActivityConsumption`: the use is paid, dnd5e is about to begin its Concentration and end the former one. */
function onPaid(activity, usageConfig) {
  const actor = activity?.actor;
  const concentration = usageConfig?.concentration;
  if ( !actor?.uuid ) return;
  const asks = askedAfterPayment(activity, usageConfig);
  const former = concentration?.end ? actor.effects.get(concentration.end) : null;
  const held = former?.getFlag("dnd5e", "item") ?? {};
  const keeps = keepsFormer({
    replaces: !!(concentration?.begin && former),
    sameSpell: !!activity.item && ((held.id === activity.item.id) || (held.data?._id === activity.item.id)),
    places: (activity.type === "summon") && !!usageConfig.create?.summons,
    teleports: !!asks.teleports,
    rollWindow: !!asks.rollWindow
  });
  if ( !keeps ) return;
  // A former use of this caster that nobody settled: taken as applied.
  const unsettled = keeper.arm(actor.uuid, activity.uuid, concentration.end);
  if ( unsettled && (unsettled !== concentration.end) ) {
    endFormer(actor, unsettled, "a new use begins").catch(notEnded(actor));
  }
  watch(actor, activity);
  log(`${activity.item?.name}: the former concentration is kept until this use is applied`);
}

/** `dnd5e.preEndConcentration`: the end dnd5e asks while it pays a use that may still be given up — refused, once. */
function onPreEnd(actor, effect) {
  if ( !actor?.uuid || !effect?.id ) return;
  if ( keeper.refuses(actor.uuid, effect.id) ) return false;
}

export function registerFormerConcentration() {
  route("dnd5e.postActivityConsumption", onPaid, { label: "former concentration: not kept" });
  route("dnd5e.preEndConcentration", onPreEnd, { cancellable: true, label: "former concentration: ended too early" });
  route("dnd5e.postUseActivity", activity => {
    const entry = activity?.actor ? watched.get(activity.actor.uuid) : null;
    if ( entry && (entry.activity === activity.uuid) ) { entry.used = true; entry.since = Date.now(); }
  }, { label: "former concentration: the card not seen" });
  // The roll is made: the use is applied.
  const rolled = (_rolls, { subject }={}) => { if ( subject ) return settleFormer(subject, true); };
  route("dnd5e.rollAttack", rolled, { label: "former concentration: not ended at the attack roll" });
  route("dnd5e.rollDamage", rolled, { label: "former concentration: not ended at the damage roll" });
}
