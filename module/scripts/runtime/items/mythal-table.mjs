/**
 * Heroes of Faerun F8 (Mythal Touched, Mythal Ward): « if a spell attack hits you or you fail a saving throw against a spell, you can take a
 * Reaction to roll on the Mythal-Touched Magic table ». The window is the player's choice (the item's `isHit` and `failsAgainst`
 * declarations); once the Reaction's activity is used (it pays one of the feat's uses), the table is drawn in chat here and its outcome played
 * (content key `mythalTable`, outcomes in core/items/mythal-table.mjs). Active GM: the windows run there.
 *  - 1-2: the burst activity (Dexterity save, Force) on every creature within its radius of the bearer, the bearer included, 1d8 per level of
 *    the triggering spell (a cantrip: none);
 *  - 8-10: the gravity activity on every creature within its radius (its failed save lifts the creature, as the Core's Reverse Gravity);
 *  - 11-13: the stun activity on the bearer and on the spell's caster (Constitution save, Stunned until the end of its next turn);
 *  - 14-17: +2 AC for 1 minute on the bearer — read again by the hit window, which judges the spell attack again (as Shield);
 *  - 20: the spell dissipates — once its resolution is settled, everything it applied is undone (every target), its caster's concentration on
 *    it ends and the slot it spent is given back;
 *  - 3-7 (telepathic link) and 18-19 (objects on fire): said in chat and on the bearer, left to the GM.
 */
import { contentOf } from "../../adapter/content/content.mjs";
import { placeItemEffect } from "../../adapter/effects/effects.mjs";
import { explodeAround } from "../../adapter/areas/areas.mjs";
import { settledResolution } from "../../adapter/engine/messages.mjs";
import { explosionRadius } from "../../core/areas/burst.mjs";
import { knownCastLevel } from "../../core/spells/counter.mjs";
import { burstScaling, mythalAbility, mythalOutcome, slotRefund, MYTHAL_GM_OUTCOMES } from "../../core/items/mythal-table.mjs";
import { caughtAround } from "../areas/bursts.mjs";
import { fireTargetWindow } from "../engine/reactions.mjs";
import { resolutionOn, undo } from "../engine/engine.mjs";
import { STEPS } from "../../core/engine/action.mjs";
import { log, notice } from "../shared.mjs";

/**
 * The `failsAgainst` window: each creature that just failed the saving throw of an activity (any author; the declaration filters on spells).
 * Without waiting; the resolution's carrier travels in the window's facts, for the follow-up.
 */
export function windowFailsAgainst(tokenUuids, sourceToken, sourceName, { activity=null, auto=null, carrier=null }={}) {
  fireTargetWindow("failsAgainst", tokenUuids, sourceToken, sourceName, { activity, auto, extra: { carrier },
    promptKey: "ReactionSauvegardeRatee", what: "failing a saving throw against" });
}

/** The ability the feat increased (its AbilityScoreImprovement advancement), else the best of the three. */
function abilityOf(item, actor) {
  const asi = (item.system.advancement ?? []).find?.(a => a.type === "AbilityScoreImprovement")
    ?? Object.values(item.system.advancement ?? {}).find(a => a?.type === "AbilityScoreImprovement");
  const mods = Object.fromEntries(["int", "wis", "cha"].map(a => [a, actor?.system?.abilities?.[a]?.mod ?? 0]));
  return mythalAbility(asi?.value?.assignments ?? null, mods);
}

/** The level of the spell that triggered the window: its usage card's scaled copy, a cantrip 0. */
function triggeringLevel(resolution, activity) {
  const usage = game.messages.get(resolution?.origin ?? "");
  const item = usage?.getAssociatedItem?.({ scaled: true }) ?? activity?.item ?? null;
  return knownCastLevel({ isSpell: item?.type === "spell", level: item?.system?.level ?? 0, scaling: Number(item?.flags?.dnd5e?.scaling) || 0,
    linkedLevel: item?.system?.linkedActivity?.spell?.level ?? null }) ?? 0;
}

/** The table drawn in chat in the bearer's name; its d20 total, or null when it could not be drawn. */
async function drawTable(rule, bearer) {
  const table = await fromUuid(rule.table);
  const speaker = ChatMessage.implementation.getSpeaker({ token: bearer });
  if ( !table?.draw ) {
    const roll = await new Roll("1d20").evaluate();
    await roll.toMessage({ speaker, flavor: game.i18n.localize("DND5ECOMBAT.Mythal.Table") });
    return roll.total;
  }
  const draw = await table.draw({ displayChat: false });
  if ( !draw?.roll ) return null;
  await table.toMessage(draw.results ?? [], { roll: draw.roll, messageData: { speaker } });
  return draw.roll.total;
}

/** An activity of the table played on creatures: its usage card, in the bearer's name, nothing spent. */
async function playOn(item, activityId, bearer, tokens, scaling=0) {
  const activity = item.system.activities?.get(activityId);
  if ( !activity || !tokens.length ) return;
  await explodeAround(activity, bearer, bearer, tokens, { scaling });
}

/** The creatures within the activity's template radius of the bearer, the bearer included. */
function around(item, activityId, bearer) {
  const reach = explosionRadius(item.system.activities?.get(activityId)?.target?.template);
  return reach ? caughtAround(bearer, reach) : [bearer];
}

/** The 20: the spell's resolution undone once settled, its caster's concentration on it ended, the slot it spent given back. */
async function dissipate(carrierId, resolution, caster, bearer) {
  // One dissipation per cast: a second 20 on the same cast (another bearer, a hit then a failed save) does nothing.
  if ( dissipated.has(carrierId) ) return;
  dissipated.add(carrierId);
  if ( dissipated.size > DISSIPATED_MAX ) dissipated.delete(dissipated.values().next().value);
  const usage = game.messages.get(resolution?.origin ?? "");
  const spell = usage?.getAssociatedItem?.() ?? null;
  const settled = await settledResolution(carrierId);
  const carrier = game.messages.get(carrierId);
  if ( carrier && (settled?.step === STEPS.DONE) ) await undo(carrier);
  // Concentration, slot and notice only once the undo has really run.
  if ( resolutionOn(game.messages.get(carrierId))?.step !== STEPS.UNDONE ) {
    notice(bearer, { key: "Mythal.NonAnnulee", data: { spell: spell?.name ?? "" } }, "refused", { all: true, gmOnly: true });
    log(`Mythal Ward: ${spell?.name ?? "the spell"} could not be undone (resolution ${settled?.step ?? "not settled"}), left to the GM`);
    return;
  }
  const actor = caster?.actor ?? null;
  if ( actor && spell ) await actor.endConcentration?.(spell);
  const refund = actor ? slotRefund(usage?.system?.deltas?.actor, path => foundry.utils.getProperty(actor._source, path),
    path => foundry.utils.getProperty(actor, path.replace(/\.value$/, ".max"))) : null;
  if ( refund ) await actor.update(refund);
  notice(bearer, { key: "Mythal.Dissipe", data: { spell: spell?.name ?? "" } }, "gain", { all: true });
  log(`Mythal Ward: ${spell?.name ?? "the spell"} dissipates (slot given back: ${!!refund})`);
}

/** Casts already dissipated (carrier message ids), bounded. */
const dissipated = new Set();
const DISSIPATED_MAX = 50;

/**
 * After the Reaction's use, when its activity is the item's `mythalTable.activity`: the table drawn and its outcome played. `carrierId`: the
 * message of the resolution whose hit or failed save opened the window.
 * @param {{used: string, name?: string}} answer
 * @param {TokenDocument} bearer
 * @param {TokenDocument|null} source  The window's source (the spell's author).
 * @param {string} carrierId
 */
export async function playMythalTable(answer, bearer, source, carrierId) {
  const used = fromUuidSync(answer.used, { strict: false });
  const item = used?.item;
  const rule = item ? contentOf(item).entry?.mythalTable : null;
  if ( !rule || (used.id !== rule.activity) || !bearer?.actor ) return;
  const resolution = resolutionOn(game.messages.get(carrierId));
  const spell = resolution?.activity ? fromUuidSync(resolution.activity, { strict: false }) : null;
  const caster = source ?? null;
  const total = await drawTable(rule, bearer);
  const outcome = mythalOutcome(total);
  const ability = abilityOf(item, bearer.actor);
  log(`Mythal Ward: ${bearer.name} rolls ${total} on the table -> ${outcome ?? "nothing"} (DC from ${ability})`);
  if ( !outcome ) return;
  if ( MYTHAL_GM_OUTCOMES.includes(outcome) ) {
    notice(bearer, { key: `Mythal.${outcome === "link" ? "Lien" : "Feu"}`, data: { name: caster?.name ?? "" } }, "gain", { all: true });
    return;
  }
  if ( outcome === "armor" ) {
    const placed = await placeItemEffect(item, rule.armor, bearer.actor);
    if ( placed ) notice(bearer, { key: "Mythal.Armure", data: { item: item.name } }, "gain", { all: true });
    return;
  }
  if ( outcome === "burst" ) {
    const scaling = burstScaling(triggeringLevel(resolution, spell));
    if ( scaling === null ) { notice(bearer, { key: "Mythal.SansNiveau", data: { item: item.name } }, "refused", { all: true }); return; }
    return playOn(item, rule.burst[ability], bearer, around(item, rule.burst[ability], bearer), scaling);
  }
  if ( outcome === "gravity" ) return playOn(item, rule.gravity[ability], bearer, around(item, rule.gravity[ability], bearer));
  if ( outcome === "stun" ) return playOn(item, rule.stun[ability], bearer, [bearer, ...((caster && (caster !== bearer)) ? [caster] : [])]);
  // The 20: not waited here — the hit window this may come from holds the resolution until it returns.
  if ( outcome === "dissipate" ) dissipate(carrierId, resolution, caster, bearer).catch(err => {
    log("Mythal Ward: dissipation failed", err?.message);
    notice(bearer, { key: "Mythal.Echec", data: { item: item.name } }, "refused", { all: true, gmOnly: true });
  });
}
