/**
 * §728 (#395) — Dodge: its benefits are lost while the creature has the Incapacitated condition or a Speed of 0 (rule:
 * core/turn/dodge.mjs). On the active GM, when an effect or the actor changes, a dodging creature in combat that has become
 * Incapacitated or has Speed 0 loses the Dodge for good: the budget's `dodging` is cleared (the `dodging` status follows,
 * runtime/effects/conditions.mjs), on its turn or outside it, once, seen and heard by the whole table. Dropping to 0 Hit Points is
 * not announced: the fall already has its own feedback, the loss is only logged.
 * Taking the Dodge action (the basic action item) while already Incapacitated or at Speed 0 gives nothing: a forceable refusal
 * with the reason, through the engine's own `useIssues` hook (runtime/turn/neighbour-issues.mjs).
 */
import { MODULE_ID } from "../../constants.mjs";
import { dodgeLost } from "../../core/turn/dodge.mjs";
import { combatantFor } from "../../adapter/turn/turn.mjs";
import { tokenOf } from "../../adapter/engine/facts.mjs";
import { enqueue } from "../queue.mjs";
import { route } from "../router.mjs";
import { log, loc, notice } from "../shared.mjs";

/** Why this actor, as it is now, cannot keep a Dodge (core/turn/dodge.mjs), or null. */
function lossOf(actor) {
  const movement = actor?.system?.attributes?.movement;
  return dodgeLost({ statuses: actor?.statuses ?? [], speeds: movement ? (movement.speeds ?? movement) : null });
}

/** Clears a lost Dodge of this actor's combatant, if it is dodging. Queued per actor and read again when it runs: one loss, one notice. */
function checkDodge(actor) {
  if ( (actor?.documentName !== "Actor") || !game.combat?.started ) return;
  const combatant = combatantFor(actor);
  if ( !combatant?.getFlag(MODULE_ID, "turn")?.dodging ) return;
  return enqueue(`dodge-loss:${actor.uuid}`, async () => {
    if ( !combatant.getFlag(MODULE_ID, "turn")?.dodging ) return;
    const reason = lossOf(actor);
    if ( !reason ) return;
    await combatant.setFlag(MODULE_ID, "turn.dodging", false);
    const down = (actor.system?.attributes?.hp?.value ?? 1) <= 0;
    log(`${actor.name}: Dodge lost (${reason})${down ? ", at 0 HP: no notice" : ""}`);
    const token = tokenOf(actor);
    if ( token && !down ) notice(token, { key: `Esquive.Perdue.${reason}`, data: { name: actor.name } }, "info",
      { all: true, action: "dodgeLost", outcome: "failure" });
  });
}

/** The engine's own forceable refusal: the Dodge action taken while already Incapacitated or at Speed 0 gives nothing. */
function onUseIssues({ actor, basicAction, inCombat, reasons }={}) {
  if ( (basicAction !== "dodge") || !inCombat || !actor ) return;
  const reason = lossOf(actor);
  if ( reason ) reasons.push(loc(`Esquive.Inutile.${reason}`));
}

export function registerDodgeLoss() {
  const options = { executor: true, label: "Dodge not ended (Incapacitated or Speed 0)" };
  route("createActiveEffect", effect => checkDodge(effect?.parent), options);
  route("updateActiveEffect", effect => checkDodge(effect?.parent), options);
  route("deleteActiveEffect", effect => checkDodge(effect?.parent), options);
  route("updateActor", actor => checkDodge(actor), options);
  route(`${MODULE_ID}.useIssues`, onUseIssues, { label: "Dodge taken while Incapacitated or at Speed 0: not refused" });
}
