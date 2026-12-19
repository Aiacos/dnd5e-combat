/**
 * Zones d'effet qui durent : ce qu'un sort déclare, ce qu'une région retient, et comment rejouer
 * l'activité contre une créature sans relancer le sort.
 *
 * Rien dans un item dnd5e ne dit « sauvegarde quand on entre ou qu'on finit son tour dedans » :
 * c'est dans le texte. D'où une déclaration au registre (content/triggers.mjs, ou
 * `flags["dnd5e-combat"].triggers` sur l'item) : `{ on: ["enter", "turnEnd"], do: [{ type: "replay" }] }`.
 *
 * Vérifié dans dnd5e 6.0.3 : l'activité de Rayon de lune porte `duration.units: "inst"` avec
 * `override: false` (packs/_source/spells24/2nd-level/moonbeam.yml) ; une fois préparée elle
 * hérite donc de la durée de l'item (1 minute). C'est la durée préparée qui dit si une zone dure.
 */

import { MODULE_ID } from "../../constants.mjs";
import { contentOf, entryOfIdentifier } from "../content/content.mjs";
import { potionOfCast } from "../items/potions.mjs";
import { translateShapes, shapeCenter, expiryTime, siblingsByMoment, fromPulseReached } from "../../core/areas/area.mjs";
import { stepsOf, holds } from "../../core/engine/triggers.mjs";
import { factsFor } from "../engine/facts.mjs";
import { committedPosition, speakerTokenOf } from "../turn/turn.mjs";
import { declarationsOfItem } from "../engine/triggers.mjs";
import { lengthIn } from "../movement/units.mjs";

/**
 * Ce qu'une activité déclare pour sa zone (moments où elle rejoue son activité, core/areas/area.mjs), ou
 * null si elle n'agit qu'à la pose : les déclarations de l'item à étape `replay` (registre).
 * `activity` : l'id d'une activité SŒUR à rejouer à la place de celle qui a posé la zone (Nuage
 * nauséabond : « Créer un nuage » pose, « Sauvegarde de début de tour » rejoue), ou null.
 */
export function areaRulesOf(activity) {
  if ( !activity?.item ) return null;
  const on = new Set();
  let sibling = null;
  const perDeclaration = [];
  for ( const d of declarationsOfItem(activity.item) ) {
    const replays = stepsOf(d, "replay");
    if ( !replays.length ) continue;
    d.on.forEach(m => on.add(m));
    let own = null;
    for ( const step of replays ) if ( step.activity && activity.item.system.activities?.get(step.activity) ) sibling = own = step.activity;
    perDeclaration.push({ on: d.on, activity: own });
  }
  // §91 : une zone qui agit au tour de son lanceur (`casterPulse`) dure aussi, même sans rejeu au tour des créatures.
  const casterPulse = !!contentOf(activity.item).entry?.casterPulse || !!contentOf(activity.item).entry?.zoneEnd;
  // §80 : une activité par moment quand elles diffèrent (Faim de Hadar).
  return (on.size || casterPulse) ? { on: Array.from(on), activity: sibling, activities: siblingsByMoment(perDeclaration), ...(casterPulse ? { casterPulse } : {}) } : null;
}

/**
 * §164 : l'activité à rejouer sur CETTE créature quand une déclaration de zone porte une condition (`if`) : la première qui tient, avec le
 * lanceur en source et la créature en cible (Invocation de céleste : Lumière guérisseuse pour un allié, brûlante pour un ennemi). Null :
 * aucune déclaration conditionnelle ne vaut, la zone rejoue comme d'habitude.
 */
export function conditionalReplay(usageMessage, event, token) {
  const activity = usageMessage?.getAssociatedActivity?.();
  const item = activity?.item;
  if ( !item ) return null;
  const caster = usageMessage.getAssociatedActor?.() ?? null;
  const casterToken = speakerTokenOf(usageMessage);
  for ( const d of declarationsOfItem(item) ) {
    if ( !d.if || !d.on.includes(event) ) continue;
    const step = stepsOf(d, "replay").find(s => s.activity && item.system.activities?.get(s.activity));
    if ( !step ) continue;
    if ( holds(d.if, factsFor({ source: caster, target: token.actor, activity, sourceToken: casterToken, targetToken: token })) ) return step.activity;
  }
  return null;
}

/** La zone d'une activité instantanée n'a plus de raison d'être une fois la résolution close. */
export function isInstantaneous(activity) {
  return (activity?.duration?.units ?? "inst") === "inst";
}

export function readAreaState(region) {
  return region.getFlag(MODULE_ID, "area") ?? null;
}

export async function writeAreaState(region, state) {
  await region.setFlag(MODULE_ID, "area", state);
}

/**
 * La zone qui dure qu'a posée cet item de ce lanceur sur la scène affichée, ou null (§16.14). Une région posée par une
 * activité de dnd5e 6 porte `flags.dnd5e.item` = l'uuid de l'item.
 */
export function activeZoneOf(item) {
  if ( !item || !canvas?.scene ) return null;
  return canvas.scene.regions.find(r => (r.getFlag("dnd5e", "item") === item.uuid) && readAreaState(r)?.usage) ?? null;
}

/** Le centre d'une zone, en pixels (sa première forme). */
export function zoneCenter(region) {
  return shapeCenter(region?.shapes?.[0]?.toObject?.() ?? region?._source?.shapes?.[0] ?? null);
}

/** Déplace une zone pour que son centre vienne sur ce point. MJ actif uniquement (un joueur ne peut pas modifier une région). */
export async function moveZoneTo(region, point) {
  const center = zoneCenter(region);
  if ( !center ) return false;
  const shapes = region.toObject().shapes;
  await region.update({ shapes: translateShapes(shapes, point.x - center.x, point.y - center.y) });
  return true;
}

/** Les régions de la scène tenues par le moteur comme zones qui durent. */
export function lastingRegions(scene) {
  return scene?.regions.filter(r => readAreaState(r)?.usage) ?? [];
}

/**
 * §367 : la zone qui dure (`noRangedWeapons`, Tempête de vengeance) dans laquelle se tient ce token et où les attaques à distance avec
 * une arme sont impossibles — `fromPulse` : seulement à partir de ce rejeu du lanceur (`pulses` de l'état de la zone). Rend l'item, ou null.
 */
export function rangedBanAround(token) {
  for ( const region of lastingRegions(token?.parent) ) {
    const uuid = region.getFlag?.("dnd5e", "activity");
    const item = uuid ? fromUuidSync(uuid, { strict: false })?.item : null;
    const rule = item ? contentOf(item).entry?.noRangedWeapons : null;
    if ( !rule ) continue;
    if ( !fromPulseReached(rule, readAreaState(region)?.pulses) ) continue;
    if ( isInside(token, region) ) return item;
  }
  return null;
}

/**
 * §403 : la zone qui dure (`formLock`, Rayon de lune) dans laquelle se tient ce token — « tant qu'elle reste dans la lumière, elle ne
 * peut pas prendre une autre forme ». Rend l'item, ou null.
 */
export function formLockAround(token) {
  for ( const region of lastingRegions(token?.parent) ) {
    const uuid = region.getFlag?.("dnd5e", "activity");
    const item = uuid ? fromUuidSync(uuid, { strict: false })?.item : null;
    if ( item && (contentOf(item).entry?.formLock === true) && isInside(token, region) ) return item;
  }
  return null;
}

/** Ce token est-il dans la région, à sa position actuelle ou à une position donnée ? */
export function isInside(token, region, position) {
  // Sans position donnée : la position validée, pas la position visuelle (voir committedPosition).
  return token.testInsideRegion(region, position ?? committedPosition(token));
}

/** Descripteur de cible tel que le système le stocke sur un message (targets-field.mjs:32-47). */
export function describeTarget(token) {
  const actor = token.actor;
  return {
    actor: actor.uuid, token: token.uuid, name: token.name, img: token.texture?.src,
    ac: actor.statuses.has("coverTotal") ? null : actor.system.attributes?.ac?.value ?? null
  };
}

/**
 * Rejoue l'activité d'une zone contre un token : une copie du message d'utilisation d'origine,
 * avec cette seule cible. Tout le reste suit — même niveau de sort, même DD, même concentration —
 * et la résolution de sauvegarde habituelle s'applique telle quelle. Aucune ressource n'est
 * dépensée : on ne repasse pas par `activity.use()`. MJ actif uniquement.
 * `activity` : l'id d'une activité sœur à rejouer à la place (areaRulesOf) — le message garde le
 * niveau de sort et la concentration de la pose, seule l'activité change (`system.activity`, c'est
 * ce que lit `getAssociatedActivity`, documents/chat-message.mjs:690-691).
 * @param {ChatMessage} usageMessage  Message d'utilisation qui a posé la zone.
 * @param {TokenDocument} token
 * @param {{region: string, event: string}} tick
 * @param {{activity?: string|null}} [options]
 */
export async function replayAgainst(usageMessage, token, tick, { activity: siblingId=null }={}) {
  const activity = usageMessage.getAssociatedActivity?.();
  const sibling = siblingId ? activity?.item?.system.activities?.get(siblingId) : null;
  const system = { ...usageMessage.system.toObject(), targets: [describeTarget(token)] };
  if ( sibling ) system.activity = { ...(system.activity ?? {}), ...sibling.messageSources.activity };
  return ChatMessage.implementation.create({
    type: "usage",
    speaker: usageMessage.speaker,
    flavor: game.i18n.format(`DND5ECOMBAT.Zone.${tick.event}`, { name: token.name, item: activity?.item?.name ?? "" }),
    system,
    flags: {
      dnd5e: foundry.utils.deepClone(usageMessage.flags?.dnd5e ?? {}),
      [MODULE_ID]: { areaTick: { origin: usageMessage.id, ...tick, token: token.uuid } }
    }
  });
}

/**
 * Éclat (§16.19, `burst`) : l'activité sœur de l'item joue sur plusieurs créatures à la fois — une copie du message
 * d'utilisation de l'attaque (même niveau de sort), activité remplacée par la sœur, ces cibles-là, marquée `areaTick`
 * (rien de dépensé, pas de zone à attendre). MJ actif uniquement.
 * @param {ChatMessage} usageMessage   Message d'utilisation de l'attaque.
 * @param {TokenDocument[]} tokens
 * @param {Activity} sibling
 * @param {TokenDocument} center       La cible de l'attaque.
 */
export async function burstAround(usageMessage, tokens, sibling, center, { modes=[] }={}) {
  const system = { ...usageMessage.system.toObject(), targets: tokens.map(describeTarget) };
  system.activity = { ...(system.activity ?? {}), ...sibling.messageSources.activity };
  return ChatMessage.implementation.create({
    type: "usage",
    speaker: usageMessage.speaker,
    flavor: game.i18n.format(tokens.length > 1 ? "DND5ECOMBAT.Eclat" : "DND5ECOMBAT.EclatCible", { item: sibling.item.name, name: center.name }),
    system,
    flags: {
      dnd5e: foundry.utils.deepClone(usageMessage.flags?.dnd5e ?? {}),
      // Arcana lot 9: a save mode per creature caught (`targetModes`, core/attack/target-modes.mjs: Detonate's Disadvantage).
      [MODULE_ID]: { areaTick: { event: "burst", origin: usageMessage.id, token: center.uuid }, ...(modes.length ? { targetModes: modes } : {}) }
    }
  });
}

/**
 * Arcana lot 9 (6c, Death's Master): the reaction step `explode` — a fresh usage card of the reactor's activity (`getCardData`, as
 * `pulseAgainst`), its speaker the reactor, on the creatures caught around the creature that dropped, its `system.scaling` set so that
 * `@scaling` is the Hit Point Dice that creature had left. Marked `areaTick` (`event: "explode"`): nothing is spent, no area to wait for.
 * @param {Activity} activity
 * @param {TokenDocument} reactor
 * @param {TokenDocument} origin       The creature that exploded.
 * @param {TokenDocument[]} tokens     The creatures caught.
 * @param {{scaling?: number}} [options]
 */
export async function explodeAround(activity, reactor, origin, tokens, { scaling=0 }={}) {
  const card = await activity.item.system.getCardData({ activity });
  return ChatMessage.implementation.create({
    type: "usage",
    speaker: ChatMessage.implementation.getSpeaker({ token: reactor }),
    flavor: game.i18n.format("DND5ECOMBAT.Eclat", { item: activity.item.name, name: origin.name }),
    system: { ...card, targets: tokens.map(describeTarget), scaling },
    flags: { core: { canPopout: true }, [MODULE_ID]: { areaTick: { event: "explode", source: reactor.uuid, token: origin.uuid } } }
  });
}

/**
 * §91 : rejeu au tour du lanceur (`casterPulse`) — une copie du message d'utilisation de la pose (même niveau de sort, même DD),
 * activité remplacée par la sœur, toutes ces cibles à la fois, marquée `areaTick` (rien de dépensé, pas de zone à attendre).
 * MJ actif uniquement.
 * @param {ChatMessage} usageMessage
 * @param {TokenDocument[]} tokens
 * @param {Activity} sibling
 * @param {RegionDocument} region
 */
export async function pulseAll(usageMessage, tokens, sibling, region) {
  const system = { ...usageMessage.system.toObject(), targets: tokens.map(describeTarget) };
  system.activity = { ...(system.activity ?? {}), ...sibling.messageSources.activity };
  return ChatMessage.implementation.create({
    type: "usage",
    speaker: usageMessage.speaker,
    flavor: game.i18n.format("DND5ECOMBAT.Zone.casterPulse", { item: sibling.item.name, activity: sibling.name || sibling.item.name }),
    system,
    flags: {
      dnd5e: foundry.utils.deepClone(usageMessage.flags?.dnd5e ?? {}),
      [MODULE_ID]: { areaTick: { event: "casterPulse", region: region.uuid, origin: usageMessage.id } }
    }
  });
}

/**
 * §406 : la montée d'emplacement à écrire sur une carte d'utilisation fabriquée par le moteur (`getCardData` ne la donne pas) — celle de
 * l'effet porté s'il y en a un (`flags.dnd5e.scaling`, posé par dnd5e depuis la carte d'origine), sinon celle de l'activité déjà mise à
 * l'échelle (`item.scaledClone(n)`). La résolution relit l'activité par `getAssociatedActivity({ scaled: true })`, qui ne lit que
 * `system.scaling` de la carte : sans elle, dés et effets repartent au niveau de base.
 * @returns {{scaling?: number}}
 */
export function cardScaling(activity, effect=null) {
  const n = Math.max(0, Math.trunc(Number(effect?.getFlag?.("dnd5e", "scaling") ?? activity?.item?.flags?.dnd5e?.scaling) || 0));
  return n ? { scaling: n } : {};
}

/**
 * Sauvegarde répétée (SPEC §16, brique « resave ») : la créature qui porte un effet rejoue la
 * sauvegarde de l'activité qui l'a posé — un message d'utilisation neuf, même forme que celui du
 * système (`getCardData`, activity/mixin.mjs:769-778), cette seule cible, et le drapeau `resave` :
 * l'adaptateur d'utilisation n'en tire qu'une sauvegarde, sans dégâts ni effets ; réussie, le moteur
 * retire l'effet (runtime/engine/engine.mjs). Le DD est celui de l'activité aujourd'hui (DD de sort du lanceur).
 * MJ actif uniquement.
 * @param {ActiveEffect} effect      L'effet porté par la créature.
 * @param {Activity} activity        L'activité de sauvegarde qui l'a posé.
 * @param {TokenDocument} token      La créature.
 * @param {string} moment            "startOfTurn" | "endOfTurn" | "isDamaged"
 * @param {object} [options.stages]  §495 : l'échelle d'états `{ item, stages, onSuccess, critEnds }` (runtime/engine/engine-commands.mjs).
 * @param {number} [options.exhaustion]  Arcana family 3: levels of Exhaustion a failure adds (runtime/engine/engine-commands.mjs).
 */
export async function resaveAgainst(effect, activity, token, moment, { onFail=null, keep=false, dodge=false, tally=null, advantage=false, save=null, stages=null, exhaustion=0 }={}) {
  const caster = activity.item?.actor ?? null;
  const card = await activity.item.system.getCardData({ activity });
  // §43.1 : le compteur d'avant ce jet, dit sur la carte.
  const count = effect.getFlag?.(MODULE_ID, "tally") ?? {};
  const counted = tally ? ` — ${game.i18n.format("DND5ECOMBAT.Resave.tally", { successes: count.successes ?? 0, successesMax: tally.successes, failures: count.failures ?? 0, failuresMax: tally.failures })}` : "";
  // §495 : le palier atteint, dit sur la carte (palier 0 : l'effet seul).
  const staged = stages ? ` — ${game.i18n.format("DND5ECOMBAT.Resave.stage", { level: effect.getFlag?.(MODULE_ID, "stage")?.level ?? 0, count: stages.stages.length })}` : "";
  return ChatMessage.implementation.create({
    type: "usage",
    speaker: ChatMessage.implementation.getSpeaker({ actor: caster }),
    flavor: game.i18n.format(`DND5ECOMBAT.Resave.${moment}`, { name: token.name, item: activity.item.name }) + counted + staged,
    system: { ...card, ...cardScaling(activity, effect), targets: [describeTarget(token)] },
    flags: {
      core: { canPopout: true },
      // §19.6 : `onFail` — des dégâts du porteur qui ne valent que si la sauvegarde est ratée (saignement d'Épine).
      // §37 : `keep` — réussie, l'effet reste ; `dodge` — ratée, la créature prend l'action Esquiver (Malédiction).
      [MODULE_ID]: { resave: { effect: effect.uuid, token: token.uuid, moment, combat: game.combat?.id ?? null, ...(onFail ? { onFail } : {}), ...(keep ? { keep } : {}), ...(dodge ? { dodge } : {}), ...(tally ? { tally } : {}), ...(stages ? { stages } : {}), ...(save ? { save } : {}),
        ...(exhaustion > 0 ? { exhaustion } : {}) },
        // §285 : Fou rire de Tasha — « l'Avantage à la sauvegarde quand elle est déclenchée par des dégâts » (mode par cible, §249).
        ...(advantage ? { targetModes: [{ token: token.uuid, mode: "advantage" }] } : {}) }
    }
  });
}

/**
 * The repeated-save card of a counted first stage (`tally.effect`) that nobody has answered yet: the engine asks ONE save per
 * first-stage effect, however many turns pass before it is answered. Two dragons breathing on one creature give it two such effects
 * (same `tally.effect`), each with its own card.
 * `own` is the card asked for THIS effect; `orphan` is a card of this creature, of the same fight, whose effect is gone (a second breath
 * replaced it): it may be adopted by this effect. Cards of an earlier fight are never taken.
 * @param {string} tokenUuid     The creature's token.
 * @param {string} tallyEffect   The `tally.effect` id of the declaration.
 * @param {string} effectUuid    The first-stage effect asking.
 * @returns {{own: ChatMessage|null, orphan: ChatMessage|null}}
 */
export function openCountedResave(tokenUuid, tallyEffect, effectUuid) {
  const messages = game.messages.contents;
  const combat = game.combat?.id ?? null;
  let orphan = null;
  for ( let i = messages.length - 1; i >= 0; i-- ) {
    const resave = messages[i].flags?.[MODULE_ID]?.resave;
    if ( !resave || (resave.token !== tokenUuid) || (resave.tally?.effect !== tallyEffect) || resave.answered ) continue;
    if ( resave.effect === effectUuid ) return { own: messages[i], orphan: null };
    if ( !orphan && ((resave.combat ?? null) === combat) && !fromUuidSync(resave.effect, { strict: false }) ) orphan = messages[i];
  }
  return { own: null, orphan };
}

/** The open card now answers for this effect (a second breath replaced the first-stage effect the card was asked for). */
export const adoptCountedResave = (message, effect) => message.update({ [`flags.${MODULE_ID}.resave.effect`]: effect.uuid });

/** The card has been answered: nothing else may come from it, and a new save may be asked. */
export const closeCountedResave = message => message.update({ [`flags.${MODULE_ID}.resave.answered`]: true });

/**
 * Un objet invoqué qui agit sur une créature proche (§16.15, `summon.pulse` : les flammes de la Sphère de feu sur qui
 * finit son tour à 1,50 m) : un message d'utilisation neuf de l'activité de l'objet, cette seule cible, marqué
 * `areaTick` — rien n'est dépensé, la résolution de sauvegarde habituelle s'applique. Les dégâts sont ceux que dnd5e a
 * donnés à l'objet en l'invoquant (`bonuses.saveDamage` du sort, activity/summon.mjs). MJ actif uniquement.
 * @param {Activity} activity       Activité de l'objet invoqué.
 * @param {TokenDocument} source    L'objet.
 * @param {TokenDocument} token     La créature.
 */
export async function pulseAgainst(activity, source, token, moment="turnEnd") {
  const card = await activity.item.system.getCardData({ activity });
  return ChatMessage.implementation.create({
    type: "usage",
    speaker: ChatMessage.implementation.getSpeaker({ token: source }),
    flavor: game.i18n.format({ enter: "DND5ECOMBAT.Pilote.PulseEnter", moves: "DND5ECOMBAT.Pilote.PulseMoves" }[moment] ?? "DND5ECOMBAT.Pilote.Pulse",
      { item: activity.item.name, name: token.name, source: source.name }),
    system: { ...card, ...cardScaling(activity), targets: [describeTarget(token)] },
    flags: { core: { canPopout: true }, [MODULE_ID]: { areaTick: { event: "pulse", source: source.uuid, token: token.uuid } } }
  });
}

/**
 * Frappe rusée (§20) : la sauvegarde de l'item de Frappes rusées joue sur la créature que l'Attaque sournoise vient de toucher.
 * Même forme que `pulseAgainst` : message d'utilisation neuf, cette seule cible, marqué `areaTick` (`event: "cunningStrike"`) —
 * rien n'est dépensé, la résolution de sauvegarde habituelle pose l'effet sur un échec. MJ actif uniquement.
 * @param {Activity} activity       Sauvegarde de l'item (Poison, Croc-en-jambe…).
 * @param {TokenDocument} source    Le roublard.
 * @param {TokenDocument} token     La créature touchée.
 */
export async function strikeAgainst(activity, source, token, { flavor="DND5ECOMBAT.Sournoise.Carte", scaling=0, concentration=null, judged=false }={}) {
  const card = await activity.item.system.getCardData({ activity });
  return ChatMessage.implementation.create({
    type: "usage",
    speaker: ChatMessage.implementation.getSpeaker({ token: source }),
    flavor: game.i18n.format(flavor, { strike: activity.name || activity.item.name, name: token.name }),
    // §402 : le niveau de lancement (`system.scaling` du message d'utilisation) — dnd5e le reporte sur les effets posés depuis ce message
    // (applications/components/effect-application.mjs:248), que les dégâts de début de tour relisent (Frappe piégeuse au niveau 2 : 2d6).
    // `concentration` : l'id de l'effet de concentration du lanceur — dnd5e rattache à lui les effets posés depuis ce message.
    system: { ...card, ...cardScaling(activity), targets: [describeTarget(token)], ...(scaling ? { scaling } : {}), ...(concentration ? { concentration } : {}) },
    flags: { core: { canPopout: true }, [MODULE_ID]: { areaTick: { event: "cunningStrike", source: source.uuid, token: token.uuid, ...(judged ? { judged: true } : {}) } } }
  });
}

/**
 * Éclair (§16.21, `bolt`) : la zone que dnd5e fait poser est celle de l'ITEM (Appel de la foudre : le nuage, un cylindre de
 * 60 ft) ; la règle frappe « chaque créature à 1,50 m » du point choisi. La région est ramenée à un cercle de ce rayon
 * autour de son centre, avant qu'on lise qui est dedans. Rend true si elle a été ramenée.
 * @param {RegionDocument} region
 */
export async function shrinkToBolt(region) {
  const activity = await fromUuid(region.getFlag("dnd5e", "activity") ?? "");
  const rule = activity?.item ? contentOf(activity.item).entry?.bolt : null;
  // §70 : un sort à orage pose le nuage (qui reste) puis l'éclair, déjà de sa taille (adapter/spells/storm.mjs).
  if ( rule && contentOf(activity.item).entry?.storm ) return !!region.getFlag(MODULE_ID, "bolt");
  const center = rule ? shapeCenter(region.shapes?.[0]?.toObject?.() ?? region._source.shapes?.[0]) : null;
  if ( !center ) return false;
  const grid = region.parent.grid;
  let radius = lengthIn(rule.radius, rule.units, grid.units);
  const px = (radius / grid.distance) * grid.size;
  // Le cœur V14 cale un cercle sur la grille comme à la pose (gridBased) : un vrai cercle suffit ici.
  await region.update({ shapes: [{ type: "circle", x: center.x, y: center.y, radius: px + (grid.size / 2) }] });
  return true;
}

/** Minutes par unité de durée, lues dans la configuration du système (CONFIG.DND5E.timeUnits.<unité>.conversion). */
export function readTimeFactors() {
  const factors = {};
  for ( const [unit, config] of Object.entries(CONFIG.DND5E.timeUnits ?? {}) ) {
    if ( Number.isFinite(config?.conversion) ) factors[unit] = config.conversion;
  }
  return factors;
}

/**
 * §16.37 : une zone posée par un sort qui dure **sans concentration** (Lumière du jour, 1 heure) reçoit son heure de fin
 * (`flags["dnd5e-combat"].expiresAt`, heure du monde en secondes). Une zone à concentration tombe avec elle
 * (runtime/spells/concentration.mjs) ; une zone instantanée, avec sa résolution. Rend l'heure notée, ou null.
 */
export async function noteExpiry(region, now=game.time.worldTime) {
  const activity = fromUuidSync(region.getFlag("dnd5e", "activity") ?? "", { strict: false });
  const item = activity?.item;
  if ( !item ) return null;
  // O9h (§363) : le sort qu'un objet a fait lancer dure ce que l'objet déclare (Huile d'insaisissabilité : Graisse, 8 heures) — la zone
  // posée par la copie du sort, ou par l'activité « cast » de l'objet elle-même (pose directe).
  const potion = potionOfCast(item);
  // §403 : `zoneLasts` — la durée que le contenu donne à la zone (Symbole : 10 minutes, quelle que soit celle de l'activité).
  const declared = potion?.identifier ? entryOfIdentifier(potion.identifier)?.castDuration?.seconds
    : ((activity.type === "cast") ? contentOf(item).entry?.castDuration?.seconds : (contentOf(item).entry?.zoneLasts?.seconds ?? null));
  if ( !Number.isFinite(declared) && isInstantaneous(activity) ) return null;
  if ( activity.duration?.concentration || item.requiresConcentration || item.system?.properties?.has?.("concentration") ) return null;
  const at = Number.isFinite(declared) ? now + declared : expiryTime(now, activity.duration ?? {}, readTimeFactors());
  if ( at === null ) return null;
  await region.setFlag(MODULE_ID, "expiresAt", at);
  return at;
}

/** Les zones dont l'heure de fin est passée, sur toutes les scènes. */
export function expiredRegions(now=game.time.worldTime) {
  const out = [];
  for ( const scene of game.scenes ) {
    for ( const region of scene.regions ) {
      const at = region.getFlag(MODULE_ID, "expiresAt");
      // §436 : une zone qui finit au début du tour de son lanceur (Cône antimagie) attend ce tour tant que son combat existe
      // (runtime/spells/antimagic.mjs) ; l'heure du monde passe au changement de round, avant le tour du lanceur s'il ne joue pas en premier.
      const turn = region.getFlag(MODULE_ID, "endsOnTurn");
      if ( turn?.combat && game.combats?.get(turn.combat) ) continue;
      if ( Number.isFinite(at) && (at <= now) ) out.push(region);
    }
  }
  return out;
}

/**
 * §201 : une zone instantanée qui a servi à viser n'est plus montrée — elle reste en jeu pour le calcul (l'appartenance d'un token
 * ne dépend pas de l'affichage), mais ne recouvre plus l'animation du sort (Foundry dessine les régions par-dessus les effets
 * Sequencer : retour de table du 2026-10-18, Boule de feu d'Automated Animations sous la zone). Visible seulement sur le calque des
 * régions (`REGION_VISIBILITY.LAYER`, common/constants.mjs:2212). MJ actif.
 */
export async function hideRegion(region) {
  if ( !region?.parent?.regions.has(region.id) || (region.visibility === CONST.REGION_VISIBILITY.LAYER) ) return false;
  await region.update({ visibility: CONST.REGION_VISIBILITY.LAYER });
  return true;
}

/** Marque une région comme passagère : elle disparaîtra avec la résolution du message donné. */
export async function markTransient(region, usageMessageId) {
  await region.setFlag(MODULE_ID, "transient", usageMessageId);
}

/** Retire les régions passagères d'un message d'utilisation dont la résolution est close. */
export async function removeTransientRegions(usageMessageId) {
  let removed = 0;
  for ( const scene of game.scenes ) {
    const ids = scene.regions.filter(r => r.getFlag(MODULE_ID, "transient") === usageMessageId).map(r => r.id);
    if ( !ids.length ) continue;
    // §153 : deux retraits peuvent se croiser (fin de la résolution, délai d'une zone vide) : une région déjà partie n'est pas une erreur.
    const left = ids.filter(id => scene.regions.has(id));
    if ( !left.length ) continue;
    try { await scene.deleteEmbeddedDocuments("Region", left); }
    catch(err) { if ( !/does not exist/.test(err?.message ?? "") ) throw err; }
    removed += left.length;
  }
  return removed;
}

/**
 * M7 (§18.11) : l'émanation d'un monstre agit — son activité joue sur ces créatures (Aura de feu à la fin de son tour : toutes
 * celles qui sont dedans, une carte ; Puanteur au début du tour d'une créature : elle seule). Même forme que `pulseAgainst` :
 * un message d'utilisation neuf, marqué `areaTick` (rien de dépensé, le moteur lance les dés). MJ actif uniquement.
 * @param {Activity} activity
 * @param {TokenDocument} source      Le porteur de l'émanation.
 * @param {TokenDocument[]} tokens
 * @param {"ownTurnEnd"|"turnStart"} moment
 */
export async function emanationAgainst(activity, source, tokens, moment) {
  const card = await activity.item.system.getCardData({ activity });
  return ChatMessage.implementation.create({
    type: "usage",
    speaker: ChatMessage.implementation.getSpeaker({ token: source }),
    flavor: game.i18n.format(`DND5ECOMBAT.Emanation.${moment}`, { item: activity.item.name, source: source.name, name: tokens[0]?.name ?? "" }),
    system: { ...card, ...cardScaling(activity), targets: tokens.map(describeTarget) },
    flags: { core: { canPopout: true }, [MODULE_ID]: { areaTick: {
      event: "emanation", moment, source: source.uuid, key: activity.item.system.identifier ?? activity.item.id, token: tokens[0]?.uuid ?? null
    } } }
  });
}

/**
 * M8 (§18.17) : les dégâts qu'un avalé subit à chaque tour — l'activité de dégâts de l'item d'avalement, ces créatures-là.
 * Même forme que `emanationAgainst` : message d'utilisation neuf, marqué `areaTick` (`event: "swallow"`). MJ actif.
 * @param {Activity} activity
 * @param {TokenDocument} source      L'avaleur.
 * @param {TokenDocument[]} tokens    Les avalés.
 * @param {string} moment             `ownerStart` | `ownerEnd` | `ownerEndOnce` | `targetStart` (début / fin du tour de l'avaleur,
 *                                     fin du tour suivant une fois, début du tour de l'avalé).
 * @param {{event?: string, flavor?: string}} [options]  §18.21 : `engulf` — l'activité d'entrée sur qui le cube traverse.
 */
export async function swallowAgainst(activity, source, tokens, moment, { event="swallow", flavor="DND5ECOMBAT.Avale.Degats" }={}) {
  const card = await activity.item.system.getCardData({ activity });
  return ChatMessage.implementation.create({
    type: "usage",
    speaker: ChatMessage.implementation.getSpeaker({ token: source }),
    flavor: game.i18n.format(flavor, { item: activity.item.name, source: source.name, names: tokens.map(t => t.name).join(", ") }),
    system: { ...card, ...cardScaling(activity), targets: tokens.map(describeTarget) },
    flags: { core: { canPopout: true }, [MODULE_ID]: { areaTick: { event, moment, source: source.uuid, token: tokens[0]?.uuid ?? null } } }
  });
}
