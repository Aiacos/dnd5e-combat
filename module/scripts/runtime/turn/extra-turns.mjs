/**
 * Turns in a row (`extraTurns`, core/turn/extra-turns.mjs): Time Stop. When the spell is used in combat, the number of turns is rolled
 * (a visible roll) and noted on the caster. While some are left, "next turn" does not move the tracker (issue #274: "no time
 * passes for other creatures"):
 *
 *  - Client that asks for the next turn (`preUpdateCombat`): the update is cancelled, so Foundry starts and ends nobody's turn,
 *    no round passes and the world clock does not move.
 *  - Active GM: a new turn starts for the caster alone — one fewer turn left, its movement history cleared, the rank of the turn
 *    in a row noted on the combat, with a notice and a sound for the table.
 *  - Every client, when that note arrives (`updateCombat`): the engine's turn-change listeners are called for the caster only
 *    (the end of its turn, then the start of its turn: budget, targets released, start-of-turn offers…), each where Foundry
 *    would have called it — executor listeners on the active GM, the others on every client (§664).
 *
 * The GM setting the turn by hand (a click on a combatant, "previous turn") always goes through: that is how the sequence is
 * ended early ("if one of your actions affects another creature", left to the GM) — a move forward past the caster drops the
 * turns left, "previous turn" keeps them. A defeated caster takes no more turns. The note is removed when the combat ends or
 * the caster leaves it.
 */

import { MODULE_ID } from "../../constants.mjs";
import { holdsTheTurn, movedForward, nextExtraTurn } from "../../core/turn/extra-turns.mjs";
import { actsFor } from "../../core/engine/requests.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { EXTRA_TURN_FLAG } from "../../adapter/turn/turn.mjs";
import { route, emitRoute } from "../router.mjs";
import { log, loc, notice, viaActiveGM } from "../shared.mjs";

const FLAG = "extraTurns";
const QUERY = `${MODULE_ID}.extraTurn`;

async function onPostUse(activity, usageConfig, results) {
  const rule = activity?.item ? contentOf(activity.item).entry?.extraTurns : null;
  const actor = activity?.actor;
  const combat = game.combat;
  if ( !rule || !results?.message || !actor || !combat?.started ) return;
  if ( !combat.combatants.some(c => c.actorId === actor.id) ) return;
  // The formula is the rule's ("1d4 + 1"), with no data of the activity: nothing to scale with the casting level.
  const roll = await new Roll(rule.formula).evaluate();
  await roll.toMessage({ speaker: ChatMessage.implementation.getSpeaker({ actor }),
    flavor: loc("ToursAffilee.Jet", { item: activity.item.name, n: roll.total }) });
  await actor.setFlag(MODULE_ID, FLAG, { combat: combat.id, left: roll.total, taken: 0, item: activity.item.name });
  log(`${activity.item.name}: ${actor.name} takes ${roll.total} turns in a row`);
}

const isDefeated = combatant => !!combatant?.isDefeated || ((combatant?.actor?.system?.attributes?.hp?.value ?? 1) <= 0);

/** `preUpdateCombat`, on the client that asks: "next turn" while the creature whose turn it is has turns left. */
function onPreUpdateCombat(combat, changes, options) {
  if ( !("turn" in changes) && !("round" in changes) ) return true;
  const combatant = combat.combatant;
  const state = combatant?.actor?.getFlag(MODULE_ID, FLAG) ?? null;
  if ( !holdsTheTurn(state, { combat: combat.id, direction: options?.direction, defeated: isDefeated(combatant) }) ) return true;
  const asked = { combatId: combat.id, combatantId: combatant.id };
  viaActiveGM(QUERY, startExtraTurn, asked, { label: "turns in a row: turn not started" })
    ?.catch?.(err => console.error(`${MODULE_ID} | turns in a row`, err));
  return false;
}

/**
 * Active GM: starts another turn for this combatant without moving the tracker. Its turn ends and its next one starts for the
 * engine's listeners (the same combatant on both sides of the change, the rank of the turn in a row told apart by `extra`).
 */
async function startExtraTurn({ combatId, combatantId }={}, { user=null }={}) {
  const combat = game.combats.get(combatId);
  const combatant = combat?.combatants.get(combatantId);
  const actor = combatant?.actor;
  // §472: only who plays this creature (or a GM) ends its turn; from anyone else the query is dropped (security, not forceable).
  if ( !actsFor(user, actor) ) {
    console.warn(`${MODULE_ID} | extraTurn query from ${user.name} refused: the creature is not theirs`);
    return false;
  }
  const state = actor?.getFlag(MODULE_ID, FLAG) ?? null;
  if ( !combat || (combat.combatant?.id !== combatantId) ) return false;
  if ( !holdsTheTurn(state, { combat: combat.id, direction: 1, defeated: isDefeated(combatant) }) ) return false;
  const next = nextExtraTurn(state);
  if ( next.left > 0 ) await actor.setFlag(MODULE_ID, FLAG, next);
  else await actor.unsetFlag(MODULE_ID, FLAG);
  await combatant.token?.clearMovementHistory?.();
  // The rank of the turn being played at this position of the tracker: what makes its "once per turn" a new turn. Its arrival
  // on each client starts the turn there (onExtraTurnNoted); `id` makes every note a change, even a rank already seen here.
  await combat.setFlag(MODULE_ID, EXTRA_TURN_FLAG,
    { round: combat.round, turn: combat.turn, n: next.taken, id: foundry.utils.randomID() });
  if ( combatant.token ) {
    notice(combatant.token, { key: "ToursAffilee.Tour", data: { item: state.item ?? "", left: next.left } }, "gain",
      { all: true, action: "extraTurn", outcome: "success" });
  }
  log(`${state.item}: ${actor.name} takes another turn (${next.left} left)`);
  return true;
}

/**
 * Every client: the GM noted a new turn in a row at the tracker's position. The engine's turn-change listeners are called here
 * for the same combatant on both sides of the change, the rank of the turn in a row told apart by `extra` (turnKeyAt).
 */
function onExtraTurnNoted(combat, changes) {
  if ( !foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.${EXTRA_TURN_FLAG}`) ) return;
  const noted = combat.getFlag(MODULE_ID, EXTRA_TURN_FLAG);
  if ( !(noted?.n > 0) || (noted.round !== combat.round) || (noted.turn !== combat.turn) ) return;
  const at = { ...combat.current };
  emitRoute("combatTurnChange", combat, { ...at, extra: noted.n - 1 }, { ...at, extra: noted.n });
}

/** The note of this combat on an actor is removed (the combat ended, the creature left it, or it is defeated). */
async function forget(actor, combatId) {
  const state = actor?.getFlag(MODULE_ID, FLAG) ?? null;
  if ( state && (!combatId || (state.combat === combatId)) ) await actor.unsetFlag(MODULE_ID, FLAG);
}

/**
 * A real turn change. The note goes when its bearer's turn ends and it is from another combat, used up, or of a defeated
 * creature — and whenever the tracker has moved forward past its bearer: the GM ended the sequence early by setting the turn by
 * hand, and the turns left must not come back in a later round. "Previous turn" keeps the note (nothing is consumed).
 */
async function onTurnChange(combat, prior, current) {
  if ( Number.isFinite(prior?.extra) ) return;   // our own change: the same creature plays on
  const ended = combat.combatants.get(prior?.combatantId);
  const state = ended?.actor?.getFlag(MODULE_ID, FLAG) ?? null;
  if ( !state ) return;
  const stale = (state.combat !== combat.id) || !(state.left > 0) || isDefeated(ended);
  if ( stale || movedForward(prior, current) ) await ended.actor.unsetFlag(MODULE_ID, FLAG);
}

export function registerExtraTurns() {
  CONFIG.queries[QUERY] = startExtraTurn;
  route("dnd5e.postUseActivity", onPostUse, { label: "turns in a row: number not rolled" });
  route("preUpdateCombat", onPreUpdateCombat, { cancellable: true, label: "turns in a row: tracker not held" });
  route("updateCombat", onExtraTurnNoted, { label: "turns in a row: turn not started" });
  route("combatTurnChange", onTurnChange, { executor: true, label: "turns in a row: note not removed" });
  route("deleteCombat", combat => Promise.all(combat.combatants.map(c => forget(c.actor, combat.id))),
    { executor: true, label: "turns in a row: note not removed (combat ended)" });
  route("deleteCombatant", combatant => forget(combatant.actor, combatant.parent?.id ?? null),
    { executor: true, label: "turns in a row: note not removed (combatant removed)" });
}
