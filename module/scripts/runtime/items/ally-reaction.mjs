/**
 * The ally Reaction window of `afterItem` (core/items/ally-reaction.mjs), on the active GM: once the bearer's offer was used and the GM
 * accepted it, the creature that received the die is asked — by the GM, about a creature the GM found itself, never from the bearer's client.
 * Yes: the GM spends that creature's Reaction on its own budget, places the Invisible the activity carries (ending at the start of its own next
 * turn, kept by its attacks) and moves the token to the space the creature chose, after checking it against the rule. No, no answer, a player who
 * is not there, no Reaction left: nothing happens, nothing is spent, and the GM is told in the chat (the first case only needs the log).
 *
 * The window and the aim run on the ally's client (ally-reaction-window.mjs) and change nothing there, report nothing; its answer is the only
 * thing that comes back. The client holds the exchange under the query's timeout (a shared deadline, `budgetMs`), but a « do it anyway » dialog left
 * open can still outlast it: such a late answer reaches nobody (the query already failed, the GM said « no answer »), and since the GM alone
 * spends, places, moves and writes the forced line, it leaves no half state and no alert for a move that never happened.
 */

import { MODULE_ID } from "../../constants.mjs";
import { allyPlan, destinationVerdict } from "../../core/items/ally-reaction.mjs";
import { recipientOf, carriesEffectOf, allyState } from "../../adapter/items/ally-reaction.mjs";
import { distanceBetween } from "../../adapter/turn/turn.mjs";
import { lengthIn } from "../../adapter/movement/units.mjs";
import { queryPlayer, waitLabel } from "../../adapter/table/player-wait.mjs";
import { spendReactionOf } from "../turn/turn.mjs";
import { teleportIssues } from "../movement/teleport.mjs";
import { reportForced } from "../engine/forced.mjs";
import { handleAllyReaction } from "./ally-reaction-window.mjs";
import { placeEffectsOf } from "./after-item-effects.mjs";
import { logQuiet } from "../../quiet.mjs";
import { log, loc, locEsc, notice, say, sleep } from "../shared.mjs";

export const ALLY_REACTION_QUERY = `${MODULE_ID}.allyReaction`;

/** The whole window (question, aim, forcing a refused space) is one query: longer than any of its parts. */
const ALLY_TIMEOUT = 240000;
/** How long the GM waits for the effect of the die to be on the creature (dnd5e applies it after the card). */
const RECIPIENT_WAIT_MS = 3000;
/** What the client is given to finish (window, aim): less than the query's timeout, so it ends first. */
export const CLIENT_BUDGET_MS = ALLY_TIMEOUT - 30000;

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

/** A line in the chat everybody reads (what the creature did). */
export function tellAll(item, key, data={}) {
  return say({ alias: item.name }, locEsc(key, data), { allyReaction: key });
}

/** A line in the chat that only the GMs read. */
export function tellGm(item, key, data={}) {
  return say({ alias: item.name }, locEsc(key, data), { allyReaction: key }, { whisper: ChatMessage.getWhisperRecipients("GM").map(u => u.id) });
}

/** Asks the creature's controller; null when nothing came back (the caller tells the GM). */
export async function ask(item, token, who, payload) {
  try {
    if ( who.ask === "player" ) return await queryPlayer(game.users.get(who.userId), ALLY_REACTION_QUERY, payload, { timeout: ALLY_TIMEOUT, actor: token.actor, label: waitLabel("Reaction") });
    return await handleAllyReaction(payload);
  } catch(err) {
    logQuiet(err);
    log(`${item.name}: ${token.name} gave no answer (${err.message}), nothing done`);
    return null;
  }
}

/**
 * The space the ally chose, checked by the GM with its OWN reasons (never the client's): too far, occupied, not seen, antimagic… A point outside
 * the scene or not a number is never moved to; a reason without the creature's « use anyway » refuses; with it the GM moves and writes the forced
 * line after the move. The point is snapped to the grid here.
 * @returns {Promise<{x: number, y: number, elevation: number, reasons: string[]}|null|undefined>}  null: refused (the GM is told); undefined: no space chosen.
 */
async function checkedSpace(item, rule, token, answer) {
  const to = answer?.destination;
  if ( !to ) return undefined;
  const scene = token.parent;
  const finite = Number.isFinite(to.x) && Number.isFinite(to.y);
  const inScene = finite && scene.dimensions.sceneRect.contains(to.x, to.y);
  const snapped = inScene ? scene.grid.getTopLeftPoint({ x: to.x, y: to.y }) : null;
  const at = snapped ? { x: snapped.x, y: snapped.y, elevation: token._source.elevation ?? 0 } : null;
  const reasons = [];
  if ( at ) {
    const limit = lengthIn(rule.ally.teleport.distance, rule.ally.teleport.units, scene.grid.units);
    if ( distanceBetween(token, token, { posB: at }).value > limit + 1e-6 ) reasons.push(loc("Teleport.TropLoin", { distance: Math.round(limit * 10) / 10, units: scene.grid.units }));
    reasons.push(...teleportIssues(null, token, at).map(i => i.line));
  }
  const unique = [...new Set(reasons)];
  const verdict = destinationVerdict({ finite, inScene, reasons: unique, forced: to.forced === true });
  if ( (verdict === "invalid") || (verdict === "refused") ) {
    log(`${item.name}: ${token.name}'s chosen space refused (${verdict}${unique.length ? `: ${unique.join(" | ")}` : ""}), nothing done`);
    await tellGm(item, "AllyReaction.Refusee", { name: token.name, item: item.name });
    return null;
  }
  return { ...at, reasons: verdict === "forced" ? unique : [] };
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
  const answer = await ask(item, token, { ...plan, userId: state.userId }, { token: token.uuid, name: item.name, bard: use.actor.name, distance, units, budgetMs: CLIENT_BUDGET_MS });
  if ( !answer ) { await tellGm(item, "AllyReaction.SansReponse", { name: token.name, item: item.name }); return; }
  if ( answer.answer !== "yes" ) { log(`${item.name}: ${token.name} keeps its Reaction`); return; }
  // The creature may have used its Reaction (or lost it) while it was thinking: read again before anything is spent.
  const now = allyState(token);
  if ( !now.hasReaction || now.blocked ) { log(`${item.name}: ${token.name} no longer has its Reaction, nothing done`); await tellGm(item, "AllyReaction.PlusDeReaction", { name: token.name, item: item.name }); return; }
  const space = await checkedSpace(item, rule, token, answer);
  if ( space === null ) return;
  await spendReactionOf(token.actor, item.name);
  try {
    await placeEffectsOf(item, { activity: rule.ally.activity, tokens: [token.uuid] }, { flags: { [MODULE_ID]: { allyEffect: { ends: rule.ally.ends } } } });
    log(`${item.name}: ${token.name} uses its Reaction (Invisible${space ? ", teleports" : ""})`);
    if ( !space ) {
      await tellAll(item, answer.otherScene ? "AllyReaction.SansDestinationScene" : "AllyReaction.SansDestination", { name: token.name, item: item.name });
      return;
    }
    await token.move([{ x: space.x, y: space.y, elevation: space.elevation, action: "blink", snapped: true }],
      { ...(space.reasons.length ? { constrainOptions: { ignoreTokens: true } } : {}), [MODULE_ID]: { cleared: true } });
    notice(token, { key: "Retour.Teleporte" }, "gain", { all: true, action: "teleport", outcome: "success" });
    log(`${item.name}: ${token.name} teleports${space.reasons.length ? " (forced)" : ""}`);
    // The GM is the only author of the forced line, with the reasons it computed.
    if ( space.reasons.length ) await reportForced({ actor: token.actor, item, reasons: space.reasons, token });
  } catch(err) {
    logQuiet(err);
    log(`${item.name}: ${token.name} used its Reaction but the effect or the move failed (${err.message})`);
    await tellGm(item, "AllyReaction.Echec", { name: token.name, item: item.name });
  }
}
