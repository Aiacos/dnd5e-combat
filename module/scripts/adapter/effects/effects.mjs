/**
 * The effects an item places, completed at creation according to its content (SPEC §16.38). `effectsExpire`: the effect ends
 * on the bearer's rest — dnd5e's native expiration (`duration.expiry` = "longRest" / "shortRest", removed on rest by
 * documents/actor/actor.mjs:2378-2395), which the PHB does not set on "Prayer of Healing".
 */

import { contentOf } from "../content/content.mjs";
import { originItemOf, comesFromItemEffect } from "../engine/facts.mjs";
import { englishDescription } from "../monsters/multiattack.mjs";
import { expiryFromOwnText, expiryFromText, namesStatus, nativeLength, startsElsewhere } from "../../core/effects/durations.mjs";

/** On the creation of an effect (`preCreateActiveEffect`, on the client that writes it). Returns the expiration set, or null. */
export function setRestExpiry(effect) {
  if ( effect.parent?.documentName !== "Actor" ) return null;
  const item = originItemOf(effect);
  const rest = item ? contentOf(item).entry?.effectsExpire : null;
  if ( !rest || effect.duration?.expiry ) return null;
  effect.updateSource({ "duration.expiry": rest });
  return rest;
}

/** A condition of the rules (Poisoned…), not one of dnd5e's other statuses: "marked", "ethereal", or "cursed", listed as a pseudo-condition. */
function isRulesCondition(id) {
  const condition = CONFIG.DND5E.conditionTypes[id];
  return !!condition && !condition.pseudo;
}

/**
 * M4 (SPEC §18.7): an effect placed without a duration takes the one its text writes ("until the end of its next turn"), as a
 * native dnd5e 6 expiration (`targetEnd`…, core/effects/durations.mjs). Read in the effect's description, otherwise in that
 * of the origin item (original English text under Babele, otherwise the description as is). Returns the expiration set.
 * §77: the core's generic "1 turn" duration (`units: "turns"`, expiration `turnStart` / `turnEnd`) does not say whose: it counts
 * the combat turns of ANY combatant (the Dretch's Fetid Cloud, Monster Manual 2024: Poisoned fell at the next
 * combatant's turn). When the text says whose, it prevails.
 * #492 (§840): so does it over a native length of one round ("1 round", "6 seconds"), when the text ties an ending to the effect; and the
 * start is set again when the effect brings one from elsewhere (a compendium copy: time 0, no combat), or dnd5e ends it at the first turn
 * change, whoever's turn it is (`isExpiryEvent`: no `start.combat`, any turn edge will do).
 * #510: a status that is not a condition of the rules (marked, cursed) does not stop the effect's own description from being read.
 */
export function setTextExpiry(effect) {
  if ( effect.parent?.documentName !== "Actor" ) return null;
  // The source, not `effect.duration`: prepared by the V14 core, an empty duration is `value: Infinity` there
  // (client/documents/active-effect.mjs:292, `updateDuration`).
  const d = effect._source?.duration ?? {};
  const native = nativeLength(d);
  if ( native === "longer" ) return null;
  const generic = native === "turn";
  const item = originItemOf(effect);
  if ( !item || effect.transfer ) return null;   // a passive effect of an actor's item is not "placed"
  // A first stage whose counted repeated save places the second stage (`tally.effect`, "until the end of its next turn, when it repeats
  // the save"): the save ends it or replaces it, so no length of its own at that turn's end — it would be gone before the save settles.
  // A save nobody answers is bounded by 3 combat rounds: then it lapses by itself. A turn-edge expiry would race with the target's own
  // end-of-turn trigger (both fire on the same turn change), and the effect would be gone before its save is even asked.
  const staged = (contentOf(item).entry?.triggers ?? []).some(t => t.fromEffect && comesFromItemEffect(effect, t.fromEffect)
    && (t.do ?? []).some(step => step.type === "resave" && step.tally?.effect));
  if ( staged ) {
    // The start is set too: an effect copied from a compendium keeps its stale start (time 0, no combat), and a length counted from there is spent.
    const start = CONFIG.ActiveEffect.documentClass.getEffectStart?.() ?? { time: game.time.worldTime };
    effect.updateSource({ "duration.value": 3, "duration.units": "rounds", "duration.expiry": null, start });
    return "rounds";
  }
  const statuses = Array.from(effect.statuses ?? []);
  // The description of the effect that names its condition is authoritative, even without a duration; otherwise the item.
  const named = namesStatus(effect.description, statuses);
  let expiry = expiryFromOwnText(effect.description, statuses, isRulesCondition);
  if ( !expiry && !named ) {
    expiry = expiryFromText(englishDescription(item), statuses) ?? expiryFromText(item.system?.description?.value, statuses);
  }
  // §79: the generic duration is already wrong — the item's text, if it only writes a duration, is worth more than it.
  if ( !expiry && generic && !named ) {
    expiry = expiryFromText(englishDescription(item), statuses, { fallback: true });
  }
  if ( !expiry ) return null;
  const start = startsElsewhere(effect._source?.start, game.combat?.started ? game.combat.id : null)
    ? CONFIG.ActiveEffect.documentClass.getEffectStart?.() : null;
  effect.updateSource({ "duration.expiry": expiry, ...((native === "none") ? {} : { "duration.value": null, "duration.units": "" }), ...(start ? { start } : {}) });
  return expiry;
}

/**
 * §42.2: places an item's effect on an actor, outside the dnd5e card (an effect a smite places on a hit, lethargy that
 * follows Haste) — in the form the system's effects panel would have given it (applications/components/
 * effect-application.mjs:232-289): origin, casting level, `_stats.duplicateSource` (what `comesFromItemEffect` reads).
 * An already-carried effect coming from the same item effect is replaced. Active GM.
 * @returns {Promise<ActiveEffect|null>}
 */
/**
 * §438: a compendium effect (dnd5e 6.1 "remote effect": an activity that points to `Compendium.<pack>.ActiveEffect.<id>` instead
 * of carrying the effect — Player's Handbook 3.0.0, "AC +N" effects of "Evasive Footwork") placed on the actor in the item's
 * name, as `placeItemEffect` places an item effect: previous copy removed, origin = the item,
 * `compendiumSource` = the compendium effect.
 */
export async function placeRemoteEffect(item, uuid, actor, { flags=null }={}) {
  const source = uuid ? await fromUuid(uuid) : null;
  if ( !source || !actor || (source.documentName !== "ActiveEffect") ) return null;
  const old = actor.effects.filter(e => (e._stats?.compendiumSource === uuid) && (e.origin === item.uuid)).map(e => e.id);
  if ( old.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", old);
  const data = foundry.utils.mergeObject(source.toObject(), {
    disabled: false, transfer: false, origin: item.uuid, system: { origin: { item: item.uuid } },
    ...(flags ? { flags } : {}),
    _stats: { compendiumSource: uuid, duplicateSource: null }
  }, { inplace: false });
  delete data._id;
  const [created] = await actor.createEmbeddedDocuments("ActiveEffect", [data]);
  return created ?? null;
}

export async function placeItemEffect(item, effectId, actor, { scaling=0, dependentOn=null, flags=null }={}) {
  const source = item?.effects?.get(effectId);
  if ( !source || !actor ) return null;
  const old = actor.effects.filter(e => (e._stats?.duplicateSource === source.uuid) || (e._stats?.compendiumSource === source.uuid)).map(e => e.id);
  if ( old.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", old);
  const sourceKey = source.inCompendium ? "compendiumSource" : "duplicateSource";
  const data = foundry.utils.mergeObject(source.toObject(), {
    disabled: false,
    transfer: false,
    origin: item.uuid,
    // §402: `dependentOn` — the effect falls with the caster's Concentration (dnd5e documents/mixins/dependent.mjs).
    flags: { ...(flags ?? {}), dnd5e: { scaling, spellLevel: (Number(item.system?.level) || 0) + scaling, ...(dependentOn ? { dependentOn } : {}) } },
    system: { origin: { item: item.uuid } },
    _stats: { [sourceKey]: source.uuid }
  }, { inplace: false });
  delete data._id;
  const forApplication = ActiveEffect.implementation.forApplication;
  if ( forApplication && data.system?.changes ) data.system.changes = await forApplication.call(ActiveEffect.implementation, data.system.changes, item, actor);
  const [created] = await actor.createEmbeddedDocuments("ActiveEffect", [data]);
  return created ?? null;
}
