/**
 * §73: Death Ward (`death-ward`, content key `wardsAtZero`) — "the first time the target would drop to 0 Hit
 * Points before the spell ends, it drops to 1 Hit Point instead, and the spell ends". At `dnd5e.preApplyDamage`, before all
 * the rest of death (adapter/health/death.mjs, `planDamageAtZero`): damage that would make it drop to 0 — even enough to kill
 * it outright, since it does not drop there — leaves it at 1 HP, and the spell's effect is removed. "An effect that would
 * kill it instantly without dealing damage" is negated: up to the GM.
 */

import { MODULE_ID } from "../../constants.mjs";
import { contentOf } from "../content/content.mjs";
import { originItemOf } from "../engine/facts.mjs";
import { holdAtZero, paidWard, summonAnswers } from "../../core/summons/summon-source.mjs";
import { summonInfoOf } from "../engine/triggers.mjs";
import { reactionState, affordable } from "../engine/reactions.mjs";

/** The Active Effect of a `wardsAtZero` spell that the actor bears, or null. */
export function deathWardOf(actor) {
  for ( const effect of actor?.appliedEffects ?? actor?.effects ?? [] ) {
    if ( effect.disabled || effect.isSuppressed ) continue;
    if ( contentOf(originItemOf(effect)).entry?.wardsAtZero === true ) return effect;
  }
  return null;
}

/**
 * Damage that would drop the creature to 0 HP: it stays at 1 HP (in the same update), and the effect ends. Returns the
 * removed effect, or null. `through`: the damage that gets past Temporary Hit Points.
 */
export function wardAtZero(actor, through, updates) {
  const hp = actor?.system?.attributes?.hp;
  if ( !hp || !(hp.value > 0) || (through < hp.value) ) return null;
  const effect = deathWardOf(actor);
  if ( !effect ) return null;
  updates["system.attributes.hp.value"] = 1;
  effect.delete().catch(err => console.warn(`${MODULE_ID} | ${effect.name}: effect not removed`, err));
  return effect;
}

/* -------------------------------------------- */
/*  Arcana lot 9 (6b): the paid ward            */
/* -------------------------------------------- */

/** The creatures held at 1 Hit Point while their reactor decides (actor uuids): no second hold on the same creature meanwhile. */
const pendingWards = new Set();

/** The decision on this creature's paid ward is over (taken or declined). */
export const releaseWard = actorUuid => pendingWards.delete(actorUuid);

/**
 * Arcana lot 9 (6b): a `wardsAtZero` object rule that could save this creature — on its own items (`for: "self"`), or on an item of its
 * summoner naming it (`for: "familiar" | "summon"`, `summonedBy`: Vestige Recovery) — whose actor can still react and pay the activity.
 * @returns {{item: Item, rule: object, reactor: Actor, activity: string}|null}
 */
export function paidWardFor(actor) {
  if ( !actor ) return null;
  const info = summonInfoOf(actor);
  const candidates = [
    ...Array.from(actor.items ?? []).map(item => ({ item, reactor: actor, self: true })),
    ...Array.from(info?.summoner?.items ?? []).map(item => ({ item, reactor: info.summoner, self: false }))
  ];
  for ( const { item, reactor, self } of candidates ) {
    const rule = contentOf(item).entry?.wardsAtZero;
    if ( !paidWard(rule) ) continue;
    if ( self ? (rule.for !== "self") : !summonAnswers(rule.for, rule.summonedBy ?? null, info) ) continue;
    const state = reactionState(reactor);
    if ( state.incapacitated || !state.reactionAvailable ) continue;
    const activity = `${item.uuid}.Activity.${rule.activity}`;
    if ( !affordable(activity) ) continue;
    return { item, rule, reactor, activity };
  }
  return null;
}

/**
 * Arcana lot 9 (6b), at `dnd5e.preApplyDamage` (synchronous): damage that would drop a creature with a paid ward to 0 leaves it at 1 Hit
 * Point, in the same update; what to apply if the reactor declines is noted. Null when nothing holds it.
 * @returns {{item: string, name: string, img: string, activity: string, reactor: string, rest: number, teleport: object|null}|null}
 */
export function holdForPaidWard(actor, through, updates) {
  const hp = actor?.system?.attributes?.hp;
  if ( !hp ) return null;
  const pending = pendingWards.has(actor.uuid);
  const { hold, rest } = holdAtZero({ hp: hp.value, through, pending });
  if ( !hold ) return null;
  const ward = paidWardFor(actor);
  if ( !ward ) return null;
  updates["system.attributes.hp.value"] = 1;
  pendingWards.add(actor.uuid);
  return { item: ward.item.uuid, name: ward.item.name, img: ward.item.img, activity: ward.activity, reactor: ward.reactor.uuid, rest,
    teleport: ward.rule.teleport ?? null };
}
