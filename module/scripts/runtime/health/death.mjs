/**
 * À 0 point de vie (SPEC §17) : dégâts à 0 PV, mort sur le coup, jet contre la mort au début du tour,
 * Stabilisé et Mort. La règle est dans core/health/death.mjs, la lecture et l'écriture dans adapter/health/death.mjs.
 */

import {
  DEATH_QUERY, handleDeathSaveQuery, planDamageAtZero, settleDamageAtZero, settleDeathSave, deathSaveDue, deathSaveVoid,
  requestDeathSave, clearDeathMarks, ensureDowned
} from "../../adapter/health/death.mjs";
import { gmSaveWindow } from "../../core/engine/auto-roll.mjs";
import { turnWentBack } from "../../core/turn/turn.mjs";
import { savesAutoNpc } from "../engine/auto-roll.mjs";
import { enqueue } from "../queue.mjs";
import { route } from "../router.mjs";
import { MODULE_ID } from "../../constants.mjs";
import { log, loc, notice } from "../shared.mjs";
import { settleHeldWard } from "./ward.mjs";

/** Le tour d'une créature à 0 PV commence : elle lance son jet contre la mort. */
function onTurnChange(combat, prior, current) {
  const token = combat.combatants.get(current?.combatantId)?.token;
  const actor = token?.actor;
  if ( !actor ) return;
  // §17.1 : une créature restée à 0 PV sans son état (PV écrits avant le moteur, réglage du système) le reçoit.
  if ( (actor.system?.attributes?.hp?.value ?? 1) <= 0 ) ensureDowned(actor).catch(err => console.error(err));
  // Previous turn: no turn starts, so no new Death Saving Throw (TRN-110).
  if ( turnWentBack(prior, current) ) return;
  if ( !deathSaveDue(actor) ) return;
  // Même file que les déclencheurs du tour de cette créature (runtime/engine/triggers.mjs).
  return enqueue(`turn:${token.uuid}`, async () => {
    if ( !deathSaveDue(actor) ) return;
    const who = await requestDeathSave(actor, { ask: gmSaveWindow({ ask: !savesAutoNpc() }) });
    log(`${actor.name}: Death Saving Throw (${who === "player" ? "the player" : "the engine"})`);
  });
}

export function registerDeath() {
  CONFIG.queries[DEATH_QUERY] = handleDeathSaveQuery;
  // Sur le client qui applique les dégâts (il a le droit d'écrire l'acteur) : les échecs partent avec les dégâts.
  route("dnd5e.preApplyDamage", planDamageAtZero, { label: "0 HP: failures not counted" });
  route("dnd5e.applyDamage", async (actor, amount, options) => {
    // §31 : Acharnement — la créature reste à 1 PV (adapter/characters/species.mjs, via planDamageAtZero).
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
  // Sur le client qui a lancé le jet (le joueur, ou le moteur).
  // #363: `false` keeps dnd5e from writing the result (documents/actor/actor.mjs, `rollDeathSave`), in the GM's window as in a player's.
  route("dnd5e.rollDeathSaveV2", (rolls, { outcome, subject }) => {
    if ( !deathSaveVoid(subject) ) return settleDeathSave(subject, outcome);
    log(`${subject.name}: healed while the Death Saving Throw was being rolled, its result is not applied`);
    return false;
  }, { cancellable: true, label: "Death Saving Throw: Stable or Dead not applied" });
  route("combatTurnChange", onTurnChange, { executor: true, label: "Death Saving Throw not requested" });
  route("updateActor", async (actor, changed) => {
    const hp = foundry.utils.getProperty(changed, "system.attributes.hp.value");
    if ( hp > 0 ) return clearDeathMarks(actor);
    // §17.1 : à 0 PV, l'état est obligatoire (le système ne le pose qu'en combat, et selon un réglage).
    if ( (hp !== undefined) || (foundry.utils.getProperty(changed, "system.attributes.death.failure") !== undefined) ) {
      const status = await ensureDowned(actor, { afterUpdate: true });
      if ( status ) log(`${actor.name}: 0 HP → ${status === "dead" ? "Dead" : "Unconscious"}`);
    }
  }, { executor: true, label: "Dead / Unconscious / Stable not applied or not removed" });
  // Un token non lié dont on écrit les PV dans le token lui-même (`delta.system…`) : le cœur ne publie pas
  // `updateActor` dans ce cas (client/documents/actor-delta.mjs:219 ne tourne que pour une mise à jour de l'ActorDelta).
  route("updateToken", async (token, changed) => {
    const hp = foundry.utils.getProperty(changed, "delta.system.attributes.hp.value");
    if ( (hp === undefined) || !token.actor ) return;
    if ( hp > 0 ) return clearDeathMarks(token.actor);
    const status = await ensureDowned(token.actor, { afterUpdate: true });
    if ( status ) log(`${token.actor.name}: 0 HP → ${status === "dead" ? "Dead" : "Unconscious"}`);
  }, { executor: true, label: "Dead / Unconscious not applied (unlinked token)" });
}
