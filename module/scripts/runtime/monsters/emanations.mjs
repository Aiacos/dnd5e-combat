/**
 * M7 (SPEC §18.11) : les émanations des monstres agissent au fil des tours du combat. MJ actif.
 *  - fin du tour du porteur (`ownTurnEnd`, Aura de feu) : une carte, toutes les créatures atteintes ;
 *  - début du tour d'une créature (`turnStart`, Puanteur) : une carte par émanation qui l'atteint.
 * Une sauvegarde réussie laisse l'immunité que le texte promet (« pendant 24 heures »), lue à la résolution.
 */

import { MODULE_ID } from "../../constants.mjs";
import { STEPS } from "../../core/engine/action.mjs";
import { INCAPACITATING } from "../../core/effects/conditions.mjs";
import { emanationTargets } from "../../core/monsters/emanation.mjs";
import { emanationAgainst } from "../../adapter/areas/areas.mjs";
import { hasLineOfEffect } from "../../adapter/attack/cover.mjs";
import { emanationsOf, carriesEmanation, isImmuneTo, grantImmunity } from "../../adapter/monsters/emanations.mjs";
import { regenerationOf } from "../../adapter/monsters/regeneration.mjs";
import { actorOfEffect } from "../../adapter/attack/grapple.mjs";
import { originItemOf } from "../../adapter/engine/facts.mjs";
import { distanceBetween, turnKeyAt } from "../../adapter/turn/turn.mjs";
import { canSee } from "../../adapter/vision/vision.mjs";
import { route } from "../router.mjs";
import { log } from "../shared.mjs";
import { isObjectToken } from "../../adapter/movement/bodies.mjs";
import { sideOf } from "../../adapter/table/factions.mjs";
import { lengthIn } from "../../adapter/movement/units.mjs";
import { samePlane } from "../../adapter/vision/plane.mjs";

const defeated = actor => actor.statuses.has("dead") || actor.statuses.has(CONFIG.specialStatusEffects.DEFEATED);

/** Hors jeu pour une émanation : sans acteur, caché, mort, ou objet piloté (Arme spirituelle). */
const outOfPlay = token => !token.actor || token.hidden || defeated(token.actor) || isObjectToken(token);

/** Qui l'émanation `emanation` de `source` atteint parmi `tokens`. `dying` : le porteur vient de mourir (`death`). */
function reached(source, emanation, tokens, { dying=false }={}) {
  let radius = lengthIn(emanation.radius, emanation.units, source.parent.grid.units);
  const statuses = source.actor.statuses;
  const inactive = !dying && (outOfPlay(source) || (emanation.active && INCAPACITATING.some(s => statuses.has(s))));
  const candidates = tokens.filter(t => t.parent === source.parent).map(t => {
    const out = (t === source) || outOfPlay(t) || !samePlane(source, t);   // §225 : ni d'un plan à l'autre
    const distance = out ? Infinity : distanceBetween(source, t).value;
    const near = distance <= radius + 1e-6;
    return {
      ...sideOf(t), token: t.uuid, distance, out,
      kin: near && emanation.kin && carriesEmanation(t.actor, emanation.key),
      immune: near && isImmuneTo(t.actor, emanation.key, source.uuid),
      lineOfEffect: near ? hasLineOfEffect(source, t) : null,
      sees: (near && emanation.sees) ? canSee(t, source) : null
    };
  });
  const wanted = new Set(emanationTargets({ ...sideOf(source), token: source.uuid, radius, affects: emanation.affects, inactive },
    candidates));
  return tokens.filter(t => wanted.has(t.uuid));
}

/** Une même émanation n'agit qu'une fois par moment et par tour (un tour rejoué en arrière ne la relance pas). */
const done = new Set();
function once(key) {
  if ( done.has(key) ) return false;
  done.add(key);
  if ( done.size > 500 ) done.delete(done.values().next().value);
  return true;
}

async function onTurnChange(combat, prior, current) {
  const ended = combat.combatants.get(prior?.combatantId)?.token;
  const started = combat.combatants.get(current?.combatantId)?.token;
  if ( ended?.actor ) {
    const turn = turnKeyAt(combat, prior);
    for ( const emanation of emanationsOf(ended.actor).filter(e => e.on === "ownTurnEnd") ) {
      const targets = reached(ended, emanation, ended.parent.tokens.contents);
      if ( !targets.length || !once(`${turn}|${ended.uuid}|${emanation.key}|end`) ) continue;
      log(`emanation ${emanation.item.name} (${ended.name}), end of its turn: ${targets.map(t => t.name).join(", ")}`);
      await emanationAgainst(emanation.activity, ended, targets, "ownTurnEnd");
    }
  }
  if ( started?.actor && !outOfPlay(started) ) {
    const turn = `${combat.id}.${current.round}.${current.turn}`;
    // §95 : au début du tour du porteur (Aura troublante du Gardien creux) — toutes les créatures atteintes, une carte.
    for ( const emanation of emanationsOf(started.actor).filter(e => e.on === "ownTurnStart") ) {
      const targets = reached(started, emanation, started.parent.tokens.contents);
      if ( !targets.length || !once(`${turn}|${started.uuid}|${emanation.key}|ownStart`) ) continue;
      log(`emanation ${emanation.item.name} (${started.name}), start of its turn: ${targets.map(t => t.name).join(", ")}`);
      await emanationAgainst(emanation.activity, started, targets, "ownTurnStart");
    }
    for ( const source of started.parent.tokens ) {
      if ( (source === started) || !source.actor ) continue;
      for ( const emanation of emanationsOf(source.actor).filter(e => e.on === "turnStart") ) {
        if ( !reached(source, emanation, [started]).length || !once(`${turn}|${source.uuid}|${emanation.key}|start`) ) continue;
        log(`emanation ${emanation.item.name} (${source.name}): ${started.name} starts its turn inside`);
        await emanationAgainst(emanation.activity, source, [started], "turnStart");
      }
    }
  }
}

/**
 * §18.14 : l'état Mort vient d'être posé (par le moteur, §17.1, ou par dnd5e) — une émanation `death` part d'elle-même, une
 * fois par mort. La Mort d'office de dnd5e sur une créature qui régénère ne compte pas (§18.13, elle est retirée).
 */
const exploded = new Set();
async function onCreateEffect(effect) {
  await startedEmanation(effect);
  const actor = actorOfEffect(effect);   // un token non lié : l'effet est dans son ActorDelta
  if ( !actor || !effect.statuses?.has("dead") ) return;
  if ( effect.getFlag("dnd5e", "autoDowned") && regenerationOf(actor)?.survivesZero ) return;
  const source = actor.token ?? actor.getActiveTokens?.(false, true)?.[0] ?? null;
  if ( !source?.parent ) return;
  for ( const emanation of emanationsOf(actor).filter(e => e.on === "death") ) {
    const key = `${source.uuid}|${emanation.key}|${effect.id}`;
    if ( exploded.has(key) ) continue;
    exploded.add(key);
    const targets = reached(source, emanation, source.parent.tokens.contents, { dying: true });
    log(`emanation ${emanation.item.name} (${source.name}), on its death: ${targets.map(t => t.name).join(", ") || "nobody"}`);
    if ( targets.length ) await emanationAgainst(emanation.activity, source, targets, "death");
  }
}

/**
 * §447 : une émanation `atStart` agit aussi quand l'effet de son item arrive sur le porteur — Courroux sauvage, « quand vous vous
 * transformez et au début de chacun de vos tours suivants ». L'effet peut être sur l'acteur ou, transféré, sur un de ses items (l'enchantement
 * et ses effets compagnons : plusieurs effets arrivent ensemble, l'émanation n'agit qu'une fois en quelques secondes).
 */
const started = new Map();
async function startedEmanation(effect) {
  const parent = effect?.parent;
  const actor = (parent?.documentName === "Item") ? parent.actor : actorOfEffect(effect);
  if ( !actor ) return;
  const item = originItemOf(effect);
  if ( !item ) return;
  const source = actor.token ?? actor.getActiveTokens?.(false, true)?.[0] ?? null;
  if ( !source?.parent || outOfPlay(source) ) return;
  for ( const emanation of emanationsOf(actor).filter(e => e.atStart && (e.item.uuid === item.uuid)) ) {
    const key = `${source.uuid}|${emanation.key}`;
    if ( (Date.now() - (started.get(key) ?? 0)) < 5000 ) continue;
    started.set(key, Date.now());
    const targets = reached(source, emanation, source.parent.tokens.contents);
    log(`emanation ${emanation.item.name} (${source.name}), as it starts: ${targets.map(t => t.name).join(", ") || "nobody"}`);
    if ( targets.length ) await emanationAgainst(emanation.activity, source, targets, "atStart");
  }
}

/**
 * §19.6 : à 0 PV, une créature qui change de forme (seconde phase) ne reçoit pas l'état Mort — ses émanations « à la mort »
 * partent quand même, avant la bascule (explosion à 0 PV d'un boss).
 */
export async function burstAtZero(actor) {
  const source = actor?.token ?? actor?.getActiveTokens?.(false, true)?.[0] ?? null;
  if ( !source?.parent ) return;
  // Une fois par chute : l'appelant (runtime/monsters/coven.mjs, `onZero`) ne passe qu'une fois par créature et par chute.
  for ( const emanation of emanationsOf(actor).filter(e => e.on === "death") ) {
    const targets = reached(source, emanation, source.parent.tokens.contents, { dying: true });
    log(`emanation ${emanation.item.name} (${source.name}), at 0 HP: ${targets.map(t => t.name).join(", ") || "nobody"}`);
    if ( targets.length ) await emanationAgainst(emanation.activity, source, targets, "death");
  }
}

/** Résolution tranchée d'une émanation : chaque cible qui a réussi sa sauvegarde reçoit l'immunité promise. */
async function onResolution(resolution) {
  if ( resolution.step !== STEPS.DONE ) return;
  const tick = game.messages.get(resolution.carrier)?.getFlag(MODULE_ID, "areaTick");
  if ( tick?.event !== "emanation" ) return;
  const source = fromUuidSync(tick.source, { strict: false });
  const emanation = source?.actor ? emanationsOf(source.actor).find(e => e.key === tick.key) : null;
  if ( !emanation?.immunity ) return;
  for ( const t of resolution.targets ) {
    if ( t.save?.success !== true ) continue;
    const token = fromUuidSync(t.token, { strict: false });
    await grantImmunity(token?.actor, emanation, source);
    log(`emanation ${emanation.item.name} (${source.name}): ${token?.name} immune for ${emanation.immunity.hours} h`);
  }
}

export function registerEmanations() {
  route("combatTurnChange", onTurnChange, { executor: true, label: "monster emanation" });
  route("createActiveEffect", onCreateEffect, { executor: true, label: "emanation on death" });
  route(`${MODULE_ID}.resolution`, onResolution, { executor: true, label: "emanation: immunity after saving throw" });
}
