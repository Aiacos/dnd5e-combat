/**
 * États des créatures et situation d'une attaque, lus dans Foundry pour le cœur (core/effects/conditions.mjs).
 *
 * Checked in dnd5e 6.1.2 (#491): `CONFIG.DND5E.conditionEffects.attackDisadvantage` (Poisoned; Exhaustion 3 with the 2014 rules) and
 * `physicalAttackDisadvantage` (Heavily Encumbered) are declared (dnd5e.mjs:55213-55214, 59543) and read by nobody: `rollAttack`
 * (22806) only combines the modes active effects write. The engine applies them (`attackConditionsOf`).
 *
 * Vérifié dans dnd5e 6.0.3 :
 *  - avant un jet, `roll.options.advantage` / `.disadvantage` sont des booléens que le système
 *    combine lui-même : les deux à la fois = jet normal (dice/d20-roll.mjs:95-99, 252-255). Le
 *    moteur ne fait qu'ajouter ses sources à celles du système (effets, touches).
 *  - les états du système sont construits à `i18nInit` à partir de `CONFIG.DND5E.statusEffects`
 *    (dnd5e.mjs:447-467, 545) : y ajouter une entrée à `init` suffit à créer un état de token.
 */

import { MODULE_ID } from "../../constants.mjs";
import { armorHampers } from "../items/armor-training.mjs";
import { rangeIssue } from "../../core/movement/range.mjs";
import { verbalSpellBlocked, hampersRangedAttack, forbiddenAgainstCharmer, requiresSight, INCAPACITATING, hasEvasion } from "../../core/effects/conditions.mjs";
import { distanceBetween, rangeOf } from "../turn/turn.mjs";
import { lengthIn } from "../movement/units.mjs";
import { visionFacts, isVisionAvailable, canSee, tokenOnViewedScene } from "../vision/vision.mjs";
import { originActorOf, originItemOf, revealedInvisible, seesInvisible, swornEnemyOf } from "../engine/facts.mjs";
import { grappledElsewhere, headlockAgainst } from "../attack/grapple.mjs";
import { helpedAgainst } from "../attack/help.mjs";
import { flankingAlly, flankingMode } from "../attack/flanking.mjs";
import { seesEffectSource, sourceTokenOn } from "./effect-source.mjs";
import { spellCommandOf, pilotOfActor } from "../summons/pilot.mjs";
import { declaredAttackModifiers } from "../engine/triggers.mjs";
import { isDeadActor } from "../health/death.mjs";
import { contentOf } from "../content/content.mjs";
import { isObjectToken } from "../movement/bodies.mjs";
import { isSpellCast } from "../items/scrolls.mjs";
import { pendingMetamagic } from "../characters/metamagic.mjs";
import { waivedFor } from "../spells/components.mjs";
import { rangedFeatsFor, coverLeft, coverIgnoreOf, CROSSBOWS } from "../../core/characters/feats.mjs";
import { forcedCover, COVER_STATUS } from "../../core/attack/cover.mjs";
import { coverFor } from "../attack/cover.mjs";
import { areEnemies } from "../table/factions.mjs";

/**
 * Frightened "while the source of fear is within line of sight" (P1): the sources are the actors the Frightened effects of this token
 * come from. false when no known source is in sight, one that left the token's scene included (`seesEffectSource`). null when the token is
 * not frightened, or when a source is unknown or its sight cannot be told: the condition applies.
 */
export function frightenedSourceSeen(origin) {
  if ( !origin?.actor?.statuses?.has("frightened") ) return null;
  let known = 0;
  for ( const effect of origin.actor.effects ) {
    if ( effect.disabled || effect.isSuppressed || !effect.statuses?.has("frightened") ) continue;
    const seen = seesEffectSource(origin, effect, originItemOf(effect)?.actor ?? null);
    if ( seen !== false ) return seen;
    known++;
  }
  return known ? false : null;
}

/**
 * Does this creature still see the caster of an effect it bears (Fear: the save is repeated only out of its sight)? When it cannot be told,
 * the caster is held as seen.
 */
export const casterInSight = (token, effect, caster) => seesEffectSource(token, effect, caster) !== false;

/** §17.3: the tokens of the known sources of this actor's Frightened effects, on the scene of `token` (`sourceTokenOn`: one in another form included). */
export function fearSources(token) {
  const out = [];
  for ( const effect of token?.actor?.effects ?? [] ) {
    if ( effect.disabled || effect.isSuppressed || !effect.statuses?.has("frightened") ) continue;
    const actor = originItemOf(effect)?.actor;
    const viewed = tokenOnViewedScene(actor);
    const source = (viewed?.parent === token.parent) ? viewed : (actor && sourceTokenOn(actor, token.parent));
    if ( source && (source !== token) ) out.push(source);
  }
  return out;
}

/**
 * §402 : les laisses que portent les effets de ce token (`leash` du contenu de l'item d'origine : Duel forcé — « elle ne peut pas se
 * déplacer volontairement à plus de 9 m de vous ») : `{ source, distance, units, item }` pour chaque lanceur présent sur la scène.
 */
export function leashesOf(token) {
  const out = [];
  for ( const effect of token?.actor?.effects ?? [] ) {
    if ( effect.disabled || effect.isSuppressed ) continue;
    const item = originItemOf(effect);
    const leash = item ? contentOf(item).entry?.leash : null;
    if ( !leash ) continue;
    const source = tokenOnViewedScene(item.actor);
    if ( source && (source.parent === token.parent) && (source !== token) ) out.push({ source, ...leash, item });
  }
  return out;
}

/**
 * §17.3 : les uuids des acteurs qui ont charmé cet acteur (origine des effets Charmé). The charmer a `chosenOrigin` item let its owner
 * choose (Beguiling Shot: an ally) counts in place of that owner.
 */
export function charmersOf(actor) {
  const out = new Set();
  for ( const effect of actor?.effects ?? [] ) {
    if ( effect.disabled || effect.isSuppressed || !effect.statuses?.has("charmed") ) continue;
    const source = originActorOf(effect);
    if ( source && (source !== actor) ) out.add(source.uuid);
  }
  return out;
}

/** §17.3 : l'utilisation est-elle interdite contre qui nous a charmé ? Attaque, dégâts, ou effet magique (un sort). */
export function hostileToCharmer(activity) {
  return forbiddenAgainstCharmer({
    attack: activity?.type === "attack",
    damage: (activity?.damage?.parts?.length ?? 0) > 0,
    magical: isSpellCast(activity?.item)   // §48 : un parchemin lance le sort
  });
}

/**
 * §17.3 : l'activité vise-t-elle « une créature que vous pouvez voir » ? D'après la description de l'item, pour une activité
 * qui vise des créatures sans gabarit (une zone se pose sur un point : sa cible n'a pas à être vue).
 */
export function sightRequired(activity) {
  if ( activity?.target?.template?.type ) return false;
  return requiresSight(activity?.item?.system?.description?.value);
}

/** États de tour tenus par le moteur, visibles sur le token. `dodging` est un état natif du système. */
export const TURN_STATUSES = Object.freeze({
  reactionUsed: { id: "reactionUsed", name: "DND5ECOMBAT.Etat.reactionUsed", img: "icons/svg/lightning.svg" },
  dashing: { id: "dashing", name: "DND5ECOMBAT.Etat.dashing", img: "icons/svg/wingfoot.svg" },
  disengaged: { id: "disengaged", name: "DND5ECOMBAT.Etat.disengaged", img: "icons/svg/door-exit.svg" },
  readied: { id: "readied", name: "DND5ECOMBAT.Etat.readied", img: "icons/svg/clockwork.svg" }
});

/**
 * §192 : états de mode tenus par le moteur (d'après `movementAction`, pas le budget) : en escalade. L'effet porte l'immunité à la
 * chute (`system.traits.ci.value` + `falling`) : dnd5e réévalue « En chute » à chaque mise à jour liée de l'acteur ou de ses effets
 * (`TokenDocument5e#_onRelatedUpdate` → `updateFalling()`, sans déplacement) et ne sait alors rien de l'escalade — un grimpeur à
 * 10 ft se retrouvait « En chute » dès qu'un effet changeait (vu côté joueur le 2026-10-17) ; `_isFalling` s'incline devant cette
 * immunité (documents/token.mjs). L'immunité part avec le statut, avant que le moteur ne fasse tomber le grimpeur.
 */
export const MODE_STATUSES = Object.freeze({
  climbing: { id: "climbing", name: "DND5ECOMBAT.Etat.climbing", img: "icons/svg/up.svg",
    changes: [{ key: "system.traits.ci.value", mode: 2, value: "falling" }] },
  // §192 lot 2 : au plafond (à la place d'« En escalade »), même immunité à « En chute ».
  ceiling: { id: "ceiling", name: "DND5ECOMBAT.Etat.ceiling", img: "icons/svg/down.svg",
    changes: [{ key: "system.traits.ci.value", mode: 2, value: "falling" }] }
});

/**
 * §624: "No cover", next to dnd5e's Half / Three-Quarters / Total Cover statuses and in their exclusive group (`exclusiveGroup`:
 * toggling one by hand removes the others, documents/actor/actor.mjs `toggleStatusEffect`). A creature carrying it has no cover at all,
 * whatever the calculation says (adapter/attack/cover.mjs, `conditionCoverOf`). `order` puts it just before Half Cover (2) on the token HUD.
 */
export const COVER_STATUSES = Object.freeze({
  [COVER_STATUS.none]: { id: COVER_STATUS.none, name: "DND5ECOMBAT.Etat.coverNone", img: `modules/${MODULE_ID}/assets/statuses/cover-none.svg`,
    order: 1.5, exclusiveGroup: "cover" }
});

/** À appeler à `init`, avant que le système ne fige sa liste d'états. */
export function registerTurnStatuses() {
  for ( const status of [...Object.values(TURN_STATUSES), ...Object.values(MODE_STATUSES), ...Object.values(COVER_STATUSES)] ) {
    CONFIG.DND5E.statusEffects[status.id] ??= { name: status.name, img: status.img, order: status.order ?? 90,
      ...(status.changes ? { changes: status.changes } : {}), ...(status.exclusiveGroup ? { exclusiveGroup: status.exclusiveGroup } : {}) };
  }
}

export function statusesOf(token, observer=null) {
  const statuses = Array.from(token?.actor?.statuses ?? []);
  // §16.36 : « ne peut pas bénéficier de l'état Invisible » (Poussière d'étoile, Lueurs féeriques) ; §161 : l'autre partie de
  // l'attaque voit l'Invisible (Détection de l'invisibilité).
  const visible = revealedInvisible(token?.actor, observer?.actor) || seesInvisible(observer?.actor) || truesees(observer, token);
  return visible ? statuses.filter(s => s !== "invisible") : statuses;
}

/**
 * §302 (repasse C7) : la Vision véritable voit les créatures Invisibles à sa portée (Vision suprême, sens des monstres) — l'observateur
 * a `senses.ranges.truesight` et la créature est à cette distance ou moins (distance 3D du moteur, unités converties).
 */
function truesees(observer, token) {
  const senses = observer?.actor?.system?.attributes?.senses;
  const range = Number(senses?.ranges?.truesight ?? 0);
  if ( !(range > 0) || !token?.parent || (observer.parent !== token.parent) ) return false;
  const units = token.parent.grid?.units ?? "ft";
  const reach = lengthIn(range, senses.units ?? "ft", units);
  const d = distanceBetween(observer, token)?.value;
  return Number.isFinite(d) && (d <= reach + 1e-6);
}

/** Deux tokens sont-ils à 5 ft ou moins l'un de l'autre ? */
export function areAdjacent(a, b, factors, positions={}) {
  return rangeIssue(distanceBetween(a, b, positions), { value: 5, units: "ft" }, factors) === null;
}

/** L'attaque est-elle à distance ? Une arme de mêlée lancée en est une. */
export function isRangedAttack(activity, attackMode) {
  return (activity.attack?.type?.value === "ranged") || (attackMode?.startsWith("thrown") === true);
}

/**
 * Un ennemi qui voit ce token et n'est pas Neutralisé se tient-il à 5 ft ? (PHB 2024 « Attaques à distance en combat
 * rapproché », core/effects/conditions.mjs `hampersRangedAttack`.) Un mort ne compte pas ; la vue est celle de la position
 * actuelle de l'attaquant.
 */
export function hasHostileAdjacent(token, factors, posA=undefined) {
  // La vue en dernier : c'est le seul test coûteux.
  return token.parent.tokens.some(other => (other !== token) && other.actor && !other.hidden && !isObjectToken(other)
    && areEnemies(token, other) && areAdjacent(token, other, factors, { posA })
    && hampersRangedAttack({
      hostile: areEnemies(token, other),
      statuses: Array.from(other.actor.statuses),
      dead: isDeadActor(other.actor),
      seesAttacker: isVisionAvailable() ? canSee(other, token) : null
    }));
}

/** Un item de l'acteur porte-t-il cette règle du contenu (`true`), sans qu'il soit Neutralisé ? (§20 : Esquive totale, Insaisissable.) */
function activeRule(actor, key) {
  if ( !actor || INCAPACITATING.some(s => actor.statuses?.has?.(s)) ) return false;
  return Array.from(actor.items ?? []).some(i => contentOf(i).entry?.[key] === true);
}

/**
 * §20: Evasion — "you can't use this feature if you have the Incapacitated condition". From an item the actor owns, or (Arcana
 * family 2) from an active effect whose item declares `evasion: "effect"` (Aura of Evasion: the caster's effect and the aura copies).
 */
export function evades(actor) {
  if ( !actor ) return false;
  return hasEvasion({
    statuses: Array.from(actor.statuses ?? []),
    items: Array.from(actor.items ?? []).map(i => contentOf(i).entry?.evasion),
    effects: Array.from(actor.effects ?? []).filter(e => !e.disabled && !e.isSuppressed).map(e => contentOf(originItemOf(e)).entry?.evasion)
  });
}

/** §334 : Esquive (Bête éclipsante) — la Dérobade pour toute sauvegarde à moitié des dégâts, pas seulement de Dextérité. */
export const avoids = actor => activeRule(actor, "avoidance");

/** §20 : Insaisissable — « aucun jet d'attaque ne peut avoir l'Avantage contre vous si vous ne subissez pas l'état Neutralisé ». */
export const isElusive = token => activeRule(token?.actor, "elusive");

/**
 * §131 : ce que les dons de tir de l'attaquant accordent à cette attaque (Tireur d'élite, Expert des arbalètes, Sniper de sorts).
 * @returns {{cover: boolean, closeCombat: boolean, longRange: boolean, offhandModifier: boolean, spellRange: object|null}}
 */
export function rangedFeatsOf(actor, activity, attackMode=null) {
  const rules = Array.from(actor?.items ?? []).map(i => contentOf(i).entry?.rangedFeat).filter(Boolean);
  const none = { cover: false, closeCombat: false, longRange: false, offhandModifier: false, loading: false, spellRange: null };
  if ( !rules.length || (activity?.type !== "attack") ) return none;
  return rangedFeatsFor(rules, rangedAttackShape(activity, attackMode));
}

/** La forme d'une attaque que lisent les règles de dons de tir (`rangedFeatsFor`). */
function rangedAttackShape(activity, attackMode) {
  const item = activity.item;
  return {
    weapon: item?.type === "weapon",
    ranged: isRangedAttack(activity, attackMode),
    crossbow: (item?.type === "weapon") && CROSSBOWS.includes(item.system?.type?.baseItem),
    spell: isSpellCast(item)
  };
}

/**
 * #33 : le nom de ce qui fait ignorer l'abri partiel ou aux trois quarts à cette attaque (Tireur d'élite, Sniper de sorts,
 * l'arme de l'Arc du serment contre son ennemi juré), ou null — le même jugement que `coverAgainst`, nommé pour l'aperçu.
 */
export function coverIgnoredBy(origin, target, activity, attackMode=null, degree=null) {
  if ( activity?.type !== "attack" ) return null;
  const shape = rangedAttackShape(activity, attackMode);
  const feat = Array.from(origin?.actor?.items ?? []).find(i => {
    const rule = contentOf(i).entry?.rangedFeat;
    const ignores = rule ? rangedFeatsFor([rule], shape).cover : false;
    // Un objet qui n'ignore que l'abri partiel n'est pas nommé devant un abri aux trois quarts.
    return (ignores === "half") ? (degree !== "threeQuarters") : ignores;
  });
  if ( feat ) return feat.name;
  // L'item lui-même (`attackIgnoresCover`), avec la même réserve : `"half"` n'est pas nommé devant un abri aux trois quarts.
  const own = itemIgnoresCover(activity);
  if ( own && ((own !== "half") || (degree !== "threeQuarters")) ) return activity.item.name;
  return swornEnemyOf(activity, target, attackMode) ?? null;
}

/** `attackIgnoresCover` de l'item de cette attaque : `true`, `"half"` ou `false`. */
function itemIgnoresCover(activity) {
  const own = (activity?.type === "attack") ? contentOf(activity.item).entry?.attackIgnoresCover : null;
  return ((own === true) || (own === "half")) ? own : false;
}

/**
 * §131 : l'abri de la cible contre cette attaque — un don de tir peut ignorer l'abri partiel ou aux trois quarts.
 * §518 : `options.forced` — l'attaque est passée outre un refus : un abri total y vaut trois quarts (core/attack/cover.mjs, `forcedCover`).
 */
export function coverAgainst(origin, target, activity, attackMode, { forced=false, ...options }={}) {
  const found = coverFor(origin, target, { ...options, activity, attackMode });
  const cover = forced ? forcedCover(found) : found;
  if ( forced && cover?.forced ) console.log(`dnd5e-combat | cover: ${target.name} — total cover, attack forced: three-quarters instead`);
  // §353 : l'ennemi juré de l'Arc du serment ne profite pas de l'abri partiel ou aux trois quarts.
  return coverLeft(cover, activity ? coverIgnoreOf(rangedFeatsOf(origin?.actor, activity, attackMode).cover,
    !!swornEnemyOf(activity, target, attackMode), itemIgnoresCover(activity)) : false);
}

/** Un item de l'attaquant lui retire-t-il le Désavantage du tir au contact d'un ennemi ? */
const ignoresCloseCombat = token => Array.from(token?.actor?.items ?? []).some(i => contentOf(i).entry?.ignoresCloseCombat === true);

/**
 * O5a (§339) : « Désavantage aux jets d'attaque avec une arme Lourde si c'est une arme de corps à corps et que votre valeur de Force
 * n'est pas d'au moins 13, ou une arme à distance et votre valeur de Dextérité » (PHB 2024, propriété Lourde). L'arme, pas le mode
 * d'attaque : une arme de corps à corps lancée reste une arme de corps à corps.
 */
export function heavyTooWeak(actor, activity) {
  const item = activity?.item;
  if ( (item?.type !== "weapon") || !item.system?.properties?.has?.("hvy") || (activity?.type !== "attack") ) return false;
  const ability = String(item.system.type?.value ?? "").endsWith("R") ? "dex" : "str";
  const score = Number(actor?.system?.abilities?.[ability]?.value);
  return Number.isFinite(score) && (score < 13);
}

/**
 * #491: the conditions dnd5e lists as giving Disadvantage on this attack roll. `Actor5e#hasConditionEffect` decides (immunities and
 * levels included); the names are read from the same table, for the reason shown. An object its caster directs (Spiritual Weapon) makes
 * its caster's spell attack: the caster's conditions count, and no Strength, Dexterity or Constitution is used.
 * @param {Activity} activity
 * @param {string|null} [ability]  The ability the roll uses, when it is not the activity's own.
 * @returns {string[]}  Status ids.
 */
export function attackConditionsOf(activity, ability=null) {
  const caster = pilotOfActor(activity?.actor)?.summoner ?? null;
  const actor = caster ?? activity?.actor;
  if ( !actor?.hasConditionEffect ) return [];
  const { abilities, conditionEffects } = CONFIG.DND5E;
  const physical = !caster && (abilities[ability ?? activity.ability]?.type === "physical");
  const out = new Set();
  for ( const key of ["attackDisadvantage", ...(physical ? ["physicalAttackDisadvantage"] : [])] ) {
    if ( !actor.hasConditionEffect(key) ) continue;
    for ( const entry of conditionEffects[key] ) {
      const [status, level] = entry.split("-");
      const immune = actor.system.traits?.ci?.value?.has(status);
      if ( !immune && actor.statuses.has(status) && (!level || (actor.system.conditions?.[status] >= Number(level))) ) out.add(status);
    }
  }
  return [...out];
}

/**
 * Contexte d'attaque attendu par attackModifiers(), pour une cible. `posA` : position hypothétique
 * de l'attaquant (au bout d'une approche, pour la chance de toucher au survol) ; la vision reste
 * celle de sa position actuelle. `ability` : the ability the roll uses, when it is not the activity's own.
 */
export function attackContext(origin, target, activity, attackMode, factors, { posA, ability=null }={}) {
  const ranged = isRangedAttack(activity, attackMode);
  const feats = rangedFeatsOf(origin?.actor, activity, attackMode);   // §131
  const flankMode = flankingMode();
  return {
    attacker: statusesOf(origin, target),
    attackerConditions: attackConditionsOf(activity, ability),
    target: statusesOf(target, origin),
    adjacent: areAdjacent(origin, target, factors, { posA }),
    ranged,
    longRange: ranged && !feats.longRange && !swornEnemyOf(activity, target, attackMode) && (rangeIssue(distanceBetween(origin, target, { posA }), rangeOf(activity, attackMode), factors) === "longRange"),
    // §19 : pas de Désavantage aux attaques à distance malgré un ennemi au contact
    // (contenu `ignoresCloseCombat` : déclaré par un module de créatures tiers).
    closeCombat: ranged && !feats.closeCombat && hasHostileAdjacent(origin, factors, posA) && !ignoresCloseCombat(origin),
    // P1 : qui voit qui. null si la vision n'est pas en service — les états gardent alors leur effet forfaitaire.
    vision: isVisionAvailable() ? visionFacts(origin, target) : null,
    frightenedSourceSeen: frightenedSourceSeen(origin),
    // Agrippé (2024) : désavantage contre toute cible autre que l'agrippeur (adapter/attack/grapple.mjs).
    grappledElsewhere: grappledElsewhere(origin, target),
    // Soutien (2024) : un allié de l'attaquant a distrait la cible (adapter/attack/help.mjs).
    helped: helpedAgainst(origin, target),
    // Faerun F8 (Street Justice, Headlock): grappled by an ally of the attacker who has the feat.
    headlock: headlockAgainst(origin, target),
    // §369 : prise en tenaille (règle optionnelle, réglage `flanking`, désactivée par défaut) — le nom de l'allié de l'autre côté.
    flankedWith: flankingAlly(origin, target, { ranged, factors, posA, mode: flankMode }),
    flankingMode: flankMode,
    // Ce que le contenu déclare (§16, B6) : Lueurs féeriques, Tactique de meute, Protection contre le mal et le bien.
    declared: declaredAttackModifiers(origin, target, activity, attackMode),
    // §20 : Insaisissable — aucun Avantage contre la cible.
    elusive: isElusive(target),
    // §214 : armure sans formation, attaque de Force ou de Dextérité.
    untrainedArmor: !!armorHampers(origin?.actor, activity?.ability),
    // O5a (§339) : propriété Lourde — Désavantage sous 13 de Force (arme de corps à corps) ou de Dextérité (arme à distance).
    heavyTooWeak: heavyTooWeak(origin?.actor, activity)
  };
}

/**
 * L'état qui empêche d'utiliser cette activité parce qu'elle lance un sort verbal (Silence), ou null.
 * dnd5e 6.0.3 ne fait rien de l'état « silenced » (pseudo-état, config.mjs:3755-3759) : c'est au moteur
 * de le tenir. Un sort lancé par un objet arrive ici comme item de sort dont les composantes ignorées
 * ont déjà été retirées (documents/activity/cast.mjs:171-174).
 */
export function verbalBlockOf(activity) {
  const item = activity?.item;
  if ( spellCommandOf(activity) ) return null;   // commander les lumières d'un sort déjà lancé n'est pas lancer un sort (§16.17)
  return verbalSpellBlocked(Array.from(activity?.actor?.statuses ?? []), {
    spell: isSpellCast(item),   // §48 : lire un parchemin, c'est lancer le sort
    verbal: castsVerbal(activity)
  });
}

/**
 * Is this cast made WITH a Verbal component? §409 : Sort subtil — « sans composante verbale, somatique ni matérielle » (Métamagie retenue
 * jusqu'au sort suivant) ; Arcana lot 6: a rule of the caster waives the Verbal component (`spellComponents`: Enchantment Adept, a mastered school).
 */
export function castsVerbal(activity) {
  const item = activity?.item;
  return !!item?.system?.properties?.has?.("vocal") && !((item?.type === "spell") && pendingMetamagic(activity.actor).includes("subtle"))
    && !waivedFor(activity).has("vocal");
}

/** Pose ou retire un état sur un acteur, sans rien faire s'il est déjà dans l'état voulu. */
export async function setStatus(actor, id, active) {
  if ( !actor || (actor.statuses.has(id) === active) ) return;
  await actor.toggleStatusEffect(id, { active });
}
