/**
 * Les actions qu'un joueur commande à la souris ou au clavier (SPEC §11, étape 6 bis) — se
 * déplacer, sauter, engager une cible — et ce qui borne tout déplacement, quelle qu'en soit la
 * source : le plafond du tour et les attaques d'opportunité réglées AVANT de bouger.
 *
 * `ui/pointer.mjs` traduit les clics en appels d'ici ; il ne décide rien. Ici, rien n'est lu du
 * DOM : ce qu'une intention a d'optionnel (mode « lancer », jet sans dialogue) arrive en argument.
 * Rien n'est patché : `preMoveToken` est un hook public du cœur.
 */

import { mergeIssues } from "../../core/engine/forced.mjs";
import { MODULE_ID } from "../../constants.mjs";
import { movementAllowance } from "../../core/turn/turn.mjs";
import { footprintGap, chooseBasicAttack, dragMultiplierWith, dragAllowance } from "../../core/movement/movement.mjs";
import { combatantFor, readBudget, writeBudget, movementOf, speedOf, rangeOf, historyCosts, tokenCenter, positionOf, committedPosition, distanceBetween, currentTurnKey } from "../../adapter/turn/turn.mjs";
import { jumpCost, LANDING_DC } from "../../core/movement/jump.mjs";
import { jumpOptionsOf, landsOnDifficult } from "../../adapter/movement/jump.mjs";
import { groundUnder, boundsUnder } from "../../adapter/movement/altitude.mjs";
import { fallNow, fallingAloft } from "../movement/altitude.mjs";
import { overlapsVertically, verticalExtent, verticalGap } from "../../core/movement/space.mjs";
import { pilotOf, pilotOfActor, commandPlan, commandDistance, commandActivities, summonerToken, isIntangible, casterMoved, travelledInCommand } from "../../adapter/summons/pilot.mjs";
import { readUnitFactors, lengthIn } from "../../adapter/movement/units.mjs";
import { sharesSpaceWith } from "../../adapter/movement/space-sharing.mjs";
import { planPath, previewPath, walk, stopAllWalks, takeHalted, cellUnder, footprintOf, sizeOf, cellOf, stairsEntry, walkOptions } from "../../adapter/movement/movement.mjs";
import { lineOfSightThrough } from "../../adapter/vision/vision.mjs";
import { perceives } from "../../adapter/vision/help-perceived.mjs";
import { victimsOf, sizeRankOf } from "../../adapter/attack/grapple.mjs";
import { grappleRulesOf } from "../../adapter/attack/grapple-rules.mjs";
import { basicActionOf, unarmedAttackOf } from "../../adapter/turn/basics.mjs";
import { cellsAtGap, footprintDistance } from "../../core/spells/orders.mjs";
import { fleeGaps, withdrawCells } from "../../core/spells/flee.mjs";
import { opportunityThreats, resolveOpportunity, splitForReady, movedByReaction } from "./reactions.mjs";
import { route } from "../router.mjs";
import { loc, notice, log, rolledAndShown } from "../shared.mjs";
import { shownName } from "../table/shown-name.mjs";
import { areEnemies } from "../../adapter/table/factions.mjs";
import { onTeleport } from "../movement/teleport.mjs";
import { askAnyway } from "../turn/turn.mjs";
import { attackForTurn, attackOfClick } from "../turn/second-attack.mjs";
import { onDashTemplate, onDashUsed } from "../movement/dash.mjs";
import { onPreMoveToken, noteWindward, acceptedBeforeWalk } from "../movement/move-gate.mjs";
import { identifierOf, withoutDasOf } from "../../adapter/content/content.mjs";
import { useWithoutDas } from "../table/vanilla.mjs";
import { samePlane } from "../../adapter/vision/plane.mjs";
import { enclosureBetween } from "../../adapter/engine/facts.mjs";
import { useDespiteAntimagic } from "../spells/antimagic.mjs";
import { openReached } from "../movement/door-reach.mjs";
export { afterTeleport, currentTeleport, selfTeleportOf, teleportClick, teleportSelf, teleportTo } from "../movement/teleport.mjs";
export { dashLimit, dashPreview, dashProblem, dashRefusal, dashStrike, dashTargets, lineDashOf, transpose } from "../movement/dash.mjs";

/* -------------------------------------------- */
/*  Ce que le tour permet                       */
/* -------------------------------------------- */

/**
 * Plafond de coût du tour (historique compris), ou Infinity hors combat. Un agrippeur qui traîne sa victime
 * (Agrippé, « Déplaçable ») paie double ce qui lui reste, sauf victime TP ou de deux crans plus petite.
 */
export function movementCap(token) {
  const pilot = pilotOf(token);
  if ( pilot ) return pilotCap(token, pilot);
  const combatant = token.actor ? combatantFor(token.actor) : null;
  if ( !combatant ) return Infinity;
  const movement = movementOf(combatant, readUnitFactors());
  if ( !movement ) return Infinity;
  const budget = readBudget(combatant);
  // §16.59 : un tour achevé par un ordre (Injonction : Rampe, Halte…) — plus un pas.
  if ( budget.stopped ) return movement.spent + historyCosts(token).excluded;
  // §17.2 : le cœur ne connaît que son historique ; la hauteur des escaliers et le relevé s'en retirent ici.
  // §208 : un saut fixe (9 m pour 3 m) rend la différence au plafond, comparé à l'historique du cœur qui compte toute la distance.
  // §403 : le surcoût de la Bourrasque (`windward`) s'en retire aussi.
  const cap = movementAllowance(budget, movement.speed) - (Number(budget.climbed) || 0) - (Number(budget.stood) || 0) + (Number(budget.jumped) || 0)
    - (Number(budget.windward) || 0);
  // Le plafond se compare à l'historique du CŒUR, qui compte aussi les téléportations (§16.10) : on les y rajoute.
  const excluded = historyCosts(token).excluded;
  const victims = victimsOf(token);
  if ( !victims.length ) return cap + excluded;
  // §281 : un agrippeur que le contenu grandit (Poids lourd) traîne sans surcoût une victime de sa taille ou plus petite.
  const rules = grappleRulesOf(token.actor);
  return dragAllowance(cap, movement.spent, dragMultiplierWith(sizeRankOf(token.actor), victims.map(v => sizeRankOf(v.actor)),
    { bonus: rules.bonus, freeUpTo: rules.dragFree })) + excluded;
}

/**
 * §16.15 : un objet piloté se déplace de la distance d'une commande, pendant le tour de son lanceur, si une commande est
 * ouverte ou si le lanceur peut encore la payer. Sinon il ne bouge plus (plafond = ce qu'il a déjà parcouru).
 */
export function pilotMove(token, pilot) {
  const plan = commandPlan(pilot, "move");
  if ( !plan.combatant ) return { cap: Infinity, issue: null };
  const { spent, excluded } = historyCosts(token);
  const stuck = issue => ({ cap: spent + excluded, issue });
  if ( !plan.ownTurn ) return stuck("PasSonTour");
  if ( (pilot.rule.moveWith === "caster") && !casterMoved(pilot) ) return stuck("LanceurImmobile");
  // §403 : Sphère de feu — « si vous la faites rouler sur une créature… la sphère s'arrête de bouger ce tour-ci » (runtime/summons/pilot.mjs).
  if ( token.getFlag?.(MODULE_ID, "stoppedOn") === currentTurnKey() ) return stuck("Arretee");
  if ( plan.pay && !((readBudget(plan.combatant)[plan.pay] ?? 0) > 0) ) return stuck((plan.pay === "action") ? "PasDeCommandeAction" : "PasDeCommande");
  return { cap: commandDistance(pilot, readUnitFactors()) - travelledInCommand(pilot, plan) + excluded, issue: null };
}

const pilotCap = (token, pilot) => pilotMove(token, pilot).cap;

/** Une autre créature (visible, non vaincue, dont on ne peut pas partager la case — §105) occupe-t-elle l'emprise du token à cette position ? */
export const occupiedAt = (token, position) => occupantsAt(token, position).length > 0;

/** The creatures in the way (same test as occupiedAt); MOV-170 asks who they are, not only whether there are some. */
export function occupantsAt(token, position) {
  // §16.15 : la Main de Bigby « n'occupe pas son espace » — ni elle ne gêne, ni elle n'est gênée.
  if ( isIntangible(token) ) return [];
  const mine = { ...cellOf(token, position), ...sizeOf(token) };
  // §192 : en trois dimensions — un grimpeur au-dessus d'une case occupée n'y est pas (tranche des pieds à la tête).
  const slice = positionOf({ ...token._source, ...position });
  const distance = token.parent.grid.distance;
  const defeated = CONFIG.specialStatusEffects.DEFEATED;
  // L'emprise d'abord (un calcul de cases), la tranche ensuite (une soustraction) : les tests qui lisent le contenu des objets
  // (intangible, espace partagé) ne visent que les tokens qui touchent la case. Dans l'ordre inverse, chaque pas d'une marche
  // coûtait ~16 ms sur l'Arène (mesuré le 2026-10-17).
  return token.parent.tokens.filter(other => (other !== token) && !other.hidden
    && (footprintGap(mine, footprintOf(other)) === 0) && overlapsVertically(slice, positionOf(other._source), distance)
    && !other.actor?.statuses?.has(defeated) && (other.object?.visible !== false) && !isIntangible(other) && !sharesSpaceWith(token, other));
}

/** Agrippé : Vitesse 0 (dnd5e la pose déjà) — le moteur le dit au lieu de « déplacement épuisé ». */
export const isGrappled = token => token.actor?.statuses?.has("grappled") === true;

/** Portée d'une activité en cases, pour un mode d'attaque. null : pas de portée à tenir (soi-même, illimitée). */
export function reachCells(activity, mode=null, against=null) {
  const range = rangeOf(activity, mode ?? "melee");
  // F6: a Help widened by `helpReach` (Harper Agent) is widened only against an enemy that sees or hears the helper; else it is the ordinary
  // touch Help (the helper walks next to the enemy).
  if ( range.helpReach?.perceived && against && !perceives(against.target, against.token) ) return { normal: 1, long: 1 };
  const grid = canvas.scene.grid;
  const toCells = value => {
    let v = lengthIn(value, range.units, grid.units);
    return Math.max(1, Math.floor((v / grid.distance) + 1e-6));
  };
  if ( ["self", "spec", "any"].includes(range.units) ) return null;
  if ( range.units === "touch" ) return { normal: 1, long: 1 };
  if ( !range.value ) return (activity.type === "attack") ? { normal: 1, long: 1 } : null;
  return { normal: toCells(range.value), long: toCells(range.long ?? range.value) };
}

/**
 * §192 (lot 2) : l'écart entre deux tokens en cases, en trois dimensions — la distance du moteur (`distanceBetween`, des pieds à la
 * tête, règle de diagonale de la scène) ramenée en cases : 0 superposés ou au contact vertical, 1 à une case (5 ft)… Le même compte
 * que `footprintGap` au sol, et une cible accrochée au plafond (pieds à 15 ft) compte ses 10 ft de vide. `positions` : `posA` / `posB`,
 * une position d'arrivée ou un point de passage.
 */
export function gapCells(a, b, positions={}) {
  const { value } = distanceBetween(a, b, positions);
  return Math.max(0, Math.round((value / a.parent.grid.distance) - 1e-6));
}

/** §192 : le vide vertical entre deux tokens (de la tête de l'un aux pieds de l'autre), en cases ; 0 quand leurs tranches se chevauchent. */
export function verticalGapCells(a, b, { posA, posB }={}) {
  const distance = a.parent.grid.distance;
  const pa = posA ? { ...committedPosition(a), ...posA } : committedPosition(a);
  const pb = posB ? { ...committedPosition(b), ...posB } : committedPosition(b);
  return verticalGap(verticalExtent(pa, distance), verticalExtent(pb, distance)) / distance;
}

/**
 * §192 : la cible est-elle hors d'atteinte par le seul vide vertical (au plafond, en vol) ? Alors aucune approche au sol n'y mène :
 * on ne marche pas pour se coller dessous. `reach` : l'allonge en cases (`reachCells`).
 */
export const tooHighFor = (token, target, reach) => !!reach && (verticalGapCells(token, target) > reach.normal + 1e-6);

/** Les attaques d'arme d'un acteur, et celle qu'un clic sur un ennemi déclenche. */
export function weaponAttacks(actor) {
  const out = [];
  for ( const item of actor?.items ?? [] ) {
    if ( item.type !== "weapon" ) continue;
    const activity = item.system.activities?.find(a => a.type === "attack");
    if ( !activity ) continue;
    const equipped = (actor.type === "npc") || (item.system.equipped === true);
    if ( !equipped ) continue;
    out.push({ id: activity.uuid, activity, melee: activity.attack?.type?.value !== "ranged", equipped, sort: item.sort ?? 0 });
  }
  return out;
}

/**
 * L'attaque que déclenche un clic sur un ennemi : l'arme de base, ou pour un objet piloté (§16.15) la première attaque
 * de ses commandes (« Move and Attack » de l'Arme spirituelle). #464: a weapon's Bonus Action attack, once the Attack action is used up with it.
 */
export function basicAttack(actor) {
  const weapon = chooseBasicAttack(weaponAttacks(actor));
  if ( weapon ) {
    const activity = attackForTurn(weapon.activity);
    return (activity === weapon.activity) ? weapon : { ...weapon, id: activity.uuid, activity };
  }
  const pilot = pilotOfActor(actor);
  // §241 : aucune arme équipée — l'attaque à mains nues (la main vide des jeux d'armes d'une interface).
  const activity = pilot ? commandActivities(pilot).find(a => a.type === "attack") : unarmedAttackOf(actor);
  return activity ? { id: activity.uuid, activity, melee: activity.attack?.type?.value !== "ranged" } : null;
}

/** Hostilité : factions, sinon dispositions (§181). Un objet piloté (disposition « secrète ») prend le camp de son lanceur. */
export function hostileTo(me, other) {
  const pilot = pilotOf(me);
  return areEnemies(pilot ? (summonerToken(pilot) ?? me) : me, other);
}

/** §225 : une créature d'un autre plan (Éthéré) ne peut être ni visée ni touchée — le refus en clair, ou null. */
export function planeRefusal(token, target) {
  if ( !target || (target === token) ) return null;
  if ( !samePlane(token, target) ) return loc("Retour.AutrePlan");
  // §232 : une sphère d'Otiluke entre les deux (l'un est dedans).
  const sphere = enclosureBetween(token.actor, target.actor);
  return sphere ? loc("Retour.Enferme", { item: sphere.name }) : null;
}

/* -------------------------------------------- */
/*  Actions                                     */
/* -------------------------------------------- */

/**
 * Les attaques d'opportunité d'abord, le déplacement ensuite (déjà contrôlé : preMoveToken ne redemande pas). `flags` : ce
 * que l'opération de déplacement porte en plus sous la clé du module (`follow`, §41.3), lisible dans `updateToken`.
 */
async function walkSafely(token, plan, flags={}) {
  if ( plan.waypoints.length ) {
    previewPath(token, null);
    if ( !flags.forcedMove && !flags.accepted && !pilotOf(token) ) {
      const accepted = await acceptedBeforeWalk(token, { ask: !flags.follow });   // MOV-183
      if ( !accepted ) return false;
      if ( accepted.length ) flags = { ...flags, accepted };
    }
    const threats = opportunityThreats(token, plan.waypoints, { explain: true });
    // §211 : une action préparée déclenchée en route — marcher jusqu'à la case où l'on arrive à portée, la laisser jouer, repartir
    // (la suite revue comme une nouvelle marche). Pas à travers un escalier : là, elle se joue avant, comme une attaque d'opportunité.
    const split = plan.waypoints.some(w => w.action === "displace") ? null : splitForReady(token, plan.waypoints, threats);
    if ( split ) {
      const start = { x: token._source.x, y: token._source.y };
      if ( !(await resolveOpportunity(token, split.before)) ) return false;
      if ( split.first.length && !(await walk(token, { ...plan, waypoints: split.first }, { cleared: true, ...flags })) ) return false;
      if ( !(await resolveOpportunity(token, [split.ready])) ) return false;
      if ( movedByReaction(token, split, start) ) return false;   // Arcana family 2: pushed away by the reaction (Repel)
      return split.rest.length ? walkSafely(token, { ...plan, waypoints: split.rest }, flags) : true;
    }
    if ( !(await resolveOpportunity(token, threats)) ) return false;
  }
  return walk(token, plan, { cleared: true, ...flags });
}

/**
 * MOV-183: a walk a reaction gives (no Opportunity Attack, `cleared`). It asks before the first step too, so that the reaction knows
 * whether its creature moved. false: given up, refused or interrupted.
 */
async function walkForReaction(token, plan) {
  const accepted = pilotOf(token) ? [] : await acceptedBeforeWalk(token);
  return !!accepted && walk(token, plan, { cleared: true, ...(accepted.length ? { accepted } : {}) });
}

/**
 * Aller au point cliqué, sur le niveau affiché — ou sur `level` (niveau de la scène), que seuls les scénarios passent
 * (runtime/testing/testing.mjs) : le MJ du scénario ne regarde pas forcément le niveau d'arrivée.
 */
export async function moveTo(token, point, { action=null, level=null, forced=false }={}) {
  // §412 (issue #44, lot 5) : Agrippé, déplacement épuisé — la fenêtre de légalité ; forcé, le trajet sans plafond, marqué `forcedMove`.
  const force = async lines => (await askAnyway(loc("Deplacement.Titre", { name: token.name }), lines, { actor: token.actor, token }))
    ? moveTo(token, point, { action, level, forced: true }) : undefined;
  if ( !forced && isGrappled(token) ) return force([loc("Empoignade.Immobile", { name: token.name })]);
  // §218 : « En chute » en l'air — il tombe d'abord (dégâts compris), le déplacement se refait une fois au sol.
  if ( fallingAloft(token) ) { await fallNow(token); return; }
  const cell = cellUnder(token, point);
  // §18.26 : un clic sur un escalier — aller à côté, puis y entrer en marchant : le cœur demande alors monter ou descendre.
  const stairs = (!level || (level === token._source.level)) ? stairsEntry(token, cell) : null;
  const to = stairs ? { cells: stairs.around, level: stairs.level } : { cell, ...(level ? { level } : {}) };
  // §18.25 : le chemin peut passer par une porte fermée — on marche jusqu'à elle, on l'ouvre, on repart (quelques portes au plus).
  for ( let opened = 0; opened <= MAX_DOORS_PER_MOVE; opened++ ) {
    const plan = planPath(token, to, { maxCost: forced ? Infinity : movementCap(token), throughDoors: opened < MAX_DOORS_PER_MOVE });
    if ( !plan ) return ui.notifications.warn(loc("Deplacement.AucunChemin"));
    if ( stairs && plan.arrives && !plan.door ) return enterStairs(token, plan, stairs, cell, action);
    if ( !plan.waypoints.length && !plan.door ) {
      if ( !plan.arrives && !forced ) return force([loc("Deplacement.Epuise")]);
      return;
    }
    if ( action ) plan.waypoints.forEach(w => { w.action = action; });
    if ( plan.waypoints.length && !(await walkSafely(token, plan, forced ? { forcedMove: true } : {})) ) return;
    // Pas de porte, ou le déplacement du tour s'épuise avant elle : on s'arrête là.
    if ( !plan.door || !plan.arrives ) return;
    if ( !(await openReached(plan.door)) ) return;   // Core#319, MOV-176: held closed, no way around
  }
}

/**
 * §39.1 : marche publique (`api.approach`), pour les modules qui veulent faire aller un token quelque part par le chemin
 * du moteur — A*, portes ouvertes en chemin, attaques d'opportunité, budget du tour — sans qu'il connaisse le module :
 * ils donnent les cases d'arrivée admises (coin haut-gauche du token, sur le niveau `level` ou le sien), le moteur va à la
 * plus proche qu'il atteint. Même boucle que `moveTo`. Aucun effet si le client ne possède pas le token.
 * @param {TokenDocument} token
 * @param {{ cells: {i: number, j: number}[], level?: string|null }} to
 * @returns {Promise<{ arrived: boolean, reason?: "notOwner"|"noCells"|"grappled"|"noPath"|"stopped"|"exhausted" }>}
 */
export async function approach(token, { cells, level=null, target=null, reachCells=1, seeing=false }={}) {
  // §179 : s'approcher d'une cible jusqu'à une allonge ou une portée donnée (en cases), « en la voyant » si demandé — la zone
  // d'approche de `planPath` (celle d'une attaque), ouverte aux voisins.
  if ( target ) return approachTarget(token, target, { reachCells, seeing });
  if ( !token?.isOwner ) return { arrived: false, reason: "notOwner" };
  if ( !Array.isArray(cells) || !cells.length ) return { arrived: false, reason: "noCells" };
  if ( isGrappled(token) ) return { arrived: false, reason: "grappled" };
  const wanted = cells.map(({ i, j }) => ({ i, j }));
  const to = { cells: wanted, ...(level ? { level } : {}) };
  // Arrivé : sur une des cases ET sur le bon niveau (§41.3 : la même case, un étage plus haut, n'est pas l'arrivée).
  const onGoal = () => {
    if ( level && ((token._source.level ?? null) !== level) ) return false;
    const here = cellOf(token);
    return wanted.some(c => (c.i === here.i) && (c.j === here.j));
  };
  if ( onGoal() ) return { arrived: true };
  for ( let opened = 0; opened <= MAX_DOORS_PER_MOVE; opened++ ) {
    const plan = planPath(token, to, { maxCost: movementCap(token), throughDoors: opened < MAX_DOORS_PER_MOVE });
    if ( !plan ) return { arrived: false, reason: "noPath" };
    if ( !plan.waypoints.length && !plan.door ) return onGoal() ? { arrived: true } : { arrived: false, reason: "exhausted" };
    if ( plan.waypoints.length && !(await walkSafely(token, plan)) ) return { arrived: false, reason: "stopped" };
    if ( !plan.door ) return onGoal() ? { arrived: true } : { arrived: false, reason: "exhausted" };
    if ( !plan.arrives ) return { arrived: false, reason: "exhausted" };
    if ( !(await openReached(plan.door)) ) return { arrived: false, reason: "stopped" };
  }
  return onGoal() ? { arrived: true } : { arrived: false, reason: "noPath" };
}

/**
 * §179 : marcher vers une cible jusqu'à `reachCells` cases d'elle (1 = au contact), sur son niveau ; `seeing` : seulement jusqu'à
 * une case d'où on la voit (un tireur). Portes, attaques d'opportunité et budget du tour comme toute marche du moteur.
 * @returns {Promise<{ arrived: boolean, reason?: "notOwner"|"grappled"|"noPath"|"stopped"|"exhausted" }>}
 */
async function approachTarget(token, target, { reachCells=1, seeing=false }={}) {
  if ( !token?.isOwner ) return { arrived: false, reason: "notOwner" };
  if ( isGrappled(token) ) return { arrived: false, reason: "grappled" };
  const reach = Math.max(1, Math.round(reachCells) || 1);
  // §192 : en trois dimensions — une cible au plafond n'est pas « à portée » depuis la case sous elle.
  const there = () => ((token._source.level ?? null) === (target._source.level ?? null)) && (gapCells(token, target) <= reach);
  if ( there() ) return { arrived: true };
  // §192 : hors d'atteinte par le vide vertical seul (au plafond, en vol) : aucune marche au sol n'y mène, on ne bouge pas.
  if ( tooHighFor(token, target, { normal: reach }) ) return { arrived: false, reason: "tooHigh" };
  for ( let opened = 0; opened <= MAX_DOORS_PER_MOVE; opened++ ) {
    const plan = planPath(token, { target, reachCells: reach, seeing }, { maxCost: movementCap(token), throughDoors: opened < MAX_DOORS_PER_MOVE });
    if ( !plan ) return { arrived: false, reason: "noPath" };
    if ( !plan.waypoints.length && !plan.door ) return (there() || plan.arrives) ? { arrived: true } : { arrived: false, reason: "exhausted" };
    if ( plan.waypoints.length && !(await walkSafely(token, plan)) ) return { arrived: false, reason: "stopped" };
    if ( !plan.door ) return (there() || plan.arrives) ? { arrived: true } : { arrived: false, reason: "exhausted" };
    if ( !plan.arrives ) return { arrived: false, reason: "exhausted" };
    if ( !(await openReached(plan.door)) ) return { arrived: false, reason: "stopped" };
  }
  return there() ? { arrived: true } : { arrived: false, reason: "noPath" };
}

/**
 * §179 : un chemin sans le parcourir — vers des cases (`cells`, `level`) ou une cible (`target`, `reachCells`, `seeing`). `maxCost` :
 * le plafond de coût à tester (défaut : ce qui reste au token ce tour, Infinity hors combat), dans l'unité de la grille, cumulé avec
 * l'historique du tour ; `extra` : un supplément au plafond du tour (sa Vitesse : « arriverait-il en Sprintant ? »). Rend
 * `{ arrives, moves, door }` — `arrives` : le but est atteint dans le plafond —, ou null s'il n'y a pas de chemin.
 */
export function pathTo(token, { cells=null, level=null, target=null, reachCells=1, seeing=false }={}, { maxCost=null, extra=0 }={}) {
  const doc = token?.document ?? token;
  if ( !doc?.object ) return null;
  const to = target ? { target: target.document ?? target, reachCells: Math.max(1, Math.round(reachCells) || 1), seeing }
    : { cells: (cells ?? []).map(({ i, j }) => ({ i, j })), ...(level ? { level } : {}) };
  if ( !target && !to.cells.length ) return null;
  const plan = planPath(doc, to, { maxCost: maxCost ?? (movementCap(doc) + (Number(extra) || 0)), throughDoors: true });
  if ( !plan ) return null;
  return { arrives: !!plan.arrives && !plan.door, moves: plan.waypoints.length > 0, door: !!plan.door };
}

/**
 * §41.3 : rejoindre un autre token — aller au contact, où qu'il soit sur la scène (un autre niveau compris), par le chemin
 * du moteur : la zone d'approche d'une cible (`planPath` avec `target`, comme pour une attaque au contact — une estimation
 * juste, là où une liste de cases autour de lui épuisait la recherche d'un niveau à l'autre), portes ouvertes en chemin,
 * attaques d'opportunité, budget du tour. `flags` : ce que l'opération de déplacement porte (`follow`, voir `walkSafely`).
 * @returns {Promise<{ arrived: boolean, reason?: "notOwner"|"grappled"|"noPath"|"stopped"|"exhausted" }>}
 */
export async function joinToken(token, target, flags={}) {
  if ( !token?.isOwner ) return { arrived: false, reason: "notOwner" };
  if ( isGrappled(token) ) return { arrived: false, reason: "grappled" };
  const there = () => ((token._source.level ?? null) === (target._source.level ?? null))
    && (footprintDistance(footprintOf(token), footprintOf(target)) <= 0);
  if ( there() ) return { arrived: true };
  for ( let opened = 0; opened <= MAX_DOORS_PER_MOVE; opened++ ) {
    const plan = planPath(token, { target, reachCells: 1 },
      { maxCost: movementCap(token), throughDoors: opened < MAX_DOORS_PER_MOVE, knowsLocks: !!flags.follow });   // MOV-122: nobody ordered this step
    if ( !plan ) return { arrived: false, reason: "noPath" };
    if ( !plan.waypoints.length && !plan.door ) return there() ? { arrived: true } : { arrived: false, reason: "exhausted" };
    if ( plan.waypoints.length && !(await walkSafely(token, plan, flags)) ) return { arrived: false, reason: "stopped" };
    if ( !plan.door ) return there() ? { arrived: true } : { arrived: false, reason: "exhausted" };
    if ( !plan.arrives ) return { arrived: false, reason: "exhausted" };
    if ( !(await openReached(plan.door)) ) return { arrived: false, reason: "stopped" };
  }
  return there() ? { arrived: true } : { arrived: false, reason: "noPath" };
}

/**
 * §41.3 : refaire un trajet déjà fait par un autre token (la piste d'un meneur : ses étapes, changement de niveau compris),
 * sans recherche de chemin — attaques d'opportunité et budget du tour comme toute marche du moteur. Rend false si le
 * déplacement a été refusé ou interrompu.
 */
export async function followTrail(token, waypoints, flags={}) {
  if ( !token?.isOwner || !waypoints?.length || isGrappled(token) ) return false;
  return walkSafely(token, { waypoints: waypoints.map(w => ({ ...w })), beyond: [], arrives: true }, flags);
}

/**
 * §18.26 : marcher jusqu'à la case voisine de l'escalier, puis un pas de marche ordinaire dans la case d'escalier qui la
 * touche (`stairs.entries`, adapter/movement/movement.mjs `stairsEntry`) — pas un `displace`, qui ne déclencherait pas le comportement
 * `changeLevel` du cœur (change-level.mjs:57-62). Le budget du tour et les attaques d'opportunité de ce dernier pas passent
 * par `preMoveToken` comme tout déplacement.
 */
async function enterStairs(token, plan, stairs, cell, action) {
  if ( action ) plan.waypoints.forEach(w => { w.action = action; });
  if ( plan.waypoints.length && !(await walkSafely(token, plan)) ) return;
  const here = cellOf(token);
  const entry = stairs.entries?.get(`${here.i},${here.j}`) ?? cell;
  const step = { ...token.parent.grid.getTopLeftPoint(entry), snapped: true, ...(action ? { action } : {}) };
  await token.move([step], walkOptions());
}

/**
 * §41.2 : prendre l'escalier (l'échelle, l'ascenseur) sous ce point jusqu'au niveau `level`, d'un seul geste — l'A* marche
 * jusqu'à côté et pose le token sur l'escalier de l'autre niveau par un pas `displace` (adapter/movement/movement.mjs), sans le
 * dialogue du cœur ; la hauteur est comptée au budget du tour, les attaques d'opportunité jouées. Le cœur ne change pas
 * la vue d'un MJ avec son token (change-level.mjs:109) : on le fait ici, comme lui.
 */
export async function takeStairs(token, point, level) {
  const origin = token._source.level;
  await moveTo(token, point, { level });
  if ( (token._source.level === level) && (origin !== level) && game.user.isGM && token.parent.isView && (canvas.level?.id === origin) ) {
    await token.parent.view({ level, controlledTokens: [token.id] });
  }
}

/** §18.25 : portes qu'un seul clic de déplacement ouvre en chemin. */
const MAX_DOORS_PER_MOVE = 3;

/**
 * §208 : sauter jusqu'à la case visée, en longueur (`high` faux) ou en hauteur (`high` vrai : monter sur une surface plus haute — estrade,
 * rebord —, dans la limite du saut en hauteur). Distances des règles 2024 (core/movement/jump.mjs) : élan lu dans l'historique en combat, Athlète,
 * Monte-en-l'air, Pas du vent, et le saut fixe une fois par tour (sort Saut, Bottes : 9 m pour 3 m, la différence rendue au budget).
 * Chaque pied coûte un pied (dnd5e : le mode « jump » sans multiplicateur ni terrain difficile). Arrivée en terrain difficile : test de
 * Dextérité (Acrobaties) DD 10, sinon À terre. Un saut en longueur garde sa hauteur : s'il arrive au-dessus d'un sol plus bas, dnd5e pose
 * « En chute » et la chute suit (runtime/movement/falls.mjs). Sur le client de celui qui saute.
 */
export async function jumpTo(token, point, { high=false, configure=true, highOffered=false, forced=false }={}) {
  const grid = canvas.scene.grid;
  const units = grid.units;
  const cell = cellUnder(token, point);
  const top = grid.getTopLeftPoint(cell);
  const from = committedPosition(token);
  const ft = v => lengthIn(v, units, "ft");
  const toGrid = v => lengthIn(v, "ft", units);
  const horizontal = ft(grid.measurePath([grid.getCenterPoint(grid.getTopLeftPoint(cellOf(token))), grid.getCenterPoint(top)]).distance);
  const here = from.elevation ?? 0;
  const ground = groundUnder(token, { ...from, x: top.x, y: top.y });
  const rise = ft(ground - here);
  const options = jumpOptionsOf(token);
  const info = { rise, ground, horizontal, high: options.high, long: options.long, runningStart: options.runningStart };
  // Un refus : le message, et ce que l'appelant peut lire (raison, mesures).
  const refuse = (key, data) => { ui.notifications.warn(loc(key, data)); return { done: false, reason: key, ...info }; };
  // §412 (issue #44, lot 5) : une limite de règle (trop haut, trop long, pas assez de déplacement) — la fenêtre de légalité ; forcé, le
  // même saut sans ces limites (`forced`), marqué `forcedMove`, le MJ prévenu. Renoncé : ce que l'appelant lisait d'un refus.
  const overLimit = async (key, data) => {
    if ( !(await askAnyway(loc("Saut.Titre", { name: token.name }), [loc(key, data)], { actor: token.actor, token })) ) return { done: false, reason: key, ...info };
    return jumpTo(token, point, { high, configure, highOffered, forced: true });
  };
  const fmt = n => `${Math.floor(toGrid(n) * 10) / 10} ${units}`;
  let elevation = here;
  let jump;
  if ( high ) {
    if ( rise <= 1e-6 ) return refuse("Saut.RienAMonter");
    // La hauteur se saute ; le déplacement horizontal, lui, se paie à part.
    let up = jumpCost(rise, options.high, options.fixed);
    if ( !up.ok && !forced ) return overLimit("Saut.TropHaut", { max: fmt(up.limit), elan: loc(options.runningStart ? "Saut.AvecElan" : "Saut.SansElan") });
    if ( !up.ok ) up = { ok: true, cost: rise, fixed: null };
    jump = { ...up, cost: up.cost + horizontal, distance: rise + horizontal };
    elevation = ground;
  } else if ( (horizontal <= ft(grid.distance) + 1e-6) && (rise <= -ft(grid.distance) + 1e-6) ) {
    // §219 : un pas dans le vide — la case voisine est plus basse d'au moins une case (du bord d'un toit, d'un étage vers la cour) : on
    // s'y jette sans sauter (pas de limite de saut, pas de Bottes), au prix d'une case de déplacement, et la chute suit (dégâts compris).
    jump = { ok: true, cost: horizontal, distance: horizontal, fixed: null, stepOff: true };
  } else {
    // L'entrée « Sauter en hauteur ici » n'est proposée que si le réglage de monde l'affiche (bêta) : le refus n'y renvoie qu'alors.
    if ( rise > 1e-6 ) return refuse(highOffered ? "Saut.PlusHaut" : "Saut.PlusHautSansMenu");
    jump = { ...jumpCost(horizontal, options.long, options.fixed), distance: horizontal };
    if ( !jump.ok && !forced ) return overLimit("Saut.TropLong", { max: fmt(jump.limit), elan: loc(options.runningStart ? "Saut.AvecElan" : "Saut.SansElan") });
    if ( !jump.ok ) jump = { ok: true, cost: horizontal, distance: horizontal, fixed: null };
  }
  // Le déplacement qu'il reste ce tour (le même compte que l'anneau de l'interface : plafond du moteur moins l'historique du cœur).
  if ( options.combatant ) {
    const { spent, excluded } = historyCosts(token);
    const left = movementCap(token) - spent - excluded;
    if ( !forced && (toGrid(jump.cost) > left + 1e-6) ) return overLimit("Saut.PasAssez", { cost: fmt(jump.cost), left: `${Math.floor(left * 10) / 10} ${units}` });
  }
  // Saut fixe : le cœur comptera toute la distance ; la différence est rendue, et le saut fixe est pris pour le tour.
  const refund = (jump.fixed && options.combatant) ? Math.max(0, toGrid(jump.distance - jump.cost)) : 0;
  if ( jump.fixed && options.combatant ) {
    const b = readBudget(options.combatant);
    await writeBudget(options.combatant, { ...b, fixedJump: true, jumped: (Number(b.jumped) || 0) + refund });
  }
  const dest = { ...top, elevation, snapped: true, action: "jump" };
  // Saut en hauteur : s'élever d'abord sur place, puis avancer à cette hauteur — en ligne droite depuis le sol, la trajectoire passait
  // sous le bord de la surface visée, que le cœur tient pour pleine par en dessous (le déplacement était refusé).
  const rising = high ? [{ x: from.x, y: from.y, elevation, snapped: true, action: "jump" }] : [];
  // §219 : vers plus bas d'au moins une case, depuis un toit à ciel ouvert — par-dessus le « garde-fou » que les cartes à niveaux posent au
  // bord des toits (Restored Keep : le mur du bord est du toit de l'écurie, sur Second Floor). D'une pièce couverte, ses murs arrêtent.
  const overWalls = !high && (rise <= -ft(grid.distance) + 1e-6) && !Number.isFinite(boundsUnder(token, from).ceiling);
  const moved = await walkSafely(token, { waypoints: [...rising, dest], beyond: [], arrives: true }, { ...(overWalls ? { overWalls: true } : {}), ...(forced ? { forcedMove: true } : {}) });
  if ( (moved === false) && jump.fixed && options.combatant ) {
    const b = readBudget(options.combatant);
    await writeBudget(options.combatant, { ...b, fixedJump: false, jumped: Math.max(0, (Number(b.jumped) || 0) - refund) });
    return { done: false, reason: "moveRefused", ...info };
  }
  if ( (moved === false) && jump.stepOff ) return { done: false, reason: "moveRefused", ...info };
  log(jump.stepOff ? `${token.name}: steps off the edge (${Math.round(-rise)} ft drop)`
    : `${token.name}: ${high ? "high" : "long"} jump, ${Math.round(jump.distance)} ft for ${Math.round(jump.cost)} ft${jump.fixed ? " (fixed jump)" : ""}${options.runningStart ? "" : ", standing"}`);
  // §218 : retombé au-dessus du vide (sauté d'un toit, d'un étage vers la cour) — la chute suit aussitôt, en combat comme hors combat,
  // d'un niveau à l'autre, dégâts compris (la chute de dnd5e).
  if ( (token._source.elevation ?? 0) > groundUnder(token) + 1e-6 ) {
    log(`${token.name}: lands over a drop — falls`);
    if ( await fallNow(token) ) return { done: true, reason: null, fell: true, stepOff: !!jump.stepOff, fixed: jump.fixed, cost: jump.cost, ...info };
  }
  // Arrivée en terrain difficile : Dextérité (Acrobaties) DD 10, sinon À terre.
  const center = { x: top.x + ((token.width ?? 1) * grid.sizeX / 2), y: top.y + ((token.height ?? 1) * grid.sizeY / 2) };
  if ( landsOnDifficult(token, center, elevation) ) {
    ui.notifications.info(loc("Saut.Atterrissage", { name: token.name, dc: LANDING_DC }));
    // §252 : la chute attend la fin des dés 3D, puis se voit et s'entend chez tous.
    const rolls = await rolledAndShown(() => token.actor.rollSkill({ skill: "acr", ability: "dex", target: LANDING_DC }, { configure }));
    const total = rolls?.[0]?.total;
    if ( Number.isFinite(total) && (total < LANDING_DC) ) {
      await token.actor.toggleStatusEffect("prone", { active: true });
      notice(token, { key: "Saut.ATerre" }, "refused", { all: true, action: "land", outcome: "failure" });
    } else if ( Number.isFinite(total) ) notice(token, { key: "Retour.Action.Retombe" }, "gain", { all: true, action: "land", outcome: "success" });
  }
  return { done: moved !== false, reason: null, fixed: jump.fixed, cost: jump.cost, ...info };
}

/**
 * §18.24 : les cases d'où un token touche une porte, de son côté du mur (le côté opposé s'il est exactement dessus : les deux).
 * Le long du mur, une case par pas de grille, décalée d'une demi-emprise perpendiculairement.
 */
function doorSideCells(token, wall) {
  const grid = token.parent.grid;
  const [x1, y1, x2, y2] = wall.document.c;
  const length = Math.hypot(x2 - x1, y2 - y1);
  if ( !length ) return [];
  const dir = { x: (x2 - x1) / length, y: (y2 - y1) / length };
  const normal = { x: -dir.y, y: dir.x };
  const center = tokenCenter(token);
  const side = Math.sign((normal.x * (center.x - x1)) + (normal.y * (center.y - y1)));
  const { w, h } = sizeOf(token);
  const offset = (Math.max(w, h) * grid.size) / 2;
  const steps = [];
  for ( let t = grid.size / 2; t < length; t += grid.size ) steps.push(t);
  if ( !steps.length ) steps.push(length / 2);
  const cells = new Map();
  for ( const s of side ? [side] : [1, -1] ) {
    for ( const t of steps ) {
      const point = { x: x1 + (dir.x * t) + (normal.x * s * offset), y: y1 + (dir.y * t) + (normal.y * s * offset) };
      const cell = cellUnder(token, point);
      cells.set(`${cell.i},${cell.j}`, cell);
    }
  }
  return Array.from(cells.values());
}

/**
 * §18.24 : s'avancer au contact d'une porte avant d'y agir (ouvrir, fermer, crocheter, forcer). Comme un geste de contact
 * (§18.22), on ne bouge que si l'on y arrive ce tour-ci. true : au contact (ou grille sans cases, où l'on agit sur place).
 */
export async function approachDoor(token, wall, { forced=false }={}) {
  const grid = token.parent.grid;
  if ( grid.isGridless || !grid.isSquare ) return true;
  const cells = doorSideCells(token, wall);
  if ( !cells.length ) return true;
  const here = cellOf(token);
  if ( cells.some(c => (c.i === here.i) && (c.j === here.j)) ) return true;
  // §412 (issue #44, lot 5) : Agrippé, hors d'atteinte ce tour-ci — la fenêtre de légalité ; forcé, le trajet sans plafond (`forcedMove`).
  const force = async line => (await askAnyway(loc("Deplacement.Titre", { name: token.name }), [line], { actor: token.actor, token }))
    && approachDoor(token, wall, { forced: true });
  if ( !forced && isGrappled(token) ) return force(loc("Empoignade.Immobile", { name: token.name }));
  const plan = planPath(token, { cells, level: token._source.level ?? undefined }, { maxCost: forced ? Infinity : movementCap(token) });
  if ( !plan ) { ui.notifications.warn(loc("Deplacement.AucunChemin")); return false; }
  if ( !plan.arrives && !forced ) return force(loc("Porte.HorsDatteinte"));
  if ( !plan.waypoints.length ) return true;
  if ( !(await walkSafely(token, plan, forced ? { forcedMove: true } : {})) ) return false;
  // Arrêté en route (attaque d'opportunité qui renverse, contrainte du cœur) : on n'agit pas à distance.
  const at = cellOf(token);
  return cells.some(c => (c.i === at.i) && (c.j === at.j));
}

/**
 * §16.59 : marcher jusqu'à être à `gap` cases de `anchor` (0 : au contact — Approche ; plus : Fuis), par l'A* du moteur,
 * dans le budget du tour, pas à pas (attaques d'opportunité comprises). Hors d'atteinte : aussi près que possible.
 * Rend true si le token est arrivé à cet écart.
 */
export async function walkToGap(token, anchor, gap, { maxCost=null }={}) {
  const grid = token.parent.grid;
  const { sceneX, sceneY, sceneWidth, sceneHeight } = token.parent.dimensions;
  const top = grid.getOffset({ x: sceneX + 1, y: sceneY + 1 });
  const bottom = grid.getOffset({ x: sceneX + sceneWidth - 1, y: sceneY + sceneHeight - 1 });
  const bounds = { i0: top.i, j0: top.j, i1: bottom.i, j1: bottom.j };
  const cells = cellsAtGap(footprintOf(anchor), sizeOf(token), gap, bounds);
  if ( !cells.length || isGrappled(token) ) return false;
  // §147 : `maxCost` — un déplacement hors du budget du tour (la Réaction de Murmures dissonants : la Vitesse entière).
  const plan = planPath(token, { cells, level: token._source.level ?? undefined }, { maxCost: maxCost ?? movementCap(token) });
  if ( plan?.waypoints?.length ) await walkSafely(token, plan);
  return footprintDistance(footprintOf(token), footprintOf(anchor)) === gap;
}

/** Écart actuel au sol, en cases, entre deux tokens (0 : au contact) — en deux dimensions : la fuite (§180) se mesure sur la carte. */
export const gapBetween = (a, b) => Math.max(0, footprintDistance(footprintOf(a), footprintOf(b)));

/**
 * §180 : s'éloigner d'une menace (un voisin : la fuite d'un PNJ). « Aussi loin que le déplacement du tour le permet » — plus `extra`
 * (la Vitesse : un Sprint pris d'abord) —, par l'A* du moteur et sa marche (attaques d'opportunité, budget). Les écarts sont essayés
 * du plus loin au plus près (`fleeGaps`, comme Murmures dissonants §147). `dryRun` : seulement dire si un écart plus grand est
 * joignable, sans bouger. Rend `{ moved, from, to, reason? }` (`reason` : `notOwner` | `grappled` | `noMovement` | `cornered`).
 */
export async function fleeFrom(token, anchor, { extra=0, dryRun=false }={}) {
  token = token?.document ?? token;
  anchor = anchor?.document ?? anchor;
  if ( !token?.isOwner ) return { moved: false, reason: "notOwner" };
  const from = gapBetween(token, anchor);
  if ( isGrappled(token) ) return { moved: false, from, to: from, reason: "grappled" };
  const distance = token.parent.grid.distance || 5;
  const cap = movementCap(token);
  const history = historyCosts(token);
  const speed = speedOf(token.actor, readUnitFactors(), token._source?.movementAction ?? null, token.parent)?.speed ?? 0;   // §229 : vol, nage…
  const left = Number.isFinite(cap) ? (cap - history.spent - history.excluded) : speed;
  const maxCost = (Number.isFinite(cap) ? cap : (history.spent + history.excluded + speed)) + (Number(extra) || 0);
  const cells = Math.floor((Math.max(0, left) + (Number(extra) || 0)) / distance);
  if ( cells <= 0 ) return { moved: false, from, to: from, reason: "noMovement" };
  const grid = token.parent.grid;
  const { sceneX, sceneY, sceneWidth, sceneHeight } = token.parent.dimensions;
  const top = grid.getOffset({ x: sceneX + 1, y: sceneY + 1 });
  const bottom = grid.getOffset({ x: sceneX + sceneWidth - 1, y: sceneY + sceneHeight - 1 });
  const bounds = { i0: top.i, j0: top.j, i1: bottom.i, j1: bottom.j };
  for ( const gap of fleeGaps(from, cells) ) {
    const goal = cellsAtGap(footprintOf(anchor), sizeOf(token), gap, bounds);
    if ( !goal.length ) continue;
    const plan = planPath(token, { cells: goal, level: token._source.level ?? undefined }, { maxCost });
    if ( !plan?.arrives || !plan.waypoints?.length ) continue;
    if ( dryRun ) return { moved: false, from, to: gap, possible: true };
    await walkSafely(token, plan);
    const to = gapBetween(token, anchor);
    return { moved: to !== from, from, to };
  }
  return { moved: false, from, to: from, reason: "cornered" };
}

/**
 * Arcana family 4 (`withdraw`, Masterful Shots): move away from `anchor` with the movement a reaction gives — `fraction` of the Speed,
 * outside the turn's budget —, as far as the engine's path reaches (`fleeGaps`: the farthest reachable gap first), without provoking
 * Opportunity Attacks (`cleared`). Resolves to `{ moved, from, to, reason? }` (`reason`: `notOwner` | `grappled` | `noMovement` |
 * `cornered` | `stopped`).
 */
export async function withdrawFrom(token, anchor, fraction) {
  token = token?.document ?? token;
  anchor = anchor?.document ?? anchor;
  if ( !token?.isOwner || !anchor ) return { moved: false, reason: "notOwner" };
  const from = gapBetween(token, anchor);
  if ( isGrappled(token) ) return { moved: false, from, to: from, reason: "grappled" };
  const distance = token.parent.grid.distance || 5;
  const speed = speedOf(token.actor, readUnitFactors(), token._source?.movementAction ?? null, token.parent)?.speed ?? 0;
  const cells = withdrawCells(speed, fraction, distance);
  if ( cells <= 0 ) return { moved: false, from, to: from, reason: "noMovement" };
  // The reaction gives the move: the cap counts from the Core's history as it is, plus the share of the Speed.
  const history = historyCosts(token);
  const maxCost = history.spent + history.excluded + (speed * fraction);
  const grid = token.parent.grid;
  const { sceneX, sceneY, sceneWidth, sceneHeight } = token.parent.dimensions;
  const top = grid.getOffset({ x: sceneX + 1, y: sceneY + 1 });
  const bottom = grid.getOffset({ x: sceneX + sceneWidth - 1, y: sceneY + sceneHeight - 1 });
  const bounds = { i0: top.i, j0: top.j, i1: bottom.i, j1: bottom.j };
  for ( const gap of fleeGaps(from, cells) ) {
    const goal = cellsAtGap(footprintOf(anchor), sizeOf(token), gap, bounds);
    if ( !goal.length ) continue;
    const plan = planPath(token, { cells: goal, level: token._source.level ?? undefined }, { maxCost });
    if ( !plan?.arrives || !plan.waypoints?.length ) continue;
    const walked = await walkForReaction(token, plan);
    const to = gapBetween(token, anchor);
    return { moved: to !== from, from, to, ...(walked ? {} : { reason: "stopped" }) };
  }
  return { moved: false, from, to: from, reason: "cornered" };
}

/** Mode d'attaque imposé par un clic (« lancer »), lu au jet d'attaque (runtime/turn/turn.mjs). Vie courte. */
const pendingAttacks = new Map();

/**
 * Une utilisation relancée par une porte (runtime/engine/gates.mjs) garde ce qu'on avait décidé : jet sans dialogue, mode,
 * et la confirmation déjà donnée (« Attaquer quand même » à l'utilisation) — sinon le contrôle de portée du jet
 * redemanderait, sans minuteur (vu le 2026-09-24 : « Magicien est hors de portée » après une porte de Sanctuaire).
 */
export function keepPendingAttack(activity, { mode=null, fast=false, confirmed=false }={}) {
  pendingAttacks.set(activity.uuid, { mode, fast, confirmed, at: Date.now() });
}

export function takePendingAttack(activity) {
  const entry = pendingAttacks.get(activity.uuid);
  pendingAttacks.delete(activity.uuid);
  return (entry && ((Date.now() - entry.at) < 30000)) ? entry : null;
}

/**
 * Désigne la cible, s'approche s'il le faut, puis utilise l'activité : les jets viennent après
 * le déplacement. Si le tour ne permet pas d'arriver à portée, on avance et on s'arrête là.
 * @param {TokenDocument} token
 * @param {TokenDocument} target
 * @param {Activity} activity
 * @param {object} [options]
 * @param {string|null} [options.mode]   Mode d'attaque imposé (« thrown »).
 * @param {boolean} [options.fast]       Jet d'attaque sans dialogue.
 * @param {Array} [options.usage]        [usageConfig, dialogConfig, messageConfig] d'une utilisation suspendue (visée).
 * @param {string} [options.choice]      Effet exclusif choisi d'avance (id d'effet de l'activité) : la question
 *                                       de l'effet ne sera pas posée (§15.2, « Lutte », « Bousculade : à terre »).
 * @param {Event} [options.event]        Le clic qui a lancé l'action : dnd5e y lit les touches d'avantage et de
 *                                       désavantage (Alt / Ctrl, dice/d20-roll.mjs:83-84) ; il passe au jet par
 *                                       `usageConfig.event` (activity/attack.mjs:69). Sans effet si l'utilisation
 *                                       suspendue porte déjà le sien.
 */
/**
 * §16.29 (décision de l'utilisateur, 2026-09-25) : seule une attaque au corps à corps s'approche de sa cible (clic sur un
 * ennemi : s'avancer puis frapper) — et un objet piloté, qui agit au contact. Un sort, une arme à distance ou lancée ne
 * déplacent jamais la créature : hors de portée, le clic est refusé.
 */
export function approaches(activity, mode=null) {
  if ( pilotOfActor(activity?.actor) ) return true;
  if ( contactAction(activity) ) return true;
  const thrown = String(mode ?? "").includes("thrown");
  return (activity?.type === "attack") && (activity.attack?.type?.value === "melee") && !thrown;
}

/**
 * §18.22 : les gestes de contact des actions de base — attaque à mains nues, Lutte / Bousculade, Soutien. Ils s'approchent
 * de leur cible comme une attaque au corps à corps, mais seulement si elle est valide et atteignable ce tour-ci : sinon,
 * on ne bouge pas.
 */
export function contactAction(activity) {
  const item = activity?.item;
  return (!!item && (identifierOf(item).id === "unarmed-strike")) || (basicActionOf(item) === "help");
}

/**
 * Pourquoi un geste de contact ne vaut pas contre cette cible (texte court), ou null. Soutien : un ennemi ; Lutte /
 * Bousculade : une créature d'au plus une taille de plus que soi (Manuel des joueurs 2024, attaque à mains nues).
 */
export function contactRefusal(token, target, activity) {
  if ( !contactAction(activity) ) return null;
  if ( target === token ) return loc("Retour.PasSoi");
  if ( (basicActionOf(activity.item) === "help") && !hostileTo(token, target) ) return loc("Retour.PasEnnemi");
  // §281 : `grappleSize.bonus` — l'auteur compte comme plus grand pour Agripper et Pousser (Poids lourd).
  if ( (activity.type === "save") && (sizeRankOf(target.actor) > sizeRankOf(token.actor) + 1 + grappleRulesOf(token.actor).bonus) ) return loc("Retour.TropGrand");
  return null;
}

/**
 * Où en est une cible pour une activité qui ne s'approche pas : `out` au-delà de la portée longue, `blind` à portée d'une
 * arme à distance ou d'un sort mais sans ligne de vue. null : pas de portée à tenir.
 * Issue #42 (suite) : la ligne de vue SANS les bords des sources de ténèbres (`throughDarkness`) — murs et planchers seuls. Voir la
 * cible est l'affaire de `canSee` (Vision du diable, ouïe au Désavantage) ; les bords des Ténèbres refusaient toute cible dedans ou
 * derrière, curseur « interdit », même à l'occultiste qui la voyait.
 */
export function rangeStatus(token, target, activity, mode=null) {
  const reach = reachCells(activity, mode, { token, target });
  if ( !reach ) return null;
  const gap = gapCells(token, target);   // §192 : en trois dimensions (une cible au plafond est hors d'allonge)
  const out = gap > reach.long;
  const blind = !out && (reach.normal > 1) && !rangeOf(activity, mode).helpReach && !lineOfSightThrough(token, target);
  return { out, blind, gap, reach };
}

/**
 * §67 : une réaction qui rejoint d'abord la source (« se déplacer jusqu'à sa vitesse vers l'attaquant et l'attaquer »).
 * Hors d'allonge de l'activité, le réacteur s'approche — sa Vitesse entière, quoi qu'il ait dépensé à son tour (c'est
 * la réaction qui donne ce déplacement), sans attaque d'opportunité (`cleared`, comme un déplacement forcé). Hors combat, pas
 * de budget à lire : la Vitesse seule. Rend true si la cible est à portée ensuite ; null: the walk was given up or refused, the reaction stops.
 * @param {Actor5e} actor            Celui qui réagit.
 * @param {TokenDocument} target     La source de la fenêtre.
 * @param {Activity} activity        L'activité de réaction.
 */
export async function reactionApproach(actor, target, activity) {
  const token = actor?.token ?? actor?.getActiveTokens?.(false, true)?.[0] ?? null;
  const reach = reachCells(activity);
  if ( !token?.isOwner || !target || !reach ) return false;
  if ( gapCells(token, target) <= reach.normal ) return true;
  if ( tooHighFor(token, target, reach) ) return false;   // §192 : au plafond, hors d'atteinte — on ne se déplace pas pour rien
  // Hors combat (pas de budget de tour), la Vitesse seule, comptée depuis l'historique du cœur tel qu'il est.
  const combatant = combatantFor(actor);
  const movement = combatant ? movementOf(combatant, readUnitFactors())
    : { spent: historyCosts(token).spent, ...(speedOf(actor, readUnitFactors(), token._source?.movementAction ?? null, token.parent) ?? { speed: 0 }) };
  if ( !(movement?.speed > 0) || isGrappled(token) ) return false;
  // Le plafond se compare à l'historique du cœur (ce tour-ci) : ce qui est déjà fait, plus la Vitesse que donne la réaction.
  const maxCost = movement.spent + movement.speed + historyCosts(token).excluded;
  const plan = planPath(token, { target, reachCells: reach.normal }, { maxCost });
  if ( !plan?.waypoints.length ) return false;
  // Stopped on the way but within reach: it goes on.
  if ( !(await walkForReaction(token, plan)) && (gapCells(token, target) > reach.normal) ) { log(`${token.name}: did not go to ${target.name}, no reaction (${activity.item?.name ?? ""})`); return null; }
  log(`${token.name}: moves to ${target.name} for its reaction (${activity.item?.name ?? ""})${plan.arrives ? "" : ", without reaching it"}`);
  return !!plan.arrives;
}

/** What `engage` answers when its approach was cut short by something the player did not ask for (ATK-202): the action is dropped. */
export const INTERRUPTED = "interrupted";

export async function engage(token, target, activity, { mode=null, fast=false, usage=null, event=null, choice=null, issues=[] }={}) {
  if ( event ) activity = attackOfClick(activity, { token, target, at: event.timeStamp });   // #464: a double click is one attack
  // §150 : le mode qu'un voisin a mis dans la configuration d'utilisation (`{ "dnd5e-combat": { attackMode } }` : la main secondaire de la
  // Barre) — sans lui, il se perdait entre la visée et le jet.
  mode ??= usage?.[0]?.[MODULE_ID]?.attackMode ?? null;
  // An item on the world's "without DAS" list: the target is set, then dnd5e alone — no approach, no legality, nothing of the engine.
  if ( withoutDasOf(activity?.item) ) {
    target?.object?.setTarget(true, { releaseOthers: true });
    return void await useWithoutDas(activity, { event });
  }
  // §411 (issue #44, lot 4) : un refus n'est plus sec. Ce qui cloche est dit dans la fenêtre de légalité (runtime/turn/turn.mjs, `issues`), comme
  // pour la même attaque lancée depuis la fiche ; forcé, on attaque d'où l'on est, sans s'approcher. `coverRange` : la raison dit déjà la
  // portée (la légalité ne la redit pas).
  const lines = [...issues];
  let coverRange = false;
  const refuse = (line, { range=true }={}) => { lines.push(line); if ( range ) coverRange = true; };
  // §18.22 : un geste de contact sur une cible qui ne s'y prête pas ; §225 : d'un plan à l'autre (la légalité le dit : `otherPlane`).
  const contact = contactRefusal(token, target, activity);
  if ( contact ) refuse(loc("LabelValue", { label: shownName(target), value: contact }), { range: false });
  const otherPlane = !!planeRefusal(token, target);
  // Hors du corps à corps, on ne bouge pas : hors de portée (la légalité le dit), ou hors de vue.
  if ( !approaches(activity, mode) ) {
    const status = rangeStatus(token, target, activity, mode);
    if ( status?.blind ) refuse(loc("Souci.noLineOfSight", { name: shownName(target) }), { range: false });
  }
  // §16.15 : un objet piloté agit au contact — la portée de « Roll » (9 m) est celle de son déplacement, pas de son effet.
  const reach = pilotOfActor(activity.actor) ? { normal: 1, long: 1 } : reachCells(activity, mode, { token, target });
  // §192 : une cible que le vide vertical seul met hors d'allonge (au plafond, en vol) — l'approche au sol n'y mène pas.
  const tooHigh = !!reach && approaches(activity, mode) && tooHighFor(token, target, reach);
  if ( tooHigh ) refuse(loc("Escalade.HorsDallonge", { name: shownName(target) }));
  target.object?.setTarget(true, { releaseOthers: true });
  // Une cible refusée d'emblée (contact, autre plan, trop haut) : pas d'approche pour rien.
  if ( reach && approaches(activity, mode) && !tooHigh && !contact && !otherPlane ) {
    const gap = gapCells(token, target);
    // P1 : à distance, on ne s'approche que jusqu'à une case d'où l'on VOIT la cible — et si l'on est
    // déjà à portée sans la voir, on cherche une telle case.
    // The widened Help does not need the helper to see the enemy: only the enemy must perceive him (sheet, Harper Agent).
    const ranged = (reach.normal > 1) && !rangeOf(activity, mode).helpReach;
    const seeing = ranged;
    const blind = ranged && (gap <= reach.normal) && !lineOfSightThrough(token, target);   // issue #42 : comme `rangeStatus`
    if ( (gap > reach.normal) || blind ) {
      const plan = planPath(token, { target, reachCells: reach.normal, seeing }, { maxCost: movementCap(token) });
      const withinLong = !blind && (gap <= reach.long);
      if ( !plan && blind ) refuse(loc("Deplacement.CibleHorsDeVue", { name: shownName(target) }));
      else if ( !plan && !withinLong ) refuse(loc("Deplacement.AucunChemin"));
      // §18.22 : un geste de contact ne s'avance pas pour rien — hors d'atteinte ce tour-ci, on reste sur place.
      else if ( contactAction(activity) && !plan?.arrives && !withinLong ) refuse(loc("Deplacement.CibleHorsDatteinte", { name: shownName(target) }));
      else if ( plan?.arrives || !withinLong ) {
        takeHalted(token);
        if ( plan && !(await walkSafely(token, plan)) ) return takeHalted(token) ? INTERRUPTED : undefined;
        if ( !plan?.arrives ) refuse(loc("Deplacement.CibleHorsDatteinte", { name: shownName(target) }));
      }
    }
  }
  pendingAttacks.set(activity.uuid, { mode, fast, at: Date.now() });
  const [usageConfig, dialogConfig, original] = usage ?? [{}, {}, {}];
  // dnd5e fige les cibles dans la configuration du message dès la première utilisation
  // (activity/mixin.mjs:239-242) : à ce moment-là il n'y en avait pas. On les laisse se relire.
  const messageConfig = foundry.utils.deepClone(original ?? {});
  if ( messageConfig.data?.system ) delete messageConfig.data.system.targets;
  // Le mode choisi par le clic (« lancer », « main secondaire ») : la légalité le lit à l'utilisation, le
  // budget sur la carte (runtime/turn/turn.mjs) — la main secondaire coûte l'action Bonus, pas l'action.
  if ( mode ) foundry.utils.setProperty(messageConfig, `data.flags.${MODULE_ID}.attackMode`, mode);
  if ( choice ) foundry.utils.setProperty(messageConfig, `data.flags.${MODULE_ID}.choice`, choice);
  const config = { ...usageConfig, [MODULE_ID]: { ...usageConfig?.[MODULE_ID], engaged: true, ...(mode ? { attackMode: mode } : {}), ...(choice ? { choice } : {}),
    ...(lines.length ? { issues: mergeIssues(usageConfig?.[MODULE_ID]?.issues ?? [], lines), issuesCoverRange: coverRange || !!usageConfig?.[MODULE_ID]?.issuesCoverRange } : {}) } };
  if ( event && !config.event ) config.event = event;
  // §436 : sous le statut `antimagic`, dnd5e refuserait sèchement un sort — la fenêtre du moteur d'abord, forçable.
  await useDespiteAntimagic(activity, extra => activity.use({ ...config, [MODULE_ID]: { ...config[MODULE_ID], ...extra } }, dialogConfig, messageConfig),
    { forced: !!config[MODULE_ID].antimagicForced });
}

/**
 * §16.33 : intention « lancer sur ces créatures » (visée de groupe, ui/pointer.mjs) — l'utilisation suspendue repart, le
 * niveau déjà choisi, avec les créatures désignées pour cibles. dnd5e fige les cibles de la carte dès la première utilisation
 * (activity/mixin.mjs:239-242) : on les laisse se relire.
 * @param {Activity} activity
 * @param {[object, object, object]} usage  Configurations d'utilisation, de fenêtre et de message.
 * @param {string[]} picks                  Uuids des tokens.
 * @returns {Promise<object|null|undefined>} What `activity.use()` gave: nothing when the use was cancelled, refused or suspended by a gate
 *   (`useLeft`, runtime/engine/suspended-uses.mjs, tells the last case from the others).
 */
export async function castOnTargets(activity, [config, dialog, message], picks) {
  for ( const t of Array.from(game.user.targets) ) t.setTarget(false, { releaseOthers: false });
  for ( const uuid of picks ) fromUuidSync(uuid, { strict: false })?.object?.setTarget(true, { releaseOthers: false, groupSelection: true });
  const messageConfig = foundry.utils.deepClone(message ?? {});
  if ( messageConfig.data?.system ) delete messageConfig.data.system.targets;
  return useDespiteAntimagic(activity, extra => activity.use({ ...config, [MODULE_ID]: { ...(config?.[MODULE_ID] ?? {}), engaged: true, ...extra } },
    dialog, messageConfig), { forced: !!config?.[MODULE_ID]?.antimagicForced });
}

/* -------------------------------------------- */

export function registerActions() {
  route("dnd5e.teleport", onTeleport, { cancellable: true, label: "teleport: destination" });
  route("dnd5e.postUseActivity", onDashUsed, { label: "straight-line dash: movement" });
  route("dnd5e.preCreateMeasuredTemplate", onDashTemplate, { cancellable: true, label: "straight-line dash: no area" });
  route("preMoveToken", onPreMoveToken, { cancellable: true, label: "movement: cap and opportunity attacks" });
  route("moveToken", (token, movement) => noteWindward(token, movement), { executor: true, label: "Gust of Wind: extra cost not counted" });
  // §99 : la pause arrête les marches du moteur lancées depuis ce client (chacun arrête les siennes, Hooks.callAll partout).
  route("pauseGame", paused => { if ( paused ) stopAllWalks(); }, { label: "pause: walks stopped" });
}
