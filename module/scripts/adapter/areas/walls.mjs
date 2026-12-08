/**
 * §162 : les murs du cœur qu'une zone de sort pose (contenu `walls: { move?, sight?, activities? }`) — le long de l'axe de chaque forme
 * « line » (un mur posé par points), sinon sur le pourtour de la région (globe, sphère, cube). Ils portent la région qui les a posés
 * (`flags.dnd5e-combat.zone`) et ses niveaux. Mur de force : arrête le déplacement, pas la vue ; Mur prismatique : arrête la vue, pas
 * le déplacement. MJ actif. §225 : `ethereal: true` (Mur de force, Cage de force) — le mur arrête aussi qui est dans le plan Éthéré
 * (`flags.dnd5e-combat.ethereal`, que le MJ peut aussi poser à la main sur un mur de la carte).
 */

import { MODULE_ID } from "../../constants.mjs";
import { contentOf } from "../content/content.mjs";
import { lineAxis, polygonEdges, circleEdges } from "../../core/areas/wall.mjs";
import { wallGeometryOf } from "./wall-side.mjs";

/** La règle `walls` qui vaut pour cette région (activité qui l'a posée), ou null. */
export function wallRuleOf(region) {
  const uuid = region?.getFlag?.("dnd5e", "activity");
  const activity = uuid ? fromUuidSync(uuid, { strict: false }) : null;
  const rule = activity?.item ? contentOf(activity.item).entry?.walls : null;
  if ( !rule || (rule.activities && !rule.activities.includes(activity.id)) ) return null;
  return rule;
}

/** Les données des murs d'une région. */
export function wallDataFor(region, rule) {
  const block = CONST.WALL_MOVEMENT_TYPES.NORMAL;
  const sense = CONST.EDGE_SENSE_TYPES.NORMAL;
  const none = CONST.EDGE_SENSE_TYPES.NONE;
  const lines = region.shapes.filter(s => s.type === "line");
  // §169, §172 : un mur en anneau (forme « ring » : Mur de feu, Mur d'épines) — un seul cercle de murs, au milieu de la bande.
  const ring = region.shapes.some(s => s.type === "ring") ? wallGeometryOf(region)?.ring : null;
  const segments = ring ? circleEdges(ring)
    : (lines.length === region.shapes.length) ? lines.map(s => lineAxis(s))
    : region.polygons.flatMap(p => polygonEdges(p.points));
  return segments.map(c => ({
    c,
    move: rule.move === false ? CONST.WALL_MOVEMENT_TYPES.NONE : block,
    sight: rule.sight ? sense : none,
    light: rule.sight ? sense : none,
    sound: none,
    levels: Array.from(region.levels ?? []),
    flags: { [MODULE_ID]: { zone: region.id, ...(rule.ethereal ? { ethereal: true } : {}) } }
  }));
}

/** Les murs posés pour cette région. */
export function zoneWallsOf(region) {
  return (region.parent?.walls ?? []).filter(w => w.getFlag(MODULE_ID, "zone") === region.id);
}
