/**
 * §73 : Protection contre la mort (`death-ward`, clé de contenu `wardsAtZero`) — « la première fois que la cible devrait tomber à 0 point
 * de vie avant la fin du sort, elle tombe à 1 point de vie à la place, et le sort prend fin ». À `dnd5e.preApplyDamage`, avant tout
 * le reste de la mort (adapter/health/death.mjs, `planDamageAtZero`) : des dégâts qui la feraient tomber à 0 — même assez pour la tuer sur le
 * coup, puisqu'elle n'y tombe pas — la laissent à 1 PV, et l'effet du sort est retiré. « Un effet qui la tuerait sur le coup sans
 * infliger de dégâts » est annulé : au MJ.
 */

import { MODULE_ID } from "../../constants.mjs";
import { contentOf } from "../content/content.mjs";
import { originItemOf } from "../engine/facts.mjs";
import { holdAtZero, paidWard, summonAnswers } from "../../core/summons/summon-source.mjs";
import { summonInfoOf } from "../engine/triggers.mjs";
import { reactionState, affordable } from "../engine/reactions.mjs";

/** L'effet actif d'un sort `wardsAtZero` que porte l'acteur, ou null. */
export function deathWardOf(actor) {
  for ( const effect of actor?.appliedEffects ?? actor?.effects ?? [] ) {
    if ( effect.disabled || effect.isSuppressed ) continue;
    if ( contentOf(originItemOf(effect)).entry?.wardsAtZero === true ) return effect;
  }
  return null;
}

/**
 * Des dégâts qui feraient tomber la créature à 0 PV : elle reste à 1 PV (dans la même mise à jour), et l'effet tombe. Rend l'effet
 * retiré, ou null. `through` : les dégâts qui passent les PV temporaires.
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
