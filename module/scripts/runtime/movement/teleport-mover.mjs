/**
 * §884: "teleports itself or a willing creature within 10 feet of itself" (`teleport.mover`) — who teleports, asked before the aim.
 * On the client of whoever uses the activity: the user first, then the non-hostile creatures within reach that this client may move
 * (and of the subtype the text asks: "a willing demon"). The aim, the distance and the move are then the chosen creature's; the space
 * must be seen by the user of the feature (runtime/movement/teleport.mjs).
 */

import { isObjectToken } from "../../adapter/movement/bodies.mjs";
import { areEnemies } from "../../adapter/table/factions.mjs";
import { distanceBetween } from "../../adapter/turn/turn.mjs";
import { lengthIn } from "../../adapter/movement/units.mjs";
import { subtypeMatches } from "../../core/movement/teleport-with.mjs";
import { loc, log, logQuiet } from "../shared.mjs";

function candidates(token, { within, units, subtype=null }) {
  const limit = lengthIn(within, units, token.parent.grid.units);
  return token.parent.tokens.filter(t => (t !== token) && t.actor && t.object && t.isOwner && !isObjectToken(t) && !t.hidden
    && ((t.actor.system?.attributes?.hp?.value ?? 1) > 0) && !areEnemies(token, t)
    && subtypeMatches(subtype, t.actor.system?.details?.type?.subtype)
    && (distanceBetween(token, t).value <= limit + 1e-6));
}

/**
 * Who teleports?
 * @param {TokenDocument} token  The user of the feature.
 * @param {{within: number, units: string, subtype?: string}|null} rule
 * @returns {Promise<TokenDocument|null>}  null: the question was closed, the teleportation is given up.
 */
export async function chooseMover(token, rule) {
  const near = rule ? candidates(token, rule) : [];
  if ( !near.length ) return token;
  const buttons = [{ action: "self", label: token.name, icon: "fa-solid fa-user", default: true },
    ...near.map(t => ({ action: t.id, label: t.name, icon: "fa-solid fa-user-group" }))];
  const answer = await foundry.applications.api.DialogV2.wait({
    classes: ["das-themed", "dnd5e-combat-teleport-mover"],
    window: { title: loc("Teleport.QuiTitre") }, content: `<p>${foundry.utils.escapeHTML(loc("Teleport.Qui", { name: token.name }))}</p>`,
    rejectClose: false, buttons
  }).catch(logQuiet);
  if ( !answer ) return null;
  const mover = near.find(t => t.id === answer) ?? token;
  if ( mover !== token ) log(`${token.name}: teleports ${mover.name} instead of itself`);
  return mover;
}
