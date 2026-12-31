/**
 * Legendary actions between turns — world setting `legendaryActions`: "auto" (the GM takes them by hand while the turn that just ended is
 * still the current one) or "ask". A legendary action is taken "immediately after another creature's turn"; nothing separates the end of a
 * turn from the start of the next one, so the GM has no moment for it. On "ask" (what decides: core/turn/legendary-ask.mjs):
 *
 *  - Client that asks for the next turn (`preUpdateCombat`): when a creature the GM plays may take a legendary action now, the update is
 *    cancelled, as for the turns in a row (runtime/turn/extra-turns.mjs), and the active GM is asked to hold the turn (`QUERY`). No active
 *    GM, no answer, a refusal: the turn passes as before.
 *  - Active GM: for each such creature in the tracker's order, a combat window (`timedWait`) with one button per action it may
 *    take, and "None" (also what no answer in time means). The chosen activity is used as from the sheet; `onLegendaryUsed`
 *    (runtime/turn/turn.mjs) spends it. The turn stays held until that use is settled.
 *  - Nobody took an action: this client writes the update that was cancelled, marked so that it goes through.
 *  - An action was taken: nothing is written. The GM is told that it is done, the turn end is noted on the combat (`WAIT`, which a
 *    reload keeps), and the GM's next "next turn" passes as on any other turn. A player's waits for it.
 *  - Asked again for the same turn while an action is under way (the GM presses "next turn"): the action is no longer waited for, and
 *    that press is the GM's: the turn passes without another one.
 *  - The client that asked writes the update itself if the GM leaves while the turn is held (`userConnected`), unless it waits for the GM's
 *    press. Without an active GM every "next turn" passes: the turn is never stuck.
 *
 * The hold comes before the write of the turn: the end-of-turn rules of the creature whose turn ends (`combatTurnChange`) are played after
 * the legendary action, as when the GM takes it by hand before "next turn".
 */

import { MODULE_ID } from "../../constants.mjs";
import { actsFor } from "../../core/engine/requests.mjs";
import { HOLD_MAX_MS, holdKey, stillAt, holdable, askedAbout, offered, changesNow, startOutcome, settleState,
  asksAgain, actionTaken, concernsGM, waitsForPress, pressPasses } from "../../core/turn/legendary-ask.mjs";
import { rollerFor } from "../../adapter/spells/concentration.mjs";
import { isPilotedCombatant } from "../../adapter/summons/pilot.mjs";
import { markAwaiting } from "../../adapter/table/awaiting.mjs";
import { timedWait, inLine, combatWindowSeconds, localPrompts, answerPrompt } from "../../adapter/table/dialogs.mjs";
import { playerWaits } from "../../adapter/table/player-wait.mjs";
import { currentTurnKey } from "../../adapter/turn/turn.mjs";
import { openUsages } from "../engine/lifecycle.mjs";
import { currentTeleport } from "../movement/teleport.mjs";
import { isEvent } from "./combat-events.mjs";
import { legendaryIssues } from "./turn.mjs";
import { route } from "../router.mjs";
import { log, loc, locEsc, sleep, viaActiveGM } from "../shared.mjs";

/** The world setting (registered with the other GM-creature settings, runtime/turn/basics.mjs). */
const LEGENDARY_ACTIONS = "legendaryActions";

const QUERY = `${MODULE_ID}.legendaryHold`;
/** The option that marks the update written once the question is answered: it goes through. */
const ASKED = "legendaryAsked";
/** The combat's flag: the key of the turn end whose legendary actions are done, and that waits for the GM's "next turn". */
const WAIT = "legendaryWait";

/**
 * Active GM: the holds in progress, by turn (`<combat>.<round>.<combatant>`) — `{ asked, playing, release, played, waits, free }`. `played`: the
 * actions chosen (`waitsForPress`); `waits`: the questions are over, the turn waits for the GM's press; `free`: ends the table's wait mark.
 */
const holds = new Map();
/** Client that asked: the updates it cancelled and has not seen written yet, by the same key. */
const waiting = new Map();
/** Active GM: the question on screen, `{ asked, actor, title }`. */
let question = null;
/** Active GM: the action under way — `{ prefix, begun, used, ended, last, cards }`, fed by the engine's own hooks (`onUsage`, `onResolution`). */
let action = null;

const asks = () => game.settings.get(MODULE_ID, LEGENDARY_ACTIONS) === "ask";
/** Where a fight is now, for `stillAt`; null when it is gone. */
const placeOf = combat => combat ? { started: combat.started, round: combat.round, combatantId: combat.combatant?.id ?? null } : null;

/** Does this turn end wait for the GM's "next turn"? The flag says it on every client; the hold, on the active GM's until the flag has landed. */
const waitsForGM = (combat, key) => !!holds.get(key)?.waits || (combat.getFlag(MODULE_ID, WAIT) === key);

/** The legendary actions a creature may take now, `[{ activity, name, cost }]`: what `legendaryIssues` lets through. */
function optionsOf(combatant) {
  const actor = combatant?.actor;
  const legact = actor?.system?.resources?.legact;
  if ( !(legact?.max > 0) ) return [];
  const out = [];
  for ( const item of actor.items ) {
    const copy = !!item.flags?.dnd5e?.cachedFor;
    const mine = [...(item.system.activities ?? [])].filter(a => a.activation?.type === "legendary");
    for ( const activity of mine ) {
      const cost = Number(activity.activation?.value) || 1;
      const refused = legendaryIssues(activity, combatant, false).length > 0;
      if ( !offered({ type: activity.activation.type, cost, copy, refused }, legact.value ?? 0) ) continue;
      const named = (mine.length > 1) && activity.name && (activity.name !== item.name);
      out.push({ activity: activity.uuid, name: named ? `${item.name} : ${activity.name}` : item.name, cost });
    }
  }
  return out;
}

/** The creatures the GM is asked about when this combat's current turn ends, in the tracker's order. */
function candidatesOf(combat) {
  const current = combat.combatant;
  const present = (combat.turns ?? []).filter(c => c.actor && c.token && (!combat.scene || (c.sceneId === combat.scene.id)));
  return askedAbout(present.map(c => ({ id: c.id, npc: c.actor.type === "npc", ends: (c.id === current?.id) || (c.actor === current?.actor),
    event: isEvent(c), defeated: c.isDefeated, hp: c.actor.system.attributes?.hp?.value, statuses: c.actor.statuses, player: !!rollerFor(c.actor),
    options: optionsOf(c).length }))).map(id => combat.combatants.get(id));
}

/** Has a creature taken a legendary action at this turn end (`legendaryTurn`, noted by runtime/turn/turn.mjs, read on every client)? */
const hasActed = combat => combat.turns.some(c => c.actor?.getFlag(MODULE_ID, "legendaryTurn") === currentTurnKey());

/* -------------------------------------------- */
/*  Client that asks for the next turn           */
/* -------------------------------------------- */

/** `preUpdateCombat`, on the client that asks: "next turn" while a creature the GM plays may take a legendary action. */
function onPreUpdateCombat(combat, changes, options) {
  if ( !("turn" in changes) && !("round" in changes) ) return true;
  if ( !combat.started || !combat.combatant?.actor || (combat !== game.combat) ) return true;
  if ( !holdable({ ask: asks(), gm: !!game.users.activeGM, direction: options?.direction, answered: !!options?.[MODULE_ID]?.[ASKED],
    event: isEvent(combat.combatant), piloted: isPilotedCombatant(combat.combatant) }) ) return true;
  const asked = { combatId: combat.id, combatantId: combat.combatant.id, round: combat.round, turn: combat.turn, gm: game.users.activeGM.id,
    changes: { ...("round" in changes ? { round: changes.round } : {}), ...("turn" in changes ? { turn: changes.turn } : {}) } };
  const key = holdKey(asked);
  if ( waitsForGM(combat, key) ) {
    if ( pressPasses({ byGM: game.user.isGM, gm: true }) ) return true;   // the update goes as it is, nothing is asked again
    ui.notifications.info(loc("ActionLegendaire.Patience"));
    return false;
  }
  // Asked already (End Turn pressed twice): the GM's client is asked again, which knows whether the turn is still held.
  if ( !concernsGM({ asked: waiting.has(key), candidates: candidatesOf(combat).length, acted: hasActed(combat), byGM: game.user.isGM }) ) return true;
  waiting.set(key, asked);
  viaActiveGM(QUERY, holdTurn, asked, { fallback: false, label: "legendary actions: turn not held" })
    .then(held => { if ( !held && waiting.delete(key) ) return pass(asked); })
    .catch(err => { console.error(`${MODULE_ID} | legendary actions`, err); if ( waiting.delete(key) ) return pass(asked); });
  return false;
}

/** Writes the update that was cancelled, if the fight is still at that turn. Marked: it is not held again. */
async function pass(asked) {
  const combat = game.combats.get(asked.combatId);
  if ( !stillAt(placeOf(combat), asked) ) return false;
  const changes = changesNow(asked, { turn: combat.turn, count: combat.turns.length });
  const delta = combat.getTimeDelta(combat.round, combat.turn, changes.round, changes.turn);
  await combat.update(changes, { direction: 1, worldTime: { delta }, [MODULE_ID]: { [ASKED]: true } });
  return true;
}

/**
 * The turn was written (by the GM's client, or otherwise) or the fight is over: nothing is waited for any more, nor asked. Heard on
 * `combatTurnChange` too: when the combatant whose turn ends is removed, the core moves the turn without an `updateCombat`.
 */
function onTurnGone() {
  const gone = asked => !stillAt(placeOf(game.combats.get(asked.combatId)), asked);
  for ( const [key, asked] of waiting ) if ( gone(asked) ) waiting.delete(key);
  for ( const [key, hold] of holds ) {
    if ( !hold.waits || !gone(hold.asked) ) continue;
    hold.free();
    holds.delete(key);
  }
  if ( !question || !gone(question.asked) ) return;
  const prompt = localPrompts().find(p => (p.actor === question.actor) && (p.title === question.title));
  if ( prompt ) answerPrompt(prompt.id, "none");
}

/** Active GM: the tracker came back to a turn that had waited ("previous turn"). It is played again, so its end is asked about again. */
async function onTurnBack(combat, prior, current) {
  const keyOf = at => holdKey({ combatId: combat.id, round: at?.round, combatantId: at?.combatantId });
  if ( (keyOf(prior) === keyOf(current)) || (combat.getFlag(MODULE_ID, WAIT) !== keyOf(current)) ) return;   // same turn: only its rank changed
  await combat.unsetFlag(MODULE_ID, WAIT);
}

/** The GM that held the turn leaves: this client writes what it had asked for, unless the turn waits for the GM's own press. */
function onUserConnected(user, connected) {
  if ( connected || !waiting.size ) return;
  for ( const [key, asked] of [...waiting] ) {
    if ( asked.gm !== user?.id ) continue;   // another GM leaving holds nothing
    waiting.delete(key);
    if ( game.combats.get(asked.combatId)?.getFlag(MODULE_ID, WAIT) === key ) continue;
    pass(asked).then(done => { if ( done ) log("legendary actions: the GM left, the turn passes"); })
      .catch(err => console.error(`${MODULE_ID} | legendary actions: turn not passed`, err));
  }
}

/* -------------------------------------------- */
/*  Active GM                                    */
/* -------------------------------------------- */

/**
 * Active GM: holds the turn and asks. Answers at once (true: held, by the questions or until the GM's press; false: nothing to ask, the
 * client that asked writes the update), the question goes on by itself.
 */
async function holdTurn(asked={}, { user=null }={}) {
  const combat = game.combats.get(asked.combatId);
  // Only who plays the creature whose turn ends (or a GM) ends its turn; from anyone else the query is dropped (security, not forceable).
  if ( !actsFor(user, combat?.combatants.get(asked.combatantId)?.actor) ) {
    console.warn(`${MODULE_ID} | legendaryHold query from ${user.name} refused: the creature is not theirs`);
    return false;
  }
  if ( !stillAt(placeOf(combat), asked) || !asks() || (combat !== game.combat) ) return false;
  const key = holdKey(asked);
  const byGM = !user || user.isGM;
  if ( waitsForGM(combat, key) ) return !pressPasses({ byGM, gm: true });
  const held = holds.get(key);
  if ( held ) {
    if ( held.playing && byGM ) {   // a GM presses again while an action is under way: "enough"
      held.played.at(-1).pressed = true;
      held.release();
    }
    return true;
  }
  if ( !candidatesOf(combat).length ) return false;
  const hold = { asked, playing: false, release: () => {}, played: [], waits: false, free: () => {} };
  holds.set(key, hold);
  askEach(combat, asked, hold)
    .catch(err => console.error(`${MODULE_ID} | legendary actions`, err))
    .then(() => finish(asked, hold))
    .catch(err => console.error(`${MODULE_ID} | legendary actions: turn not passed`, err))
    .finally(() => { if ( !hold.waits ) holds.delete(key); });   // kept while the turn is written: a press meanwhile asks nothing again
  return true;
}

/** The questions are over: the turn passes, or after an action waits for the GM's "next turn" (the players keep seeing that the GM is busy). */
async function finish(asked, hold) {
  const combat = game.combats.get(asked.combatId);
  if ( !waitsForPress(hold.played) || !stillAt(placeOf(combat), asked) ) return pass(asked);
  const { combatant } = hold.played.findLast(p => actionTaken(p.outcome));
  hold.waits = true;
  hold.free = markAwaiting(combatant.actor, "choice", { token: combatant.token ?? null, label: loc("ActionLegendaire.Titre", { name: combatant.name }) });
  ui.notifications.info(loc("ActionLegendaire.Faite", { name: combat.combatant.name }));
  await combat.setFlag(MODULE_ID, WAIT, holdKey(asked));
}

/** Each creature in turn: the question, the action, its end. */
async function askEach(combat, asked, hold) {
  const ended = combat.combatant.name;
  for ( const combatant of candidatesOf(combat) ) {
    for ( let times = 1; ; times++ ) {
      if ( !stillAt(placeOf(combat), asked) ) return;
      // Read again: the question or the action of the creature before may have changed it (Stunned, dead, out of the fight, nothing left).
      if ( !candidatesOf(combat).includes(combatant) ) break;
      const options = optionsOf(combatant);
      const option = await askLegendaryAction(combat, asked, combatant, options);
      if ( !option || !stillAt(placeOf(combat), asked) ) break;
      const played = { combatant, outcome: null, pressed: false };
      hold.played.push(played);
      hold.playing = true;
      const outcome = played.outcome = await play(combat, asked, combatant, option, hold);
      hold.playing = false;
      log(`${combatant.name}: legendary action ${option.name} after ${ended}'s turn — ${outcome}`);
      if ( !asksAgain(outcome, times) ) break;
    }
  }
}

/**
 * The question, a combat window like the Legendary Resistance's (adapter/monsters/legendary.mjs). No answer in the window delay: none.
 * @returns {Promise<{activity: string, name: string, cost: number}|null>}
 */
async function askLegendaryAction(combat, asked, combatant, options) {
  const legact = combatant.actor.system.resources.legact;
  const title = loc("ActionLegendaire.Titre", { name: combatant.name });
  const text = locEsc("ActionLegendaire.Question", { ended: combat.combatant?.name ?? "", name: combatant.name, left: legact.value ?? 0, max: legact.max ?? 0 });
  const buttons = options.map((o, i) => ({ action: `use${i}`, icon: "fa-solid fa-bolt",
    label: loc("ActionLegendaire.Bouton", { name: o.name, cost: o.cost }) }));
  buttons.push({ action: "none", label: loc("ActionLegendaire.Aucune"), default: true });
  question = { asked, actor: combatant.actor.uuid, title };
  const choice = await timedWait({
    window: { title },
    position: { width: 520 },
    content: `<p>${text}</p>`,
    buttons
  }, { fallback: "none", awaiting: { actor: combatant.actor, kind: "choice", token: combatant.token ?? null } })
    .finally(() => { question = null; });
  // Closed by hand (null), "none", no answer in time: no action — as the reaction window reads its answer (adapter/engine/reactions.mjs).
  if ( !choice?.startsWith?.("use") ) return null;
  return options[Number(choice.replace("use", ""))] ?? null;
}

/** The attacks the action announced and that are still to be made during this turn (`legendaryWindow`, runtime/turn/turn.mjs). */
function attacksLeft(actor) {
  const w = actor.getFlag(MODULE_ID, "legendaryWindow");
  return (w && (w.turn === currentTurnKey()) && (w.left > 0)) ? w.left : 0;
}

/** The engine's use events (runtime/engine/lifecycle.mjs) while an action is under way: has it begun, left, been given up? */
function onUsage(event) {
  if ( !action ) return;
  action.last = Date.now();
  if ( !(event?.activity?.uuid ?? "").startsWith(action.prefix) ) return;
  if ( event.phase === "begin" ) action.begun += 1;
  else if ( event.reason === "used" ) action.used += 1;
  else action.ended ??= event.reason;
}

/** The step of every resolution published while an action is under way. */
function onResolution(resolution) {
  if ( !action ) return;
  action.last = Date.now();
  if ( resolution?.carrier ) action.cards.set(resolution.carrier, resolution.step);
}

/**
 * Uses the chosen activity as from the sheet and waits until it is settled.
 * @returns {Promise<"not started"|"settled"|"released"|"moved"|"long">}
 */
async function play(combat, asked, combatant, option, hold) {
  const actor = combatant.actor;
  const activity = await fromUuid(option.activity);
  if ( !activity ) return "not started";
  let released = false;
  hold.release = () => { released = true; };
  const mine = action = { prefix: `${actor.uuid}.`, begun: 0, used: 0, ended: null, last: Date.now(), cards: new Map() };
  try {
    // The engine aims only when the user has no target: those left from the turn that just ended are released, as at a turn change.
    canvas.tokens?.setTargets?.([]);
    let returned = false;
    Promise.resolve(activity.use({}, {}, {})).catch(err => console.error(`${MODULE_ID} | legendary action: ${option.name}`, err))
      .finally(() => { returned = true; });
    const start = Date.now();
    while ( !mine.used ) {
      if ( released ) return "released";
      if ( !stillAt(placeOf(combat), asked) ) return "moved";
      const elapsed = Date.now() - start;
      const outcome = startOutcome({ begun: mine.begun, ended: mine.ended, openUses: openUsages().length, returned, elapsed });
      if ( outcome ) return outcome;
      if ( elapsed > HOLD_MAX_MS ) return "long";
      await sleep(250);
    }
    const usedAt = Date.now();
    // The attack the action announced: the GM has the window delay to make it, any step starts the clock again.
    const followMs = Math.max(30, combatWindowSeconds()) * 1000;
    let quietAt = null;
    for (;;) {
      const now = Date.now();
      if ( released ) return "released";
      if ( !stillAt(placeOf(combat), asked) ) return "moved";
      if ( (now - usedAt) > HOLD_MAX_MS ) return "long";
      const state = settleState({ openUses: openUsages().length, steps: [...mine.cards.values()], windows: inLine.state().length,
        questions: playerWaits().length, teleport: !!currentTeleport(), attacksLeft: attacksLeft(actor) },
      { sinceUse: now - usedAt, sinceStep: now - mine.last, sinceQuiet: (quietAt === null) ? 0 : now - quietAt, followMs });
      if ( state === "settled" ) return state;
      quietAt = (state === "quiet") ? (quietAt ?? now) : null;
      await sleep(250);
    }
  } finally {
    action = null;
    hold.release = () => {};
  }
}

export function registerLegendaryAsk() {
  CONFIG.queries[QUERY] = holdTurn;
  route("preUpdateCombat", onPreUpdateCombat, { cancellable: true, label: "legendary actions: turn not held" });
  route("updateCombat", onTurnGone, { label: "legendary actions: wait not cleared" });
  route("combatTurnChange", onTurnGone, { label: "legendary actions: wait not cleared (combatant removed)" });
  route(`${MODULE_ID}.usage`, onUsage, { label: "legendary actions: use not followed" });
  route(`${MODULE_ID}.resolution`, onResolution, { label: "legendary actions: resolution not followed" });
  route("combatTurnChange", onTurnBack, { executor: true, label: "legendary actions: wait not cleared (previous turn)" });
  route("userConnected", onUserConnected, { label: "legendary actions: turn not passed when the GM left" });
  route("deleteCombat", onTurnGone, { label: "legendary actions: wait not cleared (combat ended)" });
}
