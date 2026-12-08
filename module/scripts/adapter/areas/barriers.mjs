/**
 * §163 : les émanations qui protègent ou interdisent, tenues par un effet de leur lanceur (concentration comprise) et centrées sur lui —
 * elles le suivent :
 *  - `globe: { radius, units, maxLevel, everywhere? }` (adapter/engine/eligibility.mjs, §161) ; `everywhere` — Champ antimagie : aucun sort
 *    n'y affecte personne, d'où qu'il soit lancé, et on n'y lance aucun sort ;
 *  - `barrier: { radius, units, exceptTypes? }` — Coquille antivie : une créature (hors `exceptTypes`) ne peut pas y entrer, ni frapper
 *    au corps à corps à travers sans arme à allonge ; O9h (§363) : `onlyTypes`, `shields` (rien de ce qu'elle fait n'atteint l'intérieur),
 *    `endsOnContact` (Parchemin de protection).
 * Lecture seulement : la légalité (runtime/turn/turn.mjs, runtime/engine/actions.mjs) et l'éligibilité décident.
 */

import { contentOf } from "../content/content.mjs";
import { originItemOf, creatureTypeOf } from "../engine/facts.mjs";
import { distanceBetween } from "../turn/turn.mjs";
import { lengthIn } from "../movement/units.mjs";
import { inAntimagic, antimagicSourceName } from "../spells/antimagic.mjs";

/** Les émanations `key` de la scène : `{ holder, item, rule }`, une par lanceur et par item. */
export function zonesOf(scene, key) {
  const out = [];
  for ( const holder of scene?.tokens ?? [] ) {
    const seen = new Set();
    for ( const effect of holder.actor?.effects ?? [] ) {
      if ( effect.disabled || effect.isSuppressed ) continue;
      const item = originItemOf(effect);
      const rule = item ? contentOf(item).entry?.[key] : null;
      if ( !rule || seen.has(item.uuid) ) continue;
      seen.add(item.uuid);
      out.push({ holder, item, rule });
    }
  }
  return out;
}

/** Le rayon d'une émanation, dans l'unité de la grille. */
function radiusOf(scene, rule) {
  return lengthIn(rule.radius, rule.units, scene.grid.units);
}

/** Le token (à sa position, ou à `pos`) est-il dans l'émanation de `holder` ? */
export function insideZone(holder, token, rule, pos=undefined) {
  if ( !holder || !token || (holder.parent !== token.parent) ) return false;
  return distanceBetween(holder, token, pos ? { posB: pos } : {}).value <= radiusOf(token.parent, rule) + 1e-6;
}

/**
 * Le champ antimagie dans lequel se tient ce token, ou null : `{ name, status, item? }`. §436 : d'abord le statut `antimagic` de dnd5e
 * 6.1 (posé par une région `dnd5e.antimagic` — le Champ du SRD, celui du Manuel par le moteur, runtime/spells/antimagic.mjs —, ou à la main) ;
 * sinon (dnd5e 6.0, région absente) le globe `everywhere` du §163, lu sur l'effet du lanceur du champ.
 */
export function antimagicAround(token) {
  if ( inAntimagic(token?.actor) ) return { name: antimagicSourceName(token.actor), status: true, item: null };
  const zone = zonesOf(token?.parent, "globe").find(z => z.rule.everywhere && insideZone(z.holder, token, z.rule)) ?? null;
  return zone ? { ...zone, name: zone.item.name, status: false } : null;
}

/** §436 : le token serait-il dans un globe `everywhere` (§163) à `pos` ? Le globe, ou null. */
export function antimagicGlobeAt(token, pos) {
  return zonesOf(token?.parent, "globe").find(z => z.rule.everywhere && insideZone(z.holder, token, z.rule, pos)) ?? null;
}

/**
 * La créature passe-t-elle la barrière (types exemptés, le lanceur lui-même) ? O9h (§363) : `onlyTypes` — seules ces créatures sont
 * arrêtées (Parchemin de protection).
 */
const crosses = (zone, token) => {
  if ( zone.holder === token ) return true;
  const type = creatureTypeOf(token.actor);
  if ( zone.rule.onlyTypes ) return !zone.rule.onlyTypes.includes(type);
  return (zone.rule.exceptTypes ?? []).includes(type);
};

/**
 * §163 : Coquille antivie — la barrière que ce déplacement franchirait de l'extérieur vers l'intérieur, ou null. `positions` : les
 * positions successives du déplacement (waypoints), la première exclue.
 */
export function barrierCrossed(token, positions) {
  for ( const zone of zonesOf(token?.parent, "barrier") ) {
    if ( crosses(zone, token) || insideZone(zone.holder, token, zone.rule) ) continue;
    if ( positions.some(pos => insideZone(zone.holder, token, zone.rule, pos)) ) return zone;
  }
  return null;
}

/**
 * §163 : Coquille antivie — « empêche les créatures … d'atteindre à travers » : une attaque au corps à corps sans allonge, de l'extérieur
 * vers une cible à l'intérieur. Rend la barrière, ou null.
 */
export function barrierBetween(attacker, target, activity) {
  const melee = (activity?.type === "attack") && (activity.attack?.type?.value === "melee") && !activity.item?.system?.properties?.has?.("rch");
  for ( const zone of zonesOf(attacker?.parent, "barrier") ) {
    // O9h (§363) : `shields` — la créature arrêtée n'affecte rien dans la zone, quelle que soit l'action (Parchemin de protection).
    if ( !melee && !zone.rule.shields ) continue;
    if ( crosses(zone, attacker) || insideZone(zone.holder, attacker, zone.rule) ) continue;
    if ( insideZone(zone.holder, target, zone.rule) ) return zone;
  }
  return null;
}

/**
 * O9h (§363) : `endsOnContact` — les barrières de ce porteur qui contiennent maintenant une créature qu'elles arrêtent (il s'est déplacé
 * jusqu'à elle : l'émanation tombe). Rend `{ item, rule }` pour chacune.
 */
export function breachedBarriers(holder) {
  return zonesOf(holder?.parent, "barrier").filter(zone => (zone.holder === holder) && zone.rule.endsOnContact
    && (holder.parent?.tokens ?? []).some(t => t.actor && !crosses(zone, t) && ((t.actor.system?.attributes?.hp?.value ?? 1) > 0)
      && insideZone(zone.holder, t, zone.rule)));
}
