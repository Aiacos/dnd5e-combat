/**
 * Heroes of Faerun F8 C, Boon of Terror (Flee, Fools!): « when a Frightened creature starts its turn within 60 feet of you and you can see
 * it, you may use your Reaction: it makes a Wisdom save, and on a failure spends the turn moving away from you ».
 *  - the window: the moment `creatureStartsTurn` (core/engine/triggers.mjs), opened here for every other creature of the scene at the start
 *    of a turn — the declaration's conditions (Frightened, 60 feet, sight, no Total Cover) do the choosing; the bearer's Reaction is offered, «
 *    No » is allowed; the item's use is spent by the activity as for any reaction;
 *  - the flight (`fleeNow` on the item): played at once, on the failed save — the turn has already begun, so the creature takes the Dash
 *    and spends its Action and Bonus Action moving away from the bearer by the engine's own path (Opportunity Attacks, walls). « The fastest
 *    means » when it is not walking (flight, teleport) stays with the GM. MJ actif.
 */

import { MODULE_ID } from "../../constants.mjs";
import { STEPS } from "../../core/engine/action.mjs";
import { fledTurnBudget } from "../../core/spells/terror.mjs";
import { reactionOptions, askReaction } from "../../adapter/engine/reactions.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { combatantFor, readBudget, writeBudget } from "../../adapter/turn/turn.mjs";
import { isObjectToken } from "../../adapter/movement/bodies.mjs";
import { fleeFrom } from "../engine/actions.mjs";
import { announce, matching } from "../engine/triggers.mjs";
import { route } from "../router.mjs";
import { enqueue } from "../queue.mjs";
import { log, loc, notice, sleep } from "../shared.mjs";

const handled = new Set();
const HANDLED_MAX = 50;

/** The window: every other creature of the scene that carries a declaration at this moment may react to the one whose turn starts. */
function onTurnStart(started) {
  const token = started?.token;
  if ( !token?.actor || !token.parent || isObjectToken(token) ) return;
  for ( const other of token.parent.tokens ) {
    const actor = other.actor;
    if ( !actor || (other === token) || isObjectToken(other) || ((actor.system.attributes?.hp?.value ?? 0) <= 0) ) continue;
    const context = { actor, source: token.actor, target: actor, sourceToken: token, targetToken: other, self: actor, selfToken: other };
    announce("creatureStartsTurn", context);
    const options = reactionOptions(actor, "creatureStartsTurn", matching("creatureStartsTurn", context));
    if ( !options.length ) continue;
    log(`${token.name} starts its turn: ${actor.name} can react (${options.map(o => o.name).join(", ")})`);
    askReaction(actor, { actor: actor.uuid, prompt: { key: "ReactionDebutDeTour", data: { creature: token.name } }, options,
      target: options.some(o => o.targetSource) ? token.uuid : null })
      .catch(err => console.error(`${MODULE_ID} | "creature starts its turn" window interrupted`, err));
  }
}

/** The failed save: the creature flees the user now. */
async function onResolution(resolution) {
  if ( (resolution?.step !== STEPS.DONE) || handled.has(resolution.origin) ) return;
  const item = fromUuidSync(resolution.activity ?? "", { strict: false })?.item;
  if ( !item || (contentOf(item).entry?.fleeNow !== true) ) return;
  handled.add(resolution.origin);
  if ( handled.size > HANDLED_MAX ) handled.delete(handled.values().next().value);
  const usage = game.messages.get(resolution.origin);
  const sp = usage?.speaker ?? {};
  const user = (sp.scene && sp.token) ? game.scenes.get(sp.scene)?.tokens.get(sp.token) : null;
  if ( !user ) return;
  for ( const t of (resolution.targets ?? []).filter(x => x.save && !x.save.success) ) {
    const token = await fromUuid(t.token);
    if ( !token?.actor || (token === user) ) continue;
    const combatant = combatantFor(token.actor);
    // The turn's budget reset (runtime/turn/turn.mjs) leaves at the same turn change: let it land first (as control.mjs does), and
    // skip the flight when the turn it should spend has already ended.
    await sleep(600);
    if ( combatant && (game.combat?.combatant?.id !== combatant.id) ) continue;
    if ( combatant ) await writeBudget(combatant, fledTurnBudget(readBudget(combatant)));
    const fled = await fleeFrom(token, user);
    notice(token, loc("Terreur.Fuite"), "refused", { all: true, action: "control", outcome: "failure" });
    log(`${item.name}: ${token.name} fails and flees ${user.name} (${fled.from} → ${fled.to} squares${fled.reason ? `, ${fled.reason}` : ""})`);
  }
}

export function registerTerror() {
  route(`${MODULE_ID}.resolution`, resolution => {
    // Only a resolution of an item that flees its targets is queued (the activity's item is read again inside).
    const item = (resolution?.step === STEPS.DONE) ? fromUuidSync(resolution.activity ?? "", { strict: false })?.item : null;
    if ( item && (contentOf(item).entry?.fleeNow === true) ) return enqueue(`terror:${resolution.origin}`, () => onResolution(resolution));
  },
    { executor: true, label: "Boon of Terror: flight not played" });
  route("combatTurnChange", (combat, prior, current) => {
    const started = combat.combatants.get(current?.combatantId);
    if ( started?.token ) onTurnStart(started);
  }, { executor: true, label: "\"creature starts its turn\" window not opened" });
}
