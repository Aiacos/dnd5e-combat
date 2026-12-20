import { MODULE_ID } from "../../constants.mjs";
import { auraRecipients, wantedAuraEffects, planAuraChanges } from "../../core/areas/aura.mjs";
import { withinLeash } from "../../core/summons/summon-source.mjs";
import {
  aurasOf, carriedAurasOf, auraValue, auraCopiesOn, createAuraCopy, updateAuraCopy, removeAuraCopy, showAuraIcon, carriesOriginal
} from "../../adapter/areas/auras.mjs";
import { distanceBetween } from "../../adapter/turn/turn.mjs";
import { hasLineOfEffect } from "../../adapter/attack/cover.mjs";
import { readUnitFactors, lengthIn } from "../../adapter/movement/units.mjs";
import { enqueue } from "../queue.mjs";
import { route } from "../router.mjs";
import { log, isExecutor } from "../shared.mjs";
import { isObjectToken } from "../../adapter/movement/bodies.mjs";
import { sideOf } from "../../adapter/table/factions.mjs";
import { samePlane } from "../../adapter/vision/plane.mjs";

const isInactive = actor => actor.statuses.has("incapacitated") || actor.statuses.has("dead")
  || actor.statuses.has(CONFIG.specialStatusEffects.DEFEATED);

/**
 * Réglage « auras en combat seulement » : hors combat, aucune aura n'est tenue et les copies
 * existantes sont retirées. Le calcul est léger, mais il tourne à chaque déplacement de token ;
 * en exploration, sur une grande scène, c'est du travail pour un bonus qui ne sert qu'aux rares
 * sauvegardes hors combat — que le MJ peut alors compter à la main.
 */
/** §403 : les tokens de celui qui a invoqué ce token (`flags.dnd5e.summon.origin` : l'item de l'invocateur). */
function summonerTokens(token) {
  const origin = token.actor?.getFlag?.("dnd5e", "summon")?.origin;
  const actor = origin ? fromUuidSync(origin, { strict: false })?.actor : null;
  if ( !actor ) return [];
  return (actor.token ? [actor.token] : actor.getActiveTokens(false, true)).map(t => t.uuid);
}

/**
 * #359: the side an aura carried by a summon judges its allies from — its summoner's (user's decision, 2026-12-09), whatever the summoned
 * token's own disposition (the Tasha's Eldritch Cannon comes out Hostile). The summoner's token on this scene first, else any of its
 * tokens, else its prototype token's disposition.
 */
function summonerSide(summoner, scene) {
  const tokens = summoner.token ? [summoner.token] : summoner.getActiveTokens(false, true);
  const token = tokens.find(t => t.parent === scene) ?? tokens[0];
  return token ? sideOf(token) : { disposition: summoner.prototypeToken?.disposition ?? null };
}

function aurasActiveOn(scene) {
  if ( !game.settings.get(MODULE_ID, "aurasOnlyInCombat") ) return true;
  return game.combats.some(c => c.started && (!c.scene || (c.scene.id === scene.id)));
}

/**
 * Remet les auras de la scène affichée d'aplomb : qui se tient dans quelle aura, et donc quelles
 * copies d'effet créer, corriger ou retirer. Tout est recalculé à chaque fois — les scènes de
 * combat comptent quelques dizaines de tokens — et seul l'écart est écrit.
 */
async function refreshScene(scene) {
  const tokens = scene.tokens.filter(t => t.actor && !t.hidden && !isObjectToken(t));
  // §403 : une invocation tenue pour un objet (la meute d'Invocation d'animaux : pilotée, sans espace) peut porter une aura ; elle n'en
  // reçoit aucune.
  const sources = scene.tokens.filter(t => t.actor && !t.hidden);
  const active = aurasActiveOn(scene);
  const factors = readUnitFactors();
  const gridUnits = scene.grid.units;
  const byUuid = new Map(tokens.map(t => [t.uuid, t]));
  const auraBySlot = new Map();   // `${source}|${key}` -> { aura, sourceToken }

  const auras = [];
  // Arcana lot 9 (6b): a summon also carries the auras its summoner's items declare for it (`carrier`: Soothing Familiar, Vestige Power).
  for ( const sourceToken of (active ? sources : []) ) for ( const aura of [...aurasOf(sourceToken.actor), ...carriedAurasOf(sourceToken)] ) {
    let radius = lengthIn(aura.radius, aura.units, gridUnits, factors);
    // `within`: off while the summon is farther than that from its summoner ("as long as it is within 120 feet of you").
    const leashed = aura.within ? !withinLeash(summonerTokens(sourceToken).map(u => fromUuidSync(u, { strict: false }))
      .filter(t => t && (t.parent === scene)).map(t => distanceBetween(sourceToken, t).value),
      lengthIn(aura.within.distance, aura.within.units, gridUnits, factors)) : false;
    const source = {
      ...sideOf(sourceToken), token: sourceToken.uuid, key: aura.key,
      inactive: isInactive(sourceToken.actor) || leashed, radius, affects: aura.affects,
      includeSelf: aura.includeSelf === true, pair: aura.pair === true, value: auraValue(aura, sourceToken.actor), types: aura.types ?? null,
      ...(aura.affects === "summoner" ? { summoners: summonerTokens(sourceToken) } : {}),
      ...(aura.summoner ? { side: summonerSide(aura.summoner, scene) } : {})
    };
    // P2 : distance en 3D ; une émanation est arrêtée par un abri total (plancher, mur plein) — testé
    // seulement pour qui est à portée, la ligne d'effet coûte des rayons.
    const candidates = tokens.map(t => {
      // §16.47 : qui porte déjà l'effet d'origine du sort n'en reçoit pas de copie.
      // §225 : ni d'un plan à l'autre.
      const distance = (carriesOriginal(t.actor, aura) || !samePlane(sourceToken, t)) ? Infinity
        : (t === sourceToken ? 0 : distanceBetween(sourceToken, t).value);
      const lineOfEffect = ((t === sourceToken) || (distance > radius + 1e-6)) ? null : hasLineOfEffect(sourceToken, t);
      return { ...sideOf(t), token: t.uuid, distance, lineOfEffect, type: t.actor.system.details?.type?.value ?? null, inactive: isInactive(t.actor) };
    });
    auras.push({ source, recipients: auraRecipients(source, candidates) });
    auraBySlot.set(`${source.token}|${source.key}`, { aura, sourceToken });
  }

  const existing = tokens.flatMap(auraCopiesOn);
  const { create, update, remove } = planAuraChanges(existing, wantedAuraEffects(auras));
  const removed = new Set(remove.map(e => e.id));
  for ( const e of existing ) if ( !e.iconShown && !removed.has(e.id) ) await showAuraIcon(byUuid.get(e.target), e.id);
  for ( const e of remove ) {
    await removeAuraCopy(byUuid.get(e.target), e.id);
    log(`aura ${e.key}: removed from ${byUuid.get(e.target)?.name}`);
  }
  for ( const w of update ) {
    const { aura, sourceToken } = auraBySlot.get(`${w.source}|${w.key}`);
    await updateAuraCopy(byUuid.get(w.target), w.id, aura, sourceToken, w.value);
    log(`aura ${w.key}: updated on ${byUuid.get(w.target)?.name} (${w.value})`);
  }
  for ( const w of create ) {
    const { aura, sourceToken } = auraBySlot.get(`${w.source}|${w.key}`);
    await createAuraCopy(byUuid.get(w.target), aura, sourceToken, w.value);
    log(`aura ${w.key}: ${byUuid.get(w.target)?.name} enters ${sourceToken.name}'s aura (${w.value})`);
  }
}

export function registerAuras() {
  game.settings.register(MODULE_ID, "aurasOnlyInCombat", {
    name: "DND5ECOMBAT.Reglage.aurasOnlyInCombat.nom",
    hint: "DND5ECOMBAT.Reglage.aurasOnlyInCombat.aide",
    scope: "world", config: true, type: Boolean, default: false,
    // Sur chaque client, quand le réglage `aurasOnlyInCombat` change (sans argument) : les auras se recalculent. Un voisin peut l'émettre
    // pour le même effet.
    onChange: () => Hooks.callAll(`${MODULE_ID}.refreshAuras`)
  });

  // Un seul recalcul à la fois, et les rafales (déplacement de groupe) sont regroupées.
  const refresh = foundry.utils.debounce(() => {
    if ( !isExecutor() || !canvas?.scene ) return;
    enqueue("auras", () => refreshScene(canvas.scene))
      .catch(err => console.error(`${MODULE_ID} | auras: recalculation interrupted`, err));
  }, 200);

  const auras = { label: "auras: recalculation requested" };
  const always = () => refresh();
  // Début et fin de combat : avec le réglage « en combat seulement », les auras s'allument et s'éteignent.
  for ( const hook of ["canvasReady", `${MODULE_ID}.refreshAuras`, "combatStart", "deleteCombat", "moveToken",
    "createToken", "deleteToken", "createItem", "deleteItem", `${MODULE_ID}.factionsChanged`] ) route(hook, always, auras);
  route("updateToken", (token, changes) => {
    // §181 : une faction ou une attitude qui change déplace les camps.
    const flags = changes.flags?.[MODULE_ID] ?? {};
    if ( ("hidden" in changes) || ("disposition" in changes) || ("faction" in flags) || ("-=faction" in flags) || ("stance" in flags) || ("-=stance" in flags) ) refresh();
  }, auras);
  // Un état qui éteint l'aura (neutralisé), un Charisme qui change, un item d'aura ajouté ou retiré.
  // Nos propres copies ne relancent rien : elles ne changent ni les porteurs ni les distances.
  const onEffect = effect => { if ( !effect.getFlag(MODULE_ID, "aura") ) refresh(); };
  route("createActiveEffect", onEffect, auras);
  route("deleteActiveEffect", onEffect, auras);
  route("updateActor", (actor, changes) => { if ( changes.system?.abilities ) refresh(); }, auras);
  // F8-A: the Resistance a bearer chose for his aura (flag of his item, set on his own client): the active GM recalculates.
  route("updateItem", (item, changes) => { if ( "chosenResistance" in (changes.flags?.[MODULE_ID] ?? {}) ) refresh(); }, auras);
}
