/**
 * L'abri lu dans Foundry pour le cœur (core/attack/cover.mjs) : espaces des tokens aux positions
 * VALIDÉES, murs par le lancer de rayon natif de type `move` (un obstacle physique donne l'abri —
 * une fenêtre bloque le déplacement, pas la vue ; un brouillard, l'inverse ; une porte ouverte ne
 * bloque rien : c'est le polygone du cœur qui le sait, `source-polygon.mjs:326`), corps des
 * autres créatures dessinées, non cachées — un mort ne couvre que s'il est Grand ou plus (core/attack/cover.mjs, `bodyGivesCover`).
 * §586: a body covers only where the line passes through its height slice, feet to head (`bodySpaceOf`, `lineHeights`): a creature
 * flying over the line, or a target flying over a creature on the ground, gives no cover.
 *
 * P2 (§14.2) : les rayons sont tirés **dans le niveau de l'attaquant** (`level` du polygone —
 * sans lui le cœur prend le niveau affiché, source-polygon.mjs:187) et, en plus des murs, contre
 * les **surfaces** (planchers, plafonds : régions à comportement `defineSurface`), par le lancer
 * de rayon 3D de la scène (`Scene#testSurfaceCollision`, client/documents/scene.mjs:810) entre la
 * hauteur des yeux de l'attaquant et celle de la cible (origine de déplacement du cœur :
 * pieds + moitié de la hauteur). Un plancher plein entre deux créatures est un abri total.
 *
 * Calculé sur le MJ actif, au moment du verdict (runtime/engine/engine.mjs, enrich) : une paire par cible.
 * §624: a cover CONDITION on the target (`coverNone`, `coverHalf`, `coverThreeQuarters`, `coverTotal`) replaces the calculation:
 * `coverFor` returns it as the cover (`manual: true`, source "manual") and reads no wall, body, zone or earth. Several at once
 * (effects may stack them): "No cover" wins, otherwise the highest (core/attack/cover.mjs, `statusCoverOf`). dnd5e already adds the bonus of
 * its Half / Three-Quarters statuses to the sheet's AC: the object says how much (`inAc`), and whoever adds a cover to an AC goes
 * through `coverAcBonus`. The line of effect (`hasLineOfEffect`, `clearPathTo`) stays physical: a condition changes nothing there.
 */

import { MODULE_ID } from "../../constants.mjs";
import { coverBetween, bodyGivesCover, bodyLevelCounts, isBuriedBody, earthBetween, strongerCover, pullBack, COVER, GRATE_MODES, grateOf, windowOpen,
  statusCoverOf, conditionCover, coverWithFloor, spaceSquares, spacesOverlap } from "../../core/attack/cover.mjs";
import { crossesWall } from "../../core/areas/wall.mjs";
import { verticalExtent } from "../../core/movement/space.mjs";
import { contentOf } from "../content/content.mjs";
import { coverFloorOf, coverInAc } from "./cover-floor.mjs";
import { grappleRulesOf } from "./grapple-rules.mjs";
import { victimsOf } from "./grapple.mjs";
import { wallGeometryOf } from "../areas/wall-side.mjs";
import { committedPosition } from "../turn/turn.mjs";
import { isDeadActor } from "../health/death.mjs";
import { isObjectToken } from "../movement/bodies.mjs";
import { mountGroup } from "../../core/summons/mount.mjs";
import { mountOf, riderOf } from "../summons/mount.mjs";
import { groundUnder } from "../movement/altitude.mjs";
import { placementOf } from "../../core/movement/altitude.mjs";

/** Retrait des coins, en fraction d'une case : une ligne qui longe un mur ne compte pas. */
const INSET_FRACTION = 0.1;

let available = false;
export function setCoverAvailable(value) { available = !!value; }
export function isCoverAvailable() { return available; }

/** §626: the house rule "a Prone creature gives no cover unless larger than both the attacker and the target" (world setting, set by runtime/vision/vision.mjs). */
let proneRule = false;
export function setProneCoverRule(value) { proneRule = !!value; }
/** Options lot B (ATK-198): house rule - when off, no creature gives attack cover (walls, floors, zones, earth and cover conditions stay). */
let creatureCover = true;
export function setCreatureCover(value) { creatureCover = !!value; }

/** Ce que ce fichier demande au cœur, contrôlé une fois à `ready`. */
export function checkCoverApi() {
  return (typeof CONFIG.Canvas?.polygonBackends?.move?.testCollision === "function") ? [] : ["CONFIG.Canvas.polygonBackends.move.testCollision"];
}

/**
 * Le canevas de ce client peut-il juger l'abri sur cette scène ? Il faut qu'il soit prêt ET qu'il
 * affiche cette scène : les murs viennent des arêtes du canevas (le polygone `move`), les corps des
 * tokens dessinés. Pendant un changement de niveau, le cœur V14 redessine tout le canevas
 * (`Canvas#draw` → `tearDown`, client/canvas/board.mjs:1122-1151) : `canvas.ready` est faux le temps
 * du redessin — vu le 2026-09-23, une attaque à travers un plancher jugée « sans abri » pendant ce temps.
 */
export function canJudgeCover(scene) {
  return available && !!canvas?.ready && !!scene && (canvas.scene === scene) && !checkCoverApi().length;
}

/** L'espace d'un token en pixels, à sa position validée (ou à `pos`). */
export function rectOf(doc, pos=committedPosition(doc)) {
  const grid = doc.parent.grid;
  return { x: pos.x, y: pos.y, width: Math.max(pos.width ?? 1, 0.5) * grid.sizeX, height: Math.max(pos.height ?? 1, 0.5) * grid.sizeY };
}

/**
 * The squares the lines may aim at in a target's space: on a square grid each grid square it covers (DMG 2024, "any one square
 * the target occupies"); on a gridless or hex scene, the whole space (null).
 * @param {Scene} scene
 * @param {Rect} rect  The target's space (`rectOf`).
 */
export function targetSquaresOf(scene, rect) {
  const grid = scene?.grid;
  if ( !grid?.isSquare ) return null;
  return spaceSquares(rect, grid.sizeX, grid.sizeY);
}

/**
 * A token's space with its height slice, for the bodies that may stand between an attacker and a target: its plan rectangle plus
 * `bottom` (feet) and `top` (head), in grid units (`depth` of the V14 core, filled by dnd5e from the size).
 */
export function bodySpaceOf(doc, pos=committedPosition(doc)) {
  return { ...rectOf(doc, pos), ...verticalExtent(pos, doc.parent.grid.distance) };
}

/**
 * §589: is this token buried in the ground (burrowing, head at or below the ground under it)? See `isBuriedBody`.
 * @param {TokenDocument} doc
 * @param {object} [pos]  A position (default: the committed one); its `movementAction` wins over the token's.
 */
export function isBuried(doc, pos) {
  if ( !doc?.parent ) return false;
  const p = pos ? { ...committedPosition(doc), ...pos } : committedPosition(doc);
  const action = pos?.movementAction ?? doc._source?.movementAction ?? doc.movementAction;
  const status = CONFIG.specialStatusEffects?.BURROW;
  const burrowing = (placementOf(action) === "under") || (!!status && (doc.hasStatusEffect?.(status) === true));
  if ( !burrowing ) return false;
  return isBuriedBody({ burrowing, top: verticalExtent(p, doc.parent.grid.distance).top }, groundUnder(doc, p));
}

/** The elevation of the lines from `from` to `to` at both ends: the eyes of each (see `eyeElevation`). */
export function lineHeights(from, to, { posA, posB }={}) {
  const pa = posA ? { ...committedPosition(from), ...posA } : committedPosition(from);
  const pb = posB ? { ...committedPosition(to), ...posB } : committedPosition(to);
  return { from: eyeElevation(from, pa), to: eyeElevation(to, pb) };
}

/** Hauteur des yeux d'un token à une position : pieds + moitié de sa hauteur (comme `getMovementOrigin` du cœur). */
export function eyeElevation(doc, pos=committedPosition(doc)) {
  return (pos.elevation ?? 0) + ((pos.depth ?? 1) * doc.parent.grid.distance / 2);
}

/** §468 : l'ancien drapeau d'un mur « grille » (case cochée en 0.284–0.286) — `true` vaut le choix « grate ». */
export const GRATE_FLAG = "grate";
/** §476 : le choix du mur — « auto » (selon le réglage de monde), « grate » (grille), « solid » (mur plein). */
export const GRATE_MODE_FLAG = "grateMode";
/** §476 : réglage de monde — tout mur qui arrête le déplacement sans bloquer la vue est une grille (éteint par défaut). */
export const GRATE_SETTING = "grateWalls";

/** §476 : le choix « grille » de ce WallDocument ; un mur coché avant la §476 (`grate: true`) reste une grille. */
export function grateModeOf(doc) {
  const mode = doc?.getFlag?.(MODULE_ID, GRATE_MODE_FLAG);
  if ( GRATE_MODES.includes(mode) ) return mode;
  return (doc?.getFlag?.(MODULE_ID, GRATE_FLAG) === true) ? "grate" : "auto";
}

/** §476 : le réglage de monde « Murs grilles ». */
export function grateWallsAuto() {
  try { return game.settings.get(MODULE_ID, GRATE_SETTING) === true; } catch { return false; }
}

/**
 * §468, §476 : ce mur est-il une grille ? (un WallDocument, ou le Wall dessiné ; autre chose — bord de scène — : non)
 * @param {object} wall
 * @param {{auto?: boolean, mode?: string}} [opts]  `auto` : la valeur du réglage de monde (lue sinon) ; `mode` : un choix à essayer.
 */
export function isGrate(wall, { auto=grateWallsAuto(), mode }={}) {
  const doc = wall?.document ?? wall;
  if ( typeof doc?.getFlag !== "function" ) return false;
  const none = CONST.EDGE_SENSE_TYPES?.NONE ?? 0;
  return grateOf({ mode: mode ?? grateModeOf(doc), auto, blocksSight: (doc.sight ?? none) !== none,
    spellWall: !!(doc.getFlag(MODULE_ID, "zone") || doc.getFlag(MODULE_ID, "ethereal")) });
}

/**
 * §468 : ce qui coupe le segment `from` → `to` dans le polygone de déplacement : `"wall"` (au moins un obstacle plein), `"grate"`
 * (seulement des grilles), ou false. Le mode « all » du cœur rend chaque point de contact avec ses arêtes
 * (clockwise-sweep.mjs:759-787) ; l'objet d'une arête de mur est son WallDocument (documents/wall.mjs:166). Une arête qui n'est
 * pas un mur (bord de scène…) compte comme pleine.
 */
export function wallKindBetween(from, to, level, { observer=null }={}) {
  const hits = CONFIG.Canvas.polygonBackends.move.testCollision(from, to, { type: "move", mode: "all", level }) ?? [];
  if ( !Array.isArray(hits) || !hits.length ) return false;
  const auto = grateWallsAuto();
  // §518 : vu de `observer` (l'attaquant), une fenêtre dont il est assez près pour voir au travers est ouverte : elle ne coupe rien.
  const edges = hits.map(v => (v.edges?.size ? [...v.edges].filter(e => !(observer && isOpenWindow(e, observer))) : null));
  if ( edges.every(list => list && !list.length) ) return false;
  const solid = edges.some(list => !list || list.some(e => !isGrate(e.object, { auto })));
  return solid ? "wall" : (edges.some(list => list.length) ? "grate" : false);
}

/**
 * §518 : cette arête (de mur) est-elle une fenêtre ouverte pour cet observateur ? Le seuil de vue du cœur (`Edge#applyThreshold`,
 * canvas/geometry/edges/edge.mjs:220 : vue « proximité » à moins du seuil, ou « distance » au-delà), mesuré comme la vision d'un token
 * (`useThreshold`, sources/point-vision-source.mjs:293) : depuis son centre, moins son rayon (`Token#externalRadius`, token.mjs:3928).
 * @param {Edge} edge
 * @param {{x: number, y: number, externalRadius?: number}} observer
 */
export function isOpenWindow(edge, observer) {
  const doc = edge?.object?.document ?? edge?.object;
  if ( (typeof doc?.getFlag !== "function") || (typeof edge.applyThreshold !== "function") ) return false;
  return windowOpen({ mode: grateModeOf(doc), spellWall: !!(doc.getFlag(MODULE_ID, "zone") || doc.getFlag(MODULE_ID, "ethereal")),
    seenThrough: edge.applyThreshold("sight", observer, observer.externalRadius ?? 0) === true });
}

/** §518 : le point d'où un token voit, pour le seuil des fenêtres — le centre de son espace et son rayon (`Token#externalRadius`). */
export function observerOf(doc, pos=committedPosition(doc)) {
  const r = rectOf(doc, pos);
  return { x: r.x + (r.width / 2), y: r.y + (r.height / 2), externalRadius: Math.min(r.width, r.height) / 2 };
}

/**
 * Le prédicat « la ligne de a à b est coupée » entre deux tokens : murs du niveau de `from`, à sa
 * hauteur d'yeux, et surfaces entre les hauteurs d'yeux des deux.
 * @param {TokenDocument} from
 * @param {TokenDocument} to
 * @param {object} [positions]  `posA`, `posB` : positions hypothétiques ; `windows` (§518) : une fenêtre que `from` voit au travers
 *                              (seuil de vue atteint) ne coupe pas la ligne — l'abri d'une attaque, pas la ligne d'effet.
 * @returns {(a: {x: number, y: number}, b: {x: number, y: number}) => false|"wall"|"surface"}  #33 : ce qui coupe la ligne.
 */
export function rayBlocker(from, to, { posA, posB, windows=false }={}) {
  const scene = from.parent;
  const pa = posA ? { ...committedPosition(from), ...posA } : committedPosition(from);
  const pb = posB ? { ...committedPosition(to), ...posB } : committedPosition(to);
  const eyeA = eyeElevation(from, pa);
  const eyeB = eyeElevation(to, pb);
  const level = scene.levels?.get?.(pa.level ?? from._source.level) ?? undefined;
  const surfaces = typeof scene.testSurfaceCollision === "function";
  const observer = windows ? observerOf(from, pa) : null;   // §518 : l'attaquant tire par une fenêtre ouverte pour lui
  return (a, b) => {
    const wall = wallKindBetween({ x: a.x, y: a.y, elevation: eyeA }, { x: b.x, y: b.y, elevation: eyeA }, level, { observer });
    if ( wall === "wall" ) return "wall";
    if ( surfaces && (scene.testSurfaceCollision({ x: a.x, y: a.y, elevation: eyeA }, { x: b.x, y: b.y, elevation: eyeB }, { type: "move", mode: "any" }) === true) ) return "surface";
    return wall;   // §468 : "grate" ou false
  };
}

/**
 * §239 : ramène un coin de l'espace d'un token devant le premier mur qui le sépare de son centre (niveau du token, hauteur de ses
 * yeux), à `margin` pixels du point de contact — l'espace réel d'une créature dont la case est coupée par un mur de grotte.
 * @param {TokenDocument} doc
 * @param {object} [pos]      Position (défaut : la position validée).
 * @param {number} margin
 * @returns {(centre: {x: number, y: number}, corner: {x: number, y: number}) => {x: number, y: number}}
 */
export function spaceClipper(doc, pos, margin) {
  const p = pos ?? committedPosition(doc);
  const eye = eyeElevation(doc, p);
  const level = doc.parent.levels?.get?.(p.level ?? doc._source.level) ?? undefined;
  const backend = CONFIG.Canvas.polygonBackends.move;
  return (centre, corner) => {
    const hit = backend.testCollision({ x: centre.x, y: centre.y, elevation: eye }, { x: corner.x, y: corner.y, elevation: eye },
      { type: "move", mode: "closest", level });
    return pullBack(centre, corner, hit ?? null, margin);
  };
}

/**
 * Les autres créatures qui peuvent s'interposer.
 * @param {boolean} [seenOnly]  #33 : seulement celles que ce client voit (aperçu d'un joueur : une créature invisible ou cachée
 *                              ne doit pas se trahir par l'abri qu'elle donne).
 */
function bodiesAround(attacker, target, seenOnly=false, posA) {
  if ( !creatureCover ) return [];   // ATK-198: hiding behind a larger creature goes through coverBodies directly, untouched
  return coverBodies(attacker, target, seenOnly, { posA }).map(t => bodySpaceOf(t));
}

/**
 * #33 : les tokens des créatures qui peuvent s'interposer entre l'attaquant et la cible (voir `bodiesAround`).
 * §587: bodies are taken on the attacker's and the target's V14 levels (`bodyLevelCounts`), whatever level this client shows. They
 * used to be the tokens drawn on the canvas (`t.object`), and the core only draws the tokens included in the viewed level
 * (client/documents/abstract/canvas-document.mjs:86, documents/token.mjs:398): a GM looking at another floor changed the cover.
 * @param {object} [options]
 * @param {object} [options.posA]  The attacker's hypothetical position (its `level` counts).
 */
export function coverBodies(attacker, target, seenOnly=false, { posA }={}) {
  // #288: a rider and its mount (and any creature stacked on them) never cover each other, on either side of the attack.
  const own = new Set([...mountGroup(attacker, mountOf, riderOf), ...mountGroup(target, mountOf, riderOf)]);
  const attackerLevel = posA?.level ?? attacker._source?.level ?? null;
  const targetLevel = target._source?.level ?? null;
  // A creature sharing the target's or the attacker's space (a swarm over a hero) stands with it, not between them.
  const spaces = [rectOf(attacker, posA ? { ...committedPosition(attacker), ...posA } : undefined), rectOf(target)];
  const between = { proneRule, attackerSize: attacker.actor?.system?.traits?.size, targetSize: target.actor?.system?.traits?.size };
  return attacker.parent.tokens
    .filter(t => !own.has(t) && (t !== attacker) && (t !== target) && t.actor && !t.hidden && !isObjectToken(t)
      && bodyLevelCounts(t._source?.level ?? null, attackerLevel, targetLevel)
      && !spaces.some(space => spacesOverlap(rectOf(t), space))
      && (!seenOnly || (t.object?.isVisible === true))
      && bodyGivesCover({ dead: isDeadActor(t.actor), size: t.actor.system?.traits?.size, prone: t.actor.statuses?.has("prone") === true }, between));
}

/** Une attaque à distance avec une arme (tir, ou arme lancée) ? */
export function isRangedWeaponAttack(activity, attackMode) {
  if ( (activity?.type !== "attack") || (activity.item?.type !== "weapon") ) return false;
  // O8d (§347) : une arbalète (Deux mains) porte un mode « twoHanded » : le mode ne compte que s'il lance l'arme.
  if ( /ranged|thrown/.test(attackMode ?? "") ) return true;
  return activity.attack?.type?.value === "ranged";
}

/**
 * §172 : l'abri que donne une zone de sort `coverThrough` (Barrière de lames : trois quarts) quand la ligne d'un centre à l'autre la
 * traverse, ni l'attaquant ni la cible dedans ; le plus fort de ces zones avec le nom de son sort (#33), `{degree, name}`, ou null.
 */
function zoneCoverDetail(attacker, target, posA, activity=null, attackMode=null) {
  const a = rectOf(attacker, posA ? { ...committedPosition(attacker), ...posA } : undefined);
  const b = rectOf(target);
  const path = [{ x: a.x + (a.width / 2), y: a.y + (a.height / 2) }, { x: b.x + (b.width / 2), y: b.y + (b.height / 2) }];
  let best = null;
  for ( const region of attacker.parent.regions ) {
    const uuid = region.getFlag("dnd5e", "activity");
    const item = uuid ? fromUuidSync(uuid, { strict: false })?.item : null;
    const rule = item ? contentOf(item).entry?.coverThrough : null;
    if ( !rule ) continue;
    // §173 : contre les seules attaques à distance avec une arme (Mur de vent : flèches, carreaux, armes lancées).
    if ( (rule.against === "rangedWeapon") && !isRangedWeaponAttack(activity, attackMode) ) continue;
    const degree = rule.degree ?? rule;
    if ( attacker.testInsideRegion(region, posA ? { ...committedPosition(attacker), ...posA } : committedPosition(attacker))
      || target.testInsideRegion(region, committedPosition(target)) ) continue;
    const geometry = wallGeometryOf(region);
    if ( geometry && crossesWall(geometry, path) && (!best || (strongerCover(best.degree, degree) !== best.degree)) ) best = { degree, name: item.name };
  }
  return best;
}

/**
 * §624: the cover a condition on this token states, as a cover object (`manual: true`), or null when it carries none.
 * `inAc`: what dnd5e already put in the sheet's AC for it (`Actor5e#coverBonus`, added to `attributes.ac.cover` then to `ac.value`
 * unless the AC is overridden — data/actor/templates/attributes.mjs, `prepareArmorClass`).
 * @param {TokenDocument} target
 */
export function conditionCoverOf(target) {
  const actor = target?.actor;
  const degree = statusCoverOf(actor?.statuses);
  if ( !degree || coverFloorOf(actor) ) return null;   // F8: a cover that is only a floor does not replace the calculation
  const overridden = Number.isFinite(actor.system?.attributes?.ac?.override);
  return conditionCover(degree, overridden ? 0 : actor.coverBonus);
}

/**
 * L'abri de la cible contre l'attaquant, ou null s'il n'y a rien à ajouter (pas d'abri, calcul impossible).
 * §624: a cover condition on the target is returned as is (`manual: true`, degree "none" for "No cover"), without any calculation.
 * @param {TokenDocument} attacker
 * @param {TokenDocument} target
 * @param {object} [options]
 * @param {object} [options.posA]     Position hypothétique de l'attaquant (au bout d'une approche).
 * @param {boolean} [options.quiet]   Pas de trace en console (calcul au survol).
 * @param {Activity} [options.activity]   §173 : l'attaque (un abri de zone peut ne valoir que contre les armes à distance).
 * @param {string} [options.attackMode]
 * @param {boolean} [options.seenOnly]  #33 : ne compter que les créatures que ce client voit (aperçu côté joueur).
 * @returns {{degree: string, bonus: number|null, byCreature: boolean, sources: string[], zone: string|null, manual?: boolean, inAc?: number}|null}
 *          #33 : `sources` — « wall », « surface », « creature », « zone » (`zone` : le nom du sort), « grapple », « earth » (§589),
 *          « manual » (§624: a cover condition).
 */
export function coverFor(attacker, target, { posA, quiet=false, activity=null, attackMode=null, seenOnly=false }={}) {
  if ( !attacker?.parent || (attacker.parent !== target?.parent) || !available ) return null;
  // §624: a cover condition on the target is the cover — no canvas needed, nothing calculated.
  const stated = conditionCoverOf(target);
  if ( stated ) {
    if ( !quiet ) console.log(`${MODULE_ID} | cover: ${target.name} against ${attacker.name} — ${stated.degree} (condition on the target, not calculated)`);
    return stated;
  }
  // F8: a floor (`coverFloor`) needs no canvas to hold, and the calculation can only raise it.
  const floor = coverFloorOf(target.actor);
  const floored = calculated => coverWithFloor(calculated, floor, coverInAc(target.actor));
  if ( !canJudgeCover(attacker.parent) ) return floored(null);
  // §589: one of them buried in the ground, the other not: the earth is a total cover.
  if ( earthBetween(isBuried(attacker, posA), isBuried(target)) ) {
    if ( !quiet ) console.log(`${MODULE_ID} | cover: ${target.name} against ${attacker.name} — total (earth: one of them is buried)`);
    return { degree: "total", bonus: COVER.total.bonus, byCreature: false, sources: ["earth"], zone: null };
  }
  const grid = attacker.parent.grid;
  const inset = grid.size * INSET_FRACTION;
  const pa = posA ? { ...committedPosition(attacker), ...posA } : undefined;
  const targetRect = rectOf(target);
  const cover = coverBetween({
    attacker: rectOf(attacker, pa), target: targetRect, targetSquares: targetSquaresOf(attacker.parent, targetRect),
    bodies: bodiesAround(attacker, target, seenOnly, posA),
    blocked: rayBlocker(attacker, target, { posA, windows: true }), inset,
    clipAttacker: spaceClipper(attacker, pa, inset), clipTarget: spaceClipper(target, undefined, inset),
    // A body only blocks a line that passes through its height: a creature flying above the line, or below it, gives no cover.
    heights: lineHeights(attacker, target, { posA })
  });
  // §172 : une zone qui donne un abri à qui est derrière (Barrière de lames) — la ligne entre les deux la traverse.
  let zone = null;
  const behind = zoneCoverDetail(attacker, target, posA, activity, attackMode);
  if ( behind && (strongerCover(cover.degree, behind.degree) !== cover.degree) ) {
    Object.assign(cover, { degree: behind.degree, bonus: COVER[behind.degree].bonus, byCreature: false, sources: ["zone"] });
    zone = behind.name;
  }
  // §281 : Bouclier de chair — qui agrippe une créature a cet abri contre les attaques des créatures qu'il n'agrippe pas.
  const held = grappleRulesOf(target.actor).cover;
  if ( held && (strongerCover(cover.degree, held) !== cover.degree) ) {
    const victims = victimsOf(target);
    if ( victims.length && !victims.includes(attacker) ) {
      Object.assign(cover, { degree: held, bonus: COVER[held].bonus, byCreature: true, sources: ["grapple"] });
      zone = null;
    }
  }
  if ( (cover.degree === "none") && !floor ) return null;
  if ( !quiet ) console.log(`${MODULE_ID} | cover: ${target.name} against ${attacker.name} — ${cover.degree}${cover.byCreature ? " (creature in between)" : ""}${floor ? ` (floor ${floor})` : ""}`);
  return floored({ degree: cover.degree, bonus: cover.bonus, byCreature: cover.byCreature, sources: cover.sources ?? [], zone });
}

/** #33, §624: the degree a cover condition on the target states ("none" for "No cover"), or null. See `statusCoverOf` for several. */
export function manualCoverOf(target) {
  return statusCoverOf(target?.actor?.statuses);
}

/**
 * §200 : « Chemin dégagé vers la cible » (Manuel des joueurs 2024) — le point d'origine d'un sort ne peut pas être derrière un abri
 * total. Vrai si, depuis le centre ou un coin (rentré) de l'espace du lanceur, la ligne jusqu'au point ne traverse aucun mur qui
 * arrête le mouvement (une fenêtre fermée aussi : abri total) dans son niveau, à hauteur de ses yeux, ni plancher ou plafond (Surface).
 * §468 : un mur coché « grille » (barreaux, herse) n'arrête pas ce chemin — il n'est pas un abri total (retour de Fanarie, 2026-11-17).
 * null : impossible à dire (canevas absent ou sur une autre scène).
 * @param {TokenDocument} token
 * @param {{x: number, y: number}} point
 * @param {number|null} [elevation]  #380 step 4: the point's aimed height; by default the caster's eyes (a level line).
 * @returns {boolean|null}
 */
export function clearPathTo(token, point, elevation=null) {
  const scene = token?.parent;
  if ( !point || !canJudgeCover(scene) ) return null;
  const pos = committedPosition(token);
  const eye = eyeElevation(token, pos);
  const level = scene.levels?.get?.(pos.level ?? token._source.level) ?? undefined;
  const surfaces = typeof scene.testSurfaceCollision === "function";
  const rect = rectOf(token, pos);
  const inset = scene.grid.size * INSET_FRACTION;
  const starts = [
    { x: rect.x + (rect.width / 2), y: rect.y + (rect.height / 2) },
    { x: rect.x + inset, y: rect.y + inset }, { x: rect.x + rect.width - inset, y: rect.y + inset },
    { x: rect.x + inset, y: rect.y + rect.height - inset }, { x: rect.x + rect.width - inset, y: rect.y + rect.height - inset }
  ];
  const to = { x: point.x, y: point.y, elevation: elevation ?? eye };
  return starts.some(a => {
    const from = { x: a.x, y: a.y, elevation: eye };
    if ( wallKindBetween(from, to, level) === "wall" ) return false;
    return !(surfaces && (scene.testSurfaceCollision(from, to, { type: "move", mode: "any" }) === true));
  });
}

/**
 * Ligne d'effet entre deux tokens (P2) : existe tant que l'un n'a pas un abri **total** vis-à-vis de
 * l'autre — murs et surfaces, sans les créatures (elles ne donnent jamais plus qu'un abri partiel).
 * C'est ce qui arrête une émanation (aura), une attaque d'opportunité à travers une trappe.
 * @param {TokenDocument} from
 * @param {TokenDocument} to
 * @param {object} [positions]  `posA`, `posB` : positions hypothétiques.
 * @returns {boolean|null}  null : impossible à dire (canevas absent, scènes différentes).
 */
export function hasLineOfEffect(from, to, positions={}) {
  if ( !canvas?.ready || !from?.parent || (from.parent !== to?.parent) || (canvas.scene !== from.parent) || checkCoverApi().length ) return null;
  const grid = from.parent.grid;
  const posA = positions.posA;
  const posB = positions.posB;
  // §589: the earth between a buried creature and one that is not.
  if ( earthBetween(isBuried(from, posA), isBuried(to, posB)) ) return false;
  const inset = grid.size * INSET_FRACTION;
  const pa = posA ? { ...committedPosition(from), ...posA } : undefined;
  const pb = posB ? { ...committedPosition(to), ...posB } : undefined;
  const targetRect = rectOf(to, pb);
  const cover = coverBetween({
    attacker: rectOf(from, pa), target: targetRect, targetSquares: targetSquaresOf(from.parent, targetRect),
    bodies: [], blocked: rayBlocker(from, to, positions), inset,
    clipAttacker: spaceClipper(from, pa, inset), clipTarget: spaceClipper(to, pb, inset)
  });
  return cover.degree !== "total";
}
