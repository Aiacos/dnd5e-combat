/**
 * Les effets qu'un item pose, complétés à leur création selon son contenu (SPEC §16.38). `effectsExpire` : l'effet prend fin
 * au repos du porteur — l'expiration native de dnd5e (`duration.expiry` = « longRest » / « shortRest », retirée au repos par
 * documents/actor/actor.mjs:2378-2395), que le PHB ne règle pas sur « Guéris par prière ».
 */

import { contentOf } from "../content/content.mjs";
import { originItemOf, comesFromItemEffect } from "../engine/facts.mjs";
import { englishDescription } from "../monsters/multiattack.mjs";
import { expiryFromText, namesStatus, nativeLength, startsElsewhere } from "../../core/effects/durations.mjs";

/** À la création d'un effet (`preCreateActiveEffect`, sur le client qui l'écrit). Rend l'expiration posée, ou null. */
export function setRestExpiry(effect) {
  if ( effect.parent?.documentName !== "Actor" ) return null;
  const item = originItemOf(effect);
  const rest = item ? contentOf(item).entry?.effectsExpire : null;
  if ( !rest || effect.duration?.expiry ) return null;
  effect.updateSource({ "duration.expiry": rest });
  return rest;
}

/**
 * M4 (SPEC §18.7) : un effet posé sans durée prend celle que son texte écrit (« until the end of its next turn »), en
 * expiration native de dnd5e 6 (`targetEnd`…, core/effects/durations.mjs). Lue dans la description de l'effet, sinon dans celle
 * de l'item d'origine (texte anglais d'origine sous Babele, sinon la description telle quelle). Rend l'expiration posée.
 * §77 : la durée « 1 tour » générique du cœur (`units: "turns"`, expiration `turnStart` / `turnEnd`) ne dit pas de qui : elle compte
 * les tours de combat de N'IMPORTE QUEL combattant (Nuage fétide du Dretch, Monster Manual 2024 : l'Empoisonné tombait au tour du
 * combattant suivant). Quand le texte dit qui, il prime.
 * #492 (§840): so does it over a native length of one round ("1 round", "6 seconds"), when the text ties an ending to the effect; and the
 * start is set again when the effect brings one from elsewhere (a compendium copy: time 0, no combat), or dnd5e ends it at the first turn
 * change, whoever's turn it is (`isExpiryEvent`: no `start.combat`, any turn edge will do).
 */
export function setTextExpiry(effect) {
  if ( effect.parent?.documentName !== "Actor" ) return null;
  // La source, pas `effect.duration` : préparée par le cœur V14, une durée vide y vaut `value: Infinity`
  // (client/documents/active-effect.mjs:292, `updateDuration`).
  const d = effect._source?.duration ?? {};
  const native = nativeLength(d);
  if ( native === "longer" ) return null;
  const generic = native === "turn";
  const item = originItemOf(effect);
  if ( !item || effect.transfer ) return null;   // un effet passif d'un item de l'acteur n'est pas « posé »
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
  // La description de l'effet qui nomme son état fait foi, même sans durée ; sinon l'item.
  let expiry = namesStatus(effect.description, statuses)
    ? expiryFromText(effect.description, statuses, { alone: true })
    : (expiryFromText(effect.description, statuses, { alone: true })
      ?? expiryFromText(englishDescription(item), statuses)
      ?? expiryFromText(item.system?.description?.value, statuses));
  // §79 : la durée générique est déjà fausse — le texte de l'item, s'il n'écrit qu'une durée, vaut mieux qu'elle.
  if ( !expiry && generic && !namesStatus(effect.description, statuses) ) {
    expiry = expiryFromText(englishDescription(item), statuses, { fallback: true });
  }
  if ( !expiry ) return null;
  const start = startsElsewhere(effect._source?.start, game.combat?.started ? game.combat.id : null)
    ? CONFIG.ActiveEffect.documentClass.getEffectStart?.() : null;
  effect.updateSource({ "duration.expiry": expiry, ...((native === "none") ? {} : { "duration.value": null, "duration.units": "" }), ...(start ? { start } : {}) });
  return expiry;
}

/**
 * §42.2 : pose sur un acteur un effet d'un item, hors de la carte de dnd5e (effet qu'un châtiment pose en touchant, léthargie qui
 * suit la Hâte) — dans la forme que le plateau d'effets du système lui aurait donnée (applications/components/
 * effect-application.mjs:232-289) : origine, niveau de lancement, `_stats.duplicateSource` (ce que lit `comesFromItemEffect`).
 * Un effet déjà porté venant du même effet d'item est remplacé. MJ actif.
 * @returns {Promise<ActiveEffect|null>}
 */
/**
 * §438 : un effet de compendium (« effet distant » de dnd5e 6.1 : une activité qui pointe `Compendium.<pack>.ActiveEffect.<id>` au lieu
 * de porter l'effet — Manuel des joueurs 3.0.0, effets « AC +N » de Jeu de jambes évasif) posé sur l'acteur au nom de l'item, comme
 * `placeItemEffect` pose un effet de l'item : copie précédente retirée, origine = l'item, `compendiumSource` = l'effet du compendium.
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
    // §402 : `dependentOn` — l'effet tombe avec la concentration du lanceur (dnd5e documents/mixins/dependent.mjs).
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
