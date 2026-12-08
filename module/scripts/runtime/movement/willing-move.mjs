/**
 * §594: moment `movesWillingly` — the bearer of an effect moves of its own accord while carrying it. Each declaration carried by
 * the effect (`via: "effect"`, `distance`) counts the willing distance on the effect itself (`flags.dnd5e-combat.willingMove`,
 * cumulated over the effect's life, in the declaration's unit); once the distance is reached, the bearer takes the declaration's
 * damage (`damage`, `to: "bearer"`: an activity of the item, or a formula read on the item's roll data — `@scaling` is the cantrip's
 * step) and the effect ends (`remove`). Pushed, pulled, carried, dragged or teleported: nothing (core/movement/willing-move.mjs).
 *
 * Active GM only, one queue per creature (the same as its turn's triggers: runtime/engine/triggers.mjs).
 * Feedback: a floating text and a sound for every client (`notice`, action `willingMove`), the damage card, and the hook
 * `dnd5e-combat.movesWillingly` — published ONCE, after the damage, on the active GM's client (not on every move: a neighbour that
 * plays an animation or a sound needs the moment it went off): `{ actor, target, targetToken, item, identifier, effect, damageTypes,
 * moved }` (`item`, `effect`: uuids; `targetToken`: the bearer's TokenDocument; `moved`: the willing distance reached).
 */

import { MODULE_ID } from "../../constants.mjs";
import { stepsOf, spareBearer } from "../../core/engine/triggers.mjs";
import { WILLING_MOVE_MOMENT, accrueWillingMove } from "../../core/movement/willing-move.mjs";
import { willingMoveOf, recordedWillingMove } from "../../adapter/movement/willing-move.mjs";
import { readUnitFactors } from "../../adapter/movement/units.mjs";
import { inflict } from "../../adapter/damage/retaliation.mjs";
import { isDeadActor } from "../../adapter/health/death.mjs";
import { matching, announce } from "../engine/triggers.mjs";
import { enqueue } from "../queue.mjs";
import { route } from "../router.mjs";
import { log, loc, notice } from "../shared.mjs";

/** Does any effect on this actor come from an item that declares the moment? A cheap gate before measuring anything. */
function mayCarry(actor) {
  return !!actor?.effects?.size;
}

async function onMoveToken(token, movement, operation) {
  const actor = token?.actor;
  if ( !mayCarry(actor) ) return;
  const declarations = matching(WILLING_MOVE_MOMENT, { actor, target: actor, source: null, targetToken: token, self: actor, selfToken: token })
    .filter(d => (d.via === "effect") && d.effect && d.distance);
  if ( !declarations.length ) return;
  const moved = willingMoveOf(token, movement, operation);
  if ( !(moved.value > 0) ) {
    log(`${token.name}: moved, not of its own accord (${declarations.map(d => d.name).join(", ")} untouched)`);
    return;
  }
  const factors = readUnitFactors();
  return enqueue(`turn:${token.uuid}`, async () => {
    for ( const d of declarations ) {
      try { await settle(d, token, moved, factors); }
      catch(err) { console.error(`${MODULE_ID} | ${d.name}: willing move not handled on ${token.name}`, err); }
    }
  });
}

/** One declaration: record the distance, and when it is reached, the damage then the end of the effect. */
async function settle(d, token, moved, factors) {
  const effect = await fromUuid(d.effect);
  if ( !effect ) return;
  const { moved: total, reached } = accrueWillingMove(recordedWillingMove(effect), moved, d.distance, factors);
  if ( !reached ) {
    await effect.setFlag(MODULE_ID, "willingMove", total);
    log(`${d.name}: ${token.name} moved willingly ${total.value} ${total.units} of ${d.distance.value} ${d.distance.units}`);
    return;
  }
  log(`${d.name}: ${token.name} moved willingly ${total.value} ${total.units} (${d.distance.value} ${d.distance.units} reached)`);
  notice(token, { key: "DeplacementVolontaire", data: { item: d.name, name: token.name } }, "ended",
    { all: true, action: "willingMove", outcome: "success" });
  const item = await fromUuid(d.item ?? "");
  const actor = token.actor;
  for ( const step of stepsOf(d, "damage").filter(s => s.to === "bearer") ) {
    if ( spareBearer({ dead: isDeadActor(actor), heals: false }) ) { log(`${d.name}: ${token.name} is dead, no damage`); continue; }
    await inflict({
      step, item, scaling: effect.getFlag?.("dnd5e", "scaling") ?? 0, targetUuid: token.uuid,
      speaker: ChatMessage.implementation.getSpeaker({ token }),
      flavor: loc("DegatsPorteur", { item: d.name, name: token.name }),
      flags: { bearerDamage: { item: d.identifier, effect: d.effect, moment: WILLING_MOVE_MOMENT } }
    });
    log(`${d.name}: ${token.name} takes its damage (${WILLING_MOVE_MOMENT})`);
  }
  announce(WILLING_MOVE_MOMENT, { actor, target: actor, targetToken: token, item: d.item ?? null, identifier: d.identifier ?? null,
    effect: d.effect, damageTypes: stepsOf(d, "damage").map(x => x.damageType).filter(Boolean), moved: total });
  if ( stepsOf(d, "remove").length ) {
    if ( effect.parent?.effects?.has?.(effect.id) ) await effect.delete();
    log(`${d.name}: the effect ends on ${token.name} (${WILLING_MOVE_MOMENT})`);
  }
  else await effect.setFlag(MODULE_ID, "willingMove", { value: 0, units: d.distance.units });
}

export function registerWillingMove() {
  route("moveToken", onMoveToken, { executor: true, label: "willing move of an effect's bearer not handled" });
}
