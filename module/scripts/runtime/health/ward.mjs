/**
 * Arcana lot 9 (6b): the paid ward (`wardsAtZero` object form, Vestige Recovery) — "when your Vestige Companion would drop to 0 Hit
 * Points, you can take a Reaction and expend a Pact Magic spell slot to instead change its Hit Points to its Hit Point maximum. The vestige
 * then teleports to an unoccupied space you can see within 30 feet of it."
 *
 * The damage that would drop the creature is held at 1 Hit Point (adapter/health/ward.mjs, at `dnd5e.preApplyDamage`). Here, on the client that
 * applied it: the reactor is asked (its player, else the GM); yes — its activity is used as a reaction (dnd5e pays the slot and the use,
 * the engine does not apply the activity's own healing: `reduceOnly`), the creature goes to its Hit Point maximum, then may teleport
 * (`teleport`: a space within that distance, chosen by its controller); no answer or no — the rest of the damage is applied (`noHold`), and
 * the creature drops as it would have. Every client sees a floating text and hears a sound.
 */

import { MODULE_ID, hpByEngine } from "../../constants.mjs";
import { releaseWard } from "../../adapter/health/ward.mjs";
import { askReaction } from "../../adapter/engine/reactions.mjs";
import { rollerFor } from "../../adapter/spells/concentration.mjs";
import { queryPlayer, waitLabel } from "../../adapter/table/player-wait.mjs";
import { NEAR_SPACE_QUERY, handleNearSpace, nearSpaceWaitMs } from "../movement/teleport.mjs";
import { log, loc, notice } from "../shared.mjs";

/** The token of an actor (synthetic or linked) on the scene, or null. */
const tokenOfActor = actor => actor?.token ?? actor?.getActiveTokens?.(false, true)?.[0] ?? null;

/**
 * Settles a held creature (`options["dnd5e-combat"].heldAtZero`, written at `dnd5e.preApplyDamage`).
 * @param {Actor} actor
 * @param {{item: string, name: string, img: string, activity: string, reactor: string, rest: number, teleport: object|null}} held
 */
export async function settleHeldWard(actor, held) {
  try {
    const reactor = await fromUuid(held.reactor);
    const token = tokenOfActor(actor);
    const name = token?.name ?? actor.name;
    log(`${name} would drop to 0 HP: held at 1 while ${reactor?.name ?? "?"} decides (${held.name})`);
    const answer = reactor ? await askReaction(reactor, {
      actor: reactor.uuid,
      prompt: { key: "ReactionTomberaitZero", data: { name, item: held.name } },
      options: [{ activity: held.activity, name: held.name, img: held.img, consume: true, flags: { reduceOnly: true } }],
      target: token?.uuid ?? null
    }) : null;
    if ( !answer ) {
      log(`${name}: ${held.name} not taken, ${held.rest} damage applied`);
      if ( token ) notice(token, { key: "Retour.GardeRefusee", data: { item: held.name } }, "refused", { all: true, action: "wardAtZero", outcome: "failure" });
      releaseWard(actor.uuid);
      await actor.applyDamage(held.rest, { [MODULE_ID]: { noHold: true } });
      return false;
    }
    const max = actor.system.attributes?.hp?.max ?? 1;
    await actor.update({ "system.attributes.hp.value": max }, hpByEngine());
    log(`${name}: ${held.name} — Hit Points set to their maximum (${max})`);
    if ( token ) notice(token, { key: "Retour.GardeTenue", data: { item: held.name } }, "gain", { all: true, action: "wardAtZero", outcome: "success" });
    releaseWard(actor.uuid);
    if ( held.teleport && token ) await moveAfterWard(token, held);
    return true;
  } catch(err) {
    releaseWard(actor.uuid);
    throw err;
  }
}

/** The teleport the ward gives (`teleport: { distance, units }`): its controller picks a space within reach, or stays. */
async function moveAfterWard(token, held) {
  const payload = { token: token.uuid, distance: held.teleport.distance, units: held.teleport.units, mustMove: false, item: held.name };
  const userId = token.actor ? rollerFor(token.actor) : null;
  try {
    const moved = (userId && (userId !== game.user.id))
      ? await queryPlayer(game.users.get(userId), NEAR_SPACE_QUERY, payload, { timeout: nearSpaceWaitMs(), actor: token.actor, label: waitLabel("Choix", { item: held.name }) })
      : await handleNearSpace(payload);
    if ( moved ) {
      notice(token, { key: "Retour.Teleporte" }, "gain", { all: true, action: "teleport", outcome: "success" });
      log(`${token.name}: ${held.name}, teleported`);
    }
  } catch(err) {
    log(`${token.name}: ${held.name}, no space chosen (${err.message})`);
  }
}
