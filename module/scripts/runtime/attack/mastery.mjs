/**
 * Bottes d'arme (SPEC §21). dnd5e 6 note la botte employée sur le message d'attaque ; le moteur en tire les conséquences.
 *
 *  - On the active GM, once the attack is settled and its damage applied (`dnd5e-combat.resolution`): Graze (damage equal to the
 *    modifier, on a miss), Push (10 ft), Topple (Constitution save, Prone on a failure) and Slow (a mark) — these three only when the
 *    attacker chooses to (§655, #358: "you can") —, and the Sap and Vex marks (engine effects, adapter/attack/mastery.mjs).
 *  - Les marques donnent leur Avantage / Désavantage au jet (adapter/engine/triggers.mjs, `declaredAttackModifiers`), tombent au jet
 *    qu'elles concernent (message d'attaque), ou à leur heure : Sape et Ralentissement au début du prochain tour de l'attaquant,
 *    Ouverture à la fin de son prochain tour.
 *  - Enchaînement : la visée de la seconde attaque s'ouvre chez l'auteur (ui/pointer.mjs, sans coût : `cost: "free"`, drapeau
 *    `cleave`) ; ses dégâts se lancent sans le modificateur positif ; une fois par tour de combat.
 *  - Coup double : budget du tour (core/turn/turn.mjs).
 *  - Renversement : la sauvegarde d'un PJ s'ouvre chez son joueur s'il est connecté (requête `toppleSave`), sinon le MJ la lance.
 * Limite : l'annulation d'une attaque ne défait pas ce que la botte a fait.
 * §727 (#372): a weapon's own mastery granted by its content (`ownMastery`), and a thrown weapon that vanishes (`vanishes`).
 */

import { MODULE_ID } from "../../constants.mjs";
import { fromTrusted } from "../../core/engine/requests.mjs";
import { STEPS } from "../../core/engine/action.mjs";
import { masteryEffect, grazeDamage, toppleDC, cleaveModifier, markExpires } from "../../core/attack/mastery.mjs";
import { masteryOf, attackModOf, marksOn, markData, markModifiers, standingMasteryOf, storeStanding, masteryLabel, ownMasteryOf,
  vanishesAfterAttack } from "../../adapter/attack/mastery.mjs";
import { tokenOf } from "../../adapter/engine/facts.mjs";
import { currentTurnKey, combatSceneActors, speakerTokenOf, turnKeyAt } from "../../adapter/turn/turn.mjs";
import { pushAway } from "../../adapter/movement/movement.mjs";
import { readUnitFactors } from "../../adapter/movement/units.mjs";
import { askChoice } from "../../adapter/engine/choices.mjs";
import { askDistance } from "../engine/engine-commands.mjs";
import { inflict } from "../../adapter/damage/retaliation.mjs";
import { conditionImmunitiesOf } from "../../adapter/engine/facts.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { rollerFor } from "../../adapter/spells/concentration.mjs";
import { closeRollDialogAfter } from "../../adapter/table/dialogs.mjs";
import { queryPlayer, waitLabel } from "../../adapter/table/player-wait.mjs";
import { endOnDamageDealt } from "../effects/breaks.mjs";
import { route } from "../router.mjs";
import { enqueue } from "../queue.mjs";
import { log, loc, notice, logQuiet } from "../shared.mjs";

/** §222 : la sauvegarde du Renversement demandée au joueur de la cible. */
export const TOPPLE_QUERY = `${MODULE_ID}.toppleSave`;
const TOPPLE_TIMEOUT_MS = 40000;

/** La clé du tour de combat en cours (« combat.round.tour »), ou null hors combat. */
const turnKey = () => currentTurnKey();

/** Propriétés physiques de l'arme que garde une part de dégâts (magique, argentée, adamantine). */
const physical = weapon => Array.from(weapon?.system?.properties ?? []).filter(p => CONFIG.DND5E.itemProperties[p]?.isPhysical);

/* -------------------------------------------- */
/*  Après l'attaque                             */
/* -------------------------------------------- */

const seen = new Set();

/** Une seule file pour tout ce qui pose ou retire une marque : deux retraits du même effet feraient une erreur du cœur. */
const MARKS = "mastery:marks";

async function mark(kind, source, target, weapon) {
  const onSource = ["vex", "studied"].includes(kind);
  const bearer = onSource ? source : target;
  // Ralentissement : « la réduction ne dépasse pas 3 m » — une seule marque ; Ouverture, Attaques avisées : une par cible.
  const old = marksOn(bearer.actor, kind).filter(e => !onSource || (e.getFlag(MODULE_ID, "mastery").target === target.uuid));
  // Une ancienne marque peut tomber en même temps (consommée par ce jet d'attaque : runtime ci-dessous) — on n'y tient pas.
  const ids = old.map(e => e.id).filter(id => bearer.actor.effects.has(id));
  if ( ids.length ) await bearer.actor.deleteEmbeddedDocuments("ActiveEffect", ids);
  await bearer.actor.createEmbeddedDocuments("ActiveEffect", [markData(kind, { source, target, weapon, turnKey: turnKey() })]);
  notice(bearer, loc(`Botte.Retour.${kind}`), onSource ? "gain" : "ended");
  log(`mastery ${kind}: ${bearer.name} marked (${weapon?.name})`);
}

async function graze(attackMessage, source, target, weapon) {
  const n = grazeDamage(attackModOf(attackMessage));
  if ( !n ) return log(`Graze: zero modifier, nothing against ${target.name}`);
  const type = Array.from(weapon?.system?.damage?.base?.types ?? [])[0] ?? "bludgeoning";
  const logged = await inflict({
    step: { formula: String(n), damageType: type }, item: weapon, targetUuid: target.uuid, properties: physical(weapon),
    speaker: ChatMessage.implementation.getSpeaker({ token: source }),
    flavor: loc("Botte.Carte.graze", { weapon: weapon?.name ?? "", name: target.name }),
    flags: { mastery: { kind: "graze", target: target.uuid, amount: n } }
  });
  log(`Graze: ${target.name} takes ${n} ${type}${logged ? ` (HP ${logged.before?.value} -> ${logged.after?.value})` : ""}`);
  await endOnDamageDealt(source, [logged]);   // #487: a miss that wounds is damage dealt (Psychic Veil)
}

/**
 * §655 (#358): Push, Topple and Slow are the attacker's choice ("you can"). The question opens for whoever plays the attacker (its
 * connected player, else the GM), with the combat windows' timer; the GM can answer in their place (askChoice). Without an answer in
 * time, the first option (apply) is taken, as for every timed choice. Returns true when the attacker uses the mastery.
 * @param {"Renversement"|"Ralentissement"} key  The lang key of the question.
 */
async function attackerChooses(key, source, target, weapon, data={}) {
  const answer = await askChoice(source.actor, {
    actor: source.actor.uuid, item: weapon?.name ?? "",
    prompt: loc(`Botte.${key}.Question`, { name: target.name, ...data }),
    options: [{ id: "yes", label: loc(`Botte.${key}.Oui`) }, { id: "none", label: loc(`Botte.${key}.Non`) }]
  });
  return answer?.id === "yes";
}

/**
 * Push, "you can push the creature up to 10 feet": ONE question offers 10 feet, each square, then no push (§714, #358 step 3a — the
 * distance question of the other "up to" pushes). No answer in time: 10 feet.
 */
async function push(source, target) {
  const distance = await askDistance(source, target, { mode: "push", distance: 10, units: "ft" });
  if ( !(distance > 0) ) return log(`Push: ${source.name} does not push ${target.name}`);
  const { cells, wanted } = await pushAway(source, target, { distance, units: "ft" }, readUnitFactors());
  log(`Push: ${target.name} pushed ${cells} square(s) out of ${wanted}`);
}

/** §655 (#358): Slow, "you can reduce its Speed by 10 feet": asked, then the mark (no stacking beyond 10 feet: `mark`). */
async function slow(source, target, weapon) {
  if ( !(await attackerChooses("Ralentissement", source, target, weapon)) ) return log(`Slow: ${source.name} does not slow ${target.name}`);
  await mark("slow", source, target, weapon);
}

/**
 * La sauvegarde de Constitution du Renversement, sur ce client : fenêtre du jet (`configure`, fermée au délai des fenêtres de combat,
 * puis lancée seule) ou sans fenêtre. Rend le total, ou null sans jet.
 */
async function rollToppleSave({ token: uuid, dc, weapon, configure=false }, { user=null }={}) {
  // §472 : seul le MJ envoie cette requête dans le jeu ; d'un joueur, elle tombe (refus de sécurité, non forçable).
  if ( !fromTrusted(user) ) { console.warn(`${MODULE_ID} | topple query from ${user.name} refused: only a GM sends it`); return null; }
  const target = await fromUuid(uuid);
  const actor = target?.actor;
  if ( !actor ) return null;
  const roll = configure => actor.rollSavingThrow({ ability: "con", target: dc }, { configure },
    { data: { flavor: loc("Botte.Carte.topple", { weapon: weapon ?? "", name: target.name, dc }),
      flags: { [MODULE_ID]: { mastery: { kind: "topple", target: target.uuid, dc } } } } });
  const cancel = configure ? closeRollDialogAfter(actor, () => {}, null, { awaiting: "roll" }) : () => {};
  let rolls = await roll(configure);
  cancel();
  if ( !rolls?.length && configure ) rolls = await roll(false);
  const total = rolls?.[0]?.total;
  return Number.isFinite(total) ? total : null;
}

async function topple(attackMessage, source, target, weapon) {
  const dc = toppleDC(attackModOf(attackMessage), source.actor?.system?.attributes?.prof);
  // §655 (#358): "you can force the creature to make a Constitution saving throw": the attacker chooses first.
  if ( !(await attackerChooses("Renversement", source, target, weapon, { dc })) ) return log(`Topple: ${source.name} does not force ${target.name}'s save`);
  // §222 : un PJ dont le joueur est connecté lance sa sauvegarde chez lui ; sinon (PNJ, joueur absent, pas de réponse), ici.
  const payload = { token: target.uuid, dc, weapon: weapon?.name ?? "" };
  const userId = rollerFor(target.actor);
  const user = userId ? game.users.get(userId) : null;
  let total = null;
  if ( user && !user.isSelf ) total = await queryPlayer(user, TOPPLE_QUERY, { ...payload, configure: true },
    { timeout: TOPPLE_TIMEOUT_MS, actor: target.actor, label: waitLabel("Renversement", { dc }) }).catch(logQuiet);
  if ( !Number.isFinite(total) ) total = await rollToppleSave(payload);
  if ( !Number.isFinite(total) ) return;
  const saved = total >= dc;
  log(`Topple: ${target.name} ${saved ? "succeeds on" : "fails"} its Constitution saving throw (${total} vs DC ${dc})`);
  if ( saved || target.actor.statuses.has("prone") || conditionImmunitiesOf(target.actor).includes("prone") ) return;
  await target.actor.toggleStatusEffect("prone", { active: true });
}

/** §21 : Attaques avisées — chaque créature ratée par ce jet est marquée : l'Avantage au prochain jet contre elle. */
async function studied(resolution, source, item) {
  if ( !source?.actor?.items.some(i => contentOf(i).entry?.studiedAttacks === true) ) return;
  for ( const t of resolution.targets ?? [] ) {
    if ( t.hit !== false ) continue;
    const target = fromUuidSync(t.token, { strict: false });
    if ( target?.actor ) await mark("studied", source, target, item);
  }
}

async function onResolution(resolution) {
  if ( ![STEPS.DONE, STEPS.MISSED].includes(resolution?.step) || !resolution.plan?.attack || seen.has(resolution.id) ) return;
  const attackMessage = game.messages.get(resolution.attack?.messageId ?? "");
  if ( !attackMessage ) return;
  seen.add(resolution.id);
  const source = speakerTokenOf(attackMessage);
  const activity = fromUuidSync(resolution.activity, { strict: false });
  const weapon = activity?.item ?? null;
  if ( !source?.actor || !weapon ) return;
  await studied(resolution, source, weapon);
  const mastery = masteryOf(attackMessage);
  if ( !mastery ) return;
  const mode = attackMessage.rolls?.[0]?.options?.attackMode ?? attackMessage.system?.mode ?? "";
  const melee = (activity.attack?.type?.value === "melee") && !mode.includes("thrown") && (mode !== "ranged");
  for ( const t of resolution.targets ?? [] ) {
    if ( (t.hit !== true) && (t.hit !== false) ) continue;
    const target = fromUuidSync(t.token, { strict: false });
    if ( !target?.actor ) continue;
    const effect = masteryEffect(mastery, {
      hit: t.hit, damaged: (t.damage?.applied ?? 0) > 0, melee, size: target.actor.system.traits?.size ?? null,
      down: (target.actor.system.attributes?.hp?.value ?? 1) <= 0, cleaveSpent: true   // Enchaînement : chez l'auteur (ui/pointer.mjs)
    });
    if ( !effect ) continue;
    if ( effect === "graze" ) await graze(attackMessage, source, target, weapon);
    else if ( effect === "push" ) await push(source, target);
    else if ( effect === "topple" ) await topple(attackMessage, source, target, weapon);
    else if ( effect === "slow" ) await slow(source, target, weapon);
    else await mark(effect, source, target, weapon);
  }
}

/* -------------------------------------------- */
/*  Les marques : consommées au jet, retirées à leur heure  */
/* -------------------------------------------- */

async function onAttackRolled(message) {
  const source = speakerTokenOf(message);
  if ( !source?.actor ) return;
  const removed = new Set();
  for ( const t of message.system?.targets ?? [] ) {
    const target = fromUuidSync(t.token, { strict: false });
    for ( const effect of markModifiers(source, target).consumed ) {
      if ( removed.has(effect.uuid) ) continue;
      removed.add(effect.uuid);
      const actor = effect.parent;
      if ( !actor?.effects?.has(effect.id) ) continue;   // déjà retirée (reposée par la botte d'un coup précédent)
      await actor.deleteEmbeddedDocuments("ActiveEffect", [effect.id]);
      log(`mastery: "${effect.name}" used up by ${source.name}'s roll`);
    }
  }
}

async function expire(combat, combatantId, moment, key) {
  if ( !combatantId ) return;
  for ( const actor of combatSceneActors(combat) ) {
    const gone = marksOn(actor).filter(e => {
      const m = e.getFlag(MODULE_ID, "mastery");
      return markExpires(m.kind, { moment, sourceTurn: m.combatant === combatantId, turnKey: key, placedOn: m.placedOn });
    });
    if ( !gone.length ) continue;
    const ids = gone.map(e => e.id).filter(id => actor.effects.has(id));
    if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
    log(`mastery: ${gone.map(e => e.name).join(", ")} removed ${moment === "turnStart" ? "at the start" : "at the end"} of the turn`);
  }
}

function onTurnChange(combat, prior, current) {
  // `prior` : le tour qui s'achève (sa clé : combat, round, tour d'alors) ; `current` : celui qui commence.
  const priorKey = turnKeyAt(combat, prior);
  return enqueue(MARKS, async () => {
    await expire(combat, prior?.combatantId, "turnEnd", priorKey);
    await expire(combat, current?.combatantId, "turnStart", null);
  });
}

/* -------------------------------------------- */
/*  Enchaînement                                */
/* -------------------------------------------- */

/** Sur le client de l'auteur : la seconde attaque d'Enchaînement se lance sans le modificateur de caractéristique positif. */
function onPreRollDamage(config, dialog, message) {
  const origin = foundry.utils.getProperty(message ?? {}, "data.system.origin");
  if ( !origin || !game.messages.get(origin)?.getFlag(MODULE_ID, "cleave") ) return true;
  for ( const roll of config.rolls ?? [] ) {
    if ( !roll.base || !roll.data || !((roll.data.mod ?? 0) > 0) ) continue;
    roll.data = { ...roll.data, mod: cleaveModifier(roll.data.mod) };
  }
  log("Cleave: damage without the ability modifier");
  return true;
}

/** La seconde attaque d'Enchaînement est faite : « une fois par tour ». */
async function onCleaveUsed(message) {
  const actor = message.getAssociatedActor?.();
  const key = turnKey();
  if ( actor && key ) await actor.setFlag(MODULE_ID, "cleaveTurn", key);
}

/* -------------------------------------------- */
/*  Standing mastery per weapon (§537, #160)    */
/* -------------------------------------------- */

/**
 * §537 : on every attack roll (`dnd5e.preRollAttackV2`, before the configuration window, which dnd5e skips with fast attacks), the
 * weapon's standing choice becomes `config.mastery`; dnd5e reads it in `_buildAttackConfig` (documents/activity/attack.mjs) and records
 * it on the attack message (`system.mastery`), which the rest of this file plays. dnd5e has already set `config.mastery` to its default
 * (the weapon's own, or the last one used) before this hook, so the standing choice always replaces it. With fast attacks off, dnd5e's
 * window still shows its mastery list (decided before the hook): a one-attack change stays possible there (not played in game).
 */
function onPreRollAttack(config) {
  const item = config?.subject?.item;
  const mastery = standingMasteryOf(item);
  if ( !mastery ) return ownMastery(config, item);
  config.mastery = mastery;
  log(`standing mastery: ${item.name} attacks with ${mastery}`);
  return true;
}

/**
 * §727 (#372): a weapon whose own mastery its content grants (Psychic Blade: "you can use this property", Vex, without Weapon
 * Mastery) attacks with it. Set before the roll, as the standing mastery: dnd5e writes it on the attack message (`system.mastery`),
 * its card shows it, and `onResolution` plays it. The user's decision (2026-12-16): applied without a question.
 */
function ownMastery(config, item) {
  const own = ownMasteryOf(item);
  if ( !own || config.mastery ) return true;
  config.mastery = own;
  log(`own mastery: ${item.name} attacks with ${own}`);
  return true;
}

/**
 * §727 (#372): a thrown weapon that vanishes after the attack (Psychic Blade) is not spent. dnd5e takes one unit of a thrown weapon
 * without the Returning property: it builds `ammoUpdate` and passes it to `dnd5e.rollAttackV2` before writing it
 * (documents/activity/attack.mjs, `rollAttack`); setting the quantity back to the current one leaves nothing to spend. Runs on the
 * client that rolls, the one that writes the quantity. Nothing lands either: neighbours read the same key (`api.content.of`).
 */
function onAttackRolledLocally(rolls, { subject, ammoUpdate }={}) {
  const item = subject?.item;
  if ( !ammoUpdate || !item || (ammoUpdate.id !== item.id) || !vanishesAfterAttack(item) ) return;
  ammoUpdate.quantity = item.system.quantity;
  ammoUpdate.destroy = false;
  log(`${item.name} vanishes after the attack: nothing spent`);
}

/**
 * §537 : store the standing mastery of a weapon (menu of the token or of the sheet), with feedback for the whole table. Returns the
 * mastery now used, or null when the weapon does not offer `choice`.
 * @param {Item5e} item
 * @param {string} choice   A mastery key among the weapon's options.
 */
export async function setStandingMastery(item, choice) {
  if ( !item?.isOwner ) return null;
  const used = await storeStanding(item, choice);
  const token = tokenOf(item.actor);
  if ( used === undefined ) {
    if ( token ) notice(token, loc("Botte.Permanente.Refus", { weapon: item.name }));
    return null;
  }
  if ( token ) notice(token, { key: "Botte.Permanente.Retour", data: { weapon: item.name, mastery: masteryLabel(used) } }, "gain",
    { all: true, action: "standingMastery", outcome: "success" });
  log(`standing mastery: ${item.actor?.name} - ${item.name} now uses ${used}`);
  return used;
}

export function registerMastery() {
  // Sur tous les clients : c'est celui du joueur de la cible qui lance sa sauvegarde.
  CONFIG.queries[TOPPLE_QUERY] = rollToppleSave;
  route(`${MODULE_ID}.resolution`, resolution => enqueue(MARKS, () => onResolution(resolution)),
    { executor: true, label: "weapon mastery not played" });
  route("createChatMessage", message => {
    if ( message.type === "attack" ) return enqueue(MARKS, () => onAttackRolled(message));
    if ( (message.type === "usage") && message.getFlag(MODULE_ID, "cleave") ) return onCleaveUsed(message);
  }, { executor: true, label: "weapon mastery: mark not used up" });
  route("combatTurnChange", onTurnChange, { executor: true, label: "weapon mastery: mark not removed" });
  route("dnd5e.preRollDamageV2", onPreRollDamage, { cancellable: true, label: "Cleave: modifier" });
  route("dnd5e.preRollAttackV2", onPreRollAttack, { cancellable: true, label: "standing mastery not applied" });
  route("dnd5e.rollAttackV2", onAttackRolledLocally, { label: "vanishing weapon spent by a throw" });
}
