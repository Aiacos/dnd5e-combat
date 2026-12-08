/**
 * Zone déplaçable (SPEC §16.14, B18) : Rayon de lune — « une action Magie lors de vos tours suivants pour déplacer le
 * Cylindre de 18 m au maximum ». Relancer le sort quand sa zone est déjà là la déplace (ui/pointer.mjs : la visée d'une
 * case) ; ici, l'intention (sur le client de celui qui agit : distance, tour, budget) et son exécution par le MJ actif
 * (requête : un joueur ne peut pas modifier une région). Les créatures que la zone recouvre désormais font leur
 * sauvegarde : c'est la zone qui « vient sur elles » (runtime/areas/areas.mjs, `onUpdateRegion`).
 */

import { MODULE_ID } from "../../constants.mjs";
import { canMoveArea, turnKeyOf } from "../../core/areas/area.mjs";
import { checkUse, spendUse, zoneMoveCost } from "../../core/turn/turn.mjs";
import { activeZoneOf, zoneCenter, moveZoneTo, readAreaState } from "../../adapter/areas/areas.mjs";
import { combatantFor, isOwnTurn, readBudget, writeBudget } from "../../adapter/turn/turn.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { askAnyway } from "../turn/turn.mjs";
import { actsFor, needsCheck } from "../../core/engine/requests.mjs";
import { log, loc, viaActiveGM } from "../shared.mjs";
import { lengthIn } from "../../adapter/movement/units.mjs";

export const MOVE_ZONE_QUERY = `${MODULE_ID}.moveZone`;

/** Ce qu'une activité peut déplacer : `{ region, rule, cost }` si son item déclare `movable` et que sa zone est là, sinon null. */
export function movableZoneOf(activity) {
  const rule = activity?.item ? contentOf(activity.item).entry?.movable : null;
  if ( !rule ) return null;
  const region = activeZoneOf(activity.item);
  return region ? { region, rule, cost: zoneMoveCost(rule, activity.activation?.type) } : null;
}

/** La distance dont la zone peut bouger, dans l'unité de la grille. */
export function maxMoveOf(rule) {
  return lengthIn(rule.distance, rule.units, canvas.grid.units);
}

/** Ce point est-il trop loin du centre actuel de la zone ? */
export function tooFarForZone(zone, point) {
  const center = zoneCenter(zone.region);
  return !!center && (canvas.grid.measurePath([center, point]).distance > maxMoveOf(zone.rule) + 1e-6);
}

const currentTurnKey = () => turnKeyOf(game.combat?.started ? game.combat.round : null, game.combat?.turn);

/**
 * Intention « déplacer la zone vers ce point ». Rend `true` quand c'est réglé (déplacée, ou abandon choisi) ; `false`
 * quand le point était trop loin et que le joueur a renoncé (§411 : il peut aussi forcer) — on peut en choisir un autre.
 * @param {Activity} activity
 * @param {{x: number, y: number}} point
 */
export async function moveZone(activity, point) {
  const zone = movableZoneOf(activity);
  if ( !zone ) return true;
  const { region, rule, cost } = zone;
  // Mode souple (§6) : le tour de la pose, le budget — on dit ce qui cloche, le joueur décide. §411 : la distance aussi (avant : refus sec).
  const lines = [];
  const far = tooFarForZone(zone, point);
  if ( far ) lines.push(loc("Zone.TropLoin", { item: activity.item.name, max: rule.distance, units: rule.units }));
  // `cost: "none"` : la zone suit le déplacement du lanceur — dès le tour de la pose, mais à son tour seulement.
  const free = rule.cost === "none";
  const sameTurn = !free && !canMoveArea(readAreaState(region), currentTurnKey());
  if ( sameTurn ) lines.push(loc("Zone.MemeTour", { item: activity.item.name }));
  const combatant = combatantFor(activity.actor);
  if ( free && combatant && !isOwnTurn(combatant) ) lines.push(loc("Souci.notYourTurn"));
  if ( combatant && cost ) {
    for ( const issue of checkUse(readBudget(combatant), { cost, weaponAttack: false, usesSpellSlot: false }, { isOwnTurn: isOwnTurn(combatant) }) ) {
      lines.push(loc(`Souci.${issue}`));
    }
  }
  if ( lines.length && !(await askAnyway(`${activity.item.name} — ${activity.actor?.name ?? ""}`, lines,
    { actor: activity.actor, item: activity.item })) ) return !far;   // renoncé : trop loin, un autre point se choisit
  const payload = { region: region.uuid, point: { x: point.x, y: point.y }, actor: activity.actor?.uuid ?? null, cost, activity: activity.uuid };
  await viaActiveGM(MOVE_ZONE_QUERY, handleMoveZone, payload, { noGm: "Zone.SansMJ", label: "area move" });
  return true;
}

/** Côté MJ actif : la région se déplace, l'action est décomptée, le chat le dit. */
export async function handleMoveZone(payload, { user=null }={}) {
  let { region: regionUuid, point, actor: actorUuid, cost } = payload ?? {};
  // §472 : d'un joueur, seulement la zone de son activité (pas une région du MJ), au coût de l'activité. Refus de sécurité : non forçable.
  if ( needsCheck(user) ) {
    const activity = await fromUuid(payload?.activity ?? "");
    const zone = activity ? movableZoneOf(activity) : null;
    if ( !zone || (zone.region.uuid !== regionUuid) || !actsFor(user, activity.actor)
      || !Number.isFinite(point?.x) || !Number.isFinite(point?.y) ) {
      console.warn(`${MODULE_ID} | moveZone query from ${user.name} refused: ${regionUuid} is not a zone of their activity`);
      return false;
    }
    actorUuid = activity.actor?.uuid ?? null;
    cost = zone.cost;
    point = { x: point.x, y: point.y };
  }
  const region = await fromUuid(regionUuid);
  if ( !region ) return false;
  await moveZoneTo(region, point);
  const actor = actorUuid ? await fromUuid(actorUuid) : null;
  const combatant = actor ? combatantFor(actor) : null;
  if ( combatant && cost ) {
    await writeBudget(combatant, spendUse(readBudget(combatant), { cost, weaponAttack: false, usesSpellSlot: false },
      { isOwnTurn: isOwnTurn(combatant), attacksPerAction: 1 }));
  }
  await ChatMessage.implementation.create({
    speaker: ChatMessage.implementation.getSpeaker({ actor }),
    content: `<p>${loc("Zone.Deplacee", { name: actor?.name ?? "", item: region.name })}</p>`,
    flags: { [MODULE_ID]: { zoneMoved: { region: region.uuid, actor: actorUuid, cost } } }
  });
  log(`${region.name}: moved by ${actor?.name ?? "?"} (${cost ?? "no cost"})`);
  return true;
}

export function registerZones() {
  CONFIG.queries[MOVE_ZONE_QUERY] = handleMoveZone;
}
