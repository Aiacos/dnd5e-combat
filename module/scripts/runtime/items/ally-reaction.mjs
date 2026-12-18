/**
 * The ally Reaction window of `afterItem` (core/items/ally-reaction.mjs), on the active GM: once the bearer's offer was used and the GM
 * accepted it, the creature that received the die is asked — by the GM, about a creature the GM found itself, never from the bearer's client.
 * Yes: the GM spends that creature's Reaction on its own budget, places the Invisible the activity carries (ending at the start of its own next
 * turn, kept by its attacks) and moves the token to the space the creature chose, after checking it against the rule. No, no answer, a player who
 * is not there, no Reaction left: nothing happens, nothing is spent, and the GM is told in the chat (the first case only needs the log).
 *
 * The window and the aim run on the ally's client (ally-reaction-window.mjs) and change nothing there; its answer is the only thing that
 * comes back. The query waits longer than the window and the aim together, and the window closes at its own delay: an answer given after the GM
 * stopped waiting cannot exist, and the GM never acts on a late one.
 */

import { MODULE_ID } from "../../constants.mjs";
import { allyPlan, destinationVerdict } from "../../core/items/ally-reaction.mjs";
import { recipientOf, carriesEffectOf, allyState } from "../../adapter/items/ally-reaction.mjs";
import { distanceBetween } from "../../adapter/turn/turn.mjs";
import { lengthIn } from "../../adapter/movement/units.mjs";
import { queryPlayer, waitLabel } from "../../adapter/table/player-wait.mjs";
import { occupiedAt } from "../engine/actions.mjs";
import { spendReactionOf } from "../turn/turn.mjs";
import { handleAllyReaction } from "./ally-reaction-window.mjs";
import { placeEffectsOf } from "./after-item-effects.mjs";
import { logQuiet } from "../../quiet.mjs";
import { log, locEsc, notice, say, sleep } from "../shared.mjs";

export const ALLY_REACTION_QUERY = `${MODULE_ID}.allyReaction`;

/** The whole window (question, aim, forcing a refused space) is one query: longer than any of its parts. */
const ALLY_TIMEOUT = 240000;
/** How long the GM waits for the effect of the die to be on the creature (dnd5e applies it after the card). */
const RECIPIENT_WAIT_MS = 3000;

/** The creature that received the die: the use's first target, once it carries the item's effect (waited for a moment). */
async function dieRecipient(use) {
  const token = recipientOf(use);
  if ( !token ) return null;
  for ( let waited = 0; ; waited += 100 ) {
    if ( carriesEffectOf(token, use.item) ) return token;
    if ( waited >= RECIPIENT_WAIT_MS ) return null;
    await sleep(100);
  }
}

/** A line in the chat that only the GMs read. */
function tellGm(item, key, data={}) {
  return say({ alias: item.name }, locEsc(key, data), { allyReaction: key }, { whisper: ChatMessage.getWhisperRecipients("GM").map(u => u.id) });
}

/** Asks the creature's controller; null when nothing came back (the GM is told). */
async function ask(item, token, who, payload) {
  try {
    if ( who.ask === "player" ) return await queryPlayer(game.users.get(who.userId), ALLY_REACTION_QUERY, payload, { timeout: ALLY_TIMEOUT, actor: token.actor, label: waitLabel("Reaction") });
    return await handleAllyReaction(payload);
  } catch(err) {
    logQuiet(err);
    log(`${item.name}: ${token.name} gave no answer (${err.message}), nothing done`);
    await tellGm(item, "AllyReaction.SansReponse", { name: token.name, item: item.name });
    return null;
  }
}

/**
 * The space the ally chose, held to the rule before anything moves: null when it is refused (the GM is told).
 * @returns {Promise<{x: number, y: number, elevation: number, forced: boolean}|null|undefined>}  undefined: no space chosen (none to refuse).
 */
async function checkedSpace(item, rule, token, answer) {
  const to = answer?.destination;
  if ( !to ) return undefined;
  if ( !Number.isFinite(to.x) || !Number.isFinite(to.y) ) return null;
  const elevation = token._source.elevation ?? 0;
  const at = { x: to.x, y: to.y, elevation };
  const limit = lengthIn(rule.ally.teleport.distance, rule.ally.teleport.units, token.parent.grid.units);
  const verdict = destinationVerdict({ distance: distanceBetween(token, token, { posB: at }).value, limit, occupied: occupiedAt(token, at), forced: to.forced === true });
  if ( (verdict === "far") || (verdict === "occupied") ) {
    log(`${item.name}: ${token.name}'s chosen space refused (${verdict}), nothing done`);
    await tellGm(item, "AllyReaction.Refusee", { name: token.name, item: item.name });
    return null;
  }
  return { ...at, forced: verdict === "forced" };
}

/**
 * The window itself, after the bearer's answer was accepted.
 * @param {Item} item  The bearer's feature that carries the rule.
 * @param {object} rule  An `afterItem` rule with `ally`.
 * @param {{item: Item, actor: Actor, token: TokenDocument|null, targets: TokenDocument[]}} use  What the bearer used (the die).
 */
export async function offerToAlly(item, rule, use) {
  const token = await dieRecipient(use);
  const state = token ? allyState(token) : null;
  const plan = allyPlan({ recipient: !!token, inCombat: !!state?.inCombat, hasReaction: !!state?.hasReaction, blocked: !!state?.blocked, controller: state?.controller ?? "gm" });
  if ( plan.skip ) {
    log(`${item.name}: nothing asked of the creature that received the die (${plan.skip})`);
    if ( plan.skip === "absent" ) await tellGm(item, "AllyReaction.Absent", { name: token.name, item: item.name });
    return;
  }
  const { distance, units } = rule.ally.teleport;
  const answer = await ask(item, token, { ...plan, userId: state.userId }, { token: token.uuid, name: item.name, bard: use.actor.name, distance, units });
  if ( !answer ) return;
  if ( answer.answer !== "yes" ) { log(`${item.name}: ${token.name} keeps its Reaction`); return; }
  // The creature may have used its Reaction (or lost it) while it was thinking: read again before anything is spent.
  const now = allyState(token);
  if ( !now.hasReaction || now.blocked ) { log(`${item.name}: ${token.name} no longer has its Reaction, nothing done`); await tellGm(item, "AllyReaction.PlusDeReaction", { name: token.name, item: item.name }); return; }
  const space = await checkedSpace(item, rule, token, answer);
  if ( space === null ) return;
  await spendReactionOf(token.actor, item.name);
  await placeEffectsOf(item, { activity: rule.ally.activity, tokens: [token.uuid] }, { flags: { [MODULE_ID]: { allyEffect: { ends: rule.ally.ends } } } });
  log(`${item.name}: ${token.name} uses its Reaction (Invisible${space ? ", teleports" : ""})`);
  if ( !space ) return;
  await token.move([{ x: space.x, y: space.y, elevation: space.elevation, action: "blink", snapped: true }],
    { ...(space.forced ? { constrainOptions: { ignoreTokens: true } } : {}), [MODULE_ID]: { cleared: true } });
  notice(token, { key: "Retour.Teleporte" }, "gain", { all: true, action: "teleport", outcome: "success" });
  log(`${item.name}: ${token.name} teleports${space.forced ? " (forced)" : ""}`);
}
