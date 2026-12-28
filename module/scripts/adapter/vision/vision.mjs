/**
 * Vision simulée (SPEC §14.1, P1) : « CE token voit-il CE token ? », sur n'importe quel client,
 * pour n'importe quelle paire, sans rien changer à ce qui est affiché.
 *
 * `canvas.visibility.testVisibility` répond pour les sources de vision ACTIVES du client (ses
 * tokens contrôlés). Ici, chaque observateur reçoit une source de vision JETABLE, non rattachée
 * au canevas — exactement ce que le cœur fait pour le brouillard partagé
 * (client/canvas/groups/visibility.mjs:668-690 : `_createSharedFogVisionSource`, états d'aveuglement
 * copiés, `initialize(_getVisionSourceData())`, mémoïsée par `_visionSourceVersion`). Puis on
 * rejoue la boucle de `testVisibility` (visibility.mjs:843-903) pour cette seule source : lumières
 * qui donnent la vue, vue de base, perception de la lumière, modes spéciaux (vision aveugle…).
 * Les modes de détection jugent déjà Invisible et Aveuglé par les sens (detection-mode.mjs:106-130).
 *
 * Positions : celles VALIDÉES (`_source`, foundry-core-notes/v14-migration.md), jamais la position
 * visuelle — l'origine de la vision comme les points de test de la cible.
 *
 * Repli pour les PNJ sans vue activée sur le token (la plupart des monstres du MM) : dnd5e 6
 * projette les sens de la fiche sur `sight.range` et les modes spéciaux (documents/token.mjs:74-131,
 * réglage `senseVisionSync`), mais n'active pas la vue ; le cœur n'ajoute alors ni vue de base ni
 * perception de la lumière (documents/token.mjs, _prepareDetectionModes). On les ajoute ici, comme
 * si la vue était activée : une créature sans vision configurée voit comme sa fiche le dit.
 *
 * Mémoïsation : une source par observateur, revue quand sa version de vision, sa position ou ses
 * états d'aveuglement changent ; tout est jeté quand murs, lumières ou scène changent
 * (runtime/vision/vision.mjs), et détruit au démontage du canevas.
 */

import { committedPosition, distanceBetween, tokenCenter } from "../turn/turn.mjs";
import { contentOf, identifierOf, declaresKey, worldOverrides } from "../content/content.mjs";
import { isPlainDarkness, discNearSegment, sensesThrough, CORE_JUDGED, DEVILS_SIGHT,
  devilsSightSees, senseReaches, senseless, countsAsSight, judgedModes } from "../../core/vision/light.mjs";
import { MODULE_ID } from "../../constants.mjs";
import { fromPulseReached } from "../../core/areas/area.mjs";
import { revealedInvisible, seesInvisible } from "../engine/facts.mjs";
import { outsideCone } from "./cone.mjs";
import { hiddenFrom } from "./stealth.mjs";
import { pinpoints } from "../../core/vision/senses.mjs";
import { lengthIn } from "../movement/units.mjs";
import { perceivesPlane } from "./plane.mjs";
import { sensedBy, mutedSensesOf } from "./senses.mjs";
import { lightOnToken } from "./illumination.mjs";
import { LIGHT } from "../../core/vision/illumination.mjs";
import { EYE_INSET, eyePoints, sightBlock, clearLines } from "../../core/vision/eyes.mjs";

const SOURCE_PREFIX = "dnd5e-combat";

/** Ce que ce fichier demande au cœur, contrôlé une fois à `ready` (SPEC §13.3 : API fragiles isolées). */
export function checkVisionApi() {
  const missing = [];
  const Token = foundry.canvas.placeables.Token;
  if ( !CONFIG.Canvas?.visionSourceClass ) missing.push("CONFIG.Canvas.visionSourceClass");
  if ( typeof Token.prototype._getVisionSourceData !== "function" ) missing.push("Token#_getVisionSourceData");
  if ( typeof Token.prototype._getVisionBlindedStates !== "function" ) missing.push("Token#_getVisionBlindedStates");
  if ( typeof foundry.documents.TokenDocument.prototype.getVisibilityTestPoints !== "function" ) missing.push("TokenDocument#getVisibilityTestPoints");
  if ( typeof foundry.canvas.perception.DetectionMode.prototype.testVisibility !== "function" ) missing.push("DetectionMode#testVisibility");
  return missing;
}

/** Vision en service : l'API du cœur est là (contrôle à `ready`) et le réglage de monde le veut. */
let available = false;
export function setVisionAvailable(value) { available = !!value; }
export function isVisionAvailable() { return available; }

/* -------------------------------------------- */
/*  Sources jetables                            */
/* -------------------------------------------- */

const sources = new Map();   // token id (or token id and corner) → { source, key }
let generation = 0;          // murs, lumières, scène : tout est à refaire

/** À appeler quand l'environnement change (murs, lumières, scène, acteurs). */
export function invalidateVision() {
  generation++;
}

/** Au démontage du canevas : les sources sont détruites, rien ne survit. */
export function disposeVision() {
  for ( const { source } of sources.values() ) source.destroy?.();
  sources.clear();
  generation++;
}

function blindedStates(token) {
  return token._getVisionBlindedStates();
}

function sourceKey(doc, token, pos, blinded) {
  return `${generation}|${token._visionSourceVersion ?? 0}|${pos.x},${pos.y},${pos.elevation}|${blinded.blind ? 1 : 0}${blinded.burrow ? 1 : 0}|${doc.sight.range}|${doc.sight.angle}|${doc.rotation}`;
}

/**
 * La source de vision de cet observateur, à sa position validée. null si le token n'est pas dessiné.
 * `eye`: from a corner of its space instead of its centre (`viewTo`) — a source of its own, kept the same way.
 */
function sourceFor(doc, eye=null) {
  const token = doc.object;
  if ( !token || token.destroyed ) return null;
  const pos = committedPosition(doc);
  const blinded = blindedStates(token);
  const key = sourceKey(doc, token, pos, blinded);
  const id = eye ? `${doc.id}.${eye.x - pos.x},${eye.y - pos.y}` : doc.id;
  const entry = sources.get(id);
  if ( entry?.key === key ) return entry.source;
  entry?.source.destroy?.();
  const source = new CONFIG.Canvas.visionSourceClass({ sourceId: `${SOURCE_PREFIX}.${id}`, object: token });
  for ( const state in blinded ) source.blinded[state] = blinded[state];
  const data = token._getVisionSourceData();
  Object.assign(data, doc.getVisionOrigin(pos));   // position validée, pas visuelle
  if ( eye ) Object.assign(data, { x: eye.x, y: eye.y });
  // Repli sans vue activée (voir detectionModesOf) : le cœur donne alors `lightRadius: 0` (Token#lightPerceptionRange,
  // placeables/token.mjs:772-775, faute de mode lightPerception sur le document) et le polygone de lumière de la
  // source est vide — un humain sans vision dans le noir ne voyait rien, même en pleine lumière (vu le 2026-09-24,
  // Mage du MM). null → la portée maximale de la scène (point-vision-source.mjs:211), bornée par les murs.
  if ( !doc.sight.enabled && !(data.lightRadius > 0) ) data.lightRadius = null;
  source.initialize(data);
  sources.set(id, { source, key });
  return source;
}

/**
 * Les modes de détection de l'observateur, vue de base et perception de la lumière comprises même
 * sans vue activée. Normalisés comme le fait `TokenDocument#_prepareDetectionModes` (`enabled`
 * vrai par défaut, `range` null = illimité) : lus sur le document, un `range: null` traverse
 * jusqu'au test de portée du cœur, qui le prend pour « hors de portée » (`null <= 0`). Vu en jeu.
 * Issue #104 : seulement les modes que le moteur juge (`judgedModes`) — pas celui qu'un autre module a inscrit sur le token.
 */
function detectionModesOf(doc) {
  const modes = {};
  for ( const [id, mode] of Object.entries(judgedModes(doc.detectionModes)) ) {
    modes[id] = { ...mode, enabled: mode.enabled ?? true, range: (mode.range === null || mode.range === undefined) ? Infinity : mode.range };
  }
  if ( !doc.sight.enabled ) {
    modes.lightPerception ??= { enabled: true, range: Infinity };
    modes.basicSight ??= { enabled: true, range: doc.sight.range };
  }
  // `senseNeeds` : un sens de la fiche qui dépend de l'ouïe ou de la vue de son porteur, Assourdi ou Aveuglé — éteint.
  for ( const id of mutedSensesOf(doc) ) delete modes[id];
  return modes;
}

/** The modes of `detectionModesOf` that reach a tested point from the centre of the token: looking from a corner does not lengthen a sense. */
function modesFromCorner(doc, { tests }) {
  const centre = tokenCenter(doc);
  const reaches = range => (range === Infinity) || tests.some(({ point }) => (Math.abs((point.elevation ?? 0) - centre.elevation) <= range)
    && (Math.hypot(point.x - centre.x, point.y - centre.y) <= doc.object.getLightRadius(range)));
  const own = Object.fromEntries(Object.entries(detectionModesOf(doc)).filter(([, mode]) => (mode.range > 0) && reaches(mode.range)));
  if ( own.basicSight ) own.basicSight = { ...own.basicSight, range: Infinity };   // judged just above, not again from the corner
  return own;
}

/** The same test, on one corner of the target's space only: the part of it that a clear line reaches (`viewTo`). */
function testsAt(config, end) {
  const elevation = config.tests[0]?.point.elevation ?? end.elevation;
  return { ...config, tests: [{ point: { x: end.x, y: end.y, elevation }, level: config.level, los: new Map() }] };
}

/** Les points de test d'une cible à sa position validée, dans la forme attendue par les modes de détection. */
function testsFor(target, observer=null) {
  const pos = committedPosition(target);
  const level = canvas.scene.levels?.get?.(target.level) ?? canvas.level;
  const tests = target.getVisibilityTestPoints(pos).map(point => ({ point, level, los: new Map() }));
  // §161 : l'observateur qui voit l'Invisible (Détection de l'invisibilité) la voit comme une autre.
  return { object: asSeenBy(observer, target.object), level, tests };
}

/**
 * §161, issue #42 : la cible telle que la présenter aux modes de détection de l'observateur — dévoilée (`unveiled`) quand il voit
 * l'Invisible (Détection de l'invisibilité, Troisième œil) ou qu'elle ne peut pas bénéficier de l'état (Lueurs féeriques, Poussière
 * d'étoile) ; sinon telle quelle. Partagé par les règles (`testsFor`) et l'écran (ui/perception.mjs) : à l'écran, la vue de base refusait
 * l'Invisible alors que les règles la voyaient.
 * @param {TokenDocument|null} observer
 * @param {Token} target  Le token dessiné.
 */
export function asSeenBy(observer, target) {
  if ( !target?.document ) return target;
  return (revealedInvisible(target.document.actor, observer?.actor) || seesInvisible(observer?.actor)) ? unveiled(target) : target;
}

/**
 * §16.36 : la cible telle que la voient les modes de détection quand elle « ne peut pas bénéficier de l'état Invisible »
 * (Poussière d'étoile, Lueurs féeriques). Chaque mode du cœur refuse une cible invisible dans son `_canDetect`
 * (detection-mode.mjs:118-121, detection-modes/darkvision.mjs:20-24…), par `target.document.hasStatusEffect` ; on lui présente
 * une vue du token dont le document ne porte pas Invisible — même prototype (`instanceof Token` tient), rien n'est modifié.
 */
function unveiled(token) {
  if ( !token ) return token;
  const invisible = CONFIG.specialStatusEffects.INVISIBLE;
  const doc = token.document;
  const view = Object.create(doc, { hasStatusEffect: { value: id => (id !== invisible) && doc.hasStatusEffect(id) } });
  return Object.create(token, { document: { value: view } });
}

/* -------------------------------------------- */

/**
 * L'observateur voit-il la cible ? Vision, lumière, murs, modes spéciaux, Invisible et Aveuglé
 * compris, aux positions validées.
 * @param {TokenDocument} observer
 * @param {TokenDocument} target
 * @param {{ignoreHidden?: boolean, locating?: boolean, senseOnly?: boolean}} [options]  §185 : juger comme si la cible n'était pas
 *   cachée (la détection elle-même). `locating` : compter aussi les sens qui localisent sans voir (`canLocate`). `senseOnly`
 *   (issue #107, with `locating`): ONLY those senses — no light, no sight mode, no declared sight (`pinpointsTarget`).
 * @returns {boolean|null}  null : impossible à dire ici (canevas absent, token non dessiné).
 */
export function canSee(observer, target, { ignoreHidden=false, locating=false, senseOnly=false }={}) {
  if ( !canvas?.ready || !observer || !target ) return null;
  if ( observer === target ) return true;
  if ( isSenseless(observer) ) return false;   // réglage `unconsciousSenses` : Inconscient, ni vue ni ouïe
  if ( !target.object || target.hidden ) return false;   // un token caché par le MJ est hors jeu pour tout le monde
  if ( outsideCone(observer, target) ) return false;   // §182 : hors combat, une créature du MJ ne voit que devant elle
  if ( !ignoreHidden && hiddenFrom(observer, target) ) return false;   // §185 : caché, pour un ennemi qui ne l'a pas repéré
  if ( !perceivesPlane(observer, target) ) return false;   // §225 : d'un plan à l'autre, seulement avec une vue de l'Éthéré
  // §16.24 et §16.31 : une zone qui bloque la vue (Nappe de brouillard, Ténèbres) entre les deux, ou autour de l'un d'eux. Lue une
  // fois, et seulement si quelqu'un la demande (une vue déclarée, puis les vues de la fiche).
  let view = null;
  const between = () => (view ??= viewBetween(observer, target));
  // Un sens déclaré par du contenu (`sense`) : il localise sans voir — ni la brume ni les ténèbres ne l'arrêtent —, ou il compte
  // comme une vue : pas d'une cible Invisible, pas à travers une brume, et à travers des ténèbres seulement s'il les perce.
  const declared = sensedBy(observer, target, sceneBetween(observer, target, () => between().blocked));
  if ( (declared === "sight") && !senseOnly ) return true;
  if ( locating && (declared === "locate") ) return true;
  const source = sourceFor(observer);
  if ( !source ) return null;
  const config = testsFor(target, observer);

  // La vue ne passe pas la zone — seuls jugent les sens qui ne voient pas, et, dans des ténèbres, la vision véritable et la
  // Vision du diable.
  const { blocked, centre, lines } = between();
  if ( blocked.fog || blocked.darkness ) return seesThroughBlock(observer, target, source, config, blocked, locating, senseOnly);
  // §447 : seules des Ténèbres lancées par l'observateur, qui voit à travers (`seesThroughOwnDarkness`) : « il voit normalement ».
  if ( !senseOnly && blocked.ownDarkness && devilsSightSeesToken(observer, target, blocked) ) return true;

  // Only a line between corners is clear: it looks along that one; failing that, the senses that pierce judge from the centre.
  if ( lines ) {
    for ( const { eye, end } of lines ) {
      if ( detects(observer, target, sourceFor(observer, eye), end ? testsAt(config, end) : config, { locating, senseOnly, eye }) ) return true;
    }
    return seesThroughBlock(observer, target, source, config, centre, locating, senseOnly);
  }
  return detects(observer, target, source, config, { locating, senseOnly });
}

/**
 * The core's own loop (visibility.mjs `testVisibility`) for one vision source: lights that give sight, basic sight, light perception,
 * special modes. `eye`: the source looks from that corner — ranges still count from the centre of the token.
 */
function detects(observer, target, source, config, { locating=false, senseOnly=false, eye=null }={}) {
  // Lumières qui donnent la vue (le cœur les teste en premier, pour tout le monde).
  for ( const light of senseOnly ? [] : canvas.effects.lightSources ) {
    if ( !light.data.vision || !light.active ) continue;
    if ( light.testVisibility(config) === true ) return true;
  }

  const modes = CONFIG.Canvas.detectionModes;
  const own = eye ? modesFromCorner(observer, config) : detectionModesOf(observer);
  // C12-e : Vision ombreuse — « entièrement dans les ténèbres, vous êtes Invisible pour qui compte sur la vision dans le noir pour vous
  // voir » : la vue de base (la vision dans le noir de dnd5e) ne la trouve pas ; la lumière, la vision aveugle, la vision véritable si.
  const umbral = umbralTo(target);
  if ( umbral ) delete own.basicSight;
  if ( !source.isBlinded && !senseOnly ) {
    for ( const id of ["basicSight", "lightPerception"] ) {
      const mode = own[id];
      if ( mode && (modes[id]?.testVisibility(source, mode, config) === true) ) return true;
    }
  }
  for ( const [id, mode] of Object.entries(own) ) {
    if ( (id === "basicSight") || (id === "lightPerception") ) continue;
    if ( !locating && !countsAsSight(id) ) continue;   // la perception des vibrations localise, elle ne voit pas
    if ( senseOnly && countsAsSight(id) ) continue;    // issue #107: only the senses that locate without sight
    if ( modes[id]?.testVisibility(source, mode, config) === true ) return true;
  }
  return false;
}

/**
 * L'observateur sait-il où est la cible : il la voit, ou un sens qui n'est pas une vue la localise (perception des vibrations) ?
 * Pour ce qui demande une position connue et non une vue : se cacher, chercher, viser une case. Mêmes garde-fous que `canSee`.
 * @param {TokenDocument} observer
 * @param {TokenDocument} target
 * @param {{ignoreHidden?: boolean}} [options]
 * @returns {boolean|null}
 */
export function canLocate(observer, target, { ignoreHidden=false }={}) {
  return canSee(observer, target, { ignoreHidden, locating: true });
}

/**
 * Issue #107: does the observer know the target's square? As `canLocate`, except that a sense which locates without sight
 * (Tremorsense, a declared `locate` sense) also pinpoints a creature Hidden from it (core/vision/senses.mjs `pinpoints`). The creature
 * stays unseen (`canSee`) and Hidden: this is only for what needs a known position — aiming at its square, drawing it.
 * Hiding, Search and passive Perception keep `canLocate`.
 * @param {TokenDocument} observer
 * @param {TokenDocument} target
 * @returns {boolean|null}
 */
export function pinpointsTarget(observer, target) {
  const located = canLocate(observer, target);
  const hidden = (located === false) && hiddenFrom(observer, target);
  const sensed = hidden ? canSee(observer, target, { ignoreHidden: true, locating: true, senseOnly: true }) : false;
  return pinpoints({ located, hidden, sensed });
}

/**
 * Ce que les sens déclarés par du contenu disent de la cible, avec les garde-fous de `canSee` (sens éteints, token caché par le MJ,
 * plan) : `"sight"`, `"locate"`, `"presence"`, `"aura"`, ou null. Pour l'affichage et pour un voisin (`api.vision.sensed`).
 */
export function sensedThrough(observer, target) {
  if ( !canvas?.ready || !observer || !target || (observer === target) ) return null;
  if ( isSenseless(observer) || !target.object || target.hidden || !perceivesPlane(observer, target) ) return null;
  return sensedBy(observer, target, sceneBetween(observer, target));
}

/**
 * Ce que `sensedBy` lit de la scène entre deux tokens : la distance, un mur de vue (ténèbres écartées), l'observateur Aveuglé ou
 * Assourdi, la cible Invisible pour lui, la zone qui bloque la vue entre eux (`blocked` : celle que l'appelant a déjà lue).
 */
function sceneBetween(observer, target, blocked=() => blockedBetween(observer, target)) {
  return {
    distance: () => distanceBetween(observer, target).value,
    walled: () => !lineOfSightThrough(observer, target),
    blind: () => isBlind(observer),
    deaf: () => observer.actor?.statuses?.has?.("deafened") ?? false,
    invisible: () => invisibleTo(observer, target),
    blocked
  };
}

/** La cible est-elle Invisible pour cet observateur : elle porte l'état, il ne voit pas l'Invisible, rien ne la révèle ? */
function invisibleTo(observer, target) {
  if ( !target.hasStatusEffect?.(CONFIG.specialStatusEffects.INVISIBLE) ) return false;
  return !(revealedInvisible(target.actor, observer?.actor) || seesInvisible(observer?.actor));
}

/** C12-e : la cible porte Vision ombreuse et se tient dans les ténèbres. */
function umbralTo(target) {
  if ( !Array.from(target.actor?.items ?? []).some(i => identifierOf(i).id === "umbral-sight") ) return false;
  const light = lightOnToken(target);
  return !!light && (light.level === LIGHT.DARK);
}

/**
 * Les régions de la scène qui bloquent la vue : brume (`obscures`, §16.24) ou ténèbres magiques (`light.darkness`,
 * §16.31), posées par l'activité d'un item (`flags.dnd5e.activity`) — et celles qui bloquent le son (Silence, `silences`, issue #42).
 * §447 : `caster` — l'acteur dont un SORT a posé des ténèbres (`seesThroughOwnDarkness`), sinon null.
 * @returns {Array<{region: RegionDocument, kind: "fog"|"darkness"|"silence", caster?: Actor|null}>}
 */
export function blockingRegions(scene) {
  const out = [];
  for ( const region of scene?.regions ?? [] ) {
    const uuid = region.getFlag?.("dnd5e", "activity");
    const activity = uuid ? fromUuidSync(uuid, { strict: false }) : null;
    if ( !activity?.item ) continue;
    const entry = contentOf(activity.item).entry;
    if ( fromPulseReached(entry?.obscures, region.getFlag?.(MODULE_ID, "area")?.pulses) ) out.push({ region, kind: "fog" });
    else if ( entry?.light?.darkness === true ) out.push({ region, kind: "darkness", caster: (activity.item.type === "spell") ? (activity.item.actor ?? null) : null });
    if ( entry?.silences === true ) out.push({ region, kind: "silence" });   // issue #42 : ne bloque pas la vue, le son (adapter/vision/hearing.mjs)
  }
  return out;
}

/**
 * Les sources de ténèbres de la scène affichée qui ne viennent pas d'une zone du moteur : une lumière de ténèbres posée à la main,
 * un token qui en émet (`isPlainDarkness`). Celles des zones du moteur portent `flags.<module>.region` (adapter/vision/lights.mjs).
 */
function plainDarknessSources(scene, observer=null, from=null, to=null) {
  if ( !canvas?.ready || (scene !== canvas.scene) ) return [];
  const out = [];
  for ( const source of canvas.effects?.darknessSources ?? [] ) {
    const engineZone = !!source.object?.document?.flags?.[MODULE_ID]?.region;
    const onLevel = sourceOnLevel(source, observer?.level ?? null);
    if ( !isPlainDarkness({ active: source.active, preview: source.isPreview, engineZone, onLevel }) ) continue;
    // Une source dont le cercle est loin du trait n'a pas à être échantillonnée.
    if ( from && to && !discNearSegment({ x: source.x, y: source.y, radius: source.radius }, from, to) ) continue;
    out.push(source);
  }
  return out;
}

/**
 * La source de ténèbres est-elle du niveau de l'observateur (scènes à niveaux de la V14) ? Son document le dit (`includedInLevel` :
 * une lumière sans niveaux cochés est de tous, un token est du sien) ; à défaut, le niveau que porte la source. Sans niveau
 * d'observateur, ou sans rien qui le dise : oui.
 */
function sourceOnLevel(source, levelId) {
  if ( !levelId ) return true;
  const doc = source.object?.document;
  if ( typeof doc?.includedInLevel === "function" ) return doc.includedInLevel(levelId) !== false;
  const own = source.data?.level ?? null;
  return !own || (own === levelId);
}

/** The regions that may block this observer's lines, read once for all of them (`blockedAlong`). */
function regionsFor(scene, observer) {
  const regions = blockingRegions(scene);
  // Ses items ne sont lus que si l'observateur a lui-même posé des Ténèbres (ce test court à chaque rafraîchissement de la vue).
  const mine = r => (r.kind === "darkness") && observer?.actor && (r.caster?.uuid === observer.actor.uuid);
  return (regions.some(mine) && ownDarknessSight(observer)) ? regions.map(r => mine(r) ? { ...r, kind: "ownDarkness" } : r) : regions;
}

/**
 * Ce qui bloque la vue le long d'un trait (échantillonné tous les demi-carreaux), extrémités comprises : une brume, des
 * ténèbres, les deux ou rien.
 * §447 : `observer` — s'il voit à travers les ténèbres de ses propres sorts : elles comptent en `ownDarkness`, pas en `darkness`.
 * @returns {{fog: boolean, darkness: boolean, silence: boolean, ownDarkness: boolean}}
 */
function blockedAlong(scene, from, to, observer, regions) {
  const out = { fog: false, darkness: false, silence: false, ownDarkness: false };
  const plain = plainDarknessSources(scene, observer, from, to);
  if ( !regions.length && !plain.length ) return out;
  const grid = scene.grid;
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / (grid.size / 2)));
  for ( let k = 0; k <= steps; k++ ) {
    const t = k / steps;
    const point = { x: from.x + ((to.x - from.x) * t), y: from.y + ((to.y - from.y) * t),
      elevation: (from.elevation ?? 0) + (((to.elevation ?? 0) - (from.elevation ?? 0)) * t) };
    for ( const { region, kind } of regions ) if ( !out[kind] && region.testPoint?.(point) ) out[kind] = true;
    if ( !out.darkness && plain.some(source => source.testPoint(point)) ) out.darkness = true;
    if ( out.fog && out.darkness && out.silence && out.ownDarkness ) break;
  }
  return out;
}

/**
 * What stops the observer's sight up to a point, or to a target token, by the best of its lines (DMG 2024, line of sight on a grid: from a
 * corner of its space to any part of the target's, one clear line is enough). Centre to centre first: when that is clear nothing more is
 * read. Otherwise the centre and corners of its space (`cornersOf`) to those of the target's, except the corners a wall separates from
 * their own centre, up to the first clear line. A point of the ground has no space. Silence is about sound: read between the centres only.
 * @returns {{blocked: object, centre: object, lines: Iterable<{eye: object|null, end: object|null}>|null}}  `blocked`: the least blocked
 *   line; `centre`: the centres'; `lines`: when only another line is clear, the clear ones, read as they are asked for, once (null for a
 *   point that is a centre).
 */
function viewTo(observer, to, target=null) {
  const scene = observer.parent;
  const from = tokenCenter(observer);
  const regions = regionsFor(scene, observer);
  const centre = blockedAlong(scene, from, to, observer, regions);
  const view = { blocked: centre, centre, lines: null };
  if ( !sightBlock(centre) ) return view;
  const others = clearLines(view, {
    eyes: [from, ...cornersOf(observer, from)],
    ends: [to, ...(target ? cornersOf(target, to) : [])],
    read: (a, b) => ({ ...blockedAlong(scene, a, b, observer, regions), silence: centre.silence }),
    usable: (middle, corner) => !wallBetween((middle === to) ? target : observer, middle, corner)
  });
  const first = others.next();
  if ( !first.done ) view.lines = linesFrom(first.value, others, from, to);
  return view;
}

/** The clear lines from the first one found on, a centre told as null. */
function* linesFrom(first, others, from, to) {
  const named = ({ eye, end }) => ({ eye: (eye === from) ? null : eye, end: (end === to) ? null : end });
  yield named(first);
  for ( const line of others ) yield named(line);
}

/** `viewTo` a target token, both at their committed positions. */
export function viewBetween(observer, target) {
  return viewTo(observer, tokenCenter(target), target);
}

/**
 * The corners a token may look from, or be seen by: those of its whole space on a square grid, the outline of its hexes on a hex grid
 * (`TokenDocument#getGridSpacePolygon`), the box of its token without a grid (as the lines of cover do).
 */
function cornersOf(token, centre) {
  const { sizeX, sizeY, size } = token.parent.grid;
  const pos = committedPosition(token);
  const w = (pos.width ?? 1) * sizeX, h = (pos.height ?? 1) * sizeY;
  const outline = token.getGridSpacePolygon?.(pos) ?? [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
  return eyePoints(outline.map(p => ({ x: pos.x + p.x, y: pos.y + p.y })), centre, size * EYE_INSET);
}

/** Does a wall of the token's level (the edges of darkness set aside) stand between two points of one space? */
function wallBetween(token, from, to) {
  const level = canvas.scene?.levels?.get?.(token.level) ?? undefined;
  return CONFIG.Canvas?.polygonBackends?.sight?.testCollision(from, to, { type: "sight", mode: "any", level, edgeTypes: { source: false } }) === true;
}

/**
 * Une zone qui bloque la vue coupe-t-elle la vue de `a` vers `b` — l'un d'eux dedans, ou le trait qui les relie la traversant ?
 * Positions validées. `{ fog, darkness, silence, ownDarkness }`, for the best line from `a` to `b` (`viewTo`).
 */
export function blockedBetween(a, b) {
  return viewBetween(a, b).blocked;
}

/**
 * §447 : l'observateur voit-il normalement à travers les Ténèbres de ses propres sorts (`seesThroughOwnDarkness` : Pouvoir de l'ombre) ?
 * Son acteur, ou null.
 * @param {TokenDocument} observer
 */
export function ownDarknessSight(observer) {
  const actor = observer?.actor;
  if ( !actor ) return null;
  // Appelé pour chaque token doté de la vue à chaque rafraîchissement de la vue (ui/perception.mjs, `grantAll`) : presque aucun
  // objet ne déclare cette clé — on ne compose l'entrée (`contentOf`) que de celui dont une couche la porte.
  const overrides = worldOverrides();
  const key = "seesThroughOwnDarkness";
  const sees = item => declaresKey(item, key, overrides) && (contentOf(item).entry?.[key] === true);
  return Array.from(actor.items ?? []).some(sees) ? actor : null;
}

/** §447 : ce point est-il dans des Ténèbres qu'un sort de l'observateur a posées, et l'observateur y voit-il (`seesThroughOwnDarkness`) ? */
export function inOwnDarkness(observer, point) {
  const actor = observer?.actor;
  if ( !actor || !point ) return false;
  const here = blockingRegions(observer.parent).some(r => (r.kind === "darkness") && (r.caster?.uuid === actor.uuid) && r.region.testPoint?.(point));
  return here && !!ownDarknessSight(observer);
}

/** Un rayon lu dans l'unité d'une règle, ramené à celle de la grille (la valeur telle quelle si l'unité est inconnue). */
function toGridUnits(value, units, grid) {
  return lengthIn(value, units, grid.units);
}

/** La portée de la Vision du diable de l'observateur, unité de la grille, ou 0. */
export function devilsSightRange(observer) {
  const items = observer.actor?.items ?? [];
  if ( !items.some?.(i => identifierOf(i).id === DEVILS_SIGHT.identifier) ) return 0;
  return toGridUnits(DEVILS_SIGHT.range, DEVILS_SIGHT.units, observer.parent.grid);
}

/**
 * À travers une zone qui bloque la vue, l'observateur perçoit-il la cible ? Les sens qui percent (core/vision/light.mjs,
 * `sensesThrough`) se jugent ici à la portée et aux murs seuls : dans des ténèbres, le cœur tient la source pour aveuglée
 * (`blinded.darkness`, point-vision-source.mjs:186-190) et ses propres modes échoueraient. La perception des vibrations,
 * qui ignore les murs et l'aveuglement, reste jugée par le cœur. La Vision du diable « voit normalement » : pas un
 * Invisible.
 */
function seesThroughBlock(observer, target, source, config, blocked, locating=false, senseOnly=false) {
  const own = detectionModesOf(observer);
  const distance = distanceBetween(observer, target).value;
  for ( const id of sensesThrough(blocked) ) {
    if ( id === DEVILS_SIGHT.mode ) continue;   // jugée par l'invocation elle-même, ci-dessous (un PNJ n'a pas forcément le mode)
    if ( senseOnly && countsAsSight(id) ) continue;   // issue #107: only the senses that locate without sight
    const mode = own[id];
    if ( !mode || (mode.enabled === false) ) continue;
    if ( CORE_JUDGED.includes(id) ) {
      if ( !locating && !countsAsSight(id) ) continue;
      if ( CONFIG.Canvas.detectionModes[id]?.testVisibility(source, mode, config) === true ) return true;
      continue;
    }
    // Issue #42 : la ligne de vue sans les bords des ténèbres — sinon ni la vision aveugle ni la vision véritable n'y voyaient.
    if ( senseReaches({ distance, range: mode.range, lineOfSight: lineOfSightThrough(observer, target), sense: id, blind: isBlind(observer) }) ) return true;
  }
  return !senseOnly && devilsSightSeesToken(observer, target, blocked);
}

/**
 * Réglage `unconsciousSenses` : l'observateur est-il Inconscient, et le réglage du monde lui retire-t-il ses sens ?
 * @param {TokenDocument} observer
 */
export function isSenseless(observer) {
  const unconscious = observer?.actor?.statuses?.has?.("unconscious") ?? false;
  if ( !unconscious ) return false;
  let rule = false;
  try { rule = !!game.settings.get(MODULE_ID, "unconsciousSenses"); } catch { rule = false; }
  return senseless({ unconscious, rule });
}

/** L'observateur est-il Aveuglé (état du cœur) ? */
function isBlind(observer) {
  return !!observer?.hasStatusEffect?.(CONFIG.specialStatusEffects.BLIND);
}

/**
 * Issue #42: the line of sight on the target from the observer's eyes, with the walls of the observer's level (not of the level shown),
 * without the edges of darkness sources. Also the aim's test: from the feet, the floor they stand on cut every line to a lower level.
 */
export function lineOfSightThrough(observer, target) {
  const eye = observer.getVisionOrigin?.(committedPosition(observer)) ?? tokenCenter(observer);
  return hasLineOfSight(eye, target, canvas.scene.levels?.get?.(observer.level), { throughDarkness: true, externalRadius: observer.object?.externalRadius ?? 0 });
}

/**
 * Issue #42 : la Vision du diable de l'observateur voit-elle la cible (« voit normalement dans les ténèbres, magiques ou non, à 120 ft ») ?
 * Pour les règles (`canSee`) comme pour l'écran (le mode de détection `devilsSight`, ui/perception.mjs). Positions validées.
 * @param {TokenDocument} observer
 * @param {TokenDocument} target
 * @param {{fog: boolean}} [blocked]  Ce qui coupe la vue entre les deux, s'il est déjà connu.
 */
export function devilsSightSeesToken(observer, target, blocked=null) {
  if ( !observer || !target ) return false;
  blocked ??= blockedBetween(observer, target);
  // §447 : seules ses propres Ténèbres entre les deux (`seesThroughOwnDarkness`) — « voit normalement », sans limite de portée.
  const range = (blocked.ownDarkness && !blocked.darkness) ? Infinity : devilsSightRange(observer);
  if ( !range ) return false;
  const fog = blocked.fog;
  const invisible = !!target.hasStatusEffect?.(CONFIG.specialStatusEffects.INVISIBLE)
    && !revealedInvisible(target.actor, observer.actor) && !seesInvisible(observer.actor);
  const blind = isBlind(observer);
  const distance = distanceBetween(observer, target).value;
  if ( !devilsSightSees({ distance, range, invisible, blind, fog }) ) return false;
  return lineOfSightThrough(observer, target);
}

/**
 * Issue #42 : un sens qui perce les ténèbres (vision aveugle, vision véritable) atteint-il la cible, pour l'écran ? Portée du mode et
 * ligne de vue sans les bords des ténèbres ; Aveuglé, seule la vision aveugle perce encore.
 */
export function senseReachesToken(observer, target, range, sense=null) {
  return senseReaches({ distance: distanceBetween(observer, target).value, range: range ?? null, lineOfSight: lineOfSightThrough(observer, target),
    sense, blind: isBlind(observer) });
}

/**
 * L'observateur voit-il ce point (« un espace inoccupé que vous pouvez voir », Pas brumeux) ? Même test que `canSee`
 * — lumières, vue, perception de la lumière, modes spéciaux, murs —, sur le seul point, au niveau de l'observateur.
 * @param {TokenDocument} observer
 * @param {{x: number, y: number, elevation?: number}} point
 * @returns {boolean|null}  null : impossible à dire (vision hors service, canevas absent).
 */
export function canSeePoint(observer, point) {
  if ( !available || !canvas?.ready || !observer ) return null;
  if ( isSenseless(observer) ) return false;
  const source = sourceFor(observer);
  if ( !source ) return null;
  const level = canvas.scene.levels?.get?.(observer.level) ?? canvas.level;
  const config = { object: null, level, tests: [{ point: { x: point.x, y: point.y, elevation: point.elevation ?? 0 }, level, los: new Map() }] };
  // §16.31 : un point dans une brume ou des ténèbres, ou vu à travers, ne se voit pas — sauf par les sens qui les percent.
  const { blocked: best, centre, lines } = viewTo(observer, point);
  for ( const { eye } of lines ?? [] ) if ( detectsPoint(sourceFor(observer, eye), config, modesFromCorner(observer, config)) ) return true;
  const blocked = lines ? centre : best;
  // §447 : seules ses propres Ténèbres (`seesThroughOwnDarkness`) : la vue normale, sans leurs bords.
  if ( blocked.ownDarkness && !blocked.fog && !blocked.darkness ) {
    const eye = observer.getVisionOrigin?.(committedPosition(observer)) ?? tokenCenter(observer);
    return CONFIG.Canvas.polygonBackends.sight.testCollision(eye, { x: point.x, y: point.y, elevation: point.elevation ?? eye.elevation },
      { type: "sight", mode: "any", level: level ?? undefined, edgeTypes: { source: false } }) !== true;
  }
  if ( blocked.fog || blocked.darkness ) {
    const own = detectionModesOf(observer);
    const grid = observer.parent.grid;
    const from = tokenCenter(observer);
    const distance = grid.measurePath([from, { x: point.x, y: point.y, elevation: point.elevation ?? from.elevation }]).distance;
    // Un point (« un espace que vous pouvez voir ») se voit : les modes du cœur sans murs (vibrations, Sense All, Sense Invisibility) ne
    // comptent pas.
    const ranges = sensesThrough(blocked).filter(id => !CORE_JUDGED.includes(id) && own[id] && (own[id].enabled !== false))
      .map(id => own[id].range);
    if ( blocked.darkness && !blocked.fog ) ranges.push(devilsSightRange(observer));
    if ( !ranges.some(r => r && (distance <= r)) ) return false;
    const eye = observer.getVisionOrigin?.(committedPosition(observer)) ?? from;
    // Issue #42 : sans les bords des sources de ténèbres (clockwise-sweep.mjs:116-124, 163-175) — ils coupaient tout rayon qui y entre.
    return CONFIG.Canvas.polygonBackends.sight.testCollision(eye, { x: point.x, y: point.y, elevation: point.elevation ?? eye.elevation },
      { type: "sight", mode: "any", level: level ?? undefined, edgeTypes: { source: false } }) !== true;
  }
  return detectsPoint(source, config, detectionModesOf(observer));
}

/** The core's own loop for a point of the ground, for one vision source. */
function detectsPoint(source, config, own) {
  for ( const light of canvas.effects.lightSources ) {
    if ( !light.data.vision || !light.active ) continue;
    if ( light.testVisibility(config) === true ) return true;
  }
  const modes = CONFIG.Canvas.detectionModes;
  if ( source.isBlinded ) return Object.entries(own).some(([id, mode]) => !["basicSight", "lightPerception"].includes(id)
    && (modes[id]?.testVisibility(source, mode, config) === true));
  return Object.entries(own).some(([id, mode]) => modes[id]?.testVisibility(source, mode, config) === true);
}

/**
 * Les deux faits d'une attaque, ou null si l'un des deux ne peut pas être établi.
 * @returns {{attackerSees: boolean, targetSees: boolean}|null}
 */
export function visionFacts(attacker, target) {
  const attackerSees = canSee(attacker, target);
  const targetSees = canSee(target, attacker);
  if ( (attackerSees === null) || (targetSees === null) ) return null;
  return { attackerSees, targetSees };
}

/* -------------------------------------------- */
/*  Depuis un acteur, depuis un point           */
/* -------------------------------------------- */

/** Le token d'un acteur sur la scène affichée : le sien (non lié), sinon le premier de ses tokens. */
export function tokenOnViewedScene(actor) {
  if ( !actor ) return null;
  if ( actor.token?.parent === canvas?.scene ) return actor.token;
  return actor.getActiveTokens?.(true, true)?.[0] ?? null;
}

/**
 * Un acteur en voit-il un autre ? Pour les réactions (« que vous pouvez voir ») et Effrayé
 * (« tant que la source est en vue »). null : impossible à dire (vision hors service, pas de token).
 */
export function seesBetween(observerActor, targetActor) {
  if ( !available ) return null;
  return canSee(tokenOnViewedScene(observerActor), tokenOnViewedScene(targetActor));
}

/**
 * Depuis ce point, a-t-on la LIGNE DE VUE sur la cible ? Murs de type `sight` seulement — ni
 * lumière, ni portée des sens : c'est le test bon marché de l'approche (« une case d'où l'on voit
 * la cible », SPEC §14.1), joué sur beaucoup de cases candidates par le chercheur de chemin.
 * @param {{x: number, y: number, elevation?: number}} point
 * @param {TokenDocument} target
 * @param {Level} [level]  Niveau dont on prend les murs (celui de l'observateur) ; à défaut, le niveau affiché.
 * @param {{throughDarkness?: boolean, externalRadius?: number, end?: object|null}} [options]  Issue #42 : sans les bords des sources de
 *        ténèbres. `end`: to that one point of the target's space (`viewBetween`), instead of its test points.
 *        `externalRadius` (§518) : le rayon de l'observateur, pour le seuil des fenêtres (`Token#externalRadius`, token.mjs:3928).
 */
export function hasLineOfSight(point, target, level=undefined, { throughDarkness=false, externalRadius=0, end=null }={}) {
  if ( !canvas?.ready || !target?.object ) return true;
  const backend = CONFIG.Canvas.polygonBackends.sight;
  const origin = { x: point.x, y: point.y, elevation: point.elevation ?? committedPosition(target).elevation ?? 0 };
  // P2 : les murs du niveau de l'observateur (sans `level`, le cœur prend le niveau affiché, source-polygon.mjs:187).
  // Issue #42 : un rayon `sight` du cœur compte aussi les bords des sources de ténèbres (clockwise-sweep.mjs:163-175, bords `sight`
  // de point-darkness-source.mjs:98-107) — tout rayon qui entre dans des Ténèbres était coupé. Pour un sens qui les perce (Vision du
  // diable, vision véritable, vision aveugle), `throughDarkness` les écarte (`edgeTypes`, clockwise-sweep.mjs:116-124) : murs et
  // planchers comptent toujours.
  // §518 (Discord, SpitFire) : le seuil des murs « proximité » (fenêtres) comme la vision d'un token (`useThreshold`,
  // sources/point-vision-source.mjs:293 ; `Edge#applyThreshold`, edges/edge.mjs:220) — sans lui, une fenêtre coupait la vue même collé à
  // la vitre, et un archer à sa fenêtre était refusé « hors de vue ».
  const config = { type: "sight", mode: "any", level: level ?? undefined, useThreshold: true, externalRadius,
    ...(throughDarkness ? { edgeTypes: { source: false } } : {}) };
  // P2 : un plancher ou un plafond (Surface `sight`) coupe la ligne de vue comme un mur — entre la hauteur
  // du point et celle des yeux de la cible (Scene#testSurfaceCollision, un lancer de rayon 3D).
  const scene = target.parent;
  const surfaces = typeof scene.testSurfaceCollision === "function";
  const points = target.getVisibilityTestPoints(committedPosition(target));
  return (end ? [{ ...end, elevation: points[0]?.elevation }] : points).some(p => {   // a corner at the height of the test points
    const to = { x: p.x, y: p.y, elevation: p.elevation ?? origin.elevation };
    if ( backend.testCollision(origin, to, config) === true ) return false;
    return !(surfaces && (scene.testSurfaceCollision(origin, to, { type: "sight", mode: "any" }) === true));
  });
}
