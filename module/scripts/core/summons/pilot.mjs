/**
 * Piloted summon (SPEC §16.15, B19): a summoned object that the caster commands during THEIR turn — Spiritual Weapon,
 * Flaming Sphere, Bigby's Hand. "As a Bonus Action on your later turns, you can move [the object] X m
 * and [act]": a COMMAND costs the declared activation (the Bonus Action) to the caster, and opens a bounded move plus
 * one use of an activity of the object, which closes it. On the turn of casting, `onCast` gives a free
 * command: `use` (Spiritual Weapon attacks "immediately", without moving) or `command` (Bigby's Hand moves and acts).
 *
 * A command's state is kept per object and per caster turn (`turn` = turn key); a state from another turn does not
 * count. The three spells say "move … then act": the use closes the command's move (Flaming Sphere
 * "stops for the turn" on hitting a creature). Pure functions.
 */

/**
 * @typedef {object} CommandState
 * @property {string} turn     Key of the caster's turn on which the command was paid.
 * @property {boolean} paid    A command is open this turn (paid, or offered at casting).
 * @property {boolean} move    It allows moving the object.
 * @property {number} used     Activity uses made in this command (`uses` at most, one by default).
 */

/**
 * Core#513: is a use of this activity of the piloted object a command of its caster? Not one whose activation is a turn
 * boundary: the save a Frightened creature repeats at the end of its own turn (Illusory Dragon) is nobody's action, so it
 * costs the caster nothing and is not judged on the caster's turn.
 * @param {string|undefined} activationType  dnd5e activation type of the activity.
 */
export const isCommandGesture = activationType => !["turnStart", "turnEnd"].includes(activationType);

/** The state valid for this turn, or null. */
export function currentCommand(state, turnKey) {
  return (state && (state.turn === turnKey)) ? state : null;
}

/**
 * What a gesture of the piloted object costs, and the resulting state. A gesture that the open command no longer covers
 * (second attack, movement after a free casting attack) opens a new one, at the price of `cost`: the caster's
 * budget will then say whether there is enough left to pay.
 * @param {CommandState|null} state  The turn's state (`currentCommand`).
 * @param {"move"|"use"} gesture
 * @param {string} cost              Activation of a command ("bonus").
 * @param {string} turnKey
 * @param {{uses?: number, moveCost?: string|null}} [rule]  F5 brick 7: `uses` activity uses per command (Blade of Disaster: two
 *   attacks); `moveCost` the move is paid apart (Conjure Constructs: `free`, as the caster moves) and never opens nor closes
 *   a command.
 * @returns {{pay: string|null, next: CommandState}}
 */
export function planCommand(state, gesture, cost, turnKey, { uses=1, moveCost=null }={}) {
  const open = currentCommand(state, turnKey);
  if ( gesture === "use" ) {
    const used = open?.used ?? 0;
    if ( open?.paid && (used < uses) ) return { pay: null, next: { ...open, move: false, used: used + 1 } };
    return { pay: cost, next: { turn: turnKey, paid: true, move: false, used: 1 } };
  }
  if ( moveCost ) return { pay: moveCost, next: open ?? { turn: turnKey, paid: false, move: false, used: 0 } };
  if ( open?.paid && open.move ) return { pay: null, next: open };
  return { pay: cost, next: { turn: turnKey, paid: true, move: true, used: 0 } };
}

/**
 * The distance each object has travelled within its command, after a gesture: kept while the same command stays open, back to 0 for every
 * object when a new one opens. Written apart from `next` because Foundry merges a flag: the keys of the old command have to be zeroed.
 * @param {CommandState|null} state  The state before the gesture.
 * @param {CommandState} next        The state after it (`planCommand`).
 * @param {{object?: string|null, cost?: number}} [move]  The object that moved, and the cost of that move.
 * @returns {Record<string, number>}
 */
export function travelAfter(state, next, { object=null, cost=0 }={}) {
  const before = state?.travelled ?? {};
  const travelled = (next === state) ? { ...before } : Object.fromEntries(Object.keys(before).map(id => [id, 0]));
  if ( object && Number.isFinite(cost) && (cost > 0) ) travelled[object] = (travelled[object] ?? 0) + cost;
  return travelled;
}

/**
 * What a command costs now: a Bonus Action when the caster carries the item that allows it (`bonusWith`, Mage Hand Legerdemain) and has
 * one left, the declared cost otherwise.
 * @param {{cost: string, bonusWith?: string}} rule
 * @param {{carries?: boolean, bonusLeft?: number}} caster
 */
export function commandCost(rule, { carries=false, bonusLeft=0 }={}) {
  return (rule.bonusWith && carries && (bonusLeft > 0)) ? "bonus" : rule.cost;
}

/** The command offered on the turn of casting (`onCast`), or null. */
export function castCommand(onCast, turnKey) {
  if ( !onCast ) return null;
  return { turn: turnKey, paid: true, move: onCast === "command", used: 0 };
}

/**
 * §38.2: Trickster's Transposition (Trickery 6) — the Bonus Action that creates or moves the illusion of Invoke Duplicity also lets
 * the cleric swap places with it by teleportation. Out of combat: always. In combat: during the caster's
 * turn, once per turn, if the illusion was created this turn (`createdTurn`) or moved by a command paid this turn.
 * @param {{inCombat: boolean, ownTurn: boolean, turnKey: string|null, command: CommandState|null, createdTurn: string|null,
 *   usedTurn: string|null}} state
 * @returns {boolean}
 */
export function canTranspose({ inCombat, ownTurn, turnKey, command, createdTurn=null, usedTurn=null }) {
  if ( !inCombat ) return true;
  if ( !ownTurn || !turnKey || (usedTurn === turnKey) ) return false;
  const moved = !!command && (command.turn === turnKey) && command.paid && command.move;
  return moved || (createdTurn === turnKey);
}
/**
 * Index of the next turn to play when some combatants do not play (piloted objects: they act during the turn
 * of their caster). `direction`: 1 going forward, -1 going back. Returns -1 or `skip.length` if one leaves the round.
 * @param {boolean[]} skip   For each turn, in combat order: is this combatant skipped?
 * @param {number} from      Turn targeted by the core.
 * @param {1|-1} direction
 */
export function nextPlayableTurn(skip, from, direction=1) {
  let turn = from;
  while ( (turn >= 0) && (turn < skip.length) && skip[turn] ) turn += direction;
  return turn;
}
