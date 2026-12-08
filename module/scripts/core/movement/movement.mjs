/**
 * Déplacement : ce qui a été dépensé, où se placer pour atteindre une cible, quelle attaque est « l'attaque de base ». Noyau
 * pur, en cases.
 */

/**
 * Déplacement dépensé ce tour : la somme des coûts, hors téléportation et déplacement forcé (SPEC §16.10 : Pas brumeux,
 * une poussée ne consomment pas le déplacement de la créature). `teleport` : l'action du segment est de celles que le
 * cœur marque `teleport` (`blink`, `displace`).
 * @param {Array<{cost: number, teleport?: boolean}>} waypoints  L'historique de déplacement du tour.
 * @returns {{spent: number, excluded: number}}  `excluded` : ce que l'historique du cœur compte en plus.
 */
export function spentMovement(waypoints) {
  let spent = 0;
  let excluded = 0;
  for ( const w of waypoints ?? [] ) {
    if ( !Number.isFinite(w.cost) ) continue;
    if ( w.teleport ) excluded += w.cost;
    else spent += w.cost;
  }
  return { spent, excluded };
}

/**
 * Écart en cases entre deux emprises rectangulaires (coin haut-gauche `i`,`j`, taille `w`×`h`) :
 * 0 si elles se chevauchent, 1 si elles se touchent, etc. À huit voisins, comme les distances de D&D.
 */
export function footprintGap(a, b) {
  const gap = (a0, aLen, b0, bLen) => Math.max(0, b0 - (a0 + aLen - 1), a0 - (b0 + bLen - 1));
  const di = gap(a.i, a.h, b.i, b.h);
  const dj = gap(a.j, a.w, b.j, b.w);
  const overlap = (di === 0) && (dj === 0);
  return overlap ? 0 : Math.max(di, dj, 1);
}

/**
 * Test d'arrivée et estimation pour approcher une cible à `reachCells` cases ou moins, sans la chevaucher.
 * @param {{i,j,w,h}} target  Emprise de la cible.
 * @param {{w,h}} mover       Taille de celui qui s'approche.
 */
export function approach(target, mover, reachCells) {
  const gapAt = cell => footprintGap({ i: cell.i, j: cell.j, w: mover.w, h: mover.h }, target);
  return {
    isGoal: cell => { const g = gapAt(cell); return (g >= 1) && (g <= reachCells); },
    heuristic: cell => Math.max(0, gapAt(cell) - reachCells)
  };
}

/**
 * L'attaque de base parmi des candidates : la mêlée d'abord (c'est elle qu'on porte en cliquant
 * sur un ennemi, quitte à s'approcher), sinon l'attaque à distance. À rang égal, l'arme équipée
 * avant l'attaque naturelle, puis l'ordre de la fiche.
 * @param {{id:string, melee:boolean, equipped:boolean, sort:number}[]} candidates
 */
export function chooseBasicAttack(candidates) {
  const rank = c => (c.melee ? 0 : 2) + (c.equipped ? 0 : 1);
  return candidates.slice().sort((a, b) => (rank(a) - rank(b)) || ((a.sort ?? 0) - (b.sort ?? 0)))[0] ?? null;
}

/**
 * Direction d'une poussée (Bousculade, SPEC §15.2) : de la source vers la cible, arrondie à l'une des
 * huit directions de la grille. `i` est la ligne (vers le bas), `j` la colonne (vers la droite).
 * Source et cible confondues : aucune direction.
 * @param {{x: number, y: number}} from  Centre de la source.
 * @param {{x: number, y: number}} to    Centre de la cible.
 * @returns {{di: -1|0|1, dj: -1|0|1}|null}
 */
export function pushDirection(from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if ( (Math.abs(dx) < 1e-9) && (Math.abs(dy) < 1e-9) ) return null;
  const octant = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
  const angle = octant * (Math.PI / 4);
  return { di: Math.round(Math.sin(angle)) || 0, dj: Math.round(Math.cos(angle)) || 0 };
}

/**
 * A forced move on a scene without a grid: the target's centre slides in a straight line, not along one of eight directions. The line
 * runs from `origin` (the author, or a point) through `center`; away from it, or towards it (`towards`), where the travel is capped so
 * the target stops `stopBefore` pixels short of the origin (touching the author, or on the point). `direction` ({ di, dj }, a random
 * move) imposes the direction instead. The path is cut in steps of at most `step` pixels, so walls and creatures can be tested on each.
 * @param {{origin: {x: number, y: number}, center: {x: number, y: number}, distance: number, step: number, towards?: boolean,
 *   direction?: {di: number, dj: number}|null, stopBefore?: number}} args   `distance`, `step`, `stopBefore` in pixels.
 * @returns {{x: number, y: number, d: number}[]}  The successive centres, `d` the distance travelled so far; empty: no direction.
 */
export function freePushPath({ origin, center, distance, step, towards=false, direction=null, stopBefore=0 }) {
  if ( !(distance > 0) || !(step > 0) ) return [];
  let vx;
  let vy;
  let travel = distance;
  if ( direction ) { vx = direction.dj; vy = direction.di; }
  else {
    vx = center.x - origin.x;
    vy = center.y - origin.y;
  }
  const length = Math.hypot(vx, vy);
  if ( length < 1e-9 ) return [];
  vx /= length;
  vy /= length;
  if ( towards && !direction ) {
    vx = -vx;
    vy = -vy;
    travel = Math.min(distance, Math.max(0, length - stopBefore));
  }
  const out = [];
  for ( let k = 1, d = 0; d < travel - 1e-6; k++ ) {
    d = Math.min(k * step, travel);
    out.push({ x: center.x + (vx * d), y: center.y + (vy * d), d });
  }
  return out;
}

/**
 * Coût du déplacement d'un agrippeur qui tire ou porte sa victime (règle 2024, glossaire « Agrippé » :
 * « ses coûts de déplacement sont doublés, sauf si vous êtes de taille TP ou que votre catégorie est
 * inférieure d'au moins deux crans à la sienne »). Tailles en rangs numériques (TP 0, P 1, M 2, G 3, TG 4, Gig 5).
 * @param {number} grapplerSize
 * @param {number[]} victimSizes  Les victimes traînées (vide : pas de surcoût).
 * @returns {1|2}
 */
export function dragMultiplier(grapplerSize, victimSizes) {
  const heavy = victimSizes.some(v => (v > 0) && (v > grapplerSize - 2));
  return heavy ? 2 : 1;
}

/**
 * §281 : le multiplicateur d'un agrippeur que le contenu grandit (`grappleSize`, Poids lourd) — `bonus` tailles de plus, et aucun surcoût
 * pour une victime d'au plus `freeUpTo` tailles de plus que lui (0 : « de votre taille ou plus petite ») ; null : la règle seule.
 */
export function dragMultiplierWith(grapplerSize, victimSizes, { bonus=0, freeUpTo=null }={}) {
  if ( Number.isInteger(freeUpTo) && victimSizes.every(v => v <= grapplerSize + freeUpTo) ) return 1;
  return dragMultiplier(grapplerSize + bonus, victimSizes);
}

/**
 * Plafond de coût du tour d'un agrippeur qui traîne sa victime : ce qui lui reste à parcourir compte
 * double. `cap` et `spent` sont historique compris, dans l'unité de la grille.
 */
export function dragAllowance(cap, spent, multiplier) {
  if ( !Number.isFinite(cap) || (multiplier <= 1) ) return cap;
  return spent + (Math.max(0, cap - spent) / multiplier);
}

/**
 * La Vitesse de la créature est-elle 0 — aucun mode de déplacement ne lui reste (Agrippé, Entravé, Paralysé, Inconscient… : dnd5e
 * met alors toutes ses vitesses à 0) ? Le saut n'est pas une Vitesse. Sans données de déplacement : non.
 * @param {Record<string, number>|null|undefined} speeds  `system.attributes.movement.speeds` (ou `movement` avant dnd5e 6).
 * @returns {boolean}
 */
export function speedIsZero(speeds) {
  if ( !speeds || (typeof speeds !== "object") ) return false;
  return !["walk", "burrow", "climb", "fly", "swim"].some(mode => (Number(speeds[mode]) || 0) > 0);
}

/**
 * §229 : la vitesse qui borne un déplacement selon l'action de déplacement du token (marche, vol, nage…), comme la règle de dnd5e
 * la colore (canvas/ruler.mjs, `#getSpeedBasedStyle`) : la vitesse de cette action ; pour une action qui retombe sur la marche
 * (`walkFallback` : escalade, nage) ou qui n'est pas un mode de dnd5e (`ethereal`, ramper…), la plus grande des deux. Avant, le moteur
 * ne lisait que la marche : une Âme-en-peine en vol (marche 5 ft, vol 60 ft) n'avançait que de 5 ft au menu contextuel.
 * L'escalade garde sa règle (`climbSpeed`, core/movement/climb.mjs : le ×2 sans vitesse d'escalade est dans le coût de dnd5e).
 * @param {Record<string, number>} speeds   `system.attributes.movement.speeds`.
 * @param {string|null} action             L'action de déplacement (`token.movementAction`), null : la marche.
 * @param {Record<string, {walkFallback?: boolean}>} types   `CONFIG.DND5E.movementTypes`.
 * @returns {number}
 */
export function actionSpeed(speeds, action, types={}) {
  const walk = Number(speeds?.walk) || 0;
  if ( !action || (action === "walk") ) return walk;
  const own = Number(speeds?.[action]) || 0;
  return (types[action]?.walkFallback || !types[action]) ? Math.max(own, walk) : own;
}

/**
 * §461 : la distance d'une téléportation déclarée (`teleport` du contenu) — `{ distance, units }` si l'entrée la donne, sinon la portée de
 * son activité quand c'est une longueur (`range.value` / `range.units` de dnd5e : « teleports up to [portée] »). null : rien de lisible
 * (portée « soi », « contact », spéciale ou vide) — pas de téléportation sans limite.
 * @param {{distance?: number, units?: string}|null} rule
 * @param {{value?: *, units?: string}|null} [range]  La portée de l'activité utilisée.
 * @returns {{distance: number, units: string}|null}
 */
export function teleportReach(rule, range=null) {
  if ( !rule ) return null;
  if ( ("distance" in rule) || ("units" in rule) ) {
    const distance = Number(rule.distance);
    return (Number.isFinite(distance) && (distance > 0) && rule.units) ? { distance, units: rule.units } : null;
  }
  const value = Number(range?.value);
  return (["ft", "m", "mi", "km"].includes(range?.units) && Number.isFinite(value) && (value > 0)) ? { distance: value, units: range.units } : null;
}

/**
 * L'aperçu du chemin peut-il toucher à l'entrée de déplacement prévu d'un token ? Oui si elle est vide ou si c'est la sienne
 * (`own` : celle qu'il a posée) ; non si c'est celle d'un autre — le glisser du cœur, avec la route d'un module de recherche
 * de chemin.
 * @param {object|null|undefined} current  L'entrée en place.
 * @param {object|null|undefined} own      La dernière entrée posée par l'aperçu.
 * @returns {boolean}
 */
export function ownsPlannedMovement(current, own) {
  return !current || (current === own);
}
