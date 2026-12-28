/**
 * Ce que chaque joueur voit à l'écran (§62), aligné sur la vision simulée des règles (adapter/vision/vision.mjs) :
 *  - une zone qui bloque la vue (Nappe de brouillard, Ténèbres : `viewBetween`) cache, pour les modes de détection fondés sur
 *    la vue, ce qui est dedans ou derrière — sauf pour les sens qui la percent (`sensesThrough`) ;
 *  - une créature qu'on ne voit pas mais qu'on ENTEND (invisible, dans la brume ; ni cachée, ni morte, pas derrière un mur qui
 *    arrête le son, observateur non Assourdi : adapter/vision/hearing.mjs) s'affiche avec un contour ondulant, comme la perception des
 *    vibrations du cœur : on sait où elle est, on peut la viser (au désavantage).
 *
 * Par les points d'extension du cœur : chaque mode de détection de `CONFIG.Canvas.detectionModes` est remplacé, à `setup`, par
 * une sous-classe de sa propre classe (même id, mêmes données) — rien n'est patché. La vue de base et la perception de la lumière
 * sont testées pour chaque source avant les modes spéciaux (canvas/groups/visibility.mjs, `testVisibility`) : l'ouïe passe par
 * la perception de la lumière, en dernier recours, après avoir laissé les modes spéciaux de l'observateur répondre. Les sources
 * jetables de la vision simulée (`dnd5e-combat.…`) n'entendent pas : pour les règles, entendre n'est pas voir.
 *
 * Issue #42 :
 *  - les sens qui percent les ténèbres (vision aveugle, vision véritable) se jugent ici par leur portée et une ligne de vue SANS les bords
 *    des sources de ténèbres : le test du cœur les comptait, et rien ne se voyait dans des Ténèbres ;
 *  - un mode de détection « Vision du diable » (`devilsSight`), enregistré à `setup` et donné EN MÉMOIRE (rien n'est écrit) aux tokens
 *    dont l'acteur a l'invocation (`devils-sight`), à chaque mise en place des sources de vision (`initializeVisionSources`) : la cible
 *    à 120 ft s'affiche nette, comme vue normalement — la règle est celle de `canSee` (adapter/vision/vision.mjs, `devilsSightSeesToken`) ;
 *  - l'ouïe d'un observateur Aveuglé passe par un mode spécial donné en mémoire (`dasHearing`) : le cœur saute la perception de la
 *    lumière d'une source aveuglée, et un personnage Aveuglé ne voyait plus ce qu'il entend ;
 *  - une créature entendue (contour) porte une petite oreille au-dessus de son token, et, au survol, « Entendu, pas vu » : de loin, le
 *    contour d'un token à anneau passait pour une créature vue. (L'anneau dynamique ne se retire pas côté client sans patcher le cœur.)
 */

import { MODULE_ID } from "../constants.mjs";
import { canSee, viewBetween, isVisionAvailable, devilsSightRange, ownDarknessSight, devilsSightSeesToken, senseReachesToken, asSeenBy,
  isSenseless, sensedThrough } from "../adapter/vision/vision.mjs";
import { declaredSensesOf, mutedSensesOf } from "../adapter/vision/senses.mjs";
import { hiddenFrom } from "../adapter/vision/stealth.mjs";
import { canHear } from "../adapter/vision/hearing.mjs";
import { sensesThrough, CORE_JUDGED, DEVILS_SIGHT, DEVILS_SIGHT_OUTLINE, HEARING_MODE, SENSE_MODE, SENSE_OUTLINE,
  grantInMemoryModes, tintOutlineShader, FIELD_MODES, fieldOfView, colourCore, COLOUR_CORE_UNIFORM, COLOUR_CORE_SATURATION,
  modeDrawsHidden
} from "../core/vision/light.mjs";
import { hidesIdentity, onlyLocated, drawsSensed } from "../core/vision/senses.mjs";
import { route } from "../runtime/router.mjs";
import { theaterActive } from "../runtime/table/theater-state.mjs";
import { perceivesPlane } from "../adapter/vision/plane.mjs";
import { loc } from "../runtime/shared.mjs";
import { veiledTokens } from "../runtime/table/shown-name.mjs";

const SIMULATED = `${MODULE_ID}.`;   // préfixe des sources de vision jetables (adapter/vision/vision.mjs, SOURCE_PREFIX)
const SIGHT = 0;                      // DetectionMode.DETECTION_TYPES.SIGHT
const OWN_DARKNESS_RANGE = 9999;      // §447 : portée du mode « Vision du diable » de qui ne voit qu'à travers ses propres Ténèbres (le test l'ignore)

let hearingFilter = null;
function filter() {
  return hearingFilter ??= foundry.canvas.rendering.filters.OutlineOverlayFilter.create({
    outlineColor: [0.55, 0.8, 1, 1], knockout: true, wave: true
  });
}

let senseFilter = null;
function sensedFilter() {
  return senseFilter ??= foundry.canvas.rendering.filters.OutlineOverlayFilter.create({
    outlineColor: [...SENSE_OUTLINE.outlineColor], knockout: SENSE_OUTLINE.knockout, wave: SENSE_OUTLINE.wave
  });
}

/** Les deux documents d'un test : l'observateur (sa source de vision) et la cible, si c'est un token. */
function pair(visionSource, object) {
  const Token = foundry.canvas.placeables.Token;
  if ( !(object instanceof Token) ) return null;
  const observer = visionSource?.object?.document;
  return (observer && object.document) ? { observer, target: object.document } : null;
}

/**
 * Core#493: what lies between an observer and its target, read once for all the detection modes of one test. The core makes a new `config`
 * for each test (groups/visibility.mjs `_createVisibilityTestConfig`) and hands it to every mode in turn, without waiting: kept on that
 * object, an answer goes away with its test and can never be out of date.
 */
const looks = new WeakMap();
export function lookOf(visionSource, config, { observer, target }) {
  let bySource = looks.get(config);
  if ( !bySource ) looks.set(config, bySource = new Map());
  let look = bySource.get(visionSource);
  if ( !look ) {
    let seen = null;
    look = { view: viewBetween(observer, target), seen: () => (seen ??= (canSee(observer, target, { ignoreHidden: true }) === true)) };
    bySource.set(visionSource, look);
  }
  return look;
}

/**
 * Ce qu'une brume ou des ténèbres entre l'observateur et la cible font à ce mode : `"blocked"` (la vue ne passe pas), `"pierce"` (un sens
 * qui perce des ténèbres, jugé par le moteur : portée et ligne de vue sans les bords des ténèbres — issue #42), ou null (rien entre les
 * deux, ou le test du cœur suffit : les modes sans murs, `CORE_JUDGED` — vibrations, Sense All, Sense Invisibility ; un sens qui perce
 * une brume seule).
 */
function blockFor(id, visionSource, config) {
  if ( !isVisionAvailable() ) return null;
  const p = pair(visionSource, config.object);
  if ( !p ) return null;
  const look = lookOf(visionSource, config, p);
  const { blocked: best, centre, lines } = look.view;
  // A clear line between corners only: the screen still looks from the centre, where the core's own test or a piercing sense judges —
  // when the rules do see along such a line (it may meet a wall, or end in the dark): the core knows nothing of a fog. The rules' own
  // sources are not asked again.
  const blocked = lines ? centre : best;
  if ( !blocked.fog && !blocked.darkness ) return null;
  if ( !(sensesThrough(blocked) ?? []).includes(id) ) {
    const simulated = String(visionSource.sourceId ?? "").startsWith(SIMULATED);
    return (lines && (simulated || look.seen())) ? null : "blocked";
  }
  return (CORE_JUDGED.includes(id) || !blocked.darkness) ? null : "pierce";
}

/** Un mode spécial de l'observateur (vision aveugle, voir l'invisible…) la détecte-t-il ? Il a priorité : son propre rendu. */
function specialDetects(visionSource, config) {
  const doc = visionSource.object.document;
  const modes = CONFIG.Canvas.detectionModes;
  return Object.entries(doc.detectionModes ?? {}).some(([id, mode]) => (id !== "basicSight") && (id !== "lightPerception")
    && (modes[id]?.testVisibility(visionSource, mode, config) === true));
}

/** On ne la voit pas, mais on l'entend : contour ondulant. */
function heard(visionSource, config) {
  if ( !isVisionAvailable() || String(visionSource?.sourceId ?? "").startsWith(SIMULATED) ) return false;
  const p = pair(visionSource, config.object);
  if ( !p || !canHear(p.observer, p.target) ) return false;
  if ( specialDetects(visionSource, config) ) return false;
  config.object.detectionFilter = filter();
  return true;
}

const reported = new Set();
/** Une erreur de la brume ou de l'ouïe, dite une fois (avec sa pile) : l'affichage retombe sur le cœur. */
function reportOnce(err) {
  const key = String(err?.message ?? err);
  if ( reported.has(key) ) return;
  reported.add(key);
  console.error(`${MODULE_ID} | perception (mist, hearing, plane): ${key}\n${err?.stack ?? ""}`);
}

/**
 * §185: is the target Hidden from the observer behind this vision source? Never for the rules' throwaway sources (they judge
 * `hiddenFrom` themselves, and `canSee({ ignoreHidden })` must still detect the creature: Search, passive Perception).
 */
function hiddenFromSource(visionSource, object) {
  if ( String(visionSource?.sourceId ?? "").startsWith(SIMULATED) ) return false;
  const p = pair(visionSource, object);
  return !!p && hiddenFrom(p.observer, p.target);
}

/** §225 : la cible est-elle hors de portée de perception de l'observateur, d'un plan à l'autre (Éthéré) ? */
function offPlane(visionSource, object) {
  const p = pair(visionSource, object);
  return !!p && !perceivesPlane(p.observer, p.target);
}

/**
 * La sous-classe d'un mode de détection : aucun ne perçoit d'un plan à l'autre sans vue de l'Éthéré (§225) ; la vue s'arrête à la
 * brume ; la perception de la lumière entend en dernier recours.
 */
function extend(id, mode) {
  const Base = mode.constructor;
  const sight = mode.type === SIGHT;
  const listens = id === "lightPerception";
  const Extended = class extends Base {
    testVisibility(visionSource, tokenMode, config) {
      // §220 : Théâtre de l'esprit — le test du cœur seul.
      if ( theaterActive() ) return super.testVisibility(visionSource, tokenMode, config);
      try { if ( offPlane(visionSource, config.object) ) return false; }
      catch(err) { reportOnce(err); }
      // Réglage `unconsciousSenses` : un observateur Inconscient ne perçoit plus rien, par aucun mode.
      try { if ( isSenseless(visionSource?.object?.document) ) return false; }
      catch(err) { reportOnce(err); }
      // `senseNeeds` : ce sens de la fiche dépend de l'ouïe ou de la vue de son porteur, Assourdi ou Aveuglé — éteint.
      try { if ( mutedSensesOf(visionSource?.object?.document).includes(id) ) return false; }
      catch(err) { reportOnce(err); }
      // §185: Hidden (the engine's Hide effect, without the core's Invisible status) — not drawn for an enemy that has not found it.
      // The core's sight only knows Invisible; the rules (`canSee`) already refused it, the screen now follows them.
      try { if ( !modeDrawsHidden(id) && hiddenFromSource(visionSource, config.object) ) return false; }
      catch(err) { reportOnce(err); }
      // Ce que le moteur ajoute ne doit jamais casser l'affichage du cœur : une erreur → le test du cœur seul, et la pile une fois.
      let block = null;
      try { block = blockFor(id, visionSource, config); }
      catch(err) { reportOnce(err); }
      // Issue #42 : un sens qui perce des ténèbres (vision aveugle, vision véritable) — le test du cœur compte leurs bords comme des murs.
      if ( (block === "pierce") && (id !== DEVILS_SIGHT.mode) ) {
        if ( !tokenMode.enabled ) return false;
        try {
          const p = pair(visionSource, config.object);
          return !!p && senseReachesToken(p.observer, p.target, tokenMode.range, id);
        }
        catch(err) { reportOnce(err); }
      }
      if ( !sight && !listens ) return super.testVisibility(visionSource, tokenMode, config);
      // Issue #42 : un observateur qui voit l'Invisible (Détection de l'invisibilité) — la vue de base du cœur refuse toute cible Invisible
      // (detection-mode.mjs `_canDetect`) ; on lui présente la cible dévoilée, comme les règles (`asSeenBy`).
      const original = config;   // l'ouïe pose son filtre sur le vrai token, jamais sur la vue dévoilée
      if ( sight ) {
        try {
          const p = pair(visionSource, config.object);
          const seen = p ? asSeenBy(p.observer, config.object) : config.object;
          if ( seen !== config.object ) config = { ...config, object: seen };
        }
        catch(err) { reportOnce(err); }
      }
      const blocked = sight && (block === "blocked");
      if ( !blocked && super.testVisibility(visionSource, tokenMode, config) ) return true;
      if ( !listens || !tokenMode.enabled ) return false;
      try { return heard(visionSource, original); }
      catch(err) { reportOnce(err); return false; }
    }
  };
  Object.defineProperty(Extended, "name", { value: `${Base.name}${MODULE_ID.replace(/\W/g, "")}` });
  return new Extended(mode.toObject());
}

/**
 * Issue #42 : le mode de détection « Vision du diable ». Une vue (`SIGHT`) bornée par les murs, qui ne s'arrête pas aux ténèbres : son test
 * est celui des règles (`devilsSightSeesToken` : 120 ft, ligne de vue sans les bords des ténèbres, ni Invisible, ni Aveuglé, ni brume).
 * Pas proposé dans la configuration du token (donné par l'invocation).
 *
 * Issue #42, suite (0.281.1) : un filtre — le token teinté de rouge, avec un liseré rouge sombre (`DEVILS_SIGHT_OUTLINE`, `devilsSightFilter`) :
 * un token net veut dire « vue normale » (choix de l'utilisateur). Sans filtre, le cœur ne le
 * dessinait que sous le voile de vision : la zone vue par l'observateur s'arrête au bord des Ténèbres (leurs bords sont des murs de vue),
 * et la cible restait une silhouette noire, quoique « visible » et ciblable. Le cœur ne consulte ce mode que si la vue de base et la
 * perception de la lumière ont échoué : en pleine vue, aucun liseré.
 */
/**
 * Le filtre de la Vision du diable : le contour du cœur (`OutlineOverlayFilter`, sans knockout ni ondulation, épaisseur fixe) dont le shader
 * teinte aussi le token en rouge (`tintOutlineShader`). Si le shader du cœur a changé, le contour seul (et un avertissement, une fois).
 */
function devilsSightFilter() {
  const Outline = foundry.canvas.rendering.filters.OutlineOverlayFilter;
  const tinted = tintOutlineShader(Outline._createFragmentShader());
  if ( !tinted ) reportOnce(new Error("Devil's Sight: core outline shader changed, red tint not applied"));
  const Filter = !tinted ? Outline : class DevilsSightFilter extends Outline {
    static get defaultUniforms() {
      return { ...super.defaultUniforms, tintColor: [...DEVILS_SIGHT_OUTLINE.tintColor], tintStrength: DEVILS_SIGHT_OUTLINE.tintStrength };
    }
    static _createFragmentShader() { return tinted; }
  };
  const filter = Filter.create({
    outlineColor: [...DEVILS_SIGHT_OUTLINE.outlineColor], knockout: DEVILS_SIGHT_OUTLINE.knockout, wave: DEVILS_SIGHT_OUTLINE.wave
  });
  filter.thickness = DEVILS_SIGHT_OUTLINE.thickness;   // un accesseur du filtre, pas un uniform (rendering/filters/outline-overlay.mjs:156)
  filter.animated = false;                              // épaisseur fixe : le contour du cœur « respire » sinon (outline-overlay.mjs:170)
  return filter;
}

function devilsSightMode() {
  const DetectionMode = foundry.canvas.perception.DetectionMode;
  class DetectionModeDevilsSight extends DetectionMode {
    static getDetectionFilter() {
      return this._detectionFilter ??= devilsSightFilter();
    }
    testVisibility(visionSource, mode, config) {
      if ( !mode?.enabled ) return false;
      const p = pair(visionSource, config.object);
      if ( !p ) return false;
      return devilsSightSeesToken(p.observer, p.target);
    }
  }
  return new DetectionModeDevilsSight({ id: DEVILS_SIGHT.mode, label: "DND5ECOMBAT.Vision.DevilsSight", tokenConfig: false,
    type: DetectionMode.DETECTION_TYPES.SIGHT, walls: true, angle: true });
}

/**
 * Issue #42 : le mode « Vision du diable » donné en mémoire aux tokens qui ont une source de vision et dont l'acteur a l'invocation — comme
 * dnd5e projette les sens de la fiche (documents/token.mjs `applySenseOverrides`), sans rien écrire. Les données préparées du token sont
 * refaites à chaque mise à jour ; le cœur rappelle ce hook à chaque mise en place des sources (groups/visibility.mjs:192).
 */
function grantModes(sources) {
  for ( const source of sources?.values?.() ?? [] ) grantOn(source.object?.document);
}

/**
 * Les modes en mémoire d'un token. Aussi rejoué sur TOUS les tokens de la scène à chaque rafraîchissement de la vue (`grantAll`,
 * `sightRefresh`) : un état posé ou retiré (Aveuglé : `Token#_onApplyStatusEffect` ne refait que la source de ce token,
 * placeables/token.mjs:4580), un acteur ou un token mis à jour refont les données préparées sans remettre en place toutes les sources —
 * ces modes disparaissaient jusqu'à la mise en place suivante (vu le 2026-11-08 : un Rôdeur Aveuglé à la main n'entendait rien).
 */
function grantOn(doc) {
  if ( !doc?.detectionModes || !doc.sight?.enabled ) return false;
  blindIfSenseless(doc.object);
  // Avant les modes en mémoire : il lit ceux que dnd5e a projetés de la fiche.
  grantField(doc);
  // L'ouïe d'un Aveuglé en DERNIER (core/vision/light.mjs `grantInMemoryModes`) : le cœur essaie les modes spéciaux dans l'ordre.
  return grantInMemoryModes(doc.detectionModes, grantedSenses(doc));
}

/**
 * §527 (baileywiki's report, 2026-11-24): what a token's in-memory modes need from its sheet (Devil's Sight, Shadow's own darkness,
 * declared senses) — read once per preparation of the token's data, not on every vision refresh: while a token walks,
 * `sightRefresh` comes every frame, for ALL tokens, and re-reading every item of every sheet took over 2 s of a 6 s walk on the bench.
 * Preparing the token's data rebuilds `detectionModes` (a new object): that is the sign to read again. A changed item, effect or
 * actor (`regrant`) also drops what was read.
 */
const sensesRead = new WeakMap();

function grantedSenses(doc) {
  const memo = sensesRead.get(doc);
  if ( memo && (memo.modes === doc.detectionModes) ) return memo.senses;
  const modes = CONFIG.Canvas.detectionModes;
  const devilsRange = devilsSightRange(doc);
  const senses = {
    // §447 : qui voit à travers ses propres Ténèbres reçoit aussi ce mode (sa règle, `devilsSightSeesToken`, n'y met pas de limite).
    devilsSight: modes[DEVILS_SIGHT.mode] ? (devilsRange || (ownDarknessSight(doc) ? OWN_DARKNESS_RANGE : 0)) : 0,
    sense: !!modes[SENSE_MODE] && (declaredSensesOf(doc.actor).length > 0),
    hearing: !!modes[HEARING_MODE],
    // Devil's Sight range for the field of view (`grantField`), even when its detection mode is missing.
    devilsRange
  };
  sensesRead.set(doc, { modes: doc.detectionModes, senses });
  return senses;
}

/**
 * Le champ de vue d'un sens (core/vision/light.mjs `fieldOfView`), posé en mémoire sur la vue PRÉPARÉE du token — portée, mode de vision,
 * image — comme dnd5e y projette la vision dans le noir : la carte se voit jusqu'à la portée de la vision véritable, de la vision
 * aveugle ou de la Vision du diable. Rien n'est écrit ; la préparation des données du token efface tout, ce hook le remet. Changé,
 * la source de vision de ce token est refaite (elle seule). Ce que ce champ ne fait pas, faute de remplacer la source de vision du
 * cœur : percer une source de ténèbres, ou servir à un observateur Aveuglé — là, seuls les tokens sont montrés, comme avant.
 */
function grantField(doc) {
  const modes = doc.detectionModes;
  // Un sens éteint (`senseNeeds` : une vision aveugle par l'ouïe, son porteur Assourdi) ne fait pas de champ de vue non plus.
  const muted = mutedSensesOf(doc);
  const enabled = id => (!muted.includes(id) && (modes[id]?.enabled ?? true) && (modes[id]?.range > 0)) ? modes[id].range : 0;
  const devilsSight = CONFIG.Canvas.visionModes?.[FIELD_MODES.devilsSight.id] ? grantedSenses(doc).devilsRange : 0;
  const field = fieldOfView({ darkvision: enabled("basicSight"), seeAll: enabled("seeAll"), blindsight: enabled("blindsight"),
    devilsSight });
  // Issue #318: a colour sense shorter than the darkvision keeps its inner disc in colour.
  setColourCore(doc, field ? 0 : colourCore({ sight: (doc.sight.visionMode === "darkvision") ? doc.sight.range : 0,
    seeAll: enabled("seeAll"), devilsSight, pixels: canvas.dimensions?.distancePixels ?? 0, external: doc.object?.externalRadius ?? 0 }));
  if ( !field || !CONFIG.Canvas.visionModes?.[field.visionMode] ) {
    // Le sens n'est plus là (la préparation du token a remis la vue de la fiche) : la source qui porte encore son champ
    // est refaite.
    const stale = doc.object?.vision?.visionMode?.id;
    if ( stale && FIELD_IDS.includes(stale) && !doc.object.destroyed ) doc.object.initializeVisionSource();
    return;
  }
  const sight = doc.sight;
  const range = Number.isFinite(field.range) ? field.range : (canvas.dimensions?.maxR ?? sight.range);
  if ( (sight.visionMode === field.visionMode) && (sight.range === range) ) return;
  Object.assign(sight, { range, visionMode: field.visionMode, contrast: field.contrast, saturation: field.saturation,
    brightness: field.brightness });
  if ( doc.object?.vision && !doc.object.destroyed ) doc.object.initializeVisionSource();
}

const FIELD_IDS = Object.values(FIELD_MODES).map(mode => mode.id);

/**
 * Issue #318: the colour core of each token (core/vision/light.mjs `colourCore`), read when its data is prepared (`grantField`) and given to
 * the background shader of its vision source — at once, and each time the core builds that source's shaders again.
 */
const colourCores = new WeakMap();

function setColourCore(doc, ratio) {
  if ( ratio > 0 ) colourCores.set(doc, ratio);
  else colourCores.delete(doc);
  applyColourCore(doc);
}

function applyColourCore(doc) {
  const uniforms = doc?.object?.vision?.layers?.background?.shader?.uniforms;
  if ( !uniforms || !(COLOUR_CORE_UNIFORM in uniforms) ) return;
  uniforms[COLOUR_CORE_UNIFORM] = colourCores.get(doc) ?? 0;
}

/**
 * Issue #318: the core's background shader for vision, whose desaturation spares the colour core. Given to the `darkvision` vision
 * mode only when it still has the core's shader (another module's own darkvision is left alone); with a core of 0 — every token
 * without a shorter colour sense — it draws exactly as the core's.
 */
function installColourCore(visionModes) {
  const Base = foundry.canvas.rendering?.shaders?.BackgroundVisionShader;
  const background = visionModes?.darkvision?.vision?.background;
  if ( !Base || !background || (background.shader && (background.shader !== Base)) ) return;
  class ColourCoreBackgroundVisionShader extends Base {
    static get FRAGMENT_UNIFORMS() {
      return `${super.FRAGMENT_UNIFORMS}
  uniform float ${COLOUR_CORE_UNIFORM};`;
    }

    static SATURATION = COLOUR_CORE_SATURATION;

    static get defaultUniforms() {
      return { ...super.defaultUniforms, [COLOUR_CORE_UNIFORM]: 0 };
    }
  }
  background.shader = ColourCoreBackgroundVisionShader;
}

/** Les modes de vision des champs de vue (`FIELD_MODES`), absents de la configuration des tokens : le moteur les choisit. */
function fieldModes() {
  const VisionMode = foundry.canvas.perception.VisionMode;
  const shader = foundry.canvas.rendering.shaders.ColorAdjustmentsSamplerShader;
  const out = {};
  for ( const { id, label, contrast, saturation, brightness, grey } of Object.values(FIELD_MODES) ) {
    out[id] = new VisionMode({
      id, label, tokenConfig: false,
      ...(grey ? { canvas: { shader, uniforms: { contrast: 0, saturation: -1, exposure: 0 } },
        lighting: { background: { visibility: VisionMode.LIGHTING_VISIBILITY.REQUIRED } } } : {}),
      vision: { darkness: { adaptive: false }, defaults: { contrast, saturation, brightness } }
    });
  }
  return out;
}

/**
 * Issue #42, suite (Archibald, 0.281.0) : la préparation des données d'un token (`TokenDocument#reset`) refait `detectionModes` depuis la
 * source — les modes en mémoire disparaissent, et rien ne refait la vue avant le prochain `sightRefresh` (une cible qui bouge ne le
 * déclenche pas) : la cible dans les Ténèbres passait au contour de l'ouïe. Un effet qui vise le token (`token.…`, celui du joueur sur
 * `token.detectionModes.devilsSight.range`) fait refaire le token à CHAQUE mise à jour de l'acteur (`_onRelatedUpdate`,
 * documents/token.mjs:3810) et laissait `{ range }` sans `enabled`. Le hook de la mise à jour vient après cette préparation : on redonne
 * les modes aux tokens touchés, et, s'il en manquait, la vue se refait.
 */
function regrant(docs) {
  if ( !canvas?.ready ) return;
  for ( const doc of docs ) if ( doc ) sensesRead.delete(doc);
  let changed = false;
  for ( const doc of docs ) if ( doc?.parent === canvas.scene ) changed = grantOn(doc) || changed;
  if ( changed ) refreshVisibility();
}

/**
 * Les documents que porte une scène. Le client refait la scène entière (`Scene#reset`, donc les données préparées de TOUS ses
 * tokens) après la création, la mise à jour ou la suppression de l'un d'eux — un dessin déplacé, un autre token qui bouge —, sans
 * toujours refaire la vue : les modes en mémoire de chaque token disparaissaient jusqu'au `sightRefresh` suivant, et la créature
 * entendue n'était plus dessinée (vu le 2026-11-19 : un token déplacé, un dessin créé).
 */
function sceneDocumentNames() {
  const embedded = Object.keys(CONFIG.Scene?.documentClass?.metadata?.embedded ?? {});
  return embedded.length ? embedded : ["AmbientLight", "AmbientSound", "Drawing", "Note", "Region", "Tile", "Token", "Wall"];
}

/** Les modes en mémoire de tous les tokens de la scène affichée, redonnés sans refaire la vue : le hook précède le rendu. */
function regrantScene(doc) {
  if ( !canvas?.ready || (doc?.parent !== canvas.scene) ) return;
  for ( const token of canvas.scene.tokens ?? [] ) if ( token !== doc ) grantOn(token);
}

function tokensOfActor(actor) {
  return actor?.getActiveTokens?.(false, true) ?? [];
}

/**
 * Réglage `unconsciousSenses` : la source de vision d'un Inconscient est aveuglée (`blinded.unconscious`, point-vision-source.mjs:172-182) —
 * son écran passe en mode « cécité », comme Aveuglé. Le cœur ne remet que ses propres clés (`blind`, `burrow`, placeables/token.mjs:936) :
 * la nôtre reste jusqu'au réveil ; changée, la source est refaite (elle seule).
 */
function blindIfSenseless(token) {
  const vision = token?.vision;
  if ( !vision?.blinded ) return;
  const want = isSenseless(token.document);
  if ( !!vision.blinded.unconscious === want ) return;
  vision.blinded.unconscious = want;
  token.initializeVisionSource();
}

function grantAll() {
  if ( !canvas?.ready ) return;
  for ( const token of canvas.tokens.placeables ) grantOn(token.document);
}

/**
 * Issue #42 : l'ouïe d'un observateur Aveuglé. Le cœur saute la vue de base et la perception de la lumière d'une source aveuglée
 * (groups/visibility.mjs, `if ( visionSource.isBlinded ) continue`) — or l'ouïe passe par la perception de la lumière (`heard`) : un
 * personnage Aveuglé ne voyait plus à l'écran les créatures qu'il entend. Ce mode spécial (SOUND, ni murs ni angle : `canHear` juge
 * murs de son, surdité, cible cachée ou morte), donné en mémoire à chaque token avec une source de vision, n'agit que pour une source
 * aveuglée et jamais pour les sources jetables des règles (entendre n'est pas voir) ; le cœur pose son filtre, le contour de l'ouïe.
 */
function hearingMode() {
  const DetectionMode = foundry.canvas.perception.DetectionMode;
  class DetectionModeHearing extends DetectionMode {
    static getDetectionFilter() { return filter(); }
    testVisibility(visionSource, mode, config) {
      if ( !mode?.enabled || !visionSource?.isBlinded || !isVisionAvailable() ) return false;
      if ( String(visionSource.sourceId ?? "").startsWith(SIMULATED) ) return false;
      const p = pair(visionSource, config.object);
      return !!p && canHear(p.observer, p.target);
    }
  }
  return new DetectionModeHearing({ id: HEARING_MODE, label: "DND5ECOMBAT.Vision.Ouie", tokenConfig: false,
    type: DetectionMode.DETECTION_TYPES.SOUND, walls: false, angle: false });
}

/**
 * Les sens déclarés par du contenu (clé `sense` : Détection du mal et du bien, Perception divine…). Leur règle est celle du moteur
 * (`sensedThrough` : portée, ce que le sens détecte, mur s'il en tient compte, protections de la cible) : la créature dont la
 * position est connue se dessine avec un contour, où qu'elle soit — ces sens ne sont pas une vue, ni brume ni ténèbres ne les
 * arrêtent. Une simple présence (`reveals: "presence"`) ne dessine rien : la position n'est pas connue ; une aura
 * (`reveals: "aura"`) marque la créature déjà vue (`refreshMark`). Une créature cachée de l'observateur n'est montrée que par un
 * sens qui la localise (issue #107 : sa case est connue, elle reste non vue et Cachée), jamais par une vue déclarée. Jamais pour les sources jetables des règles, qui lisent `sensedBy`
 * elles-mêmes.
 */
function senseMode() {
  const DetectionMode = foundry.canvas.perception.DetectionMode;
  class DetectionModeDeclaredSense extends DetectionMode {
    static getDetectionFilter() { return sensedFilter(); }
    testVisibility(visionSource, mode, config) {
      if ( !mode?.enabled || !isVisionAvailable() ) return false;
      if ( String(visionSource?.sourceId ?? "").startsWith(SIMULATED) ) return false;
      const p = pair(visionSource, config.object);
      if ( !p ) return false;
      // Issue #107: a sense that locates still draws a Hidden creature (its square is known); a declared sight does not.
      return drawsSensed(sensedThrough(p.observer, p.target), hiddenFrom(p.observer, p.target));
    }
  }
  return new DetectionModeDeclaredSense({ id: SENSE_MODE, label: "DND5ECOMBAT.Vision.Sens", tokenConfig: false,
    type: DetectionMode.DETECTION_TYPES.OTHER, walls: false, angle: false });
}

/** À `setup` : après le cœur et le système (dnd5e ajoute ses modes à `init`). */
function installModes() {
  const modes = CONFIG.Canvas.detectionModes;
  modes[DEVILS_SIGHT.mode] ??= devilsSightMode();
  modes[SENSE_MODE] ??= senseMode();
  modes[HEARING_MODE] ??= hearingMode();
  const visionModes = CONFIG.Canvas.visionModes;
  if ( visionModes && foundry.canvas.perception.VisionMode ) {
    for ( const [id, mode] of Object.entries(fieldModes()) ) visionModes[id] ??= mode;
    installColourCore(visionModes);
  }
  for ( const [id, mode] of Object.entries(modes) ) {
    const extended = mode ? extend(id, mode) : null;
    if ( extended ) modes[id] = extended;
  }
}

/** Ce qui change ce qu'on voit ou entend sans bouger un token : une brume posée ou levée, se cacher, être assourdi. */
function refreshVisibility() {
  if ( !canvas?.ready ) return;
  canvas.perception.update({ refreshVision: true });
  for ( const token of canvas.tokens.placeables ) token.renderFlags.set({ refreshVisibility: true });
}

export function registerPerception() {
  route("setup", installModes, { label: "perception: detection modes not installed" });
  route("initializeVisionSources", grantModes, { label: "perception: Devil's Sight or blind hearing not granted" });
  route("initializePointVisionSourceShaders", source => applyColourCore(source?.object?.document),
    { label: "perception: colour core of a shorter Truesight not drawn" });
  // À chaque rafraîchissement de la vue : `restrictVisibility` demande `refreshVisibility` à chaque token puis appelle `sightRefresh`
  // (groups/visibility.mjs:809-828) — les tokens n'appliquent ce drapeau qu'après. Les modes en mémoire sont donc là au moment du test,
  // quoi qu'ait refait le cœur entre-temps (données préparées refaites après un état, un acteur, un token mis à jour).
  route("sightRefresh", grantAll, { label: "perception: Devil's Sight or blind hearing not granted again" });
  const again = { label: "perception: Devil's Sight or blind hearing not granted after an update" };
  route("updateActor", actor => regrant(tokensOfActor(actor)), again);
  route("updateToken", doc => regrant([doc]), again);
  for ( const hook of ["createItem", "updateItem", "deleteItem"] ) route(hook, item => regrant(tokensOfActor(item?.parent)), again);
  // §527: an effect changes what the sheet grants (an item switched on or off) — its tokens read their senses again.
  for ( const hook of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"] ) {
    route(hook, effect => regrant(tokensOfActor(effect?.parent?.documentName === "Actor" ? effect.parent : effect?.parent?.parent)), again);
  }
  for ( const name of sceneDocumentNames() ) {
    for ( const action of ["create", "update", "delete"] ) route(`${action}${name}`, regrantScene, again);
  }
  registerHeardMarks();
  const refresh = { label: "perception: display not refreshed" };
  for ( const hook of ["createRegion", "updateRegion", "deleteRegion", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect"] ) {
    route(hook, refreshVisibility, refresh);
  }
}

/* -------------------------------------------- */
/*  Issue #42 : l'oreille des créatures entendues */
/* -------------------------------------------- */

/** L'oreille de Font Awesome 6 (`ear-listen`) ; la cible d'une créature localisée par un sens déclaré (`location-crosshairs`). */
const EAR = "\uf2a2";
const LOCATED = "\uf601";
const MAGIC = "\uf0d0";   // `wand-magic` : l'aura d'une créature vue qui porte de la magie (`reveals: "aura"`)
const MARKS = Object.freeze({
  heard: Object.freeze({ glyph: EAR, label: "Vision.Entendu", line: 0x8ccdff, fill: 0xd6ecff }),
  located: Object.freeze({ glyph: LOCATED, label: "Vision.Localise", line: 0xc79bff, fill: 0xe8d9ff }),
  aura: Object.freeze({ glyph: MAGIC, label: "Vision.Aura", line: 0xff7ad9, fill: 0xffd6f3, ring: true })
});
const marks = new Map();   // id du token → { root, label, r, kind }
let markLayer = null;

function markLayerOf() {
  if ( !markLayer || markLayer.destroyed || (markLayer.parent !== canvas.interface) ) {
    markLayer = canvas.interface.addChild(new PIXI.Container());
    markLayer.eventMode = "none";
    markLayer.zIndex = 1040;   // au-dessus du calque des tokens (200), sous le sablier (1050, ui/awaiting.mjs)
  }
  return markLayer;
}

/** Une pastille sombre au filet de la couleur du contour (ouïe, sens déclaré), son signe ; au survol, « Entendu, pas vu ». */
function buildMark(kind) {
  const look = MARKS[kind];
  const r = Math.max(9, canvas.grid.size * 0.13);
  const root = new PIXI.Container();
  const back = new PIXI.Graphics().beginFill(0x000000, 0.6).drawCircle(0, 0, r).endFill()
    .lineStyle(2, look.line, 0.95).drawCircle(0, 0, r);
  const ear = new PIXI.Text(look.glyph, {
    fontFamily: ["Font Awesome 6 Pro", "Font Awesome 6 Free", "FontAwesome"], fontWeight: "900", fontSize: Math.round(r * 1.1),
    fill: look.fill, stroke: 0x000000, strokeThickness: 2
  });
  ear.anchor.set(0.5);
  const label = new PIXI.Text(loc(look.label), {
    fontFamily: "Signika", fontSize: Math.round(Math.max(12, r * 1.05)), fill: 0xffffff, stroke: 0x000000, strokeThickness: 4,
    align: "left"
  });
  label.anchor.set(0, 0.5);
  label.position.set(r + 4, 0);
  label.visible = false;
  // Une aura : un halo pâle autour du token, tracé à sa taille à chaque rafraîchissement (`refreshMark`).
  const ring = look.ring ? new PIXI.Graphics() : null;
  if ( ring ) root.addChild(ring);
  // Réglage `anonymousLocated` : la silhouette qui tient lieu d'image à une créature perçue sans être vue — l'icône de token par
  // défaut du cœur, à la taille du token, sous le contour du sens : qui la perçoit sans la voir sait où elle est, pas ce qu'elle
  // est.
  const stand = look.ring ? null : new PIXI.Sprite(PIXI.Texture.from(CONFIG.Token.documentClass.DEFAULT_ICON));
  if ( stand ) { stand.anchor.set(0.5); stand.visible = false; root.addChild(stand); }
  root.addChild(back, ear, label);
  return { root, label, r, kind, ring, ringSize: null, stand };
}

function dropMark(id) {
  const mark = marks.get(id);
  if ( !mark ) return;
  marks.delete(id);
  if ( !mark.root.destroyed ) mark.root.destroy({ children: true });
}

/**
 * Le token est-il affiché parce qu'on l'entend (le contour de l'ouïe) ou parce qu'un sens déclaré le localise (son contour), sur ce
 * client ? Le filtre d'abord : tant que rien n'a été entendu ni localisé il n'existe pas, et `Token#isVisible` relance le test de
 * visibilité entier du cœur à chaque lecture — or on passe ici à chaque `refreshToken` et `hoverToken` de chaque token.
 */
function perceivedAs(token) {
  if ( !token || token.destroyed ) return null;
  const watchers = auraWatchers();
  if ( (!hearingFilter && !senseFilter && !watchers.length) || (token.isVisible !== true) ) return null;
  if ( hearingFilter && (token.detectionFilter === hearingFilter) ) return viewers().some(doc => seenFromCorner(doc, token.document)) ? null : "heard";
  // Vue à travers un mur par une vue déclarée (`kind: "sight"`) : le contour, pas la marque « pas vue ».
  if ( senseFilter && (token.detectionFilter === senseFilter) ) {
    const verdicts = viewers().map(doc => (doc === token.document) ? null : sensedThrough(doc, token.document));
    return onlyLocated(verdicts) ? "located" : null;
  }
  // Une aura ne se pose que sur ce qui est vu : pas sur un token affiché par un mode spécial (son filtre), pas sur l'observateur.
  if ( !watchers.length || token.detectionFilter ) return null;
  return watchers.some(doc => (doc !== token.document) && (sensedThrough(doc, token.document) === "aura")) ? "aura" : null;
}

/**
 * Does this viewer see the token by a line between corners only (`viewBetween`)? The core's screen, which looks from its centre, draws it by
 * hearing at best: the mark « Heard, not seen (Disadvantage) » would be false.
 */
function seenFromCorner(doc, target) {
  return (doc !== target) && !!viewBetween(doc, target).lines && (canSee(doc, target) === true);
}

/**
 * Les tokens par lesquels ce client voit et dont l'acteur a un sens qui montre une aura (`reveals: "aura"`, Détection de la magie).
 * Relus quand la vue, un effet ou un objet change (`forgetAuraWatchers`) : `refreshMark` passe ici pour chaque token à chaque
 * rafraîchissement, et presque aucun acteur n'a un tel sens.
 */
let watchers = null;
function auraWatchers() {
  return watchers ??= viewers().filter(doc => declaredSensesOf(doc.actor).some(sense => sense.reveals === "aura"));
}

/** Les tokens par lesquels ce client voit (ses sources de vision, sans les sources jetables des règles). */
let viewing = null;
function viewers() {
  if ( viewing ) return viewing;
  viewing = [];
  for ( const source of canvas.effects?.visionSources ?? [] ) {
    const doc = source.object?.document;
    if ( doc?.actor && !String(source.sourceId ?? "").startsWith(SIMULATED) && !viewing.includes(doc) ) viewing.push(doc);
  }
  return viewing;
}
function forgetAuraWatchers() {
  watchers = null;
  viewing = null;
}

/** Réglage `anonymousLocated` du monde ; faux tant qu'il n'est pas lisible. */
function anonymousRule() {
  try { return game.settings.get(MODULE_ID, "anonymousLocated") === true; } catch { return false; }
}

/**
 * Réglage `anonymousLocated` : l'image, le nom, les barres, les icônes d'état et le bord d'un token perçu sans être vu sont retirés
 * de l'affichage de ce client, à chaque rafraîchissement (le cœur en remet une partie à chaque `refreshState`). Rien n'est écrit,
 * la classe du token n'est pas remplacée ; dès qu'il n'est plus anonyme, on demande au cœur de tout redessiner.
 */
const VEILED_PARTS = ["nameplate", "bars", "effects", "border"];   // le bord : sa couleur dit l'attitude de la créature
function veil(token, on) {
  if ( on ) {
    veiledTokens.add(token.id);
    // Pas son alpha : le maillage du cœur le recalcule à chaque image (occlusion).
    if ( token.mesh ) token.mesh.visible = false;
    for ( const part of VEILED_PARTS ) if ( token[part] ) token[part].visible = false;
    return;
  }
  if ( !veiledTokens.delete(token.id) || token.destroyed ) return;
  if ( token.mesh ) token.mesh.visible = token.visible;   // comme `Token#_refreshVisibility`
  for ( const part of VEILED_PARTS ) if ( token[part] ) token[part].visible = true;
  const known = token.constructor.RENDER_FLAGS ?? {};
  const flags = Object.fromEntries(["refreshState", "refreshNameplate", "refreshBars", "refreshEffects", "refreshBorder"]
    .filter(flag => flag in known).map(flag => [flag, true]));
  token.renderFlags?.set(flags);
}

function refreshMark(token) {
  if ( !canvas?.ready || !token?.document ) return;
  const kind = perceivedAs(token);
  if ( !kind ) { veil(token, false); dropMark(token.id); return; }
  let mark = marks.get(token.id);
  if ( mark && (mark.kind !== kind) ) { dropMark(token.id); mark = null; }
  if ( !mark ) marks.set(token.id, mark = buildMark(kind));
  if ( mark.root.parent !== markLayerOf() ) markLayerOf().addChild(mark.root);
  // Coin haut gauche du token (le sablier prend le haut droit, les minuteries le dessus).
  mark.root.position.set(token.x + (mark.r * 0.6), token.y + (mark.r * 0.6));
  mark.label.visible = !!token.hover;
  const anonymous = hidesIdentity(kind, anonymousRule());
  veil(token, anonymous);
  if ( mark.stand ) {
    mark.stand.visible = anonymous;
    if ( anonymous ) {
      mark.stand.width = token.w ?? 0;
      mark.stand.height = token.h ?? 0;
      mark.stand.position.set(((token.w ?? 0) / 2) - (mark.r * 0.6), ((token.h ?? 0) / 2) - (mark.r * 0.6));
      // Le contour par lequel le cœur dessine ce token (ouïe, sens déclaré) : le même, sur la silhouette.
      const outline = token.detectionFilter ?? null;
      if ( mark.stand.filters?.[0] !== outline ) mark.stand.filters = outline ? [outline] : null;
    }
  }
  if ( mark.ring ) {
    const size = Math.max(token.w ?? 0, token.h ?? 0);
    if ( size !== mark.ringSize ) {
      mark.ringSize = size;
      mark.ring.clear().lineStyle(Math.max(3, size * 0.04), MARKS.aura.line, 0.45).drawCircle(0, 0, size * 0.56);
    }
    mark.ring.position.set(((token.w ?? 0) / 2) - (mark.r * 0.6), ((token.h ?? 0) / 2) - (mark.r * 0.6));
  }
}

function clearMarks() {
  for ( const id of [...marks.keys()] ) dropMark(id);
  markLayer = null;
}

/** Issue #42 : chaque client pose l'oreille sur les tokens qu'il entend, à leur position affichée ; rien n'est écrit. */
function registerHeardMarks() {
  const opts = { label: "perception: hearing mark not drawn" };
  route("refreshToken", token => refreshMark(token), opts);
  route("hoverToken", token => refreshMark(token), opts);
  route("destroyToken", token => dropMark(token.id), opts);
  route("canvasTearDown", clearMarks, opts);
  for ( const hook of ["sightRefresh", "initializeVisionSources", "canvasTearDown", "createActiveEffect", "updateActiveEffect",
    "deleteActiveEffect", "createItem", "updateItem", "deleteItem"] ) route(hook, forgetAuraWatchers, opts);
}
