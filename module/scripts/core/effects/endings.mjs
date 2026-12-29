/**
 * §258 : fins génériques d'un sort ou d'un effet (`endsWhen`, audit CAT / CPR du 2026-10-28) — ce qui décide, sans Foundry :
 *  - `armor` : le porteur enfile une armure (« any » : Armure du mage), une armure lourde (« heavy » : Rage) ou une armure de l'un
 *    des poids listés (`["medium", "heavy"]`: the 2014 Bladesong) ;
 *  - `apart` : le porteur et le lanceur sont séparés de plus de la distance (Lien de garde : 18 m ; Duel forcé : 9 m à la fin du tour
 *    du lanceur) ;
 *  - `zeroHp` : the bearer and/or the caster drops to 0 HP (`true` = either; `"caster"`: Warding Bond, issue #150) ;
 *  - `unaffected` : l'utilisation n'a affecté personne (toutes les sauvegardes réussies, aucun coup au but) — la concentration tombe,
 *    le sort n'a plus rien à tenir (Immobilisation de personne, Bannissement…). Confort de table, réglage de monde.
 *
 *  - §495 `healedByMagic` : le porteur reçoit un soin magique (« jusqu'à ce qu'elle reçoive des soins magiques »).
 *  - `unperceived`: the bearer can neither see nor hear the caster; `reused`: the activity that placed the effect is used again.
 *
 * Pur : aucune dépendance à Foundry.
 */

import { isMagicalUse } from "../spells/antimagic.mjs";

/** Les poids d'armure de dnd5e (`system.type.value` d'un équipement), du plus léger au plus lourd. */
export const ARMOR_WEIGHTS = Object.freeze(["light", "medium", "heavy"]);

/**
 * Une armure de ce poids, qu'on vient d'enfiler, met-elle fin à l'effet ? `rule` : "any", "heavy", or a list of weights
 * (`["medium", "heavy"]`: the 2014 Bladesong, which light armor does not end; issue #472).
 */
export function armorEnds(rule, weight) {
  if ( !ARMOR_WEIGHTS.includes(weight) ) return false;
  if ( rule === "any" ) return true;
  if ( Array.isArray(rule) ) return rule.includes(weight);
  return (rule === "heavy") && (weight === "heavy");
}

/** `endsWhen.usesSpent`: the item's uses are all spent (it has some at all, and none is left). */
export function usesSpentEnds({ max, value } = {}) {
  return (Number(max) > 0) && !(Number(value) > 0);
}

/** Who a `zeroHp` rule watches: `true` (legacy) or "either", "bearer", "caster". */
export const ZERO_HP_WHO = Object.freeze(["bearer", "caster", "either"]);

/**
 * Does dropping to 0 HP end the effect? `rule`: the `zeroHp` value; `isBearer` / `isCaster`: the creature at 0 HP is the effect's
 * bearer / the caster of its item. Warding Bond (SRD 5.2): "if you drop to 0 Hit Points" — the caster only (issue #150).
 */
export function zeroHpEnds(rule, { isBearer = false, isCaster = false } = {}) {
  if ( !rule ) return false;
  const who = (rule === true) ? "either" : rule;
  if ( !ZERO_HP_WHO.includes(who) ) return false;
  return (isBearer && ["bearer", "either"].includes(who)) || (isCaster && ["caster", "either"].includes(who));
}

/** Deux créatures séparées de `distance` (dans l'unité de la limite) le sont-elles de plus que `limit` ? Inconnue : non. */
export function tooFarApart(distance, limit) {
  return Number.isFinite(distance) && Number.isFinite(limit) && (distance > limit + 1e-6);
}

/**
 * L'utilisation résolue n'a-t-elle affecté personne ? Les cibles que l'action ne pouvait pas affecter (`unaffected` : type, immunité)
 * ne comptent pas.
 *  - "failedSave" : aucune cible n'a raté sa sauvegarde (une sauvegarde ratée d'office compte comme ratée) ;
 *  - "noHits" : aucune attaque n'a touché ;
 *  - "noTargets" : aucune cible affectable.
 * Une résolution sans sauvegarde jugée (en attente) n'a rien décidé : non.
 * @param {{targets: object[], plan?: object}} resolution
 * @param {"failedSave"|"noHits"|"noTargets"} condition
 */
export function nobodyAffected(resolution, condition) {
  const targets = (resolution?.targets ?? []).filter(t => !t.unaffected);
  if ( condition === "noTargets" ) return !targets.length;
  if ( !targets.length ) return true;
  if ( condition === "noHits" ) return targets.every(t => t.hit === false);
  if ( condition === "failedSave" ) {
    if ( targets.some(t => !t.save) ) return false;
    return targets.every(t => t.save.success === true);
  }
  return false;
}

/**
 * §275 : seule l'utilisation d'origine dit si le sort a « affecté » quelqu'un. Une sauvegarde répétée (`resave` : Malédiction, début de
 * tour), le rejeu d'une zone (`areaTick`) ou une relance sous concentration (`recast`) n'en décide rien — sinon une sauvegarde réussie
 * au rejeu ferait tomber la concentration de tout le sort (Malédiction réussie : la malédiction disparaissait ; Immobilisation sur deux
 * cibles : la seconde libérée avec la première). `flags` : les drapeaux du moteur sur le message d'utilisation.
 */
export function isReplayUsage(flags) {
  // `reflected`: the card of a spell turned back on its caster (F8). Its replay (`areaTick.judged`) is the one that says who was affected.
  return !!(flags?.resave || flags?.recast || flags?.reflected || (flags?.areaTick && !flags.areaTick.judged));
}

/**
 * §495 : ces PV appliqués sont-ils un soin magique ? Un soin (montant négatif) venu d'une utilisation magique — un sort lancé, une
 * activité d'objet magique, une capacité que le contenu dit `magical` (core/spells/antimagic.mjs `isMagicalUse`) — ou d'une potion. Un soin
 * dont on ne connaît pas la source (PV changés à la main, dé de vie, repos) n'en est pas un.
 * @param {number} amount   Le montant appliqué par dnd5e (négatif : un soin).
 * @param {{spellCast?: boolean, item?: object, activityType?: string, magical?: boolean}|null} use   comme pour isMagicalUse.
 */
export function healsMagically(amount, use) {
  if ( !(Number(amount) < 0) || !use ) return false;
  if ( isMagicalUse(use) ) return true;
  return (use.item?.type === "consumable") && (use.item?.subtype === "potion");
}

/**
 * §447 : l'enchantement qu'une fin générique peut retirer — une copie posée sur un item (`isAppliedEnchantment` de dnd5e), jamais la
 * définition que l'item porte pour son activité « enchant » (Gourdin magique : ses quatre profils) : la retirer viderait l'item, qui
 * ne pourrait plus rien enchanter. `applied` absent (un dnd5e sans ce drapeau) : tout enchantement actif compte, comme avant.
 * §525 : sauf le profil de l'objet activé à la place d'un enchantement de soi (`ownProfile`, Courroux sauvage : runtime/spells/enchant.mjs) —
 * dnd5e ne le compte pas comme posé, mais c'est l'effet en cours ; sa fin l'éteint (`switchesOff`) sans le retirer.
 * @param {{type?: string, disabled?: boolean, applied?: boolean|null, ownProfile?: boolean}} effect
 * @returns {boolean}
 */
export function isEndableEnchantment({ type, disabled = false, applied = null, ownProfile = false } = {}) {
  return (type === "enchantment") && !disabled && ((applied ?? true) || (ownProfile === true));
}

/**
 * `endsWhen.unperceived`: the bearer can neither see nor hear the creature the effect comes from (Hypnotic Presence, Arcana Unleashed:
 * "can't see or hear the wizard"). `sees`: null when the vision can't tell (no canvas, token not drawn) — nothing is decided then.
 * @param {{sees: boolean|null, hears: boolean}} senses
 */
export function unperceivedEnds({ sees, hears }) {
  return (sees === false) && (hears === false);
}

/**
 * `endsWhen.reused`: a new use of the activity that placed the effect ends it ("…or until you use this option again"). `placedBy`: the
 * id of the activity that placed the effect, null when it can't be read back; `used`: the id of the activity now used; `usedPlaces`: that
 * activity places effects. Unknown origin: any activity of the item that places effects counts (an escape check of the same item does
 * not).
 * @param {{placedBy: string|null, used: string, usedPlaces?: boolean}} use
 */
export function reusedEnds({ placedBy, used, usedPlaces = false }) {
  if ( !used ) return false;
  return placedBy ? (placedBy === used) : usedPlaces;
}

/** `breaksOnOrigin.against`: whom the origin's gesture must aim at — anyone (Friends: "force anyone to make a saving throw"), or the bearer. */
export const ORIGIN_BREAK_AGAINST = Object.freeze(["any", "bearer"]);

/**
 * `breaksOnOrigin`, as a list of moments (any creature) or `{ on, against }`, read as `{ on, against }`.
 * @param {string[]|{on: string[], against?: string}|null} value
 * @returns {{on: string[], against: string}}
 */
export function originBreakRule(value) {
  if ( Array.isArray(value) ) return { on: value, against: "any" };
  if ( value && (typeof value === "object") ) return { on: Array.isArray(value.on) ? value.on : [], against: value.against ?? "any" };
  return { on: [], against: "any" };
}

/**
 * Does this gesture of the effect's origin end it? `moment`: "attack", "damage" or "forcesSave"; `aimsAtBearer`: the gesture's targets
 * include the bearer (Beguiling Shot: "attacks, damages or forces a saving throw on the target" — not on anyone else).
 * @param {string[]|{on: string[], against?: string}|null} value   The item's `breaksOnOrigin`.
 * @param {string} moment
 * @param {{aimsAtBearer?: boolean}} [gesture]
 */
export function originBreaks(value, moment, { aimsAtBearer = false } = {}) {
  const rule = originBreakRule(value);
  if ( !rule.on.includes(moment) ) return false;
  return (rule.against !== "bearer") || aimsAtBearer;
}

/**
 * Core#487: the tokens other than the author that really lost something to applied damage — Hit Points, temporary Hit Points, or a death
 * saving throw failure for a creature already at 0. Nothing for a miss, an immune target or healing.
 * @param {Array<{token: string, before?: object|null, after?: object|null}|null>} entries  What was applied (`{ value, temp, failures? }`).
 * @param {string|null} author  The token that dealt the damage.
 * @returns {string[]}
 */
export function hurtByOther(entries, author=null) {
  const total = hp => (Number(hp.value) || 0) + (Number(hp.temp) || 0);
  return (entries ?? []).filter(e => e?.token && (e.token !== author) && e.before && e.after
    && ((total(e.before) > total(e.after)) || ((e.after.failures ?? 0) > (e.before.failures ?? 0)))).map(e => e.token);
}
