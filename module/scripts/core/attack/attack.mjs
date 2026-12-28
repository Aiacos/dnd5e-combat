/**
 * Résolution d'un jet d'attaque contre des cibles. Règles 2024 : un 20 naturel touche toujours
 * et c'est un coup critique, un 1 naturel rate toujours. Un seuil de critique abaissé (Critique amélioré : 19) ne fait pas
 * toucher : un 19 naturel n'est un coup critique que si le total atteint la CA. Aucune dépendance à Foundry.
 */

/**
 * @typedef {object} AttackRoll
 * @property {number} total        Total du jet, modificateurs compris.
 * @property {boolean} isCritical  Le d20 atteint le seuil de critique de l'attaquant.
 * @property {number} [natural]    Le d20 gardé. Absent (jet d'un ancien message) : tenu pour un 20 quand `isCritical`.
 * @property {boolean} isFumble    Le d20 est un échec automatique (1 naturel).
 */

/**
 * @typedef {object} AttackTarget
 * @property {string} token   UUID du token ciblé.
 * @property {string} name
 * @property {number|null} ac CA de la cible ; `null` = abri total, l'attaque ne peut pas toucher.
 */

/**
 * @param {AttackRoll} roll
 * @param {AttackTarget[]} targets
 * @returns {Array<AttackTarget & {hit: boolean, critical: boolean, reason: string}>}
 */
export function resolveAttack(roll, targets) {
  return targets.map(target => {
    let hit;
    let reason;
    if ( target.ac === null || target.ac === undefined ) { hit = false; reason = "cover"; }
    else if ( roll.isFumble ) { hit = false; reason = "fumble"; }
    else if ( hitsRegardless(roll) ) { hit = true; reason = "critical"; }
    else { hit = roll.total >= target.ac; reason = hit ? (roll.isCritical ? "critical" : "ac") : "miss"; }
    return { ...target, hit, critical: hit && roll.isCritical, reason };
  });
}

/**
 * Core#452: would this attack roll miss against that AC (cover and the reaction's bonus included)? The same verdict as the one given once
 * the reaction is taken: a natural 20 is never stopped, a Critical Hit on a 19 is when its total falls below the AC.
 * @param {AttackRoll} roll
 * @param {number|null} ac
 * @returns {boolean}
 */
export function missesAc(roll, ac) {
  return resolveAttack(roll, [{ ac }])[0].hit === false;
}

/**
 * Core#452: a sheet's AC once an effect adds `bonus` to it, as dnd5e 6.1 computes it (attributes.mjs, `prepareArmorClass`): an overridden AC
 * takes no bonus; a minimum (Barkskin: 17) is not raised, only outgrown.
 * @param {{base?: number, shield?: number, bonus?: number, cover?: number, min?: number, override?: number|null}|undefined} ac
 * @param {number} value   The AC now.
 * @param {number} bonus
 * @returns {number}
 */
export function raisedAc(ac, value, bonus) {
  if ( Number.isFinite(ac?.override) ) return value;
  if ( !Number.isFinite(ac?.min) || !Number.isFinite(ac.base) ) return value + bonus;
  return Math.max(ac.min, ac.base + (ac.shield || 0) + (Number(ac.bonus) || 0) + (ac.cover || 0) + bonus);
}

/**
 * §207 (règle maison, réglage `critMargin`, désactivé à 0) : un coup qui touche sans être critique le devient quand le total du jet
 * dépasse la CA de la cible (abri compris) d'au moins `margin` — « CA + 10 » demandé par une table (issue GitHub #5). Jugé par cible.
 * @param {{hit: boolean, critical: boolean, ac: number|null}} target  La cible jugée.
 * @param {{total: number}} roll
 * @param {number} margin
 */
export function beatsAcBy(target, roll, margin) {
  return (Number(margin) > 0) && !!target?.hit && !target.critical && Number.isFinite(target.ac) && (roll.total >= target.ac + Number(margin));
}

/**
 * §39.2 : le mode d'attaque d'une arme qui se lance, avant le dialogue du jet. dnd5e reprend le DERNIER mode utilisé
 * (activity/attack.mjs:95, drapeau `last.<activité>.attackMode`) : après un lancer de dague, une attaque au contact
 * repartait en « lancer » (jugée à distance : désavantage au contact d'un ennemi, portée de lancer). Un mode repris de
 * la mémoire n'est donc pas un choix : contre une cible à l'allonge, un « lancer » mémorisé redevient le mode par défaut.
 * @param {object} data
 * @param {string|null} data.requested      Le mode de la configuration du jet (dnd5e, ou demandé par un appelant).
 * @param {string|null} data.remembered     Le dernier mode mémorisé par dnd5e pour cette activité.
 * @param {string|null} data.byDefault      Le premier mode de l'arme (celui de dnd5e par défaut).
 * @param {boolean} data.hasTargets         Des cibles sont désignées.
 * @param {boolean} data.allBeyondReach     Toutes les cibles sont hors d'allonge.
 * @param {boolean} data.canThrow           L'arme a un mode « lancer ».
 * @returns {string|null}  Le mode à imposer, ou null pour laisser la configuration telle quelle.
 */
/**
 * §149 : arme Polyvalente (« peut être maniée à une ou à deux mains », dé plus grand à deux mains) — à la manière de BG3, la prise à
 * deux mains quand rien n'occupe l'autre main (ni bouclier, ni autre arme tenue). Un mode choisi par le joueur (menu, fenêtre de dnd5e)
 * est gardé ; un lancer ou une main secondaire ne changent pas.
 * §151 : une arme dont les dégâts à deux mains sont vides (formule personnalisée activée mais vide — la Lance des personnages
 * pré-tirés du Manuel, celle des gardes du Bestiaire) reste à une main : à deux mains, dnd5e ne lancerait aucun dé.
 * §295 : avec le style Duel (+2 aux dégâts d'une arme de corps à corps tenue à une main, et à une main seulement), la prise à une main
 * (`prefersOneHand`) : 1d8 + 2 vaut mieux que 1d10, et l'effet de Duel ne s'appliquerait plus à deux mains.
 * @param {{mode: string|null, modes: string[], explicit: boolean, otherHandBusy: boolean, twoHandedDamage?: boolean, prefersOneHand?: boolean}} data
 *   `mode` : le mode en vigueur (demandé, repris de la mémoire de dnd5e, ou rien) ; `modes` : ceux de l'arme ; `explicit` : choisi ;
 *   `twoHandedDamage` : la prise à deux mains a des dégâts.
 *   `auto` (§584): the engine picks the grip (Full automation). Below Full the player keeps dnd5e's choice (its attack window,
 *   or the mode it remembers) — only an empty two-handed damage (§151) is still moved to one hand, else no die would be rolled.
 * @returns {string|null}  « twoHanded » (l'autre main libre) ou « oneHanded » (prise), ou null pour laisser le jet tel quel.
 */
export function versatileGrip({ mode, modes, explicit, otherHandBusy, twoHandedDamage=true, prefersOneHand=false, auto=true }) {
  if ( explicit || !modes?.includes("twoHanded") || !modes.includes("oneHanded") ) return null;
  if ( mode && !["oneHanded", "twoHanded"].includes(mode) ) return null;
  if ( !auto ) return (!twoHandedDamage && (mode === "twoHanded")) ? "oneHanded" : null;
  // L'autre main prise (bouclier, autre arme) : à une main — même si dnd5e se souvenait d'une prise à deux mains.
  const want = (otherHandBusy || !twoHandedDamage || prefersOneHand) ? "oneHanded" : "twoHanded";
  return (mode === want) ? null : want;
}

/**
 * §604 (issue #317): dnd5e preselects the attack mode it remembers for the activity (activity/attack.mjs:95). An off-hand mode
 * (`offhand`, `thrown-offhand`) is never taken from that memory: the off hand is asked for (the Bar's off-hand button, the menu, the
 * roll window), otherwise the attack is the main hand's. A weapon last swung from the off hand, then used from the main hand, kept
 * « Offhand » and the engine moved the Action's attack onto the Bonus Action.
 * @param {object} p
 * @param {string|null} p.requested   the mode dnd5e preselected (`config.attackMode` before the roll window)
 * @param {string|null} p.remembered  dnd5e's remembered mode for this activity
 * @param {string[]} p.modes          the weapon's modes, in dnd5e's order (`system.attackModes`)
 * @returns {string|null}  the main-hand mode to preselect instead (the first one that is not an off-hand mode), or null to leave it.
 */
export function forgetRememberedOffhand({ requested, remembered, modes }) {
  if ( !requested || (requested !== remembered) || !requested.endsWith("offhand") ) return null;
  return (modes ?? []).find(m => !!m && !m.endsWith("offhand")) ?? null;
}

export function throwableAttackMode({ requested, remembered, byDefault, hasTargets, allBeyondReach, canThrow }) {
  const fromMemory = !!requested && (requested === remembered);
  // Un autre mode que celui par défaut, demandé explicitement (main secondaire, deux mains) : on le garde.
  if ( requested && (requested !== byDefault) && !fromMemory ) return null;
  if ( !hasTargets ) return null;
  if ( allBeyondReach && canThrow ) return (requested === "thrown") ? null : "thrown";
  // Une cible à l'allonge : un « lancer » repris de la mémoire redevient le mode par défaut.
  if ( fromMemory && requested.startsWith("thrown") && byDefault && (byDefault !== requested) ) return byDefault;
  return null;
}

/**
 * User's decision (2026-12-19, "only in the targeting"): a click on a creature in an open targeting, with a melee weapon that has the
 * Thrown property, throws it when the creature is beyond the weapon's reach but within its long range, instead of walking up to strike. Within reach, or beyond long range, the click keeps
 * the melee attack (and its approach). A mode already chosen (a menu entry, a neighbour's usage config) is never replaced.
 * @param {object} p
 * @param {number} p.gap          the distance to the creature, in squares (3D)
 * @param {number} p.reach        the weapon's melee reach, in squares
 * @param {number} p.thrownLong   the weapon's long thrown range, in squares
 * @param {boolean} p.canThrow    the weapon is a melee weapon with the Thrown property
 * @param {boolean} p.chosen      an attack mode is already chosen
 * @returns {boolean}
 */
export function clickThrows({ gap, reach, thrownLong, canThrow, chosen }) {
  return !chosen && !!canThrow && Number.isFinite(gap) && (gap > reach) && (gap <= thrownLong);
}

/**
 * O8e (§348) : « Désavantage aux jets d'attaque avec les armes autres que celle-ci » (Hache du berserker, Arc du serment tant que
 * l'ennemi juré vit). Les noms des règles qui gênent une attaque d'arme faite avec l'item `attacking` : actives, d'un autre item.
 * @param {Array<{item: string, name: string, active: boolean}>} rules
 * @param {string|null} attacking  id de l'item de l'arme ; null si l'attaque n'est pas une attaque d'arme
 * @returns {string[]}
 */
export function exclusiveWeaponHindrances(rules, attacking) {
  if ( !attacking ) return [];
  return (rules ?? []).filter(r => r.active && (r.item !== attacking)).map(r => r.name);
}

/**
 * Ce jet touche-t-il quelle que soit la CA ? Seul le 20 naturel : un d20 au seuil de critique abaissé (19) doit encore atteindre
 * la CA — raté, il reste un raté comme un autre (l'Inspiration s'y propose, la carte ne l'annonce pas « critique »).
 * @param {AttackRoll} roll
 * @returns {boolean}
 */
export function hitsRegardless(roll) {
  return (roll.isCritical === true) && !roll.isFumble && ((roll.natural ?? 20) === 20);
}

/**
 * Ce que la carte annonce d'un jet d'attaque : « critique », « échec », ou rien. Un d20 au seuil abaissé n'est annoncé critique
 * que si le verdict rendu compte un coup critique ; verdict inconnu (carte sans résolution) : annoncé, comme le fait le système.
 * @param {AttackRoll} roll
 * @param {{hit: boolean, critical: boolean}[]|null} [verdicts]  Les cibles jugées sur ce jet, ou null.
 * @returns {"critical"|"fumble"|null}
 */
export function attackMark(roll, verdicts=null) {
  if ( roll.isFumble ) return "fumble";
  if ( !roll.isCritical ) return null;
  if ( hitsRegardless(roll) || !verdicts ) return "critical";
  return verdicts.some(t => t.hit && t.critical) ? "critical" : null;
}
