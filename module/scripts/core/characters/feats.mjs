/**
 * §129 : les dons d'origine du Manuel des joueurs — ce qui se calcule sans Foundry.
 *
 * Fonctions pures, aucune dépendance à Foundry.
 */

import { alliedSides } from "../table/factions.mjs";

/** Le premier terme de dés d'une part : nombre, faces, modificateurs. */
const FIRST_DIE = /(\d*)d(\d+)((?:[a-z]+\d*)*)/;

/**
 * §132 : Perforeur — « relancez l'un des dés de dégâts de l'attaque, vous devez garder le nouveau résultat ». Le moteur ne relance pas
 * après coup : le premier terme de dés de la part lance un dé de plus et garde les meilleurs (« 1d8 » → « 2d8kh1 », « 2d6 » →
 * « 3d6kh2 ») — c'est relancer le plus bas en gardant le meilleur des deux, un peu plus favorable que la lettre. Une part déjà en
 * réserve (Sauvagerie martiale) ou qui garde déjà n'est pas touchée.
 * @param {string} part
 * @returns {string}
 */
export function oneMoreKeepBest(part) {
  const s = String(part);
  if ( s.includes("{") ) return s;
  return s.replace(FIRST_DIE, (term, n, faces, mods) => (/k/.test(mods) ? term : `${(Number(n) || 1) + 1}d${faces}${mods}kh${Number(n) || 1}`));
}

/** Un terme de dés d'une formule, avec ses modificateurs (« 1d12 », « 2d6min3 », « 1d4r1 »). */
const DICE = /(\d*d\d+(?:[a-z]+\d*)*)/g;

/**
 * Sauvagerie martiale : « lancez les dés de dégâts de l'arme deux fois et utilisez l'un ou l'autre jet ». Chaque terme de dés de la
 * part devient une réserve des deux jets dont on garde le meilleur (« {1d12,1d12}kh ») ; le reste de la part (modificateur) ne bouge pas.
 * @param {string} part
 * @returns {string}
 */
export function twiceKeepHighest(part) {
  return String(part).replace(DICE, term => `{${term},${term}}kh`);
}

/**
 * Savage Attacker on a weapon damage roll (§516): what happens to it.
 *  - "declined": unticked or "None of these" in the On hit window — kept for another hit;
 *  - "spent": already used this combat turn (out of combat, never);
 *  - "unasked": "ask" mode and the roll carries no answer from the window (dnd5e's Damage button on the chat card, a re-roll) — the
 *    choice belongs to the window, so such a roll does not take it (Discord, Slagmoth: it came back after being unticked);
 *  - "apply": ticked in the window, or "auto" mode on a roll that carries no answer.
 * @param {{answer?: boolean|null, mode: string, spent: boolean}} state  `answer`: the window's answer, if the roll carries one.
 * @returns {"declined"|"spent"|"unasked"|"apply"}
 */
export function savageVerdict({ answer=null, mode, spent }) {
  if ( answer === false ) return "declined";
  if ( spent ) return "spent";
  if ( (answer !== true) && (mode === "ask") ) return "unasked";
  return "apply";
}

/**
 * Guérisseur : « vous pouvez relancer le dé s'il fait 1, et vous devez utiliser le nouveau résultat » — une fois (« r1 » : Foundry relance une fois, « rr » relancerait sans fin). Un terme
 * qui relance déjà n'est pas touché.
 * @param {string} part
 * @returns {string}
 */
export function rerollOnesOnce(part) {
  return String(part).replace(DICE, term => (/r/.test(term.replace(/^\d*d\d+/, "")) ? term : `${term}r1`));
}

/**
 * Vigilant : les alliés avec qui échanger l'initiative — même camp, une initiative déjà lancée, ni Neutralisés ni à 0 PV, autres que soi.
 * @param {{id: string, disposition: number, initiative: number|null, incapacitated?: boolean, down?: boolean}} self
 * @param {Array<typeof self>} others
 * @returns {string[]}  Les ids, dans l'ordre reçu.
 */
export function swapPartners(self, others) {
  if ( self.incapacitated || self.down || !Number.isFinite(self.initiative) ) return [];
  return others.filter(o => (o.id !== self.id) && alliedSides(o, self) && Number.isFinite(o.initiative)
    && !o.incapacitated && !o.down).map(o => o.id);
}

/**
 * §130 : la condition d'un effet de don (`effectWhile`) tient-elle ? Ce que le Manuel ne dit pas dans ses données :
 *  - `armor` : l'armure portée est de l'un de ces types (Défense : « tant que vous portez une armure légère, intermédiaire ou lourde ») ;
 *  - `oneHanded` : une seule arme maniée, de corps à corps et sans la propriété Deux mains (Duel : « une arme de corps à corps dans une
 *    main et aucune autre arme » — un bouclier n'est pas une arme) ;
 *  - `inCombat` : la créature se bat (Rôdeur furtif, Brouillard de guerre : « l'action Se cacher pendant un combat ») ;
 *  - `abilityAtLeast` : valeurs de caractéristique minimales (Maître des armures intermédiaires : Dextérité 16).
 * @param {{armor?: string[], notArmor?: string[], oneHanded?: true, inCombat?: true, abilityAtLeast?: Record<string, number>}} rule
 * @param {{armor: string|null, weapons: Array<{melee: boolean, twoHanded: boolean}>, inCombat: boolean, abilities: Record<string, number>}} facts
 * @returns {boolean}
 */
export function effectHolds(rule, facts) {
  if ( rule.armor && !rule.armor.includes(facts.armor) ) return false;
  // `notArmor` — pas ce genre d'armure : « tant que vous ne portez pas d'armure lourde » (Déplacement rapide, Vagabondage). Sans
  // armure, la condition tient.
  if ( rule.notArmor && rule.notArmor.includes(facts.armor) ) return false;
  if ( rule.oneHanded ) {
    const w = facts.weapons ?? [];
    if ( (w.length !== 1) || !w[0].melee || w[0].twoHanded ) return false;
  }
  if ( rule.inCombat && !facts.inCombat ) return false;
  // Heroes of Faerun F7: `bloodied` — half the Hit Points or fewer, 0 included (`isBloodiedHp`).
  if ( rule.bloodied && !facts.bloodied ) return false;
  // Faerun F8: `disengaged` — the bearer took the Disengage action this turn and the turn is still its own (Faerie Trod Trotter).
  if ( rule.disengaged && !facts.disengaged ) return false;
  // O7 (§343) : `unarmored` — ni armure ni bouclier (Bracelets de défense).
  if ( rule.unarmored && (facts.armor || facts.shield) ) return false;
  // §135 : `light` — la lumière là où se tient le porteur (Faveur de l'esprit nocturne : « dans une lumière faible ou les ténèbres »).
  if ( rule.light && !rule.light.includes(facts.light) ) return false;
  // C12-c : `wildShaped` — sous une Forme sauvage (Formes du cercle améliorées) ; `hasEffect` — un effet actif de cet item (Plénitude
  // stellaire : sous la Forme stellaire).
  if ( rule.wildShaped && !facts.wildShaped ) return false;
  if ( rule.hasEffect && !(facts.effectsFrom?.has?.(rule.hasEffect)) ) return false;
  for ( const [ability, min] of Object.entries(rule.abilityAtLeast ?? {}) ) {
    if ( !((facts.abilities?.[ability] ?? 0) >= min) ) return false;
  }
  // Arcana lot 5 (F5): `concentratingOn` — concentrating on a spell of one of these schools (Conjuration Adept: Conjuration);
  // `boosted` — the ability the item's own Ability Score Improvement raised (the one effect among three that matches the choice).
  if ( rule.concentratingOn && !rule.concentratingOn.some(s => facts.concentrationSchools?.includes?.(s)) ) return false;
  if ( rule.boosted && (facts.boosted !== rule.boosted) ) return false;
  return true;
}

/**
 * Heroes of Faerun F7: is a creature Bloodied, in the rules' sense (« half its Hit Points or fewer »)? 0 Hit Points counts (the glossary
 * and dnd5e's own status do; a defeated creature does not, see `adapter/characters/bloodied.mjs`). Integer arithmetic: no rounding
 * at exactly half. The threshold is dnd5e's (`system.attributes.hp.bloodied`, a percentage, 50 by default).
 * @param {{value: number, effectiveMax: number, threshold?: number}} hp
 * @returns {boolean}
 */
export function isBloodiedHp({ value, effectiveMax, threshold=50 }) {
  if ( !(effectiveMax > 0) || !Number.isFinite(value) ) return false;
  return (Math.max(value, 0) * 100) <= (threshold * effectiveMax);
}

/** Les changements d'un effet sont-ils déjà ceux que la règle demande (clé, type, valeur — dans l'ordre) ? */
export function sameChanges(current=[], wanted=[]) {
  const norm = list => list.map(c => `${c.key}|${c.type ?? ""}|${String(c.value)}`);
  return JSON.stringify(norm(current)) === JSON.stringify(norm(wanted));
}

/**
 * §136 : Maître d'hast — « un bâton, une lance, ou une arme qui a les propriétés Lourde et Allonge ».
 * @param {{baseItem?: string, properties?: Iterable<string>}} weapon
 */
export function polearmFits(weapon) {
  const props = new Set(weapon?.properties ?? []);
  return ["quarterstaff", "spear"].includes(weapon?.baseItem) || (props.has("hvy") && props.has("rch"));
}

/**
 * Pole Strike: the feat's own damage type(s), then those an enchantment added to the weapon (Shillelagh's force, the pact's three), not the
 * weapon's native one (the opposite end of a glaive does not cut). Empty when nothing was added.
 * @param {Iterable<string>} own       The types of the feat's damage.
 * @param {Iterable<string>} prepared  The weapon's types as they stand.
 * @param {Iterable<string>} source    The weapon's types as written on the item.
 */
export function poleStrikeTypes(own, prepared, source) {
  const native = new Set([...(own ?? []), ...(source ?? [])]);
  const added = [...(prepared ?? [])].filter(t => !native.has(t));
  return added.length ? [...(own ?? []), ...added] : [];
}

/** §131 : les arbalètes du Manuel des joueurs (identifiants d'arme de base de dnd5e). */
export const CROSSBOWS = Object.freeze(["handcrossbow", "heavycrossbow", "lightcrossbow"]);

/**
 * §131 : ce que les dons de tir accordent à CETTE attaque (Tireur d'élite, Expert des arbalètes, Sniper de sorts). Chaque règle
 * `rangedFeat` vaut pour un genre d'attaque (`kind`) : « weapon » (attaque à distance avec une arme, lancée comprise), « crossbow »
 * (une arbalète), « spell » (jet d'attaque d'un sort).
 * @param {object[]} rules  Les règles `rangedFeat` des items du porteur.
 * @param {{weapon: boolean, ranged: boolean, crossbow: boolean, spell: boolean}} attack
 * O5a (§339) : `loading` — la propriété Chargement ne limite pas ces armes (Expert des arbalètes).
 * @returns {{cover: boolean, closeCombat: boolean, longRange: boolean, offhandModifier: boolean, loading: boolean, spellRange: object|null}}
 */
export function rangedFeatsFor(rules, attack) {
  const out = { cover: false, closeCombat: false, longRange: false, offhandModifier: false, loading: false, spellRange: null };
  for ( const r of rules ?? [] ) {
    const fits = (r.kind === "weapon") ? (attack.weapon && attack.ranged)
      : (r.kind === "crossbow") ? (attack.weapon && attack.crossbow)
      : (r.kind === "spell") ? attack.spell : false;
    if ( !fits ) continue;
    for ( const k of ["cover", "closeCombat", "longRange", "offhandModifier", "loading"] ) if ( r[k] === true ) out[k] = true;
    // `cover: "half"` : seul l'abri partiel est ignoré (Baguette du mage de guerre) — un autre don qui les ignore tous l'emporte.
    if ( (r.cover === "half") && !out.cover ) out.cover = "half";
    if ( r.spellRange ) out.spellRange = r.spellRange;
  }
  return out;
}

/**
 * Ce qui fait ignorer l'abri à une attaque, réuni : un don de tir du porteur, l'ennemi juré, l'item lui-même
 * (`attackIgnoresCover`). Le plus fort l'emporte — `true` (partiel et trois quarts), puis `"half"` (partiel seul), sinon `false`.
 * @param {...(boolean|"half"|null|undefined)} values
 * @returns {true|"half"|false}
 */
export function coverIgnoreOf(...values) {
  if ( values.some(v => v === true) ) return true;
  return values.some(v => v === "half") ? "half" : false;
}

/**
 * §131 : l'abri que la règle laisse : un abri partiel ou aux trois quarts ignoré ; l'abri total reste. `ignores` vaut "half" quand
 * seul l'abri partiel est ignoré : l'abri aux trois quarts reste alors aussi.
 */
export function coverLeft(cover, ignores) {
  if ( !cover || !ignores || (cover.degree === "none") ) return cover;
  const kept = (ignores === "half") ? (cover.degree !== "half") : (cover.degree === "total");
  if ( kept ) return cover;
  // §624: an ignored cover CONDITION whose bonus the sheet's AC already holds stays as a "none" cover, so that the bonus is taken back.
  return cover.inAc ? { ...cover, degree: "none", bonus: 0, ignoredDegree: cover.degree } : null;
}

/**
 * §447 : `ignoresResistance.from` — l'activité qui inflige les dégâts est-elle une de ces activités de l'item, ou une copie de sort qu'une
 * d'elles a fait lancer (`cachedFor` = « …Item.<item>.Activity.<activité> », dnd5e activity/cast.mjs) ? Sans `from` : toutes.
 * @param {string[]|undefined} from
 * @param {{itemId: string, activityItemId?: string, activityId?: string, cachedFor?: string}} at
 */
export function resistanceRuleCovers(from, { itemId, activityItemId=null, activityId=null, cachedFor=null }={}) {
  if ( !from ) return true;
  if ( (activityItemId === itemId) && from.includes(activityId) ) return true;
  const m = (typeof cachedFor === "string") ? cachedFor.match(/Item\.([A-Za-z0-9]{16})\.Activity\.([A-Za-z0-9]{16})$/) : null;
  return !!m && (m[1] === itemId) && from.includes(m[2]);
}
