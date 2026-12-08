/**
 * §66 : contresort à la manière de 2014 (SRD 5.1, « Counterspell ») — la réaction ne demande pas de sauvegarde au lanceur : un sort
 * du niveau du contresort ou moins échoue sans jet ; au-delà, celui qui contre fait un test de sa caractéristique d'incantation
 * contre un DD de 10 + le niveau du sort ; réussi, le sort échoue. Déclaré sur l'item qui contre (`counter: { level? }`,
 * core/content/content.mjs), joué par la porte `castsSpell` (runtime/engine/gates.mjs). Le Contresort de 2024 (sauvegarde de Constitution du
 * lanceur) ne change pas.
 *
 * Fonctions pures, aucune dépendance à Foundry.
 */

const level = value => (Number.isFinite(Number(value)) && (value !== null) && (value !== "")) ? Math.max(0, Math.trunc(Number(value))) : null;

/**
 * Le niveau auquel un sort est lancé, tel qu'on le connaît avant son lancement : le plus haut de son niveau, de son niveau mis à
 * l'échelle (`scaling`), de l'emplacement choisi (`slotLevel`) et du niveau que lui donne la capacité qui le lance
 * (`linkedLevel` : un sort lancé par une activité « cast », « Boule de feu (niveau 4) » d'un monstre).
 * @param {{level?: number, scaling?: number, slotLevel?: number|null, linkedLevel?: number|null}} data
 * @returns {number}
 */
export function castLevelOf({ level: base=0, scaling=0, slotLevel=null, linkedLevel=null }={}) {
  const own = level(base) ?? 0;
  const candidates = [own, own + (level(scaling) ?? 0), level(slotLevel), level(linkedLevel)].filter(v => v !== null);
  return Math.max(...candidates);
}

/**
 * §481 : le niveau de lancement d'un sort, tel que les conditions des déclarations le lisent (`spell.castLevel`,
 * `spell.castLevelAtMost`, `spell.castLevelAtLeast`). `castLevel` quand le moment le connaît (porte `castsSpell` : d'après la
 * configuration d'utilisation, emplacement choisi compris) ; sinon celui que porte l'item (sort mis à l'échelle par dnd5e, sort
 * lancé par une activité « cast », parchemin). null hors d'un sort : une condition de niveau ne tient alors jamais.
 * @param {{castLevel?: number|null, isSpell?: boolean, level?: number|null, scaling?: number, linkedLevel?: number|null}} data
 * @returns {number|null}
 */
export function knownCastLevel({ castLevel=null, isSpell=false, level: base=null, scaling=0, linkedLevel=null }={}) {
  const given = level(castLevel);
  if ( given !== null ) return given;
  if ( !isSpell || ((level(base) === null) && (level(linkedLevel) === null)) ) return null;
  return castLevelOf({ level: base ?? 0, scaling, linkedLevel });
}

/** §481 : le sort est-il lancé au niveau `n` ou moins (« un sort de niveau 3 ou moins ») ? Faux quand le niveau est inconnu. */
export function castLevelAtMost(castLevel, n) {
  const cast = level(castLevel), max = level(n);
  return (cast !== null) && (max !== null) && (cast <= max);
}

/** §481 : le sort est-il lancé au niveau `n` ou plus ? Faux quand le niveau est inconnu. */
export function castLevelAtLeast(castLevel, n) {
  const cast = level(castLevel), min = level(n);
  return (cast !== null) && (min !== null) && (cast >= min);
}

/**
 * Ce qui arrive au sort contré : `auto` (il échoue sans jet) ou un test contre `dc`.
 * @param {number} castLevel     Niveau de lancement du sort contré.
 * @param {number} counterLevel  Niveau du contresort.
 * @returns {{castLevel: number, level: number, auto: boolean, dc: number|null}}
 */
export function counterPlan(castLevel, counterLevel) {
  const cast = level(castLevel) ?? 0;
  const lvl = level(counterLevel) ?? 0;
  return (cast <= lvl) ? { castLevel: cast, level: lvl, auto: true, dc: null } : { castLevel: cast, level: lvl, auto: false, dc: 10 + cast };
}

/**
 * Le sort est-il dissipé ? D'office si le plan le dit ; sinon si le test a eu lieu et atteint le DD.
 * @param {{auto: boolean, dc: number|null}} plan
 * @param {number|null} total  Total du test de caractéristique (null : pas de test).
 */
export function counterSucceeds(plan, total) {
  if ( plan?.auto ) return true;
  return Number.isFinite(total) && Number.isFinite(plan?.dc) && (total >= plan.dc);
}

/**
 * §344 (lot O8) : absorber un sort qui ne vise que le porteur (Sceptre d'absorption, Bâton du thaumaturge) — « un sort qui ne cible que
 * vous et ne produit pas de zone d'effet ». Un sort d'au moins le niveau 1 (l'énergie stockée, ou les charges gagnées, valent son niveau),
 * une seule cible, pas de zone ; un objet qui paie par niveau (`costs` : le Sceptre) doit avoir assez d'utilisations.
 * L'activité de l'objet est jouée au niveau du sort : `scaling` = niveau − 1 (consommation « amount » de dnd5e : une par niveau).
 * @param {{castLevel: number, targets: number, area: boolean, costs?: boolean, usesLeft?: number|null}} data
 * @returns {{scaling: number}|null}
 */
export function absorbPlan({ castLevel, targets, area, costs=false, usesLeft=null }={}) {
  const cast = level(castLevel) ?? 0;
  if ( (cast < 1) || (targets !== 1) || area ) return null;
  if ( costs && (usesLeft !== null) && (usesLeft < cast) ) return null;
  return { scaling: cast - 1 };
}
