/**
 * §89 : dés de manœuvre joués à l'action Bonus (Maître de guerre).
 *
 *  - `pendingDie` `{ activity, against }` : utiliser l'activité PROMET son dé (la première part de dégâts, lue avec les données de
 *    l'acteur : « 1d8 ») au prochain jet de dégâts d'une attaque de l'auteur, dans ce tour — au corps à corps (`"melee"`, Fente :
 *    « si vous touchez d'une attaque au corps à corps ce tour-ci ») ou contre la créature désignée à l'utilisation (`"target"`, Feinte :
 *    « si cette attaque touche »). Promesse portée par l'acteur (`flags.dnd5e-combat.pendingDie`) ; ajoutée au jet de dégâts sur le
 *    client de l'auteur (`dnd5e.preRollDamageV2`, du type du premier jet), puis effacée. Contre une cible : une attaque ratée contre
 *    elle l'efface aussi (« votre prochain jet d'attaque ») — sur le MJ actif, à la résolution. Hors du tour où elle est née : rien.
 *  - `rolledAc` `{ activity, effect }` : utiliser l'activité lance le dé de son `roll` (Jeu de jambes évasif : « lancez le dé et
 *    ajoutez-le à votre CA jusqu'au début de votre prochain tour ») et pose l'effet de l'item sur l'auteur, le bonus de CA écrit
 *    dedans (l'effet de la donnée est vide).
 * Le dé lui-même est payé par la consommation de l'activité (un dé de supériorité), comme dnd5e le fait.
 *
 * §90, sur le MJ actif (il déplace et écrit pour d'autres que l'auteur) :
 *  - `sweep` (Balayage) : après un coup au corps à corps (arme, mains nues), l'auteur peut infliger le dé de l'activité, du type des
 *    dégâts du coup, à une autre créature à 1,50 m de la cible touchée et à son allonge, que le jet aurait touchée ; l'activité paie
 *    sans être utilisée (sa carte de dégâts toucherait sa propre cible).
 *  - `swapPlaces` (Chassé-croisé) : l'auteur et la créature visée, à 1,50 m, échangent leurs places — elle par une téléportation,
 *    lui par un pas (1,50 m de son déplacement), tous deux sans attaque d'opportunité ; `rolledAc.to: "choose"` : le dé à la CA de
 *    l'un ou de l'autre, au choix de l'auteur.
 *    Arcana lot 7 (F6): `swapPlaces.teleport` — a teleport swap, as far as the activity reaches, no movement spent, from a teleport
 *    activity (Benign Transposition, Fiendish Swap); no creature targeted: no swap (core/movement/swap.mjs).
 *  - `commandStrike` (Frappe commandée) : la créature visée reçoit l'ordre (`commanded` dans le budget de son tour : sa prochaine
 *    attaque d'arme ce tour-ci se paie par sa Réaction, runtime/turn/turn.mjs) et le dé promis à ses dégâts (`pendingDie`, `against: "any"`).
 *
 * §279, dégâts maximaux :
 *  - `maxDamage` `{ activity, weapons?, refundOnHit? }` : utiliser l'activité promet le maximum des dés à la prochaine attaque de l'auteur
 *    ce tour-ci avec une arme de ces genres (`weapons` : "unarmed" ou un type d'arme de dnd5e, adapter/engine/messages.mjs `weaponKind`) — la
 *    promesse est portée comme `pendingDie` (`flags.dnd5e-combat.maxDamage`) ; touchée, les dés du jet de dégâts valent leur maximum et,
 *    avec `refundOnHit`, les utilisations que l'activité a coûtées reviennent ; ratée, elle est perdue (sur le MJ actif, à la résolution).
 *  - `maxNextHit: true` : une créature qui porte un effet de l'item subit le maximum des dés de la prochaine attaque qui la touche, puis
 *    l'effet cesse (sur le MJ actif, à la résolution).
 */

import { MODULE_ID } from "../../constants.mjs";
import { STEPS } from "../../core/engine/action.mjs";
import { contentOf, identifierOf } from "../../adapter/content/content.mjs";
import { maximizeDice } from "../../core/health/max-dice.mjs";
import { weaponKind } from "../../adapter/engine/messages.mjs";
import { originItemOf, tokenOf } from "../../adapter/engine/facts.mjs";
import { currentTurnKey, combatantFor, readBudget, writeBudget, distanceBetween, historyCosts, speakerTokenOf } from "../../adapter/turn/turn.mjs";
import { placeItemEffect, placeRemoteEffect } from "../../adapter/effects/effects.mjs";
import { usesLeftFor } from "../../adapter/characters/inspiration.mjs";
import { payWithoutUse } from "../../adapter/engine/reactions.mjs";
import { askChoice } from "../../adapter/engine/choices.mjs";
import { movementCap } from "../engine/actions.mjs";
import { askAnyway } from "../turn/turn.mjs";
import { swapActivities, swapIssues } from "../../core/movement/swap.mjs";
import { lengthIn } from "../../adapter/movement/units.mjs";
import { isObjectToken } from "../../adapter/movement/bodies.mjs";
import { acceptedBeforeWalk, moveOnceDecided } from "../movement/move-gate.mjs";
import { exchangePlaces } from "../movement/exchange.mjs";
import { exchangeSpots } from "../../core/movement/exchange.mjs";
import { route } from "../router.mjs";
import { log, loc, notice, sleep, say, locEsc, logQuiet } from "../shared.mjs";

const FLAG = "pendingDie";
const MAX_FLAG = "maxDamage";

/**
 * Le bonus de CA d'un dé lancé (`rolledAc`) posé sur `recipient`. L'effet modèle de l'item (Manuel 2.2.0, vide dans la donnée) reçoit le
 * total. §438 : le Manuel 3.0.0 n'a plus d'effet sur l'item ; l'activité pointe douze effets « AC +N » de son compendium — celui dont le
 * bonus vaut le total est posé. Rien ne convient : rien (le joueur garde les boutons de la carte).
 * §669: the placed effect gets the activity's duration, as dnd5e gives it when it applies an effect itself
 * (`Activity#getAppliedEffectChanges`): "until the start of your next turn" is the activity's `sourceStart` expiry, the
 * compendium effects have none (the bonus stayed forever).
 */
async function placeAcBonus(activity, rule, recipient, total, name=null) {
  const own = await placeItemEffect(activity.item, rule.effect, recipient);
  if ( own ) {
    await own.update({ ...(name ? { name } : {}), "system.changes": [{ key: "system.attributes.ac.bonus", type: "add", value: String(total) }],
      ...activityDuration(activity, own) });
    return own;
  }
  for ( const ref of activity.effects ?? [] ) {
    if ( !ref?.uuid ) continue;
    const source = await fromUuid(ref.uuid).catch(logQuiet);
    const changes = source?.system?.changes ?? source?.changes ?? [];
    if ( !changes.some(c => (c.key === "system.attributes.ac.bonus") && (Number(c.value) === total)) ) continue;
    const placed = await placeRemoteEffect(activity.item, ref.uuid, recipient);
    const duration = placed ? activityDuration(activity, placed) : {};
    if ( !foundry.utils.isEmpty(duration) ) await placed.update(duration);
    return placed;
  }
  return null;
}

/** §669: the duration dnd5e would give `effect` when applying it from `activity` (empty when the effect has its own expiry). */
function activityDuration(activity, effect) {
  const changes = activity.getAppliedEffectChanges?.(effect) ?? {};
  return changes.duration ? { duration: changes.duration } : {};
}

/** La formule de la première part de dégâts de l'activité, lue avec les données de l'acteur. */
function dieOf(activity) {
  const part = activity?.damage?.parts?.[0];
  const raw = part?.custom?.enabled ? part.custom.formula : ((part?.number && part?.denomination) ? `${part.number}d${part.denomination}` : null);
  return raw ? Roll.replaceFormulaData(raw, activity.getRollData?.() ?? {}) : null;
}

async function onPostUse(activity, usageConfig, results) {
  const entry = activity?.item ? contentOf(activity.item).entry : null;
  const actor = activity?.actor;
  if ( !entry || !actor || !results ) return;
  const pending = (entry.pendingDie?.activity === activity.id) ? entry.pendingDie : null;
  if ( pending ) {
    const formula = dieOf(activity);
    const target = (pending.against === "target") ? (results.message?.system?.targets?.[0]?.token ?? Array.from(game.user.targets)[0]?.document?.uuid ?? null) : null;
    if ( formula ) {
      await actor.setFlag(MODULE_ID, FLAG, { item: activity.item.uuid, name: activity.item.name, formula, against: pending.against, target, turn: currentTurnKey() });
      log(`${activity.item.name}: +${formula} promised to the next hit ${pending.against === "target" ? "against the target" : "in melee"} this turn`);
    }
  }
  // §279 : la promesse du maximum (Coup de massue), avec ce que l'activité a coûté, pour le rendre sur un coup.
  if ( entry.maxDamage?.activity === activity.id ) {
    const refund = (activity.consumption?.targets ?? []).filter(t => t.type === "itemUses")
      .map(t => ({ item: t.target || activity.item.id, value: Number(t.value) || 1 }));
    await actor.setFlag(MODULE_ID, MAX_FLAG, { item: activity.item.uuid, name: activity.item.name, weapons: entry.maxDamage.weapons ?? null,
      refund: entry.maxDamage.refundOnHit ? refund : [], turn: currentTurnKey() });
    log(`${activity.item.name}: maximum damage promised to the next qualifying attack this turn`);
  }
  const rolled = ((entry.rolledAc?.activity === activity.id) && (entry.rolledAc.to !== "choose")) ? entry.rolledAc : null;
  if ( rolled && activity.roll?.formula ) {
    const roll = await new Roll(activity.roll.formula, activity.getRollData()).evaluate();
    await roll.toMessage({ speaker: ChatMessage.implementation.getSpeaker({ actor }), flavor: `${activity.item.name} : ${activity.roll.name || "CA"}` });
    // Après la résolution de l'utilitaire, qui pose l'effet de la donnée (vide) : on le remplace par le nôtre, le bonus écrit dedans.
    await sleep(1500);
    const effect = await placeAcBonus(activity, rolled, actor, roll.total);
    if ( effect ) log(`${activity.item.name}: +${roll.total} to ${actor.name}'s AC`);
  }
}

/** §279 : la promesse du maximum vaut-elle pour cette attaque (même tour, genre d'arme) ? */
function maxPromiseFits(promise, activity) {
  if ( !promise || (activity?.type !== "attack") ) return false;
  return !promise.weapons || promise.weapons.includes(weaponKind(activity));
}

/** §279 : les créatures visées portent-elles un effet d'un item `maxNextHit` ? Rend ces effets. */
function maxNextHitEffects(actor) {
  return (actor?.appliedEffects ?? []).filter(e => {
    const item = originItemOf(e);
    const rule = item ? contentOf(item).entry?.maxNextHit : null;
    // §372 : un id d'effet — seulement la copie de CET effet de l'item (`_stats.duplicateSource`, posée par placeItemEffect).
    return (rule === true) || (!!rule && [e._stats?.duplicateSource, e._stats?.compendiumSource].some(u => String(u ?? "").endsWith(`.ActiveEffect.${rule}`)));
  });
}

/** §279 : sur le client de l'auteur, au jet de dégâts d'un coup — les dés au maximum (Coup de massue, Mise en danger). */
function maximizeOnHit(config, message) {
  const activity = config?.subject;
  const actor = activity?.actor;
  if ( !actor || (activity.type !== "attack") || !config.rolls?.length ) return;
  const promise = actor.getFlag(MODULE_ID, MAX_FLAG);
  if ( promise && (promise.turn !== currentTurnKey()) ) actor.unsetFlag(MODULE_ID, MAX_FLAG).catch(logQuiet);
  const promised = promise && (promise.turn === currentTurnKey()) && maxPromiseFits(promise, activity);
  const targets = (foundry.utils.getProperty(message ?? {}, "data.system.targets") ?? [])
    .map(t => fromUuidSync(t.token, { strict: false })?.actor).filter(Boolean);
  const endangered = targets.length && targets.every(t => maxNextHitEffects(t).length);
  if ( !promised && !endangered ) return;
  for ( const roll of config.rolls ) roll.parts = (roll.parts ?? []).map(part => maximizeDice(part));
  log(`${activity.item?.name}: damage dice at their maximum (${promised ? promise.name : "next hit"})`);
  if ( !promised ) return;
  actor.unsetFlag(MODULE_ID, MAX_FLAG).catch(logQuiet);
  for ( const { item: id, value } of promise.refund ?? [] ) {
    // Une cible de consommation par identifiant (données de DDB Importer : « moxie ») plutôt que par id.
    const item = actor.items.get(id) ?? actor.items.find(i => identifierOf(i).id === id);
    const spent = Number(item?.system?.uses?.spent) || 0;
    if ( item && spent ) item.update({ "system.uses.spent": Math.max(0, spent - value) }).catch(logQuiet);
  }
}

function onPreRollDamage(config, dialog, message) {
  maximizeOnHit(config, message);
  const activity = config?.subject;
  const actor = activity?.actor;
  const pending = actor?.getFlag(MODULE_ID, FLAG);
  if ( !pending || !config.rolls?.length || (activity.type !== "attack") ) return true;
  if ( pending.turn !== currentTurnKey() ) { actor.unsetFlag(MODULE_ID, FLAG).catch(logQuiet); return true; }
  if ( (pending.against === "melee") && (activity.attack?.type?.value !== "melee") ) return true;
  // §90 : l'ordre de la Frappe commandée vaut pour une attaque avec une arme ou à mains nues.
  if ( (pending.against === "any") && !["weapon", "unarmed"].includes(activity.attack?.type?.classification) ) return true;
  if ( pending.against === "target" ) {
    const targets = foundry.utils.getProperty(message ?? {}, "data.system.targets") ?? [];
    if ( !targets.some(t => t.token === pending.target) ) return true;
  }
  const type = config.rolls[0]?.options?.type ?? null;
  config.rolls.push({ data: activity.getRollData(), parts: [pending.formula], options: { type, types: type ? [type] : [], properties: [] } });
  actor.unsetFlag(MODULE_ID, FLAG).catch(logQuiet);
  log(`${pending.name}: +${pending.formula} ${type ?? ""}`);
  return true;
}

/** Feinte : une attaque RATÉE contre la cible désignée éteint la promesse (« votre prochain jet d'attaque contre elle »). §90 : Balayage. */
async function onResolution(resolution) {
  // Une attaque qui rate tout le monde finit en MISSED, pas en DONE (core/engine/action.mjs, `afterVerdict`) : sans ce cas, la Feinte ratée
  // gardait son dé pour le coup suivant (vu le 2026-10-26, scénario `maitre-de-guerre`).
  if ( ![STEPS.DONE, STEPS.MISSED].includes(resolution?.step) || !resolution.plan?.attack ) return;
  const source = fromUuidSync(resolution.source ?? "", { strict: false });
  const actor = source?.actor ?? source;
  if ( actor?.items ) await sweep(resolution, actor, source?.actor ? source : tokenOf(actor));
  await settleMaxDamage(resolution, actor);
  const pending = actor?.getFlag?.(MODULE_ID, FLAG);
  if ( !pending || (pending.against !== "target") ) return;
  const missed = (resolution.targets ?? []).some(t => (t.token === pending.target) && (t.hit === false));
  if ( missed ) {
    await actor.unsetFlag(MODULE_ID, FLAG);
    log(`${pending.name}: the attack against the target missed, the die is lost`);
  }
}

/* -------------------------------------------- */
/*  §90 : Balayage, Chassé-croisé, Frappe commandée */
/* -------------------------------------------- */

const within = (a, b, value) => distanceBetween(a, b).value <= (value + 1e-6);

/** Balayage : le coup au corps à corps a touché ; une autre créature que le jet aurait touchée, à 1,50 m de la cible et à l'allonge. */
async function sweep(resolution, actor, attacker) {
  const attack = fromUuidSync(resolution.activity ?? "", { strict: false });
  if ( (attack?.type !== "attack") || (attack.attack?.type?.value !== "melee") || !["weapon", "unarmed"].includes(attack.attack?.type?.classification) ) return;
  const hit = (resolution.targets ?? []).find(t => t.hit === true);
  const total = resolution.attack?.roll?.total;
  const first = hit ? fromUuidSync(hit.token ?? "", { strict: false }) : null;
  if ( !first || !attacker || !Number.isFinite(total) ) return;
  for ( const item of actor.items ) {
    const rule = contentOf(item).entry?.sweep;
    const activity = rule ? item.system.activities?.get(rule.activity) : null;
    if ( !activity || !(usesLeftFor(activity) > 0) ) continue;
    const grid = first.parent.grid;
    const reach = attack.range?.reach ?? attack.item?.system?.range?.reach ?? 5;
    const units = attack.range?.units ?? attack.item?.system?.range?.units ?? "ft";
    const reachValue = (units === grid.units) ? reach : (grid.distance * reach / 5);
    const struck = new Set((resolution.targets ?? []).map(t => t.token));
    const candidates = first.parent.tokens.filter(t => t.actor && !isObjectToken(t) && (t !== first) && (t !== attacker) && !struck.has(t.uuid)
      && ((t.actor.system.attributes?.hp?.value ?? 0) > 0) && within(first, t, grid.distance) && within(attacker, t, reachValue)
      && (total >= (t.actor.system.attributes?.ac?.value ?? Infinity)));
    if ( !candidates.length ) return;
    const formula = dieOf(activity);
    const answer = await askChoice(actor, {
      actor: actor.uuid, item: item.name, prompt: loc("Balayage.Question", { item: item.name, formula, name: first.name }),
      options: [{ id: "no", label: loc("Balayage.Non") }, ...candidates.map(t => ({ id: t.uuid, label: t.name }))]
    });
    const victim = candidates.find(t => t.uuid === answer?.id);
    if ( !victim || !formula ) return;
    await payWithoutUse(activity);
    const type = resolution.damageRoll?.damages?.[0]?.type ?? Array.from(attack.item?.system?.damage?.base?.types ?? [])[0] ?? null;
    const roll = await new Roll(formula).evaluate();
    await roll.toMessage({ speaker: ChatMessage.implementation.getSpeaker({ actor }),
      flavor: loc("Balayage.Carte", { item: item.name, name: victim.name, type: CONFIG.DND5E.damageTypes?.[type]?.label ?? type ?? "" }),
      flags: { [MODULE_ID]: { sweep: { item: item.uuid, target: victim.uuid, amount: roll.total, type } } } });
    await victim.actor.applyDamage([{ value: roll.total, type }]);
    log(`${item.name}: ${roll.total} damage (${type}) to ${victim.name}`);
    return;
  }
}

/**
 * Arcana lot 7 (F6): how far a teleport swap reaches, in the scene's units — the activity's teleport distance (a teleport activity),
 * else its range; null when neither is a length (no limit).
 */
function swapReach(activity, scene) {
  const own = (activity?.type === "teleport") ? activity.teleport : null;
  const source = (own && Number.isFinite(Number(own.value)) && (Number(own.value) > 0)) ? own : activity?.range;
  const value = Number(source?.value);
  if ( !Number.isFinite(value) || (value <= 0) || !(source?.units in (CONFIG.DND5E.movementUnits ?? {})) ) return null;
  return lengthIn(value, source.units, scene.grid.units);
}

/**
 * Arcana lot 7 (F6): a teleport swap (`swapPlaces.teleport`) — both creatures teleport (`blink`: no movement spent, no opportunity
 * attack). No creature targeted: nothing (the activity's own teleport stays). Too far, or too large: the reason, and it can be forced.
 * True when done.
 */
async function teleportSwap(activity, rule, self, other) {
  if ( !other?.actor || (other === self) ) return false;
  const scene = self.parent;
  const reach = swapReach(activity, scene);
  const issues = swapIssues(rule, { distance: distanceBetween(self, other).value, reach, size: other.actor.system?.traits?.size ?? null,
    sizes: Object.keys(CONFIG.DND5E.actorSizes ?? {}) });
  if ( issues.length ) {
    const lines = issues.map(i => loc(`Echange.${i}`, { name: other.name, distance: Math.round((reach ?? 0) * 10) / 10, units: scene.grid.units,
      size: CONFIG.DND5E.actorSizes?.[rule.maxSize]?.label ?? rule.maxSize ?? "" }));
    if ( !(await askAnyway(`${activity.item.name} — ${other.name}`, lines, { actor: activity.actor, item: activity.item, token: self })) ) return false;
  }
  if ( !(await exchangePlaces(self, other)) ) { log(`${activity.item.name}: the teleport swap of ${self.name} and ${other.name} did not happen`); return false; }
  log(`${activity.item.name}: ${self.name} and ${other.name} swap places (teleport)`);
  return true;
}

/**
 * Chassé-croisé : les places échangées ; true si c'est fait. On the active GM: `forPlayer`, a player used it. The author moves first, once
 * every refusal is answered: the other creature never gives its place for nothing. Of different sizes, they do not take each other's corner
 * (`exchangeSpots`). Places and adjacency are read at each try: the other creature may have moved while a window was open.
 */
export async function swapPlaces(item, self, other, { forPlayer=false }={}) {
  const grid = self.parent.grid;
  if ( !other || (other === self) || !within(self, other, grid.distance) ) { notice(self, loc("ChasseCroise.Loin", { item: item.name })); return false; }
  if ( combatantFor(self.actor) ) {
    const { spent, excluded } = historyCosts(self);
    if ( (movementCap(self) - spent - excluded) < (grid.distance - 1e-6) ) { notice(self, loc("ChasseCroise.Mouvement", { item: item.name })); return false; }
  }
  if ( !(await acceptedBeforeWalk(self, { forPlayer })) ) return false;   // MOV-183
  const at = t => { const p = t._source; return { x: p.x, y: p.y, elevation: p.elevation ?? 0, level: p.level ?? null }; };
  const box = t => ({ x: t._source.x, y: t._source.y, w: (t.width ?? 1) * grid.sizeX, h: (t.height ?? 1) * grid.sizeY });
  let from, spots;
  const path = () => {
    if ( !self.parent.tokens.get(other.id) || !within(self, other, grid.distance) ) { notice(self, loc("ChasseCroise.Loin", { item: item.name })); return null; }
    from = at(self);
    spots = exchangeSpots(box(self), box(other));
    return [{ ...at(other), ...spots.a, snapped: true }];
  };
  const options = { constrainOptions: { ignoreWalls: true, ignoreTokens: true }, [MODULE_ID]: { cleared: true } };
  if ( !(await moveOnceDecided(self, path, options)) ) { log(`${item.name}: ${self.name} did not move`); return false; }
  if ( (await other.move([{ ...from, ...spots.b, snapped: true, action: "blink" }], options)) === false ) {
    log(`${item.name}: ${other.name} did not move, ${self.name} goes back`);
    await self.move([{ ...from, snapped: true, action: "blink" }], options);
    return false;
  }
  log(`${item.name}: ${self.name} and ${other.name} swap places`);
  return true;
}

/** Chassé-croisé : le dé de l'activité, ajouté à la CA de l'auteur ou de l'autre. */
async function chosenAc(activity, rule, self, other) {
  const actor = activity.actor;
  if ( !activity.roll?.formula ) return;
  const roll = await new Roll(activity.roll.formula, activity.getRollData()).evaluate();
  await roll.toMessage({ speaker: ChatMessage.implementation.getSpeaker({ actor }), flavor: `${activity.item.name} : ${activity.roll.name || "CA"}` });
  const answer = (other?.actor && (other !== self)) ? await askChoice(actor, {
    actor: actor.uuid, item: activity.item.name, prompt: loc("ChasseCroise.Qui", { item: activity.item.name, n: roll.total }),
    options: [{ id: "self", label: self.name }, { id: "other", label: other.name }]
  }) : null;
  const recipient = (answer?.id === "other") ? other.actor : actor;
  const effect = await placeAcBonus(activity, rule, recipient, roll.total, `${activity.item.name} (+${roll.total})`);
  if ( !effect ) return;
  log(`${activity.item.name}: +${roll.total} to ${recipient.name}'s AC`);
}

/** Frappe commandée : l'ordre noté dans le budget de la créature visée, le dé promis à ses dégâts. */
async function commandStrike(activity, actor, ally) {
  if ( !ally?.actor || (ally.actor === actor) ) return;
  const formula = dieOf(activity);
  const turn = currentTurnKey();
  const combatant = combatantFor(ally.actor);
  if ( combatant ) await writeBudget(combatant, { ...readBudget(combatant), commanded: { turn, by: actor.uuid } });
  if ( formula ) await ally.actor.setFlag(MODULE_ID, FLAG, { item: activity.item.uuid, name: activity.item.name, formula, against: "any", target: null, turn });
  await say({ actor }, locEsc("FrappeCommandee.Carte", { item: activity.item.name, name: ally.name, formula: formula ?? "" }),
    { commandStrike: { item: activity.item.uuid, ally: ally.uuid } });
  notice(ally, loc("FrappeCommandee.Ordre", { item: activity.item.name }), "gain");
  log(`${activity.item.name}: ${ally.name} can attack with its Reaction (+${formula})`);
}

/** Sur le MJ actif : la carte d'utilisation d'une activité de Chassé-croisé ou de Frappe commandée. */
async function onUsageCard(message) {
  if ( message.type !== "usage" ) return;
  const activity = message.getAssociatedActivity?.();
  const entry = activity?.item ? contentOf(activity.item).entry : null;
  if ( !entry || !activity.actor ) return;
  const self = speakerTokenOf(message) ?? tokenOf(activity.actor);
  const other = fromUuidSync(message.system?.targets?.[0]?.token ?? "", { strict: false });
  if ( entry.commandStrike?.activity === activity.id ) await commandStrike(activity, activity.actor, other);
  const swaps = swapActivities(entry.swapPlaces).includes(activity.id) && !!self;
  // A teleport swap: the first creature targeted other than the user (Fiendish Swap targets two creatures, the vestige among them).
  const partner = () => (message.system?.targets ?? []).map(t => fromUuidSync(t?.token ?? "", { strict: false })).find(t => t && (t !== self)) ?? null;
  const swapped = !swaps ? true
    : (entry.swapPlaces.teleport ? await teleportSwap(activity, entry.swapPlaces, self, partner()) : await swapPlaces(activity.item, self, other, { forPlayer: message.author?.isGM === false }));
  if ( swapped && (entry.rolledAc?.activity === activity.id) && (entry.rolledAc.to === "choose") && self ) await chosenAc(activity, entry.rolledAc, self, other);
}

/**
 * §279, sur le MJ actif : une attaque ratée qui répondait à la promesse du maximum la perd ; une créature touchée qui portait un effet
 * `maxNextHit` le perd (son coup de maximum est passé).
 */
async function settleMaxDamage(resolution, actor) {
  const promise = actor?.getFlag?.(MODULE_ID, MAX_FLAG);
  const activity = fromUuidSync(resolution.activity ?? "", { strict: false });
  if ( promise && (resolution.step === STEPS.MISSED) && maxPromiseFits(promise, activity) ) {
    await actor.unsetFlag(MODULE_ID, MAX_FLAG);
    log(`${promise.name}: the attack missed, the promise is lost`);
  }
  if ( resolution.step !== STEPS.DONE ) return;
  for ( const t of resolution.targets ?? [] ) {
    if ( !t.hit ) continue;
    const target = fromUuidSync(t.token, { strict: false })?.actor;
    const gone = maxNextHitEffects(target).filter(e => e.parent === target).map(e => e.id);
    if ( gone.length ) {
      await target.deleteEmbeddedDocuments("ActiveEffect", gone);
      log(`${target.name}: maximum-damage mark spent`);
    }
  }
}

export function registerManeuverDice() {
  route("createChatMessage", onUsageCard, { executor: true, label: "maneuver: Bait and Switch or Commander's Strike not played" });
  route("dnd5e.postUseActivity", onPostUse, { label: "maneuver: promised die or AC not applied" });
  route("dnd5e.preRollDamageV2", onPreRollDamage, { cancellable: true, label: "maneuver: promised die" });
  route(`${MODULE_ID}.resolution`, onResolution, { executor: true, label: "maneuver: promised die not cleared" });
}
