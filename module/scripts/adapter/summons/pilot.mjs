/**
 * Piloted objects (SPEC §16.15, B19), read and written in Foundry: Spiritual Weapon, Flaming Sphere, Bigby's Hand.
 *
 * Verified in dnd5e 6.0.3 and the PHB 2.2.0:
 *  - the spell has a "summon" activity; the summoned actor carries `flags.dnd5e.summon.origin` = uuid of the caster's item
 *    (documents/activity/summon.mjs:145, 261); it is the player who imports it and places the token: they own it;
 *  - its command activities have the "bonus" activation ("Move and Attack" of Spiritual Weapon: melee spell
 *    attack at 5 ft, attack bonus copied from the caster by `match.attacks`, summon.mjs:408; damage
 *    `(@flags.dnd5e.summon.level - 1)d8 + @flags.dnd5e.summon.mod`);
 *  - Spiritual Weapon has no speed and a "secret" disposition (-2): the distance of a command comes from the
 *    content, hostility is judged from the caster.
 *
 * The state of the turn's command lives on the CASTER's combatant (`flags["dnd5e-combat"].commands.<id du token>`),
 * written by the active GM; a state from another turn does not count (core/summons/pilot.mjs, `currentCommand`).
 */

import { MODULE_ID } from "../../constants.mjs";
import { planCommand, commandCost, currentCommand, canTranspose, isCommandGesture } from "../../core/summons/pilot.mjs";
import { summonItemOf } from "./summons.mjs";
import { castValuesOf, summonOriginOf } from "./summon-item.mjs";
import { contentOf, identifierOf, summonRuleOf } from "../content/content.mjs";
import { combatantFor, distanceBetween, historyCosts, isOwnTurn, readBudget, turnKeyOf } from "../turn/turn.mjs";
import { lengthIn } from "../movement/units.mjs";
import { isObjectToken } from "../movement/bodies.mjs";
import { hasVanillaFlag } from "../table/vanilla-state.mjs";

/**
 * The piloted object that this token represents, or null.
 * @param {TokenDocument} tokenDoc
 * @returns {{token: TokenDocument, item: Item, summoner: Actor, rule: object, endsSpell: boolean}|null}
 */
export function pilotOf(tokenDoc) {
  if ( !tokenDoc?.actor ) return null;
  const item = summonItemOf(tokenDoc);
  const summon = summonRuleOf(item);
  if ( !summon?.pilot || !item.actor ) return null;
  return { token: tokenDoc, item, summoner: item.actor, rule: summon.pilot, summon, endsSpell: summon.endsSpell === true };
}

/** The piloted object of a summoned actor (its token on the scene), or null. */
export function pilotOfActor(actor) {
  if ( !actor?.getFlag?.("dnd5e", "summon.origin") ) return null;
  const token = actor.token ?? actor.getActiveTokens?.(false, true)?.[0] ?? null;
  return token ? pilotOf(token) : null;
}

/** The caster's combatant (the one who pays for the commands), or null outside combat. */
export function summonerCombatant(pilot) {
  return pilot ? combatantFor(pilot.summoner) : null;
}

/** The caster's token (TokenDocument) on the object's scene, or null. */
export function summonerToken(pilot) {
  const tokens = pilot?.summoner?.getActiveTokens?.(false, true) ?? [];
  return tokens.find(t => t.parent === pilot.token.parent) ?? tokens[0] ?? null;
}

/** Key of a combat's current turn. */
export function turnKey(combat) {
  return turnKeyOf(combat) ?? "";
}

/**
 * Under which key the command is held: the token, or for a shared command (`shared`, Dancing Lights) the spell —
 * the Concentration effect that holds the objects, failing that the item. A key without a dot: it is a flag path.
 */
export function commandKey(pilot) {
  if ( !pilot.rule.shared ) return pilot.token.id;
  const effect = pilot.token.getFlag(MODULE_ID, "summonedBy")?.split(".").at(-1);
  return effect ? `fx${effect}` : `it${pilot.item.id}`;
}

/** Is this token an object of this item that DAS plays (not one placed « without DAS »)? */
const comesFrom = (token, item) => !hasVanillaFlag(token) && (summonOriginOf(token) === item.uuid);

/** The objects of the same spell on this one's scene (itself included). */
export function groupTokens(pilot) {
  return pilot.token.parent.tokens.filter(t => comesFrom(t, pilot.item));
}

/** The command state of this object, as written (may date from another turn). */
export function readCommand(combatant, pilot) {
  return combatant?.getFlag(MODULE_ID, `commands.${commandKey(pilot)}`) ?? null;
}

export async function writeCommand(combatant, pilot, state) {
  await combatant.setFlag(MODULE_ID, `commands.${commandKey(pilot)}`, state);
}

/** What a command of this object costs its caster now (`bonusWith`: Mage Hand Legerdemain). */
function costOf(pilot, combatant) {
  const { bonusWith } = pilot.rule;
  if ( !bonusWith ) return pilot.rule.cost;
  return commandCost(pilot.rule, { carries: pilot.summoner.items.some(i => identifierOf(i).id === bonusWith), bonusLeft: readBudget(combatant).bonus ?? 0 });
}

/**
 * The tokens an actor has on a scene: its own when it is a token's actor; else the linked ones, or the unlinked ones made from it (a
 * spell cast from the world actor's sheet).
 */
export function tokensOfActorOn(actor, scene) {
  if ( actor.isToken ) return (actor.token?.parent === scene) && scene.tokens.has(actor.token.id) ? [actor.token] : [];
  const mine = scene.tokens.filter(t => t.actorId === actor.id);
  const linked = mine.filter(t => t.actorLink);
  return linked.length ? linked : mine;
}

/** Is the object beyond its spell's range, measured from the nearest token of its caster on its scene (which the GM may not be viewing)? */
export function beyondSpellRange(pilot) {
  const { range } = castValuesOf(pilot.token, pilot.item);
  if ( !Number.isFinite(Number(range.value)) ) return false;
  const casters = tokensOfActorOn(pilot.summoner, pilot.token.parent);
  if ( !casters.length ) return false;
  const limit = lengthIn(Number(range.value), range.units, pilot.token.parent.grid.units);
  return casters.every(caster => distanceBetween(caster, pilot.token).value > limit + 1e-6);
}

/**
 * What dnd5e writes on the actor of a token that has just moved (documents/token.mjs `_onUpdateMovement`, 6.1.2): its own mark, then
 * Falling when it applies.
 * @returns {{marked: boolean, falling: Promise<void>|undefined}}  marked: the mark is there, or dnd5e writes none (falling turned off).
 */
export function moveWrites(tokenDoc) {
  const actor = tokenDoc.actor;
  return { marked: !actor || !!globalThis.dnd5e?.settings?.disableFalling || (actor.getFlag("dnd5e", "lastMovedToken") === tokenDoc.uuid),
    falling: actor?._falling };
}

/**
 * The `leash` objects summoned by the actor of this token (or by the world actor an unlinked token is made from), on every scene. Read
 * from the documents' source: `token.actor` would build the actor of every unlinked token of the world at each step of a caster.
 * @returns {{token: TokenDocument, item: Item}[]}
 */
export function leashedObjectsOf(casterToken) {
  const actors = [casterToken.actor, casterToken.actorLink ? null : game.actors.get(casterToken.actorId)].filter(a => a?.items?.size);
  const out = [];
  if ( !actors.length ) return out;
  for ( const scene of game.scenes ) {
    for ( const token of scene.tokens ) {
      if ( hasVanillaFlag(token) ) continue;
      const flags = token.actorLink ? game.actors.get(token.actorId)?.flags : token._source.delta?.flags;
      const origin = flags?.dnd5e?.summon?.origin;
      const actor = origin ? actors.find(a => origin.startsWith(`${a.uuid}.`)) : null;
      const item = actor ? (actor.items.get(origin.split(".").at(-1)) ?? summonItemOf(token)) : null;   // the last scroll: read from its copy
      if ( item && summonRuleOf(item)?.pilot?.leash ) out.push({ token, item });
    }
  }
  return out;
}

/**
 * What the object has already travelled within the command a move would use, in the grid's units. Core records the movement history of
 * the tokens of a started combat only (documents/token.mjs `_shouldRecordMovementHistory`): an object out of the Initiative has none, so
 * its command keeps the count. 0 for an object with its own history.
 */
export function travelledInCommand(pilot, plan=commandPlan(pilot, "move")) {
  if ( !plan.combatant || hasOwnHistory(pilot.token) ) return 0;
  const state = readCommand(plan.combatant, pilot);
  return (plan.next === state) ? (state?.travelled?.[pilot.token.id] ?? 0) : 0;
}

/** Does core record this token's movement (it is in a started combat)? */
export const hasOwnHistory = token => token.combatant?.parent?.started === true;

/**
 * What this gesture would cost now, and the state that would result.
 * @param {object} pilot
 * @param {"move"|"use"} gesture
 * @returns {{combatant: Combatant|null, ownTurn: boolean, pay: string|null, next: object|null}}
 */
export function commandPlan(pilot, gesture) {
  const combatant = summonerCombatant(pilot);
  if ( !combatant ) return { combatant: null, ownTurn: true, pay: null, next: null };
  const key = turnKey(combatant.combat);
  const { pay, next } = planCommand(readCommand(combatant, pilot), gesture, costOf(pilot, combatant), key,
    { uses: pilot.rule.uses ?? 1, moveCost: pilot.rule.moveCost ?? null });
  // `free` (Conjure Animals: "when you move on your turn, you can also move the pack"): nothing to pay.
  return { combatant, ownTurn: isOwnTurn(combatant), pay: (pay === "free") ? null : pay, next };
}

/** F5 brick 7, `moveWith: "caster"` (Conjure Constructs: « when you move on your turn »): has the caster moved this turn? */
export function casterMoved(pilot) {
  const caster = summonerToken(pilot);
  if ( !caster ) return true;
  const { spent, excluded } = historyCosts(caster);
  return (spent + excluded) > 0;
}

/** Distance of a command, in grid units. */
export function commandDistance(pilot, factors) {
  const units = pilot.token.parent?.grid.units ?? pilot.rule.units;
  return lengthIn(pilot.rule.distance, pilot.rule.units, units, factors);
}

/** Core#513: does a use of this activity command the object, at the caster's expense (`isCommandGesture`)? */
export const commandsCaster = activity => isCommandGesture(activity?.activation?.type);

/**
 * The activities a command makes the object play: those of its items whose activation is that of a command
 * (the Bonus Action), which target something other than the object itself.
 * @returns {Activity[]}
 */
export function commandActivities(pilot, { self=false }={}) {
  const out = [];
  for ( const item of pilot.token.actor?.items ?? [] ) {
    for ( const activity of item.system.activities ?? [] ) {
      if ( activity.activation?.type !== pilot.rule.cost ) continue;
      if ( !["attack", "save", "damage", "heal", "utility"].includes(activity.type) ) continue;
      if ( (activity.range?.units === "self") !== self ) continue;
      // A utility that targets elsewhere (the Arcane Eye's "Move") is not an action against a creature: the
      // object's movement is done by clicking.
      if ( !self && (activity.type === "utility") ) continue;
      out.push(activity);
    }
  }
  return out;
}

/** Label of a command: the item, and the activity if it has several ("Grasping Hand (Crush)"). */
export function commandLabel(activity) {
  const item = activity.item;
  return ((item.system.activities?.size ?? 0) > 1) && activity.name ? `${item.name} (${activity.name})` : item.name;
}

/** What the object does around itself (`summon.pulse`): the rule and the activity of its item, or null. */
export function pulseOf(tokenDoc) {
  const item = summonItemOf(tokenDoc);
  const rule = summonRuleOf(item)?.pulse ?? null;
  if ( !rule ) return null;
  // §164: several possible identifiers (Conjure Elemental: one item per element).
  const own = tokenDoc.actor?.items.find(i => [rule.item].flat().includes(identifierOf(i).id));
  const activity = own?.system.activities?.find(a => ["save", "attack", "damage"].includes(a.type)) ?? null;
  return activity ? { rule, activity } : null;
}

/** Does the object not occupy its space (Bigby's Hand)? */
export function isIntangible(tokenDoc) {
  const pilot = pilotOf(tokenDoc);
  if ( pilot ) return pilot.rule.occupies === false;
  // §255: an object without a pilot (placed trap, `flags.dnd5e-combat.object`) does not occupy its space —
  // it neither hinders nor is hindered.
  return isObjectToken(tokenDoc);
}

/**
 * The activity of the SPELL that commands its objects (Dancing Lights' "Move Lights": a utility at Bonus Action): its
 * use opens the turn's command instead of being a separate expense. Returns the pilot of one of the objects on the
 * caster's scene, or null.
 */
export function spellCommandOf(activity) {
  const item = activity?.item;
  const summon = summonRuleOf(item);
  if ( !summon?.pilot || (activity.type !== "utility") || (activity.activation?.type !== summon.pilot.cost) ) return null;
  for ( const scene of game.scenes ) {
    const token = scene.tokens.find(t => comesFrom(t, item));
    if ( token ) return pilotOf(token);
  }
  return null;
}

/**
 * §502 (B22): the token of a summon of `actor` on the scene `scene`, to pull toward (`move { toward: "summon" }`) or that holds
 * a grapple (`grapples.by: "summon"`): preferably a summon of this item (`flags.dnd5e.summon.origin` = its uuid), otherwise
 * any of the actor's (a monster's Grasping Vine is cast by the spell copy, the attack comes from another item); the
 * nearest to `near` if there are several. null without a summon. A token placed « without DAS » is never the one (SUI-83).
 */
export function summonTokenFor(actor, item, scene, near=null) {
  if ( !actor || !scene ) return null;
  const mine = scene.tokens.filter(t => {
    const origin = t.actor?.getFlag?.("dnd5e", "summon.origin");
    if ( !origin || hasVanillaFlag(t) ) return false;
    const from = fromUuidSync(origin, { strict: false });
    return (from?.actor === actor) || (from?.actor?.uuid === actor.uuid) || String(origin).startsWith(`${actor.uuid}.`);
  });
  const own = item ? mine.filter(t => t.actor?.getFlag?.("dnd5e", "summon.origin") === item.uuid) : [];
  const pool = own.length ? own : mine;
  if ( (pool.length < 2) || !near ) return pool[0] ?? null;
  const at = t => ({ x: t._source.x, y: t._source.y });
  const d = t => Math.hypot(at(t).x - near._source.x, at(t).y - near._source.y);
  return pool.slice().sort((a, b) => d(a) - d(b))[0];
}

/**
 * The tokens of this actor's summons whose rule says `key` (`castFrom`, `endsIfIncapacitated`…).
 * @param {Actor} actor
 * @param {string} key
 * @param {{scene?: Scene|null}} [options]  Only the tokens of this scene (none for null); every scene when left out.
 * @returns {TokenDocument[]}
 */
export function summonsOfWith(actor, key, { scene: only }={}) {
  const out = [];
  if ( !actor ) return out;
  for ( const scene of (only === undefined) ? game.scenes : [only] ) {
    for ( const token of scene?.tokens ?? [] ) {
      const item = summonItemOf(token);
      if ( (item?.actor !== actor) || !summonRuleOf(item)?.[key] ) continue;
      out.push(token);
    }
  }
  return out;
}

/** Does a piloted object's combatant play? No: it acts during its caster's turn. */
export function isPilotedCombatant(combatant) {
  return !!combatant?.token && !!pilotOf(combatant.token);
}

/**
 * §38.2: Trickster's Transposition — from the illusion or from its caster, the pair that can swap places now: the caster
 * carries a `transpose` item that targets the summon's item (identifier), and the turn's rule allows it
 * (core/summons/pilot.mjs, `canTranspose`).
 * `createdTurn` / `transposedTurn`: flags of the illusion (turn of its creation, turn of the last swap). null otherwise.
 * @param {TokenDocument} token  The illusion, or the caster.
 * @returns {{caster: TokenDocument, illusion: TokenDocument, pilot: object, turnKey: string|null}|null}
 */
export function transposeOf(token) {
  if ( !token?.actor || !token.parent ) return null;
  const own = pilotOf(token);
  const pairs = own ? [own] : token.parent.tokens.map(t => pilotOf(t)).filter(p => p && (p.summoner === token.actor));
  for ( const pilot of pairs ) {
    const casterItem = (pilot.summoner?.items ?? []).find(i => contentOf(i).entry?.transpose?.summon === identifierOf(pilot.item).id);
    if ( !casterItem ) continue;
    const caster = own ? summonerToken(pilot) : token;
    if ( !caster || (caster.parent !== pilot.token.parent) ) continue;
    const combatant = summonerCombatant(pilot);
    const combat = combatant?.combat ?? null;
    const key = combat?.started ? turnKey(combat) : null;
    const allowed = canTranspose({
      inCombat: !!combat?.started, ownTurn: !!combatant && isOwnTurn(combatant), turnKey: key,
      command: combatant ? currentCommand(readCommand(combatant, pilot), key) : null,
      createdTurn: pilot.token.getFlag(MODULE_ID, "createdTurn") ?? null,
      usedTurn: pilot.token.getFlag(MODULE_ID, "transposedTurn") ?? null
    });
    if ( allowed ) return { caster, illusion: pilot.token, pilot, turnKey: key };
  }
  return null;
}