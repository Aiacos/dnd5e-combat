/**
 * §264: teleportation with a passenger (`teleport.passengers`, CAT / CPR audit) — Dimension Door: "you can also teleport one
 * willing creature; it must be within 1.50 m of you and teleports to a space within 1.50 m of your destination".
 *  - Before the jump, on the caster's client: the non-hostile creatures in range (`within`); those they already target are taken
 *    automatically, otherwise a window asks them which ones (at most `count`), or nobody.
 *  - After the jump, by the active GM (the caster does not necessarily own their ally's token): each is placed in contact with
 *    the caster, at the same relative place if the cell is free, otherwise at the nearest (`dragDestination`, like a dragged
 *    victim). Floating text for the whole table.
 *  - §884: `rider` ("along with its rider") — whoever shares the steed's space, at its height and on its level, goes with it, unasked, and
 *    stays on it; a Tiny one (a familiar) only if its user says so (core/movement/teleport-with.mjs); a creature mounted through DAS already follows its mount (runtime/summons/mount.mjs). `grappled` ("one creature it is grappling") — asked, hostile or not.
 */

import { MODULE_ID } from "../../constants.mjs";
import { isObjectToken } from "../../adapter/movement/bodies.mjs";
import { areEnemies } from "../../adapter/table/factions.mjs";
import { dragDestination } from "../../adapter/movement/movement.mjs";
import { distanceBetween } from "../../adapter/turn/turn.mjs";
import { lengthIn } from "../../adapter/movement/units.mjs";
import { loc, log, notice, viaActiveGM, logQuiet } from "../shared.mjs";
import { route } from "../router.mjs";
import { actsFor, needsCheck } from "../../core/engine/requests.mjs";
import { victimsOf } from "../../adapter/attack/grapple.mjs";
import { riderOf } from "../../adapter/summons/mount.mjs";
import { tokenBox } from "../../adapter/movement/teleport-with.mjs";
import { ridersAmong, sharesSpaceWith } from "../../core/movement/teleport-with.mjs";

export const PASSENGERS_QUERY = `${MODULE_ID}.teleportPassengers`;
/** §472: at most as many passengers as requested by a player (Dimension Door takes one along). */
const MAX_PASSENGERS = 8;

/** Where each creature stood before its last teleportation (token uuid → corner), on the GM's client: what a player's request is checked against. */
const departures = new Map();

function onMoveToken(token, movement) {
  const { origin, passed } = movement ?? {};
  const to = passed?.waypoints?.at(-1);
  if ( !origin || !to || !CONFIG.Token.movement.actions[to.action]?.teleport ) return;
  // In place (an elevation put right after the jump): still the same teleportation.
  if ( (origin.x !== to.x) || (origin.y !== to.y) ) departures.set(token.uuid, { x: origin.x, y: origin.y });
}

/** Is a passenger where the request says it was, `dx`, `dy` from the place its caster left? It has not moved since. */
function leftFromThere(caster, doc, { dx, dy }) {
  const from = departures.get(caster.uuid);
  return !!from && (Math.abs(doc._source.x - from.x - dx) <= 1) && (Math.abs(doc._source.y - from.y - dy) <= 1);
}

/** The creatures a teleportation can take along: non-hostile, alive, in range of the caster. */
function candidates(token, rule) {
  if ( rule.grappled ) return victimsOf(token);
  if ( rule.rider ) {
    const body = tokenBox(token);
    return riderOf(token) ? [] : token.parent.tokens.filter(t => (t !== token) && t.actor && !isObjectToken(t) && !t.hidden
      && !areEnemies(token, t) && sharesSpaceWith(tokenBox(t), body));
  }
  const limit = lengthIn(rule.within ?? 5, rule.units ?? "ft", token.parent.grid.units);
  return token.parent.tokens.filter(t => (t !== token) && t.actor && !isObjectToken(t) && !t.hidden
    && ((t.actor.system?.attributes?.hp?.value ?? 1) > 0) && !areEnemies(token, t)
    && (distanceBetween(token, t).value <= limit + 1e-6));
}

/**
 * Who leaves with the caster? Returns the chosen tokens (at most `count`), with their position relative to the caster before
 * the jump.
 * @returns {Promise<{token: TokenDocument, dx: number, dy: number, over: boolean}[]>}  `over`: stays in the space of the caster.
 */
export async function choosePassengers(token, rule) {
  if ( !rule?.count || !token?.parent ) return [];
  const around = candidates(token, rule);
  if ( !around.length ) return [];
  // A rider is not a choice when there is only one; a grappled creature always is.
  const riders = rule.rider ? ridersAmong(around.map(t => ({ token: t, tiny: t.actor.system?.traits?.size === "tiny" })), rule.count) : null;
  const near = riders ? riders.asked.map(r => r.token) : around;
  let chosen = riders?.taken.length ? riders.taken.map(r => r.token)
    : (rule.grappled ? [] : near.filter(t => game.user.targets.has(t.object)).slice(0, rule.count));
  if ( !chosen.length ) {
    const question = rule.rider ? "Passagers.QuestionCavalier" : (rule.grappled ? "Passagers.QuestionEmpoignee" : "Passagers.Question");
    const buttons = near.map(t => ({ action: t.id, label: t.name, icon: "fa-solid fa-user-group" }));
    buttons.push({ action: "none", label: loc("Passagers.Personne"), icon: "fa-solid fa-xmark", default: true });
    const answer = await foundry.applications.api.DialogV2.wait({
      classes: ["das-themed"],
      window: { title: loc("Passagers.Titre") }, content: `<p>${loc(question, { max: rule.count })}</p>`, rejectClose: false, buttons
    }).catch(logQuiet);
    const picked = near.find(t => t.id === answer);
    chosen = picked ? [picked] : [];
  }
  const from = token._source;
  return chosen.map(t => ({ token: t, dx: t._source.x - from.x, dy: t._source.y - from.y, over: rule.rider === true }));
}

/**
 * Active GM: places each passenger in contact with the caster who has arrived. They teleport too: what stands between the space left and
 * the caster does not hold them back (#544, `ignoreWalls`: the core stops a `blink` at a wall or a floor).
 */
async function handleCarry({ caster, passengers }, { user=null }={}) {
  const casterDoc = fromUuidSync(caster ?? "", { strict: false });
  if ( !casterDoc ) return 0;
  // §472: from a player, only their own caster, and passengers the rule allows (non-hostile, alive, who left from beside them).
  const untrusted = needsCheck(user);
  if ( untrusted && !actsFor(user, casterDoc.actor) ) {
    console.warn(`${MODULE_ID} | teleportPassengers query from ${user.name} refused: ${casterDoc.name} is not theirs`);
    return 0;
  }
  const near = 2 * (casterDoc.parent?.grid?.size ?? 100);
  let moved = 0;
  for ( const p of (Array.isArray(passengers) ? passengers : []).slice(0, untrusted ? MAX_PASSENGERS : Infinity) ) {
    const doc = fromUuidSync(p.token ?? "", { strict: false });
    if ( !doc || (doc.parent !== casterDoc.parent) ) continue;
    if ( !Number.isFinite(p.dx) || !Number.isFinite(p.dy) ) continue;
    if ( untrusted && ((doc === casterDoc) || !doc.actor || isObjectToken(doc) || (areEnemies(casterDoc, doc) && !victimsOf(casterDoc).includes(doc))
      || ((doc.actor.system?.attributes?.hp?.value ?? 1) <= 0) || (Math.abs(p.dx) > near) || (Math.abs(p.dy) > near) || !leftFromThere(casterDoc, doc, p)) ) {
      console.warn(`${MODULE_ID} | teleportPassengers query from ${user.name}: ${doc.name} cannot be carried, stays`);
      continue;
    }
    if ( p.over ) {
      await doc.move([{ x: casterDoc._source.x + p.dx, y: casterDoc._source.y + p.dy, elevation: casterDoc._source.elevation ?? 0, action: "blink", snapped: false }],
        { constrainOptions: { ignoreTokens: true, ignoreWalls: true }, [MODULE_ID]: { cleared: true } });
      log(`${doc.name}: teleported on ${casterDoc.name}`);
      moved++;
      continue;
    }
    const at = dragDestination(doc, casterDoc, { x: casterDoc._source.x + p.dx, y: casterDoc._source.y + p.dy });
    if ( !at ) { log(`${doc.name}: no free space next to ${casterDoc.name}, stays`); continue; }
    await doc.move([{ x: at.x, y: at.y, elevation: casterDoc._source.elevation ?? 0, action: "blink", snapped: true }],
      { constrainOptions: { ignoreWalls: true }, [MODULE_ID]: { cleared: true } });
    notice(doc, { key: "Retour.Teleporte" }, "gain", { all: true });
    log(`${doc.name}: teleported along with ${casterDoc.name}`);
    moved++;
  }
  return moved;
}

/** After the jump: the passengers join the caster (by the active GM). */
export async function carryPassengers(token, chosen) {
  if ( !chosen?.length ) return 0;
  return viaActiveGM(PASSENGERS_QUERY, handleCarry,
    { caster: token.uuid, passengers: chosen.map(c => ({ token: c.token.uuid, dx: c.dx, dy: c.dy, over: c.over })) },
    { noGm: "Passagers.SansMJ", fallback: 0, label: "teleport passengers" });
}

export function registerPassengers() {
  CONFIG.queries[PASSENGERS_QUERY] = handleCarry;
  route("moveToken", onMoveToken, { executor: true, label: "teleport passengers: the place left not kept" });
}

