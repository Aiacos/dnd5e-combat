/**
 * After the use of an item (content key `afterItem`, core/items/after-item.mjs): the offer, played on the client of the one who decides.
 * The active GM sends the query (runtime/items/after-item.mjs); here the question is asked ("No" first, or straight to the list of
 * creatures when that list is the question), the creatures are chosen, and the activity is used by dnd5e on THIS client — so a teleport is
 * aimed, a list is ticked and the roll is made by the player whose feature it is. Without the player connected, the GM's client answers.
 */

import { MODULE_ID } from "../../constants.mjs";
import { asksList, asksCreature, needsUsedTarget, includesSelf } from "../../core/items/after-item.mjs";
import { needsCheck } from "../../core/engine/requests.mjs";
import { creaturesNear, pickableFor, forwardOffered } from "../../adapter/items/after-item.mjs";
import { usesLeftFor } from "../../adapter/characters/inspiration.mjs";
import { levelHidden } from "../../adapter/engine/level-gate.mjs";
import { handleChoiceQuery } from "../../adapter/engine/choices.mjs";
import { handleZoneChoiceQuery } from "../../adapter/areas/zone-choice.mjs";
import { tokenArt } from "../../adapter/support/token-art.mjs";
import { castOnPicked } from "../areas/pick-targets.mjs";
import { log, loc } from "../shared.mjs";

export const AFTER_ITEM_QUERY = `${MODULE_ID}.afterItem`;

const resolve = async uuids => (await Promise.all(uuids.map(uuid => fromUuid(uuid)))).filter(Boolean);

/** One more creature (or, with `self`, the bearer first), chosen among those near enough; null when nobody is chosen or nobody is there. */
async function chooseCreature(activity, item, actor, others, self=null) {
  const list = [...(self ? [self] : []), ...others];
  if ( !list.length ) return null;
  const answer = await handleChoiceQuery({ actor: actor.uuid, item: item.name,
    prompt: loc(self ? "AfterItem.SelfOrCreature" : "AfterItem.Creature", { item: item.name, activity: activity.name || item.name }),
    options: [{ id: "none", label: loc("AfterCast.No") }, ...list.map(t => ({ id: t.uuid, label: t.name }))] });
  return list.find(t => t.uuid === answer?.id) ?? null;
}

/** The creatures ticked in the list (none preticked: no answer is no creature). */
async function chooseList(activity, item, actor, pickable) {
  const candidates = pickable.creatures.map(t => ({ token: t.uuid, name: t.name, img: tokenArt(t), checked: false, enemy: pickable.enemy.get(t.uuid) === true }));
  if ( !candidates.length ) return [];
  const answer = await handleZoneChoiceQuery({ actor: actor.uuid, item: item.name, max: pickable.max, candidates,
    help: loc("AfterItem.PickHelp", { activity: activity.name || item.name }) });
  return resolve(answer?.tokens ?? []);
}

/** The offers the actor can really take: shown at its level, paid for, with what they need (a target, a token). */
function affordable(offers, use) {
  // A "forward" activity (the slot way to pay for another activity) has no uses of its own: it is offered when the activity it forwards to is spent.
  return offers.filter(o => o.activity && !levelHidden(o.activity)
    && ((o.activity.type === "forward") ? forwardOffered(o.activity, usesLeftFor) : (usesLeftFor(o.activity) > 0))
    && (!needsUsedTarget(o.mode) || use.targets.length) && (!includesSelf(o.mode) || use.token));
}

/**
 * The query handler: what the owner answers to an offer. Rends `{ done, activity, tokens }`: `done` true when an activity was used, on those creatures.
 * @param {{actor: string, item: string, token: string|null, targets: string[], used: string, offers: Array<[string, string]>}} payload
 */
export async function handleAfterItem(payload, { user=null }={}) {
  if ( needsCheck(user) ) return { done: false };
  const actor = await fromUuid(payload.actor);
  const item = await fromUuid(payload.item);
  if ( !actor || !item ) return { done: false };
  const use = { actor, item, token: payload.token ? await fromUuid(payload.token) : null, targets: await resolve(payload.targets ?? []) };
  const offers = affordable(payload.offers.map(([id, mode]) => ({ activity: item.system.activities?.get(id), mode })), use);
  if ( !offers.length ) { log(`${item.name}: nothing offered after ${payload.used} (spent, hidden at this level, or no target)`); return { done: false }; }
  let chosen = offers[0];
  // A list of creatures is its own question: closing it, or ticking nobody, is "no".
  if ( (payload.ask !== false) && !((offers.length === 1) && asksList(chosen.mode)) ) {
    const several = offers.length > 1;
    const answer = await handleChoiceQuery({ actor: actor.uuid, item: item.name,
      prompt: loc("AfterItem.Question", { item: item.name, activity: several ? item.name : (chosen.activity.name || item.name), used: payload.used }),
      options: [{ id: "no", label: loc("AfterCast.No") },
        ...offers.map(o => ({ id: o.activity.id, label: several ? (o.activity.name || item.name) : loc("AfterCast.Yes") }))] });
    chosen = offers.find(o => o.activity.id === answer?.id);
  }
  if ( !chosen ) return { done: false };
  const { activity, mode } = chosen;
  const others = [];
  if ( asksCreature(mode) ) {
    const self = (mode === "selfOrCreature") ? use.token : null;
    const one = await chooseCreature(activity, item, actor, creaturesNear(activity, use, mode), self);
    if ( one ) others.push(one);
    else if ( ["creature", "selfOrCreature"].includes(mode) ) return { done: false };
  }
  if ( asksList(mode) ) {
    others.push(...await chooseList(activity, item, actor, pickableFor(activity, use, { withoutTarget: mode === "usedTarget+picked" })));
    if ( (mode === "picked") && !others.length ) return { done: false };
  }
  const tokens = [...((mode === "self") && use.token ? [use.token] : []), ...(needsUsedTarget(mode) ? use.targets.slice(0, 1) : []), ...others];
  log(`${item.name}: ${activity.name || activity.id} after ${payload.used}${tokens.length ? `, on ${tokens.map(t => t.name).join(", ")}` : ""}`);
  // dnd5e's own use, on this client, with the creatures as its targets (the effects, the roll, the aim of a teleport follow as for a use by hand).
  const used = await castOnPicked(activity, [{ [MODULE_ID]: { confirmed: true } }, { configure: false },
      { data: { speaker: ChatMessage.implementation.getSpeaker({ actor, token: use.token ?? undefined }) } }], { tokens });
  return { done: !!used, activity: activity.id, tokens: tokens.map(t => t.uuid) };
}
