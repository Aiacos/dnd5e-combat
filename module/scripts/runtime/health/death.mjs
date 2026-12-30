/**
 * At 0 Hit Points (SPEC §17): damage at 0 HP, instant death, Death Saving Throw at the start of the turn,
 * Stable and Dead. The rule is in core/health/death.mjs, the reading and writing in adapter/health/death.mjs.
 */

import {
  DEATH_QUERY, handleDeathSaveQuery, planDamageAtZero, settleDamageAtZero, settleDeathSave, deathSaveDue, deathSaveVoid,
  deathSaveKey, deathSaveRolled, markDeathSaveTurn, requestDeathSave, clearDeathMarks, ensureDowned
} from "../../adapter/health/death.mjs";
import { gmSaveWindow } from "../../core/engine/auto-roll.mjs";
import { turnWentBack } from "../../core/turn/turn.mjs";
import { turnKeyAt } from "../../adapter/turn/turn.mjs";
import { savesAutoNpc } from "../engine/auto-roll.mjs";
import { enqueue } from "../queue.mjs";
import { route } from "../router.mjs";
import { MODULE_ID } from "../../constants.mjs";
import { log, loc, notice, tokenOfActor } from "../shared.mjs";
import { askAnyway } from "../turn/turn.mjs";
import { settleHeldWard } from "./ward.mjs";

/** A creature's turn at 0 HP begins: it rolls its death saving throw. */
function onTurnChange(combat, prior, current) {
  const token = combat.combatants.get(current?.combatantId)?.token;
  const actor = token?.actor;
  if ( !actor ) return;
  // §17.1: a creature left at 0 HP without its condition (HP written before the engine, system setting) receives it.
  if ( (actor.system?.attributes?.hp?.value ?? 1) <= 0 ) ensureDowned(actor).catch(err => console.error(err));
  // Previous turn: no turn starts, so no new Death Saving Throw (TRN-110).
  if ( turnWentBack(prior, current) ) return;
  // The turn that starts now, whatever turn it is when the queue gets here: the save of the turn before may still be waited for.
  const turn = turnKeyAt(combat, current);
  if ( !deathSaveDue(actor, turn) ) return;
  // Same queue as the turn triggers of this creature (runtime/engine/triggers.mjs).
  return enqueue(`turn:${token.uuid}`, async () => {
    if ( !deathSaveDue(actor, turn) ) return;
    const who = await requestDeathSave(actor, { ask: gmSaveWindow({ ask: !savesAutoNpc() }), turn });
    log(`${actor.name}: Death Saving Throw (${who === "player" ? "the player" : "the engine"})`);
  });
}

/** The turn each Death Saving Throw in progress was asked for, by its Roll: `dnd5e.rollDeathSaveV2` does not receive the configuration. */
const turnOfRoll = new WeakMap();

/** Before the roll window: a save asked from the sheet or a macro is the one of the turn it is asked in, however late its window is answered. */
function pinDeathSaveTurn(config) {
  if ( config.subject && (config[MODULE_ID]?.turn === undefined) ) config[MODULE_ID] = { ...config[MODULE_ID], turn: deathSaveKey(config.subject) };
}

/**
 * One Death Saving Throw per turn: a second one is stopped before its die, whatever asked for it (sheet, macro, a roll window left open
 * while the save was rolled elsewhere). A player is told; a GM is asked, and may roll again on purpose (`again`).
 * @returns {boolean}  false: no die is rolled.
 */
function allowDeathSave(config) {
  const actor = config?.subject;
  const { again, turn } = config?.[MODULE_ID] ?? {};
  if ( again || !deathSaveRolled(actor, turn) ) return true;
  const line = loc("Mort.DejaLance", { name: actor.name });
  if ( !game.user.isGM ) ui.notifications.warn(line);
  else askAnyway(`${loc("Attente.Quoi.Mort")} — ${actor.name}`, [line], { actor, token: tokenOfActor(actor) })
    .then(go => (go ? actor.rollDeathSave({ [MODULE_ID]: { again: true, turn } }) : null))
    .catch(err => console.error(`${MODULE_ID} | second Death Saving Throw not rolled`, err));
  return false;
}

export function registerDeath() {
  CONFIG.queries[DEATH_QUERY] = handleDeathSaveQuery;
  // On the client that applies the damage (it has the right to write the actor): the failures leave with the damage.
  route("dnd5e.preApplyDamage", planDamageAtZero, { label: "0 HP: failures not counted" });
  route("dnd5e.applyDamage", async (actor, amount, options) => {
    // §31: Relentless Endurance — the creature stays at 1 HP (adapter/characters/species.mjs, via planDamageAtZero).
    const endured = options?.[MODULE_ID]?.endured;
    if ( endured ) {
      log(`${actor.name}: ${endured}, stays at 1 HP`);
      const token = actor.token ?? actor.getActiveTokens?.(false, true)?.[0] ?? null;
      if ( token ) notice(token, loc("Espece.Acharnement", { item: endured }), "gain");
    }
    // Arcana lot 9 (6b): held at 1 HP by a paid ward (Vestige Recovery) — the reactor decides, without holding up this hook.
    const held = options?.[MODULE_ID]?.heldAtZero;
    if ( held ) settleHeldWard(actor, held).catch(err => console.error(`${MODULE_ID} | paid ward not settled`, err));
    const outcome = await settleDamageAtZero(actor, amount, options);
    if ( outcome ) log(`${actor.name}: damage at 0 HP → ${outcome.stable ? "stabilized by the weapon" : outcome.dead ? `dead (${outcome.reason})` : `${outcome.failures} failure(s)`}`);
  }, { label: "0 HP: death or failure not applied" });
  route("dnd5e.preRollDeathSaveV2", config => { pinDeathSaveTurn(config); return allowDeathSave(config); }, { cancellable: true, label: "Death Saving Throw: one per turn" });
  // The roll window was already open. Closed without a roll, nobody asked for one: nothing to refuse.
  route("dnd5e.postDeathSaveRollConfiguration", (rolls, config) => {
    if ( !rolls?.length ) return true;
    turnOfRoll.set(rolls[0], config?.[MODULE_ID]?.turn);
    return allowDeathSave(config);
  }, { cancellable: true, label: "Death Saving Throw: one per turn" });
  // On the client that made the roll (the player, or the engine).
  // #363: `false` keeps dnd5e from writing the result (documents/actor/actor.mjs, `rollDeathSave`), in the GM's window as in a player's.
  route("dnd5e.rollDeathSaveV2", (rolls, { outcome, updates, subject }) => {
    if ( !deathSaveVoid(subject) ) {
      markDeathSaveTurn(subject, updates, turnOfRoll.get(rolls?.[0]));
      return settleDeathSave(subject, outcome);
    }
    log(`${subject.name}: healed while the Death Saving Throw was being rolled, its result is not applied`);
    return false;
  }, { cancellable: true, label: "Death Saving Throw: Stable or Dead not applied" });
  route("combatTurnChange", onTurnChange, { executor: true, label: "Death Saving Throw not requested" });
  route("updateActor", async (actor, changed) => {
    const hp = foundry.utils.getProperty(changed, "system.attributes.hp.value");
    if ( hp > 0 ) return clearDeathMarks(actor);
    // §17.1: at 0 HP, the condition is mandatory (the system only sets it in combat, and according to a setting).
    if ( (hp !== undefined) || (foundry.utils.getProperty(changed, "system.attributes.death.failure") !== undefined) ) {
      const status = await ensureDowned(actor, { afterUpdate: true });
      if ( status ) log(`${actor.name}: 0 HP → ${status === "dead" ? "Dead" : "Unconscious"}`);
    }
  }, { executor: true, label: "Dead / Unconscious / Stable not applied or not removed" });
  // An unlinked token whose HP are written in the token itself (`delta.system…`): the core does not publish
  // `updateActor` in that case (client/documents/actor-delta.mjs:219 runs only for an ActorDelta update).
  route("updateToken", async (token, changed) => {
    const hp = foundry.utils.getProperty(changed, "delta.system.attributes.hp.value");
    if ( (hp === undefined) || !token.actor ) return;
    if ( hp > 0 ) return clearDeathMarks(token.actor);
    const status = await ensureDowned(token.actor, { afterUpdate: true });
    if ( status ) log(`${token.actor.name}: 0 HP → ${status === "dead" ? "Dead" : "Unconscious"}`);
  }, { executor: true, label: "Dead / Unconscious not applied (unlinked token)" });
}
