/**
 * The end of a creature's turn, seen by those who react to it (`enemyTurnEnd`), and the start of the next one, which gives its Reaction back.
 * Issue #531: when the reactor acts next, both fall on the same change of turn — a Reaction taken at that end is the one it had before its
 * own turn. Here: the window, what a budget keeps when its turn begins, what going back a turn gives back, where that Reaction is spent. The
 * rules: core/turn/reaction-renewal.mjs.
 */
import { MODULE_ID } from "../../constants.mjs";
import { turnWentBack } from "../../core/turn/turn.mjs";
import { turnEndMark, renewBudget, undoRenewal, spendAtTurnEnd } from "../../core/turn/reaction-renewal.mjs";
import { combatantFor, freshBudgetFor, readBudget, writeBudget, turnKeyAt } from "../../adapter/turn/turn.mjs";
import { askReaction } from "../../adapter/engine/reactions.mjs";
import { isObjectToken } from "../../adapter/movement/bodies.mjs";
import { areEnemies } from "../../adapter/table/factions.mjs";
import { resaveChosen } from "../rolls/resave-choice.mjs";
import { reactionsOf } from "../engine/reactions.mjs";
import { budgetWritten } from "./turn-reset.mjs";
import { log, logQuiet } from "../shared.mjs";

/** The end of a given combat turn (the `prior` of `combatTurnChange`), or null before the first one. */
const markOf = (combat, entry) => turnEndMark(turnKeyAt(combat, entry), entry?.combatantId);

/** The flag of a use taken in an `enemyTurnEnd` window: the turn end it belongs to (`TurnEndMoment`). */
const TURN_END_FLAG = "atTurnEnd";

/** What an `enemyTurnEnd` window notes for this reactor, or null when it is not in the combat (nothing to count). */
function turnEndMoment(combat, prior, actor) {
  const combatant = combatantFor(actor);
  if ( !combatant ) return null;
  return { turn: turnKeyAt(combat, prior), mark: markOf(combat, prior), stamp: readBudget(combatant).renewedAfter ?? null };
}

/** The budget of a combatant whose turn begins; `change` null: the start of combat, nothing before. */
function renewedBudgetOf(combatant, change) {
  const { combat, prior=null, current=null } = change ?? {};
  return renewBudget(readBudget(combatant), freshBudgetFor(combatant), prior ? markOf(combat, prior) : null, { back: turnWentBack(prior, current) });
}

/** `change`: the change of turn that begins this one (`{ combat, prior, current }`), none at the start of combat. */
export async function resetBudget(combatant, change=null) {
  if ( combatant ) await writeBudget(combatant, renewedBudgetOf(combatant, change));
  // K12 (§333): locked legendary actions return at the start of its turn.
  if ( combatant?.actor?.getFlag(MODULE_ID, "legendaryLocked") ) await combatant.actor.unsetFlag(MODULE_ID, "legendaryLocked").catch(logQuiet);
}

/** Going back a turn: the creature whose turn had begun at the end of the one gone back to finds its Reaction as it was. */
export async function undoTurnBegun(combat, prior, current) {
  if ( !turnWentBack(prior, current) || (prior.combatantId === current.combatantId) ) return;
  const combatant = combat.combatants.get(prior.combatantId);
  const budget = combatant ? undoRenewal(readBudget(combatant), markOf(combat, current)) : null;
  if ( !budget ) return;
  await writeBudget(combatant, budget);
  log(`${combatant.name}: back before its turn, Reactions left ${budget.reaction}`);
}

/**
 * Before that Reaction is spent: the budget of the turn that has just begun must be written. Answered at once, the use can reach the GM before
 * that write is back; read then, the old budget would be written over the new one. Null for any other use: nothing to wait for.
 */
export function turnEndSettled(message) {
  return message.getFlag(MODULE_ID, TURN_END_FLAG) ? budgetWritten() : null;
}

/** The budget after a Reaction, spent at the turn end its message names; any other Reaction: `after` as is. */
export function paidAtTurnEnd(message, before, after) {
  const moment = message.getFlag(MODULE_ID, TURN_END_FLAG);
  return moment?.turn ? spendAtTurnEnd(before, after, moment) : after;
}

/**
 * §19.6: "an enemy ends its turn" window — every creature hostile to the one whose turn ends can react against it
 * (an enemy that ends its turn within 5 feet of the creature). Active GM, without waiting.
 * #531: the Reaction is that of the turn that ended, even when the reactor's own turn begins now (`turnEndMoment`). Going back ends no turn.
 */
export function onEnemyTurnEnd(combat, prior, current) {
  if ( turnWentBack(prior, current) ) return;
  const ended = combat.combatants.get(prior?.combatantId)?.token;
  if ( !ended?.actor || !ended.parent ) return;
  // §492: the "this turn" facts (`source.attackedSelfThisTurn`) speak of the turn that just ended, not the one that begins.
  const endedKey = turnKeyAt(combat, prior);
  for ( const other of ended.parent.tokens ) {
    const actor = other.actor;
    if ( !actor || (other === ended) || isObjectToken(other) || !areEnemies(other, ended) ) continue;
    if ( (actor.system.attributes?.hp?.value ?? 0) <= 0 ) continue;
    const moment = turnEndMoment(combat, prior, actor);
    // §485: `self` — the reactor, for what it carries (`self.hasSavableEffect`: Indomitable).
    const options = reactionsOf(actor, "enemyTurnEnd",
      { source: ended.actor, target: actor, sourceToken: ended, targetToken: other, self: actor, selfToken: other, turnKey: endedKey },
      { publish: true, moment }).map(o => (moment ? { ...o, flags: { ...o.flags, [TURN_END_FLAG]: moment } } : o));
    if ( !options.length ) continue;
    log(`${ended.name} ends their turn: ${actor.name} can react (${options.map(o => o.name).join(", ")})`);
    askReaction(actor, {
      actor: actor.uuid,
      prompt: { key: "ReactionFinDeTour", data: { attacker: ended.name } },
      options,
      target: options.some(o => o.targetSource) ? ended.uuid : null
    }).then(result => {
      // §485: the Reaction taken replays the save of a carried effect — the rule re-read in the options sent, not in the response.
      const taken = result ? options.find(o => o.resave && (o.activity === result.used)) : null;
      return taken ? resaveChosen(actor, other, taken.resave, taken.name) : null;
    }).catch(err => console.error(`${MODULE_ID} | "enemy's end of turn" window interrupted`, err));
  }
}
