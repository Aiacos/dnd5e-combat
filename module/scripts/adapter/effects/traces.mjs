/**
 * Trace d'une utilisation (SPEC §16.9) : un sort qui ne pose aucun effet (Armure d'Agathys : des PV temporaires et une
 * riposte) ne laisse rien sur son lanceur, et le moteur ne peut pas savoir qu'il est actif — se fier aux seuls PV
 * temporaires ferait riposter un occultiste Fiélon dont la Bénédiction du Ténébreux vient d'en donner. Le contenu
 * déclare `trace: true` : à l'utilisation, le moteur pose sur le lanceur un effet au nom et à l'image de l'item, pour
 * la durée de l'item, dont l'origine est l'activité — ses déclarations `via: "effect"` s'y accrochent comme à tout
 * effet d'item (adapter/engine/triggers.mjs, `declarationsOfEffects`). Le niveau de lancement est gardé comme le fait le
 * plateau d'effets de dnd5e (`flags.dnd5e.scaling`, `spellLevel` : effect-application.mjs, `_prepareEffectData`).
 * Relancé, le sort remplace sa trace.
 * §16.41 : `trace: { activity, show, attack }` — la trace d'une activité précise, montrée sur le token, qui offre une attaque au
 * menu du clic droit ; celle d'un sort à concentration tombe avec elle.
 */

import { MODULE_ID } from "../../constants.mjs";
import { contentOf } from "../content/content.mjs";
import { concentrationOn } from "../summons/summons.mjs";
import { favoriteIdOf, favoritePlan, favoriteRemoval } from "../../core/spells/spell-weapons.mjs";
import { wieldingHands } from "../../core/spells/hands.mjs";
import { logQuiet } from "../../quiet.mjs";

/** La règle de trace d'un item, normalisée : `{ activity, show, attack }`, ou null. */
export function traceRuleOf(item) {
  const t = item ? contentOf(item).entry?.trace : null;
  if ( t === true ) return { activity: null, show: false, attack: null };
  return (t && (typeof t === "object")) ? { activity: t.activity ?? null, show: t.show === true, attack: t.attack ?? null } : null;
}

/** La trace active de cet item sur l'acteur, ou null. */
export function traceOn(actor, item) {
  // §554: an expired trace (the core marks it `duration.expired`, it does not delete it) no longer counts.
  return (actor?.effects ?? []).find(e => (e.getFlag(MODULE_ID, "trace") === item.uuid) && !e.disabled && !e.duration?.expired) ?? null;
}

/**
 * §554: the spell weapon a trace effect stands for — `{ actor, item, activity }` when the effect is a trace whose rule offers an
 * attack (Flame Blade, Produce Flame), else null. Works on a deleted effect too (its parent and flags are still readable).
 */
export function spellWeaponOfEffect(effect) {
  const uuid = effect?.getFlag?.(MODULE_ID, "trace");
  const actor = effect?.parent;
  if ( !uuid || (actor?.documentName !== "Actor") ) return null;
  const item = actor.items.find(i => i.uuid === uuid);
  const rule = traceRuleOf(item);
  const activity = rule?.attack ? item.system.activities?.get(rule.attack) : null;
  // §567: the object put away for the blade (its item id), comes back when the spell ends.
  return activity ? { actor, item, activity, setAside: effect.getFlag(MODULE_ID, "traceSetAside") ?? null } : null;
}

/**
 * §554: the active spell weapons of an actor, in a public shape for neighbours (`api.ui.spellWeapons`): `{ uuid, item, itemId,
 * activityId, effect, name, img, level, favorite, setAside }` — `uuid` the attack activity, `item` and `effect` uuids, `level` the cast
 * level, `favorite` the attack's favorite id on the sheet, `setAside` the id of the object put away for it (§567), or null.
 */
export function spellWeapons(actor) {
  const out = [];
  for ( const item of actor?.items ?? [] ) {
    const rule = traceRuleOf(item);
    const effect = rule?.attack ? traceOn(actor, item) : null;
    const activity = effect ? item.system.activities?.get(rule.attack) : null;
    if ( !activity ) continue;
    out.push({ uuid: activity.uuid, item: item.uuid, itemId: item.id, activityId: activity.id, effect: effect.uuid, name: item.name,
      img: item.img, level: effect.getFlag("dnd5e", "spellLevel") ?? item.system.level ?? null, favorite: favoriteIdOf(item.id, activity.id),
      setAside: effect.getFlag(MODULE_ID, "traceSetAside") ?? null });
  }
  return out;
}

/**
 * §16.41 : les attaques offertes par une trace active (Lame de feu : l'attaque de la lame tant qu'elle est invoquée), pour le
 * menu du clic droit.
 */
export function traceAttacks(actor) {
  const out = [];
  for ( const item of actor?.items ?? [] ) {
    const rule = traceRuleOf(item);
    if ( !rule?.attack || !traceOn(actor, item) ) continue;
    const activity = item.system.activities?.get(rule.attack);
    if ( activity ) out.push(activity);
  }
  return out;
}

/**
 * §554: favorite writes of an actor, one after the other. Cast again, the old trace's end (removal) and the new trace's placement
 * (addition) race: dnd5e ends the old concentration before the new usage message, and the two hooks run their writes concurrently.
 * Queued, each step reads the favorites the previous one left.
 */
const favoriteQueue = new Map();

function queueFavorite(actor, fn) {
  const key = actor.uuid;
  const run = () => fn().catch(logQuiet);
  const step = (favoriteQueue.get(key) ?? Promise.resolve()).then(run, run);
  favoriteQueue.set(key, step);
  step.then(() => { if ( favoriteQueue.get(key) === step ) favoriteQueue.delete(key); });
  return step;
}

/** The favorite ids of an actor, or null when it has none (dnd5e: characters only). */
const favoriteIds = actor => ("favorites" in (actor?.system ?? {})) ? (actor.system.favorites ?? []).map(f => f.id) : null;

/** §554: at placement, the attack joins the favorites, marked on the trace as DAS's (`traceFavorite`) — unless the player's own. */
async function holdFavorite(actor, effect, id, inherited) {
  return queueFavorite(actor, async () => {
    const favorites = favoriteIds(actor);
    const plan = favoritePlan({ supported: !!favorites, favorites: favorites ?? [], id, inherited });
    if ( plan.mark && actor.effects.has(effect.id) ) await effect.setFlag(MODULE_ID, "traceFavorite", id);
    if ( plan.add ) await actor.system.addFavorite({ type: "activity", id });
  });
}

/**
 * §554: a trace has ended — the favorite DAS had added goes, unless another trace of the same spell now stands (cast again: the new
 * one takes the mark over). Active GM. Resolves to true when the favorite was removed.
 * @param {ActiveEffect} effect   The deleted trace.
 * @param {object} [options]      The deletion options (`{ "dnd5e-combat": { replaced } }`).
 */
export function releaseFavorite(effect, options={}) {
  const marked = effect?.getFlag?.(MODULE_ID, "traceFavorite") ?? null;
  const actor = effect?.parent;
  if ( !marked || (actor?.documentName !== "Actor") || !favoriteIds(actor) ) return Promise.resolve(false);
  return queueFavorite(actor, async () => {
    const favorites = favoriteIds(actor) ?? [];
    if ( !favoriteRemoval({ marked, favorites, replaced: !!options?.[MODULE_ID]?.replaced }) ) return false;
    const uuid = effect.getFlag(MODULE_ID, "trace");
    const other = actor.effects.find(e => (e.id !== effect.id) && (e.getFlag(MODULE_ID, "trace") === uuid) && !e.disabled && !e.duration?.expired);
    if ( other ) {
      if ( !other.getFlag(MODULE_ID, "traceFavorite") ) await other.setFlag(MODULE_ID, "traceFavorite", marked);
      return false;
    }
    await actor.system.removeFavorite(marked);
    return true;
  }).then(r => r === true);
}

/**
 * §554: is this effect expired and about to be deleted by dnd5e itself? Out of combat, the active GM's dnd5e deletes an effect as soon
 * as it expires (ActiveEffect5e#_onUpdate: `data.duration?.expired`, no `dependentOn`, the actor in no combat); deleting it too would
 * fail on the second delete.
 */
export function expiresByItself(effect) {
  if ( !effect?.duration?.expired || effect.getFlag?.("dnd5e", "dependentOn") ) return false;
  const combat = effect.start?.combat ?? game.combat;
  return !combat?.getCombatantsByActor?.(effect.parent)?.length;
}

/** Secondes par unité de durée de dnd5e (`CONFIG.DND5E.scalarTimePeriods`). */
const SECONDS = Object.freeze({ turn: 6, round: 6, minute: 60, hour: 3600, day: 86400, month: 2592000, year: 31536000 });

/** La durée de l'item en secondes, ou null (instantané, permanent, spécial). */
function durationOf(item) {
  const { value, units } = item.system?.duration ?? {};
  const n = Number(value);
  return (SECONDS[units] && Number.isFinite(n) && (n > 0)) ? n * SECONDS[units] : null;
}

/**
 * §640: ends another spell weapon put away for a new one (its hand chosen before the cast) — its trace goes the ordinary way (no
 * `replaced`: neighbours are told, the favorite DAS added is released), then its concentration if it has one. Active GM.
 * §641: the object that spell weapon had itself put away (the sword put away for the flame) does not come back when it ends this way
 * (`handedOver`, read by `bringBackSetAside`): the new spell weapon takes the same hand, and inherits that object to bring back at its
 * own end. Resolves to the id of that inherited object, or null (none, gone from the sheet, or back in hand since).
 * @param {Actor} actor
 * @param {Item} aside   The spell of the spell weapon chosen to be put away.
 * @returns {Promise<string|null>}
 */
async function endSpellWeapon(actor, aside) {
  const trace = traceOn(actor, aside);
  if ( !trace ) return null;
  // Read before anything is deleted: an interface puts its own set back in hand as soon as the trace goes.
  const kept = trace.getFlag(MODULE_ID, "traceSetAside") ?? null;
  const object = kept ? actor.items.get(kept) : null;
  const inherited = (object && !traceRuleOf(object)?.attack && !object.system?.equipped) ? kept : null;
  const concentration = fromUuidSync(trace.getFlag(MODULE_ID, "traceConcentration") ?? "", { strict: false });
  await trace.delete({ [MODULE_ID]: { handedOver: true } }).catch(() => {});   // silent: may already be deleted (another client, a cascade)
  if ( concentration && actor.effects.has(concentration.id) ) await concentration.delete().catch(() => {});   // silent: may already be deleted (another client, a cascade)
  return inherited;
}

/**
 * Pose la trace d'une utilisation, si le contenu de l'item la demande. MJ actif uniquement.
 * @param {ChatMessage} message  Le message d'utilisation (`type: "usage"`).
 * @returns {Promise<ActiveEffect|null>}
 */
export async function leaveTrace(message) {
  const item = message.getAssociatedItem?.();
  const rule = traceRuleOf(item);
  if ( !rule ) return null;
  const actor = message.getAssociatedActor?.();
  const activity = message.getAssociatedActivity?.();
  if ( !actor || !activity ) return null;
  if ( rule.activity && (activity.id !== rule.activity) ) return null;   // Lame de feu : pas à chaque attaque
  // §16.41 : un sort à concentration — la trace tombe avec elle (runtime/spells/concentration.mjs).
  const concentration = concentrationOn(item);
  // A trace held by a concentration that has just ended (cast again: dnd5e ends the old concentration first) is removed by
  // runtime/spells/concentration.mjs — deleting it here too would fail on the second delete.
  const previousEffects = actor.effects.filter(e => (e.getFlag(MODULE_ID, "trace") === item.uuid)
    && !(e.getFlag(MODULE_ID, "traceConcentration") && !fromUuidSync(e.getFlag(MODULE_ID, "traceConcentration"), { strict: false })));
  const previous = previousEffects.map(e => e.id);
  const inherited = previousEffects.some(e => !!e.getFlag(MODULE_ID, "traceFavorite"));
  // §567: the object put away for a spell weapon — chosen before the cast (usage card flag `spellHand`), or kept from the trace this
  // one replaces (cast again: the blade is already in hand, the object still waits to come back).
  let setAside = rule.attack ? (message.getFlag?.(MODULE_ID, "spellHand")?.setAside
    ?? previousEffects.map(e => e.getFlag(MODULE_ID, "traceSetAside")).find(Boolean) ?? null) : null;
  // §640: what was put away is another spell weapon (a Produce Flame flame when Flame Blade is cast) — its spell ends, before the new
  // trace appears (an interface sees the flame leave the hand, then the blade come in it). §641: the new trace inherits the object the
  // ended one had put away (it takes the same hand), else keeps nothing — never a spell (the flame ended while the question was open).
  const chosen = setAside ? actor.items.get(setAside) : null;
  if ( chosen && traceRuleOf(chosen)?.attack ) setAside = (chosen.id === item.id) ? null : await endSpellWeapon(actor, chosen);
  if ( previous.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", previous, { [MODULE_ID]: { replaced: true } });
  const seconds = durationOf(item);
  const [effect] = await actor.createEmbeddedDocuments("ActiveEffect", [{
    name: item.name,
    img: item.img,
    origin: activity.uuid,
    system: { origin: { activity: activity.uuid, message: message.uuid } },
    duration: seconds ? { value: seconds, units: "seconds" } : {},
    ...(rule.show ? { showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS } : {}),
    flags: {
      [MODULE_ID]: { trace: item.uuid, ...(concentration ? { traceConcentration: concentration.uuid } : {}),
        ...(setAside ? { traceSetAside: setAside } : {}) },
      dnd5e: { scaling: message.system?.scaling ?? 0, spellLevel: message.system?.level ?? item.system?.level ?? null }
    }
  }]);
  // §554: the attack goes into the sheet's favorites (characters only), unless the player already put it there.
  const attack = rule.attack ? item.system.activities?.get(rule.attack) : null;
  if ( effect && attack ) await holdFavorite(actor, effect, favoriteIdOf(item.id, attack.id), inherited);
  // §567: the object put away leaves the hand (an interface that keeps weapon sets equips its own set too: the same result).
  const aside = setAside ? actor.items.get(setAside) : null;
  if ( effect && aside?.system?.equipped ) await aside.update({ "system.equipped": false });
  return effect ?? null;
}

/**
 * §567: a spell weapon's trace has ended — the object put away for it comes back in hand (equipped) when its hands are free again.
 * Not when the spell is cast again (the new trace keeps it), nor when the creature took something else in the meantime (switched to
 * its bow: the object stays away), nor (§641) when the spell weapon was itself put away for another one (`handedOver`: that one takes
 * its hand and inherits the object). Active GM. Resolves to the object brought back, or null.
 * @param {ActiveEffect} effect   The deleted trace.
 * @param {object} [options]      The deletion options (`{ "dnd5e-combat": { replaced, handedOver } }`).
 * @param {(actor: Actor) => object[]} held  What the creature holds now (adapter/spells/hands.mjs `handsHeld`: §640, another spell weapon still in hand counts).
 */
export async function bringBackSetAside(effect, options, held) {
  const id = effect?.getFlag?.(MODULE_ID, "traceSetAside");
  const actor = effect?.parent;
  if ( !id || options?.[MODULE_ID]?.replaced || options?.[MODULE_ID]?.handedOver || (actor?.documentName !== "Actor") ) return null;
  const item = actor.items.get(id);
  if ( !item || item.system?.equipped ) return null;
  const own = ((item.type === "weapon") && item.system.properties?.has?.("two")) ? 2 : 1;
  if ( held(actor).reduce((n, h) => n + wieldingHands(h), 0) + own > 2 ) return null;
  await item.update({ "system.equipped": true });
  return item;
}
