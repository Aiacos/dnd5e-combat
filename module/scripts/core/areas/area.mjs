/**
 * Qui est affecté par une zone d'effet. dnd5e 6.0 pose la zone mais ne désigne aucune cible :
 * c'est au moteur de dire qui, parmi les tokens qu'elle recouvre, doit faire sa sauvegarde.
 * Fonctions pures, aucune dépendance à Foundry (SPEC §5.1).
 */

import { alliedSides } from "../table/factions.mjs";

/**
 * @typedef {object} AreaCandidate
 * @property {string} token        UUID du token.
 * @property {string} actor        UUID de son acteur.
 * @property {string} name
 * @property {number} disposition  -1 hostile, 0 neutre, 1 amical (valeurs de Foundry), -2 secret.
 * @property {boolean} [defeated]  Créature hors de combat (morte), qu'une zone n'a plus à résoudre.
 * @property {boolean|null} [inVolume]  Pour une sphère : la créature est-elle dans la sphère et pas seulement dans
 *   le cylindre de la région (P2) ? false l'exclut ; null ou absent ne l'exclut pas.
 * @property {boolean|null} [lineOfEffect]  La zone l'atteint-elle (aucun plancher, aucun plafond entre son origine et
 *   la créature — P2, §14.2) ? false l'exclut ; null ou absent (impossible à dire) ne l'exclut pas.
 */

/**
 * @param {AreaCandidate[]} candidates       Tokens recouverts par la zone.
 * @param {object} options
 * @param {string|null} options.origin       UUID du token à l'origine de la zone.
 * @param {number|null} options.originDisposition
 * @param {boolean} options.excludeOrigin    Zone partant du lanceur (portée « soi ») : il n'en fait pas partie.
 * @param {string} [options.affects]         `target.affects.type` de l'activité : "ally", "enemy", ou tout autre = tout le monde.
 * @returns {AreaCandidate[]}
 */
export function selectAreaTargets(candidates, { origin, originDisposition, originSide=null, excludeOrigin, affects, max=null }) {
  const chosen = candidates.filter(c => {
    if ( c.defeated || (c.lineOfEffect === false) || (c.inVolume === false) || (c.offPlane === true) ) return false;   // §225
    if ( c.token === origin ) return !excludeOrigin && (affects !== "enemy");
    if ( (affects !== "ally") && (affects !== "enemy") ) return true;
    // Sans camp connu pour le lanceur, on ne devine pas : tout le monde est affecté, le MJ annulera au besoin.
    if ( (originDisposition === null) || (originDisposition === undefined) ) return true;
    const sameSide = alliedSides(c, originSide ?? { disposition: originDisposition });   // §181 : factions, sinon dispositions
    return affects === "ally" ? sameSide : !sameSide;
  });
  // §296 (repasse C2) : « jusqu'à six créatures de votre choix » (Lenteur, Soins de groupe) — `max`, les plus proches du centre de la zone.
  if ( !(Number.isInteger(max) && (max > 0)) || (chosen.length <= max) ) return chosen;
  return [...chosen].sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity)).slice(0, max);
}

/**
 * §401 : ceux que la zone PEUT affecter, quel que soit le camp (ligne d'effet, volume, plan, vivants ; le lanceur selon la portée) —
 * la liste que la question « créatures de votre choix » propose.
 * @param {AreaCandidate[]} candidates
 * @param {object} options  Comme `selectAreaTargets`.
 */
export function eligibleAreaTargets(candidates, options) {
  return selectAreaTargets(candidates, { ...options, affects: "", max: null })
    .filter(c => (c.token !== options.origin) || (options.affects !== "enemy"));
}

/** §401 : les réglages de la question « créatures de votre choix » dans une zone. */
export const ZONE_CHOICE_MODES = Object.freeze(["mixed", "always", "never"]);

/**
 * §401 : faut-il demander au lanceur quelles créatures la zone affecte ? `mixed` (défaut) : seulement si le choix d'office (alliés
 * épargnés, plafond `max`) laisse quelqu'un de côté ; `always` : dès qu'il y a quelqu'un ; `never` : jamais.
 * @param {string} mode
 * @param {Array<{token: string}>} eligible  `eligibleAreaTargets`.
 * @param {Array<{token: string}>} chosen    `selectAreaTargets` (le choix d'office).
 */
export function zoneChoiceNeeded(mode, eligible, chosen) {
  if ( (mode === "never") || !eligible.length ) return false;
  if ( mode === "always" ) return true;
  const picked = new Set(chosen.map(c => c.token));
  return eligible.some(c => !picked.has(c.token));
}

/**
 * §401 : qui une zone qui dure affecte, d'après le choix fait à sa pose (`picked` / `spared`) ; null si la créature n'était pas là
 * (la règle d'office décide alors).
 * @param {{picked?: string[], spared?: string[]}} state
 * @param {string} token  UUID.
 * @returns {boolean|null}
 */
export function pickedAtPose(state, token) {
  if ( state?.spared?.includes(token) ) return false;
  if ( state?.picked?.includes(token) ) return true;
  return null;
}

/**
 * Issue #476: does the effect an area carries (dnd5e's region behavior « apply active effect ») follow the choice of its save? Only in a
 * « creatures of your choice » area (`choice`) the engine reads as sparing the caster's side (`affects`), whose item asks for a save
 * (`saves`). dnd5e hands that effect to everybody inside. Without a save the engine has no judgement to follow (a homebrew aura that
 * helps the creatures of your choice, say): dnd5e's own stands.
 * @param {{choice: boolean, affects: string, saves: boolean}} area
 * @returns {boolean}
 */
export function carriedFollowsSave({ choice, affects, saves }) {
  return (choice === true) && (affects === "enemy") && (saves === true);
}

/**
 * Issue #476: does such an effect go to this creature? The sides as the save reads them: the caster's pick when there is one (`picked` /
 * `spared`), else `selectAreaTargets` (never the caster, nor its side: factions first, dispositions otherwise).
 * @param {{token: string, disposition: number, faction?: string|null, stance?: string|null}} creature
 * @param {{origin: string|null, originDisposition: number|null, originSide?: object|null, affects: string}} area
 * @param {{picked?: string[], spared?: string[]}|null} [state]
 * @returns {boolean}
 */
export function carriedEffectTakes(creature, area, state=null) {
  return pickedAtPose(state, creature.token) ?? (selectAreaTargets([creature], area).length > 0);
}

/* -------------------------------------------- */
/*  Zones qui durent                            */
/* -------------------------------------------- */

/**
 * Une zone qui dure rejoue son activité (sauvegarde, dégâts, effets) contre une créature à
 * certains moments, et au plus une fois par tour de jeu (règles 2024 : « une créature ne fait
 * cette sauvegarde qu'une fois par tour »).
 *
 * Moments connus :
 *  - "enter"      la créature entre dans la zone, ou la zone vient sur elle
 *  - "turnStart"  elle commence son tour dans la zone
 *  - "turnEnd"    elle y termine son tour
 *  - "moves"      elle s'y déplace : à chaque déplacement, sans limite par tour, et autant de fois que de cases
 *                 parcourues dans la zone (Croissance d'épines : « 2d4 par tranche de 1,50 m ») ; une zone qui
 *                 n'agit qu'ainsi n'agit pas à sa pose
 *
 * @typedef {object} AreaState
 * @property {string[]} on        Moments où la zone agit.
 * @property {string} turnKey     Tour de jeu auquel `hit` se rapporte.
 * @property {string[]} hit       Tokens déjà touchés pendant ce tour de jeu.
 */

/** Identifie un tour de jeu : tout change quand le tour passe. Hors combat, une seule clé. */
export function turnKeyOf(round, turn) {
  return (round === null) || (round === undefined) ? "hors-combat" : `${round}-${turn}`;
}

/**
 * Une propriété d'une zone qui ne vaut qu'à partir d'un tour de son lanceur (`fromPulse`, §367 : Tempête vengeresse — terrain
 * difficile, visibilité nulle et attaques à distance impossibles aux « tours 5 à 10 ») : vaut-elle déjà ? `rule` absente : non ;
 * sans `fromPulse` (`true`, `{}`) : dès la pose ; sinon dès le rejeu `fromPulse` du lanceur (`pulses` de l'état de la zone).
 * @param {true|{fromPulse?: number}|null|undefined} rule
 * @param {number|null|undefined} pulses  Les rejeux du lanceur déjà faits sur cette zone.
 * @returns {boolean}
 */
export function fromPulseReached(rule, pulses) {
  if ( !rule ) return false;
  const from = Number(rule.fromPulse) || 0;
  return (from <= 0) || ((Number(pulses) || 0) >= from);
}

/**
 * La zone peut-elle être déplacée maintenant (§16.14) ? Rayon de lune : « lors de vos tours suivants » — pas au tour même
 * où elle a été posée. Hors combat, toujours.
 * @param {AreaState} area
 * @param {string} turnKey  Le tour en cours (`turnKeyOf`).
 */
export function canMoveArea(area, turnKey) {
  if ( !area ) return false;
  if ( (turnKey === "hors-combat") || (area.turnKey === "hors-combat") ) return true;
  return area.turnKey !== turnKey;
}

/**
 * Les formes d'une région, translatées de (dx, dy) : cercles, ellipses, rectangles par leur `x, y`, polygones par leurs
 * `points` (x0, y0, x1, y1…). Les autres champs (rayon, élévation, trous) ne bougent pas.
 * @param {object[]} shapes
 * @returns {object[]}
 */
export function translateShapes(shapes, dx, dy) {
  return (shapes ?? []).map(shape => {
    const out = { ...shape };
    if ( Number.isFinite(out.x) ) out.x += dx;
    if ( Number.isFinite(out.y) ) out.y += dy;
    if ( Array.isArray(out.points) ) out.points = out.points.map((v, i) => v + ((i % 2) ? dy : dx));
    // §540: an Emanation keeps its position in its base shape (a token, a circle…).
    if ( out.base && (typeof out.base === "object") ) out.base = translateShapes([out.base], dx, dy)[0];
    return out;
  });
}

/** Le centre d'une forme (celui dont on mesure le déplacement), ou null. */
export function shapeCenter(shape) {
  if ( !shape ) return null;
  // §540: the core Emanation (dnd5e's Spirit Guardians, attached to its caster) has no position of its own, only its base's; a token
  // base's x/y is its corner, which moves exactly as its centre does — only the shift between two centres is ever used.
  if ( (shape.type === "emanation") && shape.base ) return shapeCenter(shape.base);
  if ( Array.isArray(shape.points) && shape.points.length >= 2 ) {
    const xs = shape.points.filter((_, i) => !(i % 2));
    const ys = shape.points.filter((_, i) => i % 2);
    return { x: xs.reduce((a, b) => a + b, 0) / xs.length, y: ys.reduce((a, b) => a + b, 0) / ys.length };
  }
  if ( (shape.type === "rectangle") && Number.isFinite(shape.width) ) return { x: shape.x + (shape.width / 2), y: shape.y + (shape.height / 2) };
  return Number.isFinite(shape.x) ? { x: shape.x, y: shape.y } : null;
}

/** État de départ d'une zone : ceux qu'elle a touchés à la pose l'ont été pour ce tour. */
export function openArea(on, turnKey, hit=[]) {
  return { on: [...on], turnKey, hit: [...hit] };
}

/**
 * La zone doit-elle agir sur ce token maintenant ?
 * @param {AreaState} area
 * @param {{event: string, token: string, turnKey: string}} context
 */
export function shouldTrigger(area, { event, token, turnKey }) {
  if ( !area.on.includes(event) ) return false;
  if ( event === "moves" ) return true;   // chaque déplacement compte, sans limite par tour
  return (area.turnKey !== turnKey) || !area.hit.includes(token);
}

/**
 * §80 : l'activité sœur que la zone rejoue à ce moment — la sienne propre quand la zone en joue plusieurs (`activities`, Faim de
 * Hadar : froid au début du tour, acide à la fin), sinon la seule (`activity`), sinon null (l'activité qui a posé la zone).
 * @param {AreaState & {activity?: string|null, activities?: Record<string, string>}} area
 * @param {string} event
 */
export function siblingFor(area, event) {
  return area?.activities?.[event] ?? area?.activity ?? null;
}

/**
 * §80 : sous quelle clé noter « déjà touché ce tour » : la créature, et l'activité quand la zone en joue une par moment — le froid
 * du début du tour n'empêche pas l'acide de la fin. Une zone à une seule activité garde « une fois par tour » (Rayon de lune).
 * @param {AreaState & {activities?: Record<string, string>}} area
 * @param {string} event
 * @param {string} token  UUID du token.
 */
export function hitKey(area, event, token) {
  const own = area?.activities?.[event];
  return own ? `${token}#${own}` : token;
}

/**
 * §80 : les activités sœurs d'une zone, par moment, à partir de ses déclarations `replay` ; seulement quand elles diffèrent d'un
 * moment à l'autre (sinon `activity` suffit et rien ne change pour Rayon de lune, Cordon de flèches, Nuage puant).
 * @param {Array<{on: string[], activity: string|null}>} replays  Pour chaque déclaration : ses moments, l'activité rejouée.
 * @returns {Record<string, string>|null}
 */
export function siblingsByMoment(replays) {
  const by = {};
  for ( const { on, activity } of replays ?? [] ) if ( activity ) for ( const m of on ) by[m] = activity;
  return (new Set(Object.values(by)).size > 1) ? by : null;
}

/**
 * §91 : l'entrée d'un `casterPulse` qui vaut pour le rejeu numéro `n` (1 = le premier tour après la pose), ou null.
 * @param {{by: {from: number, to?: number}[]}} rule
 * @param {number} n
 */
export function pulseFor(rule, n) {
  return (rule?.by ?? []).find(b => (n >= b.from) && (n <= (b.to ?? b.from))) ?? null;
}

/**
 * §91 : les cibles d'un rejeu plafonné (`max`) — les ennemis du lanceur d'abord, puis les autres, dans l'ordre donné.
 * @param {{disposition: number}[]} tokens
 * @param {number|null} casterDisposition
 * @param {number} [max]
 */
export function pulseTargets(tokens, casterDisposition, max) {
  // §181 : le lanceur peut venir comme un camp (`{ disposition, faction, uuid }`) ou comme une simple disposition.
  const caster = ((casterDisposition !== null) && (typeof casterDisposition === "object")) ? casterDisposition : { disposition: casterDisposition };
  const hostile = t => (caster.disposition !== null) && (caster.disposition !== undefined) && !alliedSides(t, caster);
  const ordered = [...tokens.filter(hostile), ...tokens.filter(t => !hostile(t))];
  return max ? ordered.slice(0, max) : ordered;
}

/**
 * Bench C5 (Grave Ground): does the activity's own data bring a difficult-terrain behavior (dnd5e 6 activity `behaviors`, which dnd5e
 * lays on the region it creates, `placeTemplateBehaviors` at `createRegion`)? Then the engine waits for that one instead of adding its own
 * — both hooks run at the region's creation, and the engine's used to win the race: two behaviors on one square.
 * @param {Array<{type?: string}>|null|undefined} behaviors  `activity.applicableBehaviors` (or the data's `behaviors`).
 */
export function dataBringsDifficultTerrain(behaviors) {
  return Array.from(behaviors ?? []).some(b => b?.type === "difficultTerrain");
}

/**
 * Arcana lot 7 (F11): `zoneGroup` — has this creature already been affected this turn by another area of the same cast (Grave Ground's
 * four squares)? Each movement (`moves`) still counts.
 * @param {Array<AreaState|null>} siblings  The states of the cast's other areas.
 * @param {{event: string, token: string, turnKey: string}} context
 */
export function hitInGroup(siblings, { event, token, turnKey }) {
  if ( event === "moves" ) return false;
  return (siblings ?? []).some(s => !!s && (s.turnKey === turnKey) && (s.hit ?? []).includes(token));
}

/** Note qu'un token vient d'être touché. Changer de tour de jeu efface la mémoire du précédent. */
export function markHit(area, { token, turnKey }) {
  const hit = area.turnKey === turnKey ? area.hit : [];
  return { ...area, turnKey, hit: hit.includes(token) ? hit : [...hit, token] };
}

/**
 * Cases parcourues DANS la zone (moment `moves`) : chaque pas dont l'arrivée est dans la zone — y entrer compte, en
 * sortir non.
 * @param {boolean[]} insideAtSteps  Pour chaque case d'arrivée du trajet, dans l'ordre (départ exclu).
 */
export function stepsInside(insideAtSteps) {
  return (insideAtSteps ?? []).filter(Boolean).length;
}

/**
 * §187 : la première case d'un trajet qui fait entrer dans l'une des zones (dedans à cette case, pas à la précédente), ou -1.
 * @param {boolean[][]} rows  Pour le départ puis chaque case du trajet, dans l'ordre : dedans ou non, zone par zone.
 */
export function firstEntry(rows) {
  for ( let k = 1; k < (rows?.length ?? 0); k++ ) {
    if ( rows[k].some((inside, z) => inside && !rows[k - 1][z]) ) return k;
  }
  return -1;
}

/**
 * §188 : une zone embrasée au tour `until` (round, tour) s'éteint à la fin de ce tour-là — « jusqu'à la fin du tour 2 rounds après son
 * allumage ». Vrai quand le tour qui vient de finir (`ended`) l'atteint ou le dépasse.
 */
export function burnedOut(until, ended) {
  if ( !until || !ended || !Number.isFinite(ended.round) ) return false;
  return (ended.round > until.round) || ((ended.round === until.round) && ((ended.turn ?? 0) >= (until.turn ?? 0)));
}

/** La zone agit-elle à sa pose ? Non si elle n'agit qu'au déplacement (`moves`). */
export function actsOnPose(on) {
  return !on || on.some(m => m !== "moves");
}

/**
 * Un déplacement fait-il entrer dans la zone ? On regarde chaque point de passage, pas seulement
 * l'arrivée : traverser la zone compte.
 * @param {boolean} insideAtOrigin
 * @param {boolean[]} insideAtWaypoints  Dans l'ordre du trajet, arrivée comprise.
 */
export function entersArea(insideAtOrigin, insideAtWaypoints) {
  return !insideAtOrigin && insideAtWaypoints.some(Boolean);
}

/**
 * §551: the elevation slice of an area, as noted in its state (`slice`) — finite bounds only, null for a column without a slice.
 * @param {{bottom?: number|null, top?: number|null}|null|undefined} elevation  `region._source.elevation`.
 * @returns {{bottom: number|null, top: number|null}|null}
 */
export function sliceOf(elevation) {
  const finite = v => ((v === null) || (v === undefined) || !Number.isFinite(Number(v))) ? null : Number(v);
  const bottom = finite(elevation?.bottom);
  const top = finite(elevation?.top);
  return ((bottom === null) && (top === null)) ? null : { bottom, top };
}

/**
 * §300, §551: when the area itself moves (an Emanation following its caster), the token's position as seen from the area
 * BEFORE the move: shifted by the area's own move, horizontally (centre `at`) and vertically (elevation slice). Testing the area
 * as it is now at this shifted position is testing the area as it was at the token's real position (the area moved by d: it was
 * the current area minus d, so the token was inside it iff token + d is inside the current one). Inside: the token was already
 * there, the move does not make it "enter". A vertical move (the caster flies up or down) shifts the slice only, and counts the
 * same way. Unknown before/now: no shift on that axis.
 * §551: before, the shift went the other way (token − d): a step of the caster towards a creature at the Emanation's edge was
 * read as "already inside" (no save), and a creature trailing behind as "entering".
 * @param {{x: number, y: number, elevation?: number}} position  The token's position now.
 * @param {object} move
 * @param {{x: number, y: number}|null} [move.at]       The area's centre before.
 * @param {{x: number, y: number}|null} [move.now]      The area's centre now.
 * @param {{bottom: number|null, top: number|null}|null} [move.sliceBefore]
 * @param {{bottom: number|null, top: number|null}|null} [move.sliceNow]
 * @returns {{x: number, y: number, elevation?: number}|null}  null: nothing known about the move (an area noted before §300).
 */
export function positionBeforeAreaMove(position, { at=null, now=null, sliceBefore=null, sliceNow=null }={}) {
  const shifted = { ...position };
  let known = false;
  if ( at && now ) {
    shifted.x = position.x + (now.x - at.x);
    shifted.y = position.y + (now.y - at.y);
    known = true;
  }
  const delta = (sliceBefore && sliceNow)
    ? (((sliceBefore.bottom !== null) && (sliceNow.bottom !== null)) ? sliceNow.bottom - sliceBefore.bottom
      : (((sliceBefore.top !== null) && (sliceNow.top !== null)) ? sliceNow.top - sliceBefore.top : null))
    : null;
  if ( delta !== null ) {
    shifted.elevation = (Number(position.elevation) || 0) + delta;
    known = true;
  }
  return known ? shifted : null;
}

/**
 * §16.37 : l'heure du monde (secondes) où finit une zone qui dure sans concentration (Lumière du jour : 1 heure), ou null si
 * sa durée ne se compte pas (instantanée, permanente, spéciale, inconnue).
 * @param {number} now                         Heure du monde, en secondes.
 * @param {{value: number|string, units: string}} duration  Durée de l'activité (dnd5e : `value`, `units`).
 * @param {Record<string, number>} minutesPer  Minutes par unité (CONFIG.DND5E.timeUnits.<unité>.conversion).
 */
export function expiryTime(now, { value, units }={}, minutesPer={}) {
  const n = Number(value);
  const perUnit = minutesPer[units];
  if ( !Number.isFinite(now) || !Number.isFinite(n) || (n <= 0) || !Number.isFinite(perUnit) || (perUnit <= 0) ) return null;
  return now + Math.round(n * perUnit * 60);
}
