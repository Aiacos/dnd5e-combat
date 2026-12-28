/**
 * Objets pilotés (SPEC §16.15, B19), lus et écrits dans Foundry : Arme spirituelle, Sphère de feu, Main de Bigby.
 *
 * Vérifié dans dnd5e 6.0.3 et le PHB 2.2.0 :
 *  - le sort a une activité « summon » ; l'acteur invoqué porte `flags.dnd5e.summon.origin` = uuid de l'item du lanceur
 *    (documents/activity/summon.mjs:145, 261) ; c'est le joueur qui l'importe et pose le token : il en est propriétaire ;
 *  - ses activités de commande ont l'activation « bonus » (« Move and Attack » de l'Arme spirituelle : attaque de sort au
 *    corps à corps à 5 ft, bonus d'attaque recopié du lanceur par `match.attacks`, summon.mjs:408 ; dégâts
 *    `(@flags.dnd5e.summon.level - 1)d8 + @flags.dnd5e.summon.mod`) ;
 *  - l'Arme spirituelle n'a aucune vitesse et une disposition « secrète » (-2) : la distance d'une commande vient du
 *    contenu, l'hostilité se juge d'après le lanceur.
 *
 * L'état de la commande du tour vit sur le combattant du LANCEUR (`flags["dnd5e-combat"].commands.<id du token>`),
 * écrit par le MJ actif ; un état d'un autre tour ne compte pas (core/summons/pilot.mjs, `currentCommand`).
 */

import { MODULE_ID } from "../../constants.mjs";
import { planCommand, commandCost, currentCommand, canTranspose } from "../../core/summons/pilot.mjs";
import { summonItemOf } from "./summons.mjs";
import { castValuesOf, summonOriginOf } from "./summon-item.mjs";
import { contentOf, identifierOf, summonRuleOf } from "../content/content.mjs";
import { combatantFor, distanceBetween, historyCosts, isOwnTurn, readBudget, turnKeyOf } from "../turn/turn.mjs";
import { lengthIn } from "../movement/units.mjs";
import { isObjectToken } from "../movement/bodies.mjs";
import { hasVanillaFlag } from "../table/vanilla-state.mjs";

/**
 * L'objet piloté que ce token représente, ou null.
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

/** L'objet piloté d'un acteur invoqué (son token sur la scène), ou null. */
export function pilotOfActor(actor) {
  if ( !actor?.getFlag?.("dnd5e", "summon.origin") ) return null;
  const token = actor.token ?? actor.getActiveTokens?.(false, true)?.[0] ?? null;
  return token ? pilotOf(token) : null;
}

/** Le combattant du lanceur (celui qui paie les commandes), ou null hors combat. */
export function summonerCombatant(pilot) {
  return pilot ? combatantFor(pilot.summoner) : null;
}

/** Le token (TokenDocument) du lanceur sur la scène de l'objet, ou null. */
export function summonerToken(pilot) {
  const tokens = pilot?.summoner?.getActiveTokens?.(false, true) ?? [];
  return tokens.find(t => t.parent === pilot.token.parent) ?? tokens[0] ?? null;
}

/** Clé du tour en cours d'un combat. */
export function turnKey(combat) {
  return turnKeyOf(combat) ?? "";
}

/**
 * Sous quelle clé la commande est tenue : le token, ou pour une commande partagée (`shared`, Lumières dansantes) le sort —
 * l'effet de concentration qui tient les objets, à défaut l'item. Une clé sans point : c'est un chemin de flag.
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

/** L'état de la commande de cet objet, tel qu'écrit (peut dater d'un autre tour). */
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
 * Ce que coûterait ce geste maintenant, et l'état qui en résulterait.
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
  // `free` (Invocation d'animaux : « quand vous vous déplacez à votre tour, vous pouvez aussi déplacer la meute ») : rien à payer.
  return { combatant, ownTurn: isOwnTurn(combatant), pay: (pay === "free") ? null : pay, next };
}

/** F5 brick 7, `moveWith: "caster"` (Conjure Constructs: « when you move on your turn »): has the caster moved this turn? */
export function casterMoved(pilot) {
  const caster = summonerToken(pilot);
  if ( !caster ) return true;
  const { spent, excluded } = historyCosts(caster);
  return (spent + excluded) > 0;
}

/** Distance d'une commande, dans l'unité de la grille. */
export function commandDistance(pilot, factors) {
  const units = pilot.token.parent?.grid.units ?? pilot.rule.units;
  return lengthIn(pilot.rule.distance, pilot.rule.units, units, factors);
}

/**
 * Les activités qu'une commande fait jouer à l'objet : celles de ses items dont l'activation est celle d'une commande
 * (l'action Bonus), qui visent autre chose que l'objet lui-même.
 * @returns {Activity[]}
 */
export function commandActivities(pilot, { self=false }={}) {
  const out = [];
  for ( const item of pilot.token.actor?.items ?? [] ) {
    for ( const activity of item.system.activities ?? [] ) {
      if ( activity.activation?.type !== pilot.rule.cost ) continue;
      if ( !["attack", "save", "damage", "heal", "utility"].includes(activity.type) ) continue;
      if ( (activity.range?.units === "self") !== self ) continue;
      // Un utilitaire qui vise ailleurs (« Move » de l'Œil magique) n'est pas une action contre une créature : le
      // déplacement de l'objet se fait au clic.
      if ( !self && (activity.type === "utility") ) continue;
      out.push(activity);
    }
  }
  return out;
}

/** Libellé d'une commande : l'item, et l'activité s'il en a plusieurs (« Grasping Hand (Crush) »). */
export function commandLabel(activity) {
  const item = activity.item;
  return ((item.system.activities?.size ?? 0) > 1) && activity.name ? `${item.name} (${activity.name})` : item.name;
}

/** Ce que l'objet fait autour de lui (`summon.pulse`) : la règle et l'activité de son item, ou null. */
export function pulseOf(tokenDoc) {
  const item = summonItemOf(tokenDoc);
  const rule = summonRuleOf(item)?.pulse ?? null;
  if ( !rule ) return null;
  // §164 : plusieurs identifiants possibles (Invocation d'élémentaire : un item par élément).
  const own = tokenDoc.actor?.items.find(i => [rule.item].flat().includes(identifierOf(i).id));
  const activity = own?.system.activities?.find(a => ["save", "attack", "damage"].includes(a.type)) ?? null;
  return activity ? { rule, activity } : null;
}

/** L'objet n'occupe-t-il pas son espace (Main de Bigby) ? */
export function isIntangible(tokenDoc) {
  const pilot = pilotOf(tokenDoc);
  if ( pilot ) return pilot.rule.occupies === false;
  // §255 : un objet sans pilote (piège posé, `flags.dnd5e-combat.object`) n'occupe pas son espace — ni il ne gêne, ni il n'est gêné.
  return isObjectToken(tokenDoc);
}

/**
 * L'activité du SORT qui commande ses objets (« Move Lights » de Lumières dansantes : utilitaire à l'action Bonus) : son
 * utilisation ouvre la commande du tour au lieu d'être une dépense à part. Rend le pilote d'un des objets sur la scène
 * du lanceur, ou null.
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
 * §502 (B22) : le token d'une invocation de `actor` sur la scène `scene`, vers laquelle tirer (`move { toward: "summon" }`) ou qui tient
 * une empoignade (`grapples.by: "summon"`) : de préférence une invocation de cet item (`flags.dnd5e.summon.origin` = son uuid), sinon
 * n'importe laquelle de l'acteur (la Liane avide d'un monstre est lancée par la copie du sort, l'attaque vient d'un autre item) ; la plus
 * proche de `near` s'il y en a plusieurs. null sans invocation. A token placed « without DAS » is never the one (SUI-83).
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

/** Le combattant d'un objet piloté joue-t-il ? Non : il agit pendant le tour de son lanceur. */
export function isPilotedCombatant(combatant) {
  return !!combatant?.token && !!pilotOf(combatant.token);
}

/**
 * §38.2 : Troc du filou — depuis l'illusion ou depuis son lanceur, la paire qui peut échanger sa place maintenant : le lanceur porte un
 * item `transpose` qui vise l'item de l'invocation (identifiant), et la règle du tour le permet (core/summons/pilot.mjs, `canTranspose`).
 * `createdTurn` / `transposedTurn` : drapeaux de l'illusion (tour de sa création, tour du dernier échange). null sinon.
 * @param {TokenDocument} token  L'illusion, ou le lanceur.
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