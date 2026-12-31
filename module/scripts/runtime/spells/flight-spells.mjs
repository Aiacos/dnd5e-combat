/**
 * Spells that make a creature fly (content key `takesFlight`: Fly, Gaseous Form). The effect gives the Fly Speed; here, the token follows.
 *  - The effect placed. Fly: nothing here, the spell gives a Speed; its bearer takes off when it wants ("Take off", paid as a move).
 *    `only` (Gaseous Form: hovering is all it can do): it rises 5 ft, the engine's height of a flier (core/movement/altitude.mjs), and its
 *    movement mode becomes "fly", whatever it was doing, except under the ground. A `displace` step: no movement spent, no Opportunity Attack.
 *    Its Speed at 0 (Grappled…): left as it is.
 *  - The effect ended or disabled: while another Fly Speed or hover remains, nothing. Otherwise the ground mode comes back; under 10 ft
 *    (a fall without damage) the creature is put down at once, higher dnd5e's Falling and the engine's fall rule decide
 *    (runtime/movement/falls.mjs, setting `autoFall`).
 *  - "Climbing and falling" switched off (§224): elevation is free, so only the 5 ft given here are taken back.
 * What the effect did is written on it (flag `flight`), so that its end is known even once the spell has left the caster's sheet.
 * Active GM; the flag, on the client that creates the effect.
 */

import { MODULE_ID } from "../../constants.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { originItemOf, comesFromItemEffect } from "../../adapter/engine/facts.mjs";
import { placementOf, coherentElevation } from "../../core/movement/altitude.mjs";
import { climbSystemOn } from "../../core/movement/climb-system.mjs";
import { boundsUnder, clearanceOf, groundModeOf, groundUnder, levelAt, speedsOf } from "../../adapter/movement/altitude.mjs";
import { obeysModes } from "../movement/altitude.mjs";
import { route } from "../router.mjs";
import { enqueue } from "../queue.mjs";
import { log, notice } from "../shared.mjs";

const FLAG = "flight";
const flies = actor => Number(speedsOf(actor).fly) > 0;

/** Someone is looking at this scene: the one played, not an old one where the character left a token (which would fall, hurting it). */
const watched = scene => game.users.some(u => u.active && (u.viewedScene === scene?.id));

/** The tokens of a creature that follow the spell: on the scenes watched, and those it raised (`taken`) whatever happened since. */
function tokensOf(actor, taken={}) {
  if ( actor.isToken ) return actor.token ? [actor.token] : [];
  return (actor.getDependentTokens?.({ concreteOnly: true }) ?? []).filter(t => taken[t.id] || watched(t.parent));
}

/** The `takesFlight` rule of the item this effect comes from, if it is one of its flying effects. */
function flightRuleOf(effect) {
  const rule = contentOf(originItemOf(effect)).entry?.takesFlight;
  return rule?.effects.some(id => comesFromItemEffect(effect, id)) ? rule : null;
}

/** Written with the effect: what it does to its bearer. */
function onPreCreate(effect) {
  if ( effect.parent?.documentName !== "Actor" ) return;
  const rule = flightRuleOf(effect);
  if ( rule ) effect.updateSource({ [`flags.${MODULE_ID}.${FLAG}`]: { only: rule.only === true, } });
}

const displace = (token, elevation, action) => {
  const { x, y, level } = token._source;
  // Core trap (runtime/movement/space.mjs): a pure change of elevation crashes on a region whose polygons nobody read. That module
  // reads them for the scene displayed; this token may be on another.
  for ( const region of token.parent.regions ) region.polygonTree;
  return token.move([{ x, y, elevation, level: levelAt(token.parent, elevation, level), action }],
    { [MODULE_ID]: { cleared: true, altitude: true }, constrainOptions: { ignoreWalls: true } });
};

/** Puts one token in the air. @returns {Promise<{from: number, to: number}|null>}  null: left as it was. */
async function rise(token) {
  const placement = placementOf(token.movementAction);
  if ( !obeysModes(token, { switchedOff: true }) || !flies(token.actor) || ["air", "under"].includes(placement) ) return null;
  const { ground, ceiling } = boundsUnder(token);
  const clearance = clearanceOf(token.parent);
  const from = token._source.elevation ?? 0;
  const to = coherentElevation("fly", from, ground, clearance, ceiling);
  if ( Math.abs(to - from) > 1e-6 ) await displace(token, to, "displace");
  await token.update({ movementAction: "fly" }, { [MODULE_ID]: { altitude: true } });
  log(`${token.name}: made to fly, elevation ${from} → ${token._source.elevation}`);
  return { from, to };
}

async function takeOff(effect) {
  const actor = effect.parent;
  const flight = (actor?.documentName === "Actor") ? effect.getFlag(MODULE_ID, FLAG) : null;
  if ( !flight || !effect.active || !actor.effects.has(effect.id) || !flight.only ) return;
  // A creature that can no longer be Prone is not lying down any more (Gaseous Form).
  if ( actor.statuses.has("prone") && actor.system.traits?.ci?.value?.has("prone") ) await actor.toggleStatusEffect("prone", { active: false });
  const taken = {};
  for ( const token of tokensOf(actor) ) {
    const height = await rise(token);
    if ( !height ) continue;
    taken[token.id] = height;
    notice(token, { key: "Retour.Envol" }, "gain", { all: true, action: "flight", outcome: "success" });
  }
  if ( !Object.keys(taken).length ) return;
  // Ended while the token was rising: what was done stays on the document its end is about to read.
  if ( actor.effects.has(effect.id) ) await effect.setFlag(MODULE_ID, FLAG, { taken });
  else effect.updateSource({ [`flags.${MODULE_ID}.${FLAG}.taken`]: taken });
}

/** One token of a creature that no longer flies: its ground mode, then the ground. */
async function bringDown(token, taken) {
  const placement = placementOf(token.movementAction);
  if ( !obeysModes(token, { switchedOff: true }) || !["air", "ground"].includes(placement) ) return;
  const mode = groundModeOf(token.actor);
  if ( placement === "air" ) await token.update({ movementAction: mode }, { [MODULE_ID]: { altitude: true, forced: true } });
  const from = token._source.elevation ?? 0;
  let to = from;
  if ( climbSystemOn() ) {
    const ground = groundUnder(token);
    if ( from - ground < (2 * clearanceOf(token.parent)) - 1e-6 ) to = ground;
  }
  else if ( taken && (Math.abs(from - taken.to) < 1e-6) ) to = taken.from;
  if ( to < from - 1e-6 ) await displace(token, to, "fall");
  await token.updateFalling?.();
  if ( (placement === "air") || (to < from) ) notice(token, { key: "Retour.FinEnvol" }, "effectOff", { all: true, action: "flight", outcome: "failure" });
  log(`${token.name}: no longer flies, mode ${token._source.movementAction}, elevation ${from} → ${token._source.elevation}`);
}

async function land(effect) {
  const actor = effect.parent;
  const flight = (actor?.documentName === "Actor") ? effect.getFlag(MODULE_ID, FLAG) : null;
  // Another caster's spell, wings of its own, hover: the creature stays up.
  if ( !flight || flies(actor) || actor.system?.attributes?.movement?.hover ) return;
  for ( const token of tokensOf(actor, flight.taken) ) await bringDown(token, flight.taken?.[token.id] ?? null);
}

const inTurn = work => effect => (effect.getFlag?.(MODULE_ID, FLAG) ? enqueue(`flight:${effect.parent?.uuid}`, () => work(effect)) : undefined);

export function registerFlightSpells() {
  route("preCreateActiveEffect", onPreCreate, { label: "flying spell: not noted on its effect" });
  route("createActiveEffect", inTurn(takeOff), { executor: true, label: "flying spell: not taken off" });
  route("deleteActiveEffect", inTurn(land), { executor: true, label: "flying spell: not brought down" });
  route("updateActiveEffect", (effect, changes) => ("disabled" in changes) ? inTurn(effect.disabled ? land : takeOff)(effect) : undefined,
    { executor: true, label: "flying spell: effect switched on or off, token not followed" });
}
