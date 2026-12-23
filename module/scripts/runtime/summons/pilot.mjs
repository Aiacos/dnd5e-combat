/**
 * Objets pilotés (SPEC §16.15, B19) : Arme spirituelle, Sphère de feu, Main de Bigby. Le lanceur les commande pendant
 * SON tour ; une commande coûte son action Bonus et ouvre un déplacement borné plus une utilisation.
 *
 *  - tour sauté : l'objet se range au combat juste après son lanceur (§16.13), mais le cœur passe son tour
 *    (`combatTurn` / `combatRound`, avant l'écriture du combat, sur le client qui avance) ; filet sur le MJ actif ;
 *  - commande offerte au lancement (`onCast`), à la création du token ;
 *  - un déplacement de l'objet ouvre (et paie) la commande du tour, sur le MJ actif (`moveToken`) — le plafond et le
 *    tour sont tenus avant, sur le client de celui qui bouge (runtime/engine/actions.mjs) ;
 *  - son utilisation se paie avec le budget du lanceur (runtime/turn/turn.mjs, `pilotUsage`) ;
 *  - l'objet retiré (`endsSpell`) met fin à la concentration du sort.
 * Les écritures d'un même objet passent l'une après l'autre : un déplacement en plusieurs segments suivi d'une attaque
 * ne paie qu'une commande.
 */

import { MODULE_ID } from "../../constants.mjs";
import { actsFor } from "../../core/engine/requests.mjs";
import { spendUse } from "../../core/turn/turn.mjs";
import { spentMovement } from "../../core/movement/movement.mjs";
import { castCommand, nextPlayableTurn, travelAfter } from "../../core/summons/pilot.mjs";
import { INCAPACITATING } from "../../core/effects/conditions.mjs";
import { readBudget, writeBudget, isOwnTurn, distanceBetween, positionOf, turnKeyAt, currentTurnKey } from "../../adapter/turn/turn.mjs";
import {
  pilotOf, commandPlan, summonerCombatant, writeCommand, readCommand, turnKey, isPilotedCombatant, pulseOf, commandKey,
  summonerToken, summonsOfWith, beyondSpellRange
} from "../../adapter/summons/pilot.mjs";
import { pulseAgainst } from "../../adapter/areas/areas.mjs";
import { keepSummonItem, summonItemOf } from "../../adapter/summons/summon-item.mjs";
import { pendingFortitude } from "../../adapter/monsters/fortitude.mjs";
import { route } from "../router.mjs";
import { log, loc, notice, sleep, viaActiveGM } from "../shared.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { STEPS } from "../../core/engine/action.mjs";
import { enqueue } from "../queue.mjs";
import { isObjectToken } from "../../adapter/movement/bodies.mjs";
import { areEnemies } from "../../adapter/table/factions.mjs";
import { lengthIn } from "../../adapter/movement/units.mjs";
import { canSee } from "../../adapter/vision/vision.mjs";
import { arriving } from "./arrival.mjs";
import { cleanPrototype, freshSummon } from "../../adapter/summons/stale-marks.mjs";
import { budgetWritten } from "../turn/turn-reset.mjs";

/** Une écriture à la fois par objet. */
const queues = new Map();
export function serialized(tokenId, fn) {
  const run = (queues.get(tokenId) ?? Promise.resolve()).then(fn, fn);
  queues.set(tokenId, run.catch(() => {}));   // silent: chaining only, the previous step reports its own failure
  return run;
}

/**
 * Paie le geste s'il ouvre une commande, et écrit l'état de la commande. Rend ce qu'il faut pour une annulation :
 * le budget d'avant et d'après, l'état de commande d'avant.
 */
async function charge(pilot, gesture, cost=0) {
  const plan = commandPlan(pilot, gesture);
  const combatant = plan.combatant;
  if ( !combatant || !plan.next ) return null;
  const commandBefore = readCommand(combatant, pilot);
  const before = readBudget(combatant);
  let after = before;
  if ( plan.pay ) {
    after = spendUse(before, { cost: plan.pay, weaponAttack: false, usesSpellSlot: false }, { isOwnTurn: plan.ownTurn, attacksPerAction: 1 });
    await writeBudget(combatant, after);
    log(`${combatant.name}: ${plan.pay} (command from ${pilot.token.name})`);
  }
  await writeCommand(combatant, pilot, { ...plan.next, travelled: travelAfter(commandBefore, plan.next, { object: pilot.token.id, cost }) });
  return { combatant: combatant.id, before, after, command: { token: commandKey(pilot), before: commandBefore } };
}

/** L'utilisation d'une activité de l'objet (carte d'utilisation), sur le MJ actif : payée au budget du lanceur. */
export function pilotUsage(message, pilot) {
  return serialized(commandKey(pilot), async () => {
    const spent = await charge(pilot, "use");
    if ( spent ) await message.setFlag(MODULE_ID, "spent", spent);
  });
}

/** « Move Lights » utilisée (carte d'utilisation), sur le MJ actif : ouvre la commande de déplacement du tour. */
export function spellCommandUsage(message, pilot) {
  return serialized(commandKey(pilot), async () => {
    const spent = await charge(pilot, "move");
    if ( spent ) await message.setFlag(MODULE_ID, "spent", spent);
  });
}

/** Annulation avant tout jet : l'état de commande d'avant revient (le budget, lui, est rendu par runtime/turn/turn.mjs). */
export async function refundCommand(combatant, command) {
  if ( !combatant || !command?.token ) return;
  await combatant.setFlag(MODULE_ID, `commands.${command.token}`, command.before ?? { turn: "", paid: false, move: false, used: 0 });
}

/** L'objet piloté peut-il être renvoyé par ce client : il met fin au sort, et la concentration est à soi. */
export function canDismiss(tokenDoc) {
  const pilot = pilotOf(tokenDoc);
  if ( !pilot ) return false;
  // Sans concentration (Duplicité : le lanceur la congédie quand il veut, sans action) : le propriétaire du lanceur.
  if ( !tokenDoc.getFlag(MODULE_ID, "summonedBy") ) return pilot.summoner.isOwner;
  if ( !tokenDoc.getFlag(MODULE_ID, "endsSpell") ) return false;
  const effect = fromUuidSync(tokenDoc.getFlag(MODULE_ID, "summonedBy"), { strict: false });
  return !!effect?.isOwner;
}

export const DISMISS_QUERY = `${MODULE_ID}.dismissSummon`;

/** Côté MJ actif : retirer l'objet d'un lanceur que le demandeur possède. */
async function handleDismiss({ token: tokenUuid }, { user }={}) {
  const token = await fromUuid(tokenUuid);
  const pilot = token ? pilotOf(token) : null;
  if ( !pilot || (user && !pilot.summoner.testUserPermission(user, "OWNER")) ) return false;
  log(`${token.name} dismissed`);
  await token.delete();
  return true;
}

/** Une commande qui ne vise que l'objet (Main interposée) : son utilisation, comme un clic sur la fiche. */
export async function useCommand(tokenDoc, activity, event=null) {
  tokenDoc.object?.control({ releaseOthers: true });
  return activity.use({ ...(event ? { event } : {}) });
}

/**
 * Renvoyer l'objet (§16.15) : c'est mettre fin au sort. La concentration supprimée retire elle-même ses objets (MJ actif,
 * runtime/spells/concentration.mjs) — un joueur peut supprimer l'effet de son personnage, pas un token.
 */
export async function dismissPilot(tokenDoc) {
  if ( !tokenDoc.getFlag(MODULE_ID, "summonedBy") ) {
    // Pas de concentration à rompre : le token lui-même part, par le MJ actif (un joueur ne supprime pas de token).
    if ( !canDismiss(tokenDoc) ) return false;
    return viaActiveGM(DISMISS_QUERY, handleDismiss, { token: tokenDoc.uuid }, { fallback: false });
  }
  const effect = fromUuidSync(tokenDoc.getFlag(MODULE_ID, "summonedBy") ?? "", { strict: false });
  if ( !effect?.isOwner ) return false;
  log(`${tokenDoc.name} dismissed: ${effect.name} ended`);
  await effect.delete();
  return true;
}

/* -------------------------------------------- */

/** Un déplacement de l'objet pendant le tour de son lanceur ouvre la commande du tour (MJ actif). */
function onMoveToken(tokenDoc, movement) {
  const pilot = pilotOf(tokenDoc);
  if ( !pilot || (pilot.rule.leash && beyondSpellRange(pilot)) ) return;   // out of range: it vanishes (runtime/summons/leash.mjs)
  const moved = movement.passed?.waypoints ?? [];
  if ( !moved.length || moved.every(w => CONFIG.Token.movement.actions[w.action]?.teleport) ) return;
  const combatant = summonerCombatant(pilot);
  if ( !combatant || !isOwnTurn(combatant) ) return;   // replacé par le MJ hors du tour : rien à payer
  const { spent } = spentMovement(moved.map(w => ({ cost: w.cost, teleport: CONFIG.Token.movement.actions[w.action]?.teleport === true })));
  return serialized(commandKey(pilot), () => charge(pilot, "move", spent));
}

/**
 * The object created during its caster's turn: the command its casting offers (`onCast`). A token that already carries the engine's mark is
 * a copy (region teleport, cut and paste): nothing was cast, and the turn's command stays as it was paid.
 */
async function onCreateToken(tokenDoc) {
  const pilot = pilotOf(tokenDoc);
  if ( !pilot || tokenDoc.getFlag(MODULE_ID, "object") ) return;
  // Un objet piloté n'est pas un allié (Tactique de meute, adapter/engine/facts.mjs) ; l'illusion de la Duplicité a les traits
  // du lanceur (un double visuel de celui-ci, `mimic`).
  const update = { [`flags.${MODULE_ID}.object`]: true };
  const look = pilot.summon.mimic ? summonerToken(pilot) : null;
  if ( look?.texture?.src ) Object.assign(update, { "texture.src": look.texture.src, "ring.enabled": look.ring?.enabled ?? false,
    "ring.subject.texture": look.ring?.subject?.texture ?? null });
  const combatant = summonerCombatant(pilot);
  const ownTurn = !!combatant && isOwnTurn(combatant);
  // §38.2 : le tour de la création (Troc du filou : l'action Bonus qui crée l'illusion compte aussi).
  if ( ownTurn ) update[`flags.${MODULE_ID}.createdTurn`] = turnKey(combatant.combat);
  await tokenDoc.update(update);
  if ( !ownTurn ) return;
  const state = castCommand(pilot.rule.onCast, turnKey(combatant.combat));
  if ( !state ) return;
  await serialized(commandKey(pilot), () => writeCommand(combatant, pilot, state));
  log(`${tokenDoc.name}: command offered on cast (${pilot.rule.onCast})`);
}

/**
 * L'objet retiré de la scène (supprimé à la main, détruit) : si le sort le déclare (`endsSpell`), sa concentration prend
 * fin — sauf s'il en reste un autre du même sort. La concentration qui tombe retire elle-même ses objets
 * (runtime/spells/concentration.mjs) : l'effet est alors déjà parti, rien à faire ici. A token that goes to another scene (region teleport,
 * cut and paste) is created there, then deleted here: `replacements` says so, and the spell goes on.
 */
async function onDeleteToken(tokenDoc, { replacements }={}) {
  if ( replacements?.[tokenDoc.id] ) return;
  const effectUuid = tokenDoc.getFlag(MODULE_ID, "summonedBy");
  if ( !effectUuid || !tokenDoc.getFlag(MODULE_ID, "endsSpell") ) return;
  const others = game.scenes.some(s => s.tokens.some(t => (t.id !== tokenDoc.id) && (t.getFlag(MODULE_ID, "summonedBy") === effectUuid)));
  if ( others ) return;
  const effect = fromUuidSync(effectUuid, { strict: false });
  if ( !effect ) return;
  log(`${tokenDoc.name} removed: concentration ended (${effect.name})`);
  ui.notifications.info(loc("Pilote.FinDuSort", { name: tokenDoc.name, item: effect.name }));
  await effect.delete();
}

/**
 * Fin du tour d'une créature (§16.15, `summon.pulse`) : chaque objet qui agit autour de lui (Sphère de feu) la soumet à
 * son activité si elle est à `radius` ou moins — « toute créature qui termine son tour à 1,50 m de la sphère ». Le
 * lanceur compris ; pas l'objet lui-même. MJ actif.
 */
async function pulseAtTurnEnd(combat, prior) {
  const ended = combat.combatants.get(prior?.combatantId)?.token;
  if ( !ended?.actor || isPilotedCombatant(combat.combatants.get(prior.combatantId)) ) return;
  const key = turnKeyAt(combat, prior);   // la fin d'un tour appartient au tour qui s'achève
  for ( const source of ended.parent.tokens ) {
    const pulse = pulseOf(source);
    if ( !pulse || !(pulse.rule.on ?? ["turnEnd"]).includes("turnEnd") ) continue;
    if ( pulseReaches(source, pulse, ended) ) await pulseOnce(source, pulse, ended, "turnEnd", key);
  }
}

/**
 * §159 : début du tour d'une créature (`summon.pulse.on`) — `turnStart` : elle commence son tour à portée de l'invocation (Gardien
 * de la foi, Invocation d'élémentaire) ; `casterTurnStart` : c'est le tour du lanceur, l'invocation frappe UN ennemi à portée, le plus
 * proche (Chien de garde de Mordenkainen : « au début de votre tour, le chien tente de mordre un ennemi à 1,50 m de lui »). MJ actif.
 */
async function pulseAtTurnStart(combat, prior, current) {
  const combatant = combat.combatants.get(current?.combatantId);
  const started = combatant?.token;
  if ( !started?.actor || isPilotedCombatant(combatant) ) return;
  for ( const source of started.parent.tokens ) {
    const pulse = pulseOf(source);
    if ( !pulse ) continue;
    const on = pulse.rule.on ?? ["turnEnd"];
    if ( on.includes("turnStart") && pulseReaches(source, pulse, started) ) await pulseOnce(source, pulse, started, "turnStart");
    if ( on.includes("casterTurnStart") && (summonItemOf(source)?.actor === started.actor) ) {
      const near = source.parent.tokens.filter(t => pulseReaches(source, pulse, t) && pulseSeen(source, pulse, t))
        .sort((a, b) => distanceBetween(source, a).value - distanceBetween(source, b).value);
      if ( near.length ) await pulseOnce(source, pulse, near[0], "casterTurnStart");
      else log(`${source.name}: nobody within reach at ${started.name}'s turn start`);
    }
  }
}

/** Ce que l'objet frappe : pas lui-même, pas un mort, pas un objet piloté ; `affects: "enemy"` : les ennemis du lanceur. */
function pulseCanHit(source, pulse, token) {
  if ( (token === source) || !token.actor || token.hidden || isObjectToken(token) ) return false;
  if ( token.actor.statuses.has(CONFIG.specialStatusEffects.DEFEATED) ) return false;
  if ( pulse.rule.affects !== "enemy" ) return true;
  return areEnemies(pulseCaster(source) ?? source, token);
}

/**
 * Le token du lanceur d'une invocation sur sa scène, ou null. §159 : une invocation non pilotée (Chien de garde, Gardien de la foi)
 * juge les ennemis d'après son lanceur aussi — sa propre disposition est souvent neutre.
 */
function pulseCaster(source) {
  const pilot = pilotOf(source);
  if ( pilot ) return summonerToken(pilot);
  const owner = summonItemOf(source)?.actor;
  return (owner?.getActiveTokens?.(false, true) ?? []).find(t => t.parent === source.parent) ?? null;
}

/**
 * §368 : `seenBy: "caster"` — « une créature que vous voyez » (Invocation d'animaux) : le lanceur doit voir la créature, par la
 * vision du moteur (Invisible, ténèbres, brume, caché, plan Éthéré…). Sans token du lanceur sur la scène, il ne voit rien ;
 * une vision qui ne peut pas se juger ici (canevas absent : null) ne bloque pas.
 */
function pulseSeen(source, pulse, token) {
  if ( pulse.rule.seenBy !== "caster" ) return true;
  const caster = pulseCaster(source);
  if ( !caster ) return false;
  return canSee(caster, token) !== false;
}

/** La créature est-elle à portée de l'objet — à une position donnée de l'un ou de l'autre ? */
function pulseReaches(source, pulse, token, { posSource, posToken }={}) {
  if ( !pulseCanHit(source, pulse, token) || (source.parent !== token.parent) ) return false;
  let radius = lengthIn(pulse.rule.radius, pulse.rule.units, token.parent.grid.units);
  return distanceBetween(source, token, { posA: posSource, posB: posToken }).value <= radius + 1e-6;
}

const pulseTurnKey = () => currentTurnKey() ?? "hors-combat";

/** « Une créature ne fait cette sauvegarde qu'une fois par tour » : mémoire sur le token de l'objet. MJ actif. */
function pulseOnce(source, pulse, token, moment, turn=pulseTurnKey()) {
  return serialized(`pulse:${source.id}`, async () => {
    const memory = source.getFlag(MODULE_ID, "pulse");
    const hit = (memory?.turn === turn) ? memory.hit : [];
    if ( hit.includes(token.id) ) return;
    // Non vue : pas de sauvegarde, et son « une fois par tour » n'est pas dépensé.
    if ( !pulseSeen(source, pulse, token) ) return log(`${source.name}: ${token.name} not seen by the caster (${moment}), skipped`);
    await source.setFlag(MODULE_ID, "pulse", { turn, hit: [...hit, token.id] });
    log(`${source.name}: ${token.name} (${moment}, ${pulse.activity.item.name})`);
    await pulseAgainst(pulse.activity, source, token, moment);
  });
}

/**
 * Déplacements (MJ actif) : l'objet arrive à portée de créatures (`moves`), ou une créature arrive à portée d'un objet
 * (`enter`) — Invocation d'animaux : « chaque fois que la meute se déplace à 3 m d'une créature, et chaque fois qu'une
 * créature entre dans un espace à 3 m de la meute ».
 */
async function pulseOnMove(tokenDoc, movement) {
  const from = movement.origin ? positionOf(movement.origin) : null;
  if ( !from ) return;
  const own = pulseOf(tokenDoc);
  if ( own && (own.rule.on ?? []).includes("moves") ) {
    for ( const other of tokenDoc.parent.tokens ) {
      if ( !pulseReaches(tokenDoc, own, other) || pulseReaches(tokenDoc, own, other, { posSource: from }) ) continue;
      await pulseOnce(tokenDoc, own, other, "moves");
      // §403 : Sphère de feu — rouler sur une créature l'arrête pour le tour (`stopsOnContact`) : plus de commande de déplacement.
      if ( own.rule.stopsOnContact && (tokenDoc.getFlag(MODULE_ID, "stoppedOn") !== currentTurnKey()) ) {
        await tokenDoc.setFlag(MODULE_ID, "stoppedOn", currentTurnKey());
        log(`${tokenDoc.name}: rolled into ${other.name}, stops for this turn`);
        notice(tokenDoc, loc("Pilote.ArreteeCourt"), "reaction");
      }
    }
  }
  for ( const source of tokenDoc.parent.tokens ) {
    if ( source === tokenDoc ) continue;
    const pulse = pulseOf(source);
    if ( !pulse || !(pulse.rule.on ?? []).includes("enter") ) continue;
    if ( pulseReaches(source, pulse, tokenDoc) && !pulseReaches(source, pulse, tokenDoc, { posToken: from }) ) await pulseOnce(source, pulse, tokenDoc, "enter");
  }
}

/** §259: a summoned creature vanishes: a floating text and a sound for the whole table (§252), then its token (the core removes its combatant). */
export async function vanish(token, { reason="at 0 HP", text={ key: "Retour.Disparait" } }={}) {
  log(`${token.name} ${reason}: vanishes`);
  notice(token, text, "ended", { all: true, action: "spellEnds", outcome: "success" });
  if ( token.parent?.tokens?.has(token.id) ) await token.delete();
}

/** F8 C: a summoned creature at 0 HP whose item says it vanishes there (called once its fortitude save has failed). MJ actif. */
export async function vanishIfAtZero(actor) {
  const token = actor?.token ?? actor?.getActiveTokens?.(false, true)?.[0] ?? null;
  const origin = token ? summonItemOf(token) : null;
  if ( origin && contentOf(origin).entry?.summon?.vanishesAtZero && ((actor.system.attributes?.hp?.value ?? 1) <= 0) ) { await vanish(token); return true; }
  return false;
}

/**
 * §259 : Gardien de la foi — « le gardien disparaît quand il a infligé un total de 60 dégâts ». À chaque résolution d'une pulsation
 * (`areaTick.event: "pulse"`, adapter/areas/areas.mjs), les dégâts appliqués s'ajoutent au total noté sur son token ; le plafond
 * (`summon.vanishesAfterDamage`) atteint, il disparaît. MJ actif.
 */
async function onPulseResolution(resolution) {
  if ( resolution?.step !== STEPS.DONE ) return;
  const tick = game.messages.get(resolution.origin ?? "")?.getFlag(MODULE_ID, "areaTick");
  if ( tick?.event !== "pulse" ) return;
  const token = fromUuidSync(tick.source ?? "", { strict: false });
  const origin = token ? summonItemOf(token) : null;
  const cap = origin ? contentOf(origin).entry?.summon?.vanishesAfterDamage : null;
  if ( !cap || token.getFlag(MODULE_ID, "pulseCounted")?.includes?.(resolution.id) ) return;
  const dealt = (resolution.targets ?? []).reduce((sum, t) => sum + Math.max(0, Number(t.damage?.applied) || 0), 0);
  const total = (token.getFlag(MODULE_ID, "pulseDamage") ?? 0) + dealt;
  const counted = [...(token.getFlag(MODULE_ID, "pulseCounted") ?? []), resolution.id].slice(-20);
  log(`${token.name}: ${dealt} damage dealt, ${total}/${cap}`);
  if ( total >= cap ) return vanish(token);
  await token.update({ [`flags.${MODULE_ID}`]: { pulseDamage: total, pulseCounted: counted } });
}

/** The longest wait for the state 0 HP puts (Dead, Unconscious) before the token that vanishes there is deleted. */
const DOWNED_WAIT_MS = 1000;

/** At 0 HP, dnd5e or the engine writes Dead on the token: deleted at the same time, the server refuses that write (« undefined id »). */
async function downedWritten(actor) {
  for ( let waited = 0; (waited < DOWNED_WAIT_MS) && !["dead", "unconscious"].some(s => actor.statuses?.has(s)); waited += 50 ) {
    await sleep(50);
  }
}

/** L'objet tombé à 0 PV (`endsAtZero`, Main de Bigby : « si elle tombe à 0 point de vie, le sort prend fin »). MJ actif. */
async function onUpdateActor(actor, changes) {
  if ( foundry.utils.getProperty(changes, "system.attributes.hp.value") === undefined ) return;
  const token = actor.token ?? actor.getActiveTokens?.(false, true)?.[0] ?? null;
  // §402 : `vanishesWhenHurt` — elle disparaît dès qu'elle subit des dégâts (Monture fantôme : « si elle subit des dégâts, elle
  // disparaît ») ; apparue à pleins PV, des PV sous le maximum disent qu'elle en a subi.
  const hp = actor.system.attributes?.hp ?? {};
  const summoned = token ? summonItemOf(token) : null;
  if ( summoned && contentOf(summoned).entry?.summon?.vanishesWhenHurt && (Number(hp.value) < Number(hp.max)) ) return vanish(token);
  if ( (hp.value ?? 1) > 0 ) return;
  // §259 : « elle disparaît lorsqu'elle tombe à 0 point de vie » — le token et son combattant partent, le sort continue.
  const origin = summoned;
  // F8 C: a creature that rolls a fortitude save at 0 HP (Domestic Wonder) vanishes only once the save is failed (runtime/monsters/fortitude.mjs).
  if ( pendingFortitude(actor) ) return;
  const vanishes = !!(origin && contentOf(origin).entry?.summon?.vanishesAtZero);
  if ( !vanishes && !token?.getFlag(MODULE_ID, "endsAtZero") ) return;
  await downedWritten(actor);
  // Healed meanwhile (the GM takes the damage back): it stays.
  if ( (actor.system.attributes?.hp?.value ?? 1) > 0 ) return;
  if ( vanishes ) return vanish(token);
  const effect = fromUuidSync(token.getFlag(MODULE_ID, "summonedBy") ?? "", { strict: false });
  if ( !effect ) return;
  log(`${token.name} at 0 HP: ${effect.name} ends`);
  await effect.delete();
}

/** Le lanceur Neutralisé : ses invocations `endsIfIncapacitated` cessent (Duplicité). MJ actif. */
async function onIncapacitated(actor) {
  if ( !actor || !INCAPACITATING.some(s => actor.statuses?.has(s)) ) return;
  for ( const token of summonsOfWith(actor, "endsIfIncapacitated") ) {
    log(`${token.name}: ${actor.name} is Incapacitated, the summon ends`);
    await token.delete();
  }
}

/**
 * §305 (repasse C10) : le lanceur mort, ses invocations `vanishesWithCaster` disparaissent (Appel de destrier, Compagnon primitif,
 * Compagnon réanimé). MJ actif.
 */
async function onCasterDead(actor) {
  if ( !actor?.statuses?.has("dead") ) return;
  for ( const token of summonsOfWith(actor, "vanishesWithCaster") ) {
    log(`${token.name}: ${actor.name} is dead, the summon vanishes`);
    await vanish(token);
  }
}

export const REST_QUERY = `${MODULE_ID}.restSummons`;

/** §305 : côté MJ actif — au Repos long de l'acteur, ses invocations `endsOnLongRest` partent (Compagnon sauvage). */
async function handleRestSummons({ actor: actorUuid }, { user=null }={}) {
  const actor = await fromUuid(actorUuid ?? "");
  // §472 : d'un joueur, seulement les invocations de son propre acteur.
  if ( !actor || !actsFor(user, actor) ) { if ( actor ) console.warn(`${MODULE_ID} | restSummons query from ${user.name} refused: ${actor.name} is not theirs`); return false; }
  for ( const token of summonsOfWith(actor, "endsOnLongRest") ) {
    log(`${token.name}: ${actor.name} finished a Long Rest, the summon leaves`);
    await vanish(token);
  }
  return true;
}

function onRestCompleted(actor, result) {
  if ( !result?.longRest || !actor?.isOwner ) return;
  return viaActiveGM(REST_QUERY, handleRestSummons, { actor: actor.uuid }, { fallback: false });
}

/* ---- tour sauté ---- */

const skipsOf = combat => combat.turns.map(isPilotedCombatant);

/**
 * `combatTurn` / `combatRound` (client/documents/combat.mjs:285-294, 234-237, 313) : appelés avec les données de
 * l'écriture avant qu'elle parte, sur le client qui avance le combat. Le tour visé, s'il est celui d'un objet piloté,
 * passe au suivant (ou au précédent en reculant). Au bord du round, on laisse faire : le filet du MJ actif avance.
 */
function onCombatAdvance(combat, updateData, updateOptions) {
  if ( !Number.isInteger(updateData?.turn) ) return;
  const skip = skipsOf(combat);
  if ( !skip[updateData.turn] || skip.every(Boolean) ) return;
  const turn = nextPlayableTurn(skip, updateData.turn, (updateOptions?.direction ?? 1) < 0 ? -1 : 1);
  if ( (turn >= 0) && (turn < skip.length) ) updateData.turn = turn;
}

/** Filet (MJ actif) : le tour d'un objet piloté a quand même commencé (clic dans le suivi, bord du round). */
async function onTurnChange(combat, prior, current) {
  const combatant = combat.combatants.get(current?.combatantId);
  if ( !isPilotedCombatant(combatant) || skipsOf(combat).every(Boolean) ) return;
  const back = (current.round < prior?.round) || ((current.round === prior?.round) && (current.turn < prior?.turn));
  log(`${combatant.name}: piloted object, its turn is skipped`);
  await budgetWritten();
  if ( combat.combatant !== combatant ) return;   // someone moved the turn meanwhile
  if ( back ) await combat.previousTurn();
  else await combat.nextTurn();
}

export function registerPilot() {
  route("dnd5e.preSummonToken", (activity, _profile, config) => keepSummonItem(activity, config), { label: "summon: its item not kept" });
  route("dnd5e.summonToken", (_activity, _profile, data) => freshSummon(data), { label: "summon: another token's marks kept" });
  route("preUpdateActor", (_actor, changes) => cleanPrototype(changes), { label: "prototype token: a summon's marks kept" });
  route("combatTurn", onCombatAdvance, { label: "piloted object: turn skipped" });
  route("combatRound", onCombatAdvance, { label: "piloted object: turn skipped (round)" });
  route("combatStart", (combat, updateData) => onCombatAdvance(combat, updateData, { direction: 1 }), { label: "piloted object: turn skipped (start)" });
  route("combatTurnChange", onTurnChange, { executor: true, label: "piloted object: turn not skipped" });
  route("combatTurnChange", pulseAtTurnEnd, { executor: true, label: "summoned object: end of turn within range" });
  route("combatTurnChange", pulseAtTurnStart, { executor: true, label: "summoned object: start of turn within range" });
  route("updateActor", onUpdateActor, { executor: true, label: "piloted object: spell ends at 0 HP" });
  route(`${MODULE_ID}.resolution`, resolution => enqueue(`pulseCap:${resolution?.id}`, () => onPulseResolution(resolution)),
    { executor: true, label: "summoned object: damage cap not counted" });
  route("createToken", arriving(onCreateToken), { executor: true, label: "piloted object: command on cast" });
  route("moveToken", onMoveToken, { executor: true, label: "piloted object: command not paid" });
  route("moveToken", pulseOnMove, { executor: true, label: "summoned object: arriving within range" });
  route("deleteToken", onDeleteToken, { executor: true, label: "piloted object: spell not ended" });
  route("createActiveEffect", effect => onIncapacitated(effect.parent), { executor: true, label: "summon: ends on Incapacitated" });
  route("updateActiveEffect", effect => onIncapacitated(effect.parent), { executor: true, label: "summon: ends on Incapacitated" });
  CONFIG.queries[DISMISS_QUERY] = handleDismiss;
  // §305 : invocations qui suivent leur lanceur dans la mort, ou partent au Repos long.
  // #435: one death creates several effects; one pass at a time per caster, otherwise the same summon is removed twice.
  route("createActiveEffect", effect => enqueue(`casterDead:${effect.parent?.uuid}`, () => onCasterDead(effect.parent)),
    { executor: true, label: "summon: not removed with its dead caster" });
  CONFIG.queries[REST_QUERY] = handleRestSummons;
  route("dnd5e.restCompleted", onRestCompleted, { label: "summon: not dismissed at a Long Rest" });
}
