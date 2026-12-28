/**
 * Le tour vu depuis dnd5e 6.0 et le cœur de Foundry V14 : combattant, budget persistant, coût
 * d'une activité, distances, déplacement.
 *
 * Vérifié :
 *  - un joueur peut modifier les `flags` de son propre combattant (common/documents/combatant.mjs:76-84) :
 *    le budget y vit, lisible par tous, corrigeable par son propriétaire et par le MJ
 *  - le cœur tient l'historique de déplacement de chaque token et le vide au début de son tour
 *    (client/documents/combat.mjs:1106, token.mjs:371) : le moteur ne recompte rien, il lit
 *  - vitesses : `system.attributes.movement.speeds.<type>` en 6.0, unité dans `movement.units`
 */

import { spentMovement, actionSpeed } from "../../core/movement/movement.mjs";
import { turnKey } from "../../core/turn/extra-turns.mjs";
import { oneThingBudget, oneThingStopsMove } from "../../core/turn/one-thing.mjs";
import { MODULE_ID } from "../../constants.mjs";
import { contentOf, identifierOf, hasClassFeature } from "../content/content.mjs";
import { basicActionOf, declaredBasicsOf } from "./basics.mjs";
import { originItemOf, comesFromItemEffect, borneItemOf } from "../engine/facts.mjs";
import { spellClassOf } from "../spells/spell-class.mjs";
import { freshBudget, costOf } from "../../core/turn/turn.mjs";
import { convertLength } from "../../core/movement/units.mjs";
import { readUnitFactors, lengthIn } from "../movement/units.mjs";
import { depthOf, verticalExtent, verticalGap } from "../../core/movement/space.mjs";
import { climbSpeed } from "../../core/movement/climb.mjs";
import { multiattackOf, useKeysOf, isMultiattackItem } from "../monsters/multiattack.mjs";
import { atWillCast } from "../spells/components.mjs";
import { rangedFeatsOf } from "../effects/conditions.mjs";
import { pendingMetamagic, distantRange, fixedRange } from "../characters/metamagic.mjs";
import { helpRangeOf } from "./help-reach.mjs";
import { attunedReach } from "../characters/attunement.mjs";

/** Les acteurs de la scène du combat (tokens non liés compris), une fois chacun. */
export function combatSceneActors(combat) {
  const scene = combat?.scene ?? canvas.scene;
  return [...new Set((scene?.tokens ?? []).map(t => t.actor).filter(Boolean))];
}

/** Le combattant d'un acteur dans le combat en cours, ou null hors combat. */
export function combatantFor(actor) {
  if ( !actor || !game.combat?.started ) return null;
  // §236 : deux combattants pour une même créature (Réflexes du voleur) — celui dont c'est le tour, sinon le premier.
  const all = game.combat.getCombatantsByActor(actor);
  return all.find(c => c.id === game.combat.combatant?.id) ?? all[0] ?? null;
}

/**
 * Combat flag: the rank of the turn in a row being played at a position of the tracker — `{ round, turn, n }` (turns in a row,
 * runtime/turn/extra-turns.mjs: the tracker does not move, the turn is a new one all the same).
 */
export const EXTRA_TURN_FLAG = "turnInARow";   // not the combatant flag `extraTurn` of runtime/rolls/roll-bonus.mjs

/** The rank of the turn in a row at this position of the tracker (0: the ordinary turn), unless the entry tells its own. */
function extraAt(combat, entry) {
  if ( Number.isFinite(entry?.extra) ) return entry.extra;
  const noted = combat?.getFlag?.(MODULE_ID, EXTRA_TURN_FLAG) ?? null;
  return (noted && (noted.round === entry?.round) && (noted.turn === entry?.turn)) ? (noted.n ?? 0) : 0;
}

/**
 * The key of the turn of play a combat is at (« combat.round.turn », and `+n` during turns in a row), or null without a combat.
 * Every "once per turn" reads its turn here, or through `turnKeyAt` / `currentTurnKey`: a key built by hand from `round` and
 * `turn` would miss the turns in a row (Time Stop, §664).
 */
export function turnKeyOf(combat) {
  return combat ? turnKey(combat.id, { round: combat.round, turn: combat.turn, extra: extraAt(combat, combat) }) : null;
}

/** Le tour de jeu en cours (« combat.round.turn »), pour « une réaction par tour » (§19.6). */
export function currentTurnKey() {
  const c = game.combat;
  return c?.started ? turnKeyOf(c) : null;
}

/** La clé d'un tour donné du combat (`{ round, turn }`, le `prior` de `combatTurnChange`), au format de `currentTurnKey`, ou null. */
export function turnKeyAt(combat, entry) {
  return entry ? turnKey(combat.id, { round: entry.round, turn: entry.turn, extra: extraAt(combat, entry) }) : null;
}

/** Réactions par round d'un acteur (contenu `reactions.perRound`, par exemple trois), une sinon. */
export function reactionsPerRound(actor) {
  let n = 1;
  for ( const item of actor?.items ?? [] ) n = Math.max(n, contentOf(item).entry?.reactions?.perRound ?? 1);
  return n;
}

/**
 * §503 (B23) : la restriction qu'une utilisation pose pour le reste du tour (`afterUse.onlyCantrips` de son item) — `{ castTime, item }`,
 * ou null. Un sort lancé par une activité « cast » d'une capacité (copie marquée `cachedFor` = l'activité, documents/activity/cast.mjs:140)
 * lit la règle de la capacité ; `afterUse.activity` la réserve à une de ses activités.
 */
export function afterUseRestrictionOf(activity) {
  const item = activity?.item;
  if ( !item ) return null;
  let owner = item;
  let activityId = activity.id;
  const cached = item.getFlag?.("dnd5e", "cachedFor");
  if ( cached ) {
    const m = String(cached).match(/Item\.([^.]+)\.Activity\.([^.]+)/);
    const host = m ? item.actor?.items?.get(m[1]) : null;
    if ( host ) { owner = host; activityId = m[2]; }
  }
  const rule = contentOf(owner).entry?.afterUse;
  if ( !rule?.onlyCantrips || (rule.activity && (rule.activity !== activityId)) ) return null;
  const castTime = (typeof rule.onlyCantrips === "object") ? (rule.onlyCantrips.castTime ?? null) : null;
  return { castTime, item: owner.name };
}

/** §501 : un item de l'acteur déclare-t-il `reactions.loseOne` (« elle ne perd qu'une réaction ») ? */
export function losesOnlyOneReaction(actor) {
  return (actor?.items ?? []).some(item => contentOf(item).entry?.reactions?.loseOne === true);
}

/** Budget neuf d'un combattant, à ses réactions par round. */
export function freshBudgetFor(combatant) {
  return { ...freshBudget({ reactions: reactionsPerRound(combatant?.actor) }), limited: carriesRuleEffect(combatant?.actor, "limitedAction") ? 1 : 0 };
}

/**
 * L'acteur porte-t-il l'effet que le contenu de son item d'origine nomme sous `key` (§157 `limitedAction` : « Hasted » de Hâte ;
 * §158 `noActions` : « Stinking Poison » du Nuage nauséabond) ? `effect` : ne regarder que celui-là.
 */
export function carriesRuleEffect(actor, key, effect=null) {
  return (effect ? [effect] : Array.from(actor?.effects ?? [])).some(e => {
    if ( e.disabled || e.isSuppressed ) return false;
    const id = contentOf(originItemOf(e)).entry?.[key];
    return !!id && comesFromItemEffect(e, id);
  });
}

/**
 * The item whose content names, under `key`, an effect the actor carries (as `carriesRuleEffect`), or null — for a refusal that names
 * it (Arcana family 3, `noDash`: Uncertain Footing).
 */
export function ruleEffectItem(actor, key) {
  for ( const e of actor?.effects ?? [] ) {
    if ( e.disabled || e.isSuppressed ) continue;
    const item = originItemOf(e);
    const id = contentOf(item).entry?.[key];
    if ( id && comesFromItemEffect(e, id) ) return item;
  }
  return null;
}

export function isOwnTurn(combatant) {
  return game.combat?.combatant?.id === combatant.id;
}

export function readBudget(combatant) {
  const budget = combatant.getFlag(MODULE_ID, "turn") ?? freshBudgetFor(combatant);
  // §158 : Nuage nauséabond — « ne peut prendre ni action ni action Bonus » tant qu'il porte l'effet. Lu ici, pas écrit : la remise
  // du budget au changement de tour pouvait arriver APRÈS l'effet posé au début du tour et le défaire (vu le 2026-10-12).
  if ( carriesRuleEffect(combatant.actor, "noActions") ) return { ...budget, action: 0, bonus: 0, limited: 0 };
  // §285 : Confusion — « ne peut pas prendre d'action Bonus ».
  if ( carriesRuleEffect(combatant.actor, "noBonus") ) return { ...budget, bonus: 0 };
  // Hébétement — « une seule de ces choses : se déplacer, prendre une action ou prendre une action Bonus » (core/turn/one-thing.mjs).
  if ( carriesRuleEffect(combatant.actor, "oneThingPerTurn") ) {
    return oneThingBudget(budget, freshBudgetFor(combatant), historyCosts(combatant.token).spent > 0);
  }
  return budget;
}

export async function writeBudget(combatant, budget) {
  await combatant.setFlag(MODULE_ID, "turn", budget);
}

/** §31, §188 : l'activité remplace-t-elle une attaque de l'action Attaquer ? Tout l'item (`true`), ou ces activités-là. */
function replacesAttack(item, activity) {
  const r = contentOf(item).entry?.replacesAttack;
  return (r === true) || (Array.isArray(r) && r.includes(activity?.id));
}

/**
 * §298 (repasse C3) : un sort lancé à la place d'attaques de l'action Attaquer — Magie de guerre (Chevalier occulte 3 : un tour de magie
 * de Magicien), Attaque supplémentaire du Collège de la vaillance (un tour de magie), Magie de guerre améliorée (Chevalier occulte 18 : un
 * sort de Magicien de niveau 1 ou 2, pour deux attaques). Clé `spellsInAttack: { maxLevel, class?, attacks? }` sur l'aptitude ; le sort
 * doit se lancer par une action.
 * §652: each feature allows ONE casting per Attack action; `used` lists the features already used in the current one. A spell below a
 * feature's `minLevel` (a cantrip through Improved War Magic) is `low`. Returns the cheapest fitting feature still free, else the cheapest
 * refusal (already used, then too low) — a forceable refusal —, or null when no feature lets this spell replace attacks.
 * @param {Activity} activity
 * @param {string[]} [used]
 * @returns {{attacks: number, feature: string, used: boolean, low: boolean}|null}
 */
export function spellInAttackOf(activity, used=[]) {
  const item = activity?.item;
  if ( (item?.type !== "spell") || (activity.activation?.type !== "action") || !activity.actor ) return null;
  const level = Number(item.system?.level ?? 0);
  let free = null;
  let spent = null;
  let low = null;
  const cheaper = (a, b) => !b || (a.attacks < b.attacks);
  for ( const feature of activity.actor.items ) {
    const rule = contentOf(feature).entry?.spellsInAttack;
    if ( !rule || (level > rule.maxLevel) ) continue;
    if ( rule.class && (spellClassOf(item) !== rule.class) ) continue;
    const option = { attacks: rule.attacks ?? 1, feature: identifierOf(feature).id, used: used.includes(identifierOf(feature).id),
      low: level < (rule.minLevel ?? 0) };
    if ( option.low ) { if ( cheaper(option, low) ) low = option; }
    else if ( option.used ) { if ( cheaper(option, spent) ) spent = option; }
    else if ( cheaper(option, free) ) free = option;
  }
  return free ?? spent ?? low;
}

/**
 * Le coût d'une activité au budget du tour (§137 : aussi lu par l'interface, `api.ui.cost`) : l'activation de la donnée, sauf règle.
 */
export function costFor(activity) {
  const item = activity.item;
  // §31 : une activité qui « remplace une de vos attaques » (Souffle) se décompte comme une attaque de l'action Attaquer — §90 : même
  // sans activation dans la donnée (Frappe commandée : « lorsque vous entreprenez l'action Attaque »).
  const replaces = replacesAttack(item, activity);
  // §134 : Observateur, Fouille rapide — « vous pouvez prendre l'action Chercher par une action Bonus » : l'action Bonus si elle est
  // libre, sinon l'action.
  const quickSearch = (item?.system?.identifier === "dnd5e-combat-search")
    && Array.from(activity.actor?.items ?? []).some(i => contentOf(i).entry?.quickSearch === true);
  const searchCost = quickSearch ? (((() => { const c = combatantFor(activity.actor); return c ? (readBudget(c).bonus ?? 1) : 1; })() >= 1) ? "bonus" : "action") : null;
  // §490 (B08) : un ordre à un compagnon (`commands`) sans activation dans la donnée se paie au coût de sa règle (action Bonus par défaut).
  const commanding = contentOf(item)?.entry?.commands ?? null;
  return searchCost ?? costOf(activity.activation?.type) ?? (commanding ? (commanding.cost ?? "bonus") : null) ?? (replaces ? "action" : null);
}

/**
 * §236 : Pas véloce — « quand vous prenez une action Bonus autre que Pas du vent, vous pouvez aussi utiliser Pas du vent juste après ».
 * « free » : l'activité que la règle `fleetStep` nomme ; « opens » : toute autre (le cœur n'ouvre que sur une action Bonus) ; null sans la règle.
 */
function fleetStepOf(activity) {
  const rule = Array.from(activity?.actor?.items ?? []).map(i => contentOf(i).entry?.fleetStep).find(Boolean);
  if ( !rule ) return null;
  return ((identifierOf(activity.item ?? {}).id === rule.item) && (activity.id === rule.activity)) ? "free" : "opens";
}

/**
 * Ce qu'une activité demande au budget (UseRequest du cœur). `costOverride` : « utiliser ma réaction ».
 * `attackMode` : le mode d'attaque s'il est connu. `offhand` est le mode de dnd5e pour une arme Légère
 * (data/item/weapon.mjs:188-195 ; les dégâts y perdent déjà le modificateur positif, attack-data.mjs:426) ;
 * Coup double se lit dans les bottes que l'acteur maîtrise pour cette arme (`masteryOptions`, weapon.mjs:331).
 * `linked`: another activity triggered this use (dnd5e `usageConfig.cause.activity`, kept on the usage card as the string `system.cause`).
 */
export function requestFor(activity, costOverride=null, { attackMode=null, linked=false }={}) {
  const item = activity.item;
  const weapon = item?.type === "weapon";
  const offhand = weapon && (attackMode?.endsWith("offhand") === true);
  const spellSlot = (item?.type === "spell") && ((item.system.level ?? 0) > 0)
    && !["atwill", "innate", "ritual"].includes(item.system.method)
    && (activity.consumption?.spellSlot !== false)
    // §144 : un sort lancé par un autre objet (activité « cast » : Ennemi juré, objet magique) est une copie marquée `cachedFor` ; dnd5e
    // ne lui fait jamais dépenser d'emplacement (activity/mixin.mjs : `consume.spellSlot = !linked && …`) — ni la règle « un sort à
    // emplacement par tour ».
    && !item.getFlag?.("dnd5e", "cachedFor")
    // Core#467: nor does a use triggered by another activity (`linked`: the "forward" free casting dnd5e adds to a granted spell — read on
    // the forward itself before the use, for an interface), nor a spell granted at will (runtime/spells/components.mjs lifts its slot).
    && !linked && (activity.type !== "forward") && !atWillCast(activity);
  // §298 : un sort lancé dans l'action Attaquer (Magie de guerre : « remplacer une des attaques ») — compté comme des attaques quand
  // l'action Attaquer en a assez : celles qui restent, ou, l'action pas encore prise, celles qu'elle ouvrirait. Sinon c'est l'action
  // Magie ordinaire.
  // §652: one casting per feature in an Attack action — past it, the spell stays in the Attack action (a forceable refusal) unless an
  // action is still free to cast it as an ordinary Magic action.
  const spellRule = (item?.type === "spell") ? (() => { const c = combatantFor(activity.actor); const b = c ? readBudget(c) : null;
    return spellInAttackOf(activity, b?.spellsInAttack ?? []); })() : null;
  const spellAttacks = spellRule?.attacks ?? 0;
  const inAttack = spellAttacks > 0 && (() => { const c = combatantFor(activity.actor); const b = c ? readBudget(c) : null;
    if ( !b ) return false;
    if ( (spellRule.used || spellRule.low) && (b.action >= 1) ) return false;
    if ( (b.attacks?.used ?? 0) > 0 ) return b.attacks.used + spellAttacks <= b.attacks.granted;
    return (b.action >= 1) && (attacksPerAction(activity.actor) >= spellAttacks); })();
  const replaces = replacesAttack(item, activity) || inAttack;
  return {
    cost: costOverride ?? costFor(activity),
    ...(inAttack ? { attackCost: spellAttacks, spellInAttack: spellRule.feature, ...(spellRule.low ? { spellInAttackLevel: true } : {}) } : {}),
    weaponAttack: ((activity.type === "attack") && ["weapon", "unarmed"].includes(activity.attack?.type?.classification)) || replaces
      || isUnarmedOption(activity),
    usesSpellSlot: spellSlot,
    // §503 (B23) : le sort utilisé (niveau), pour « plus de sort ce tour, sauf un sort mineur ».
    spell: (item?.type === "spell") ? { level: Number(item.system.level) || 0 } : null,
    weapon: weapon ? (item.id ?? null) : null,
    lightWeapon: weapon && (item.system.properties?.has("lgt") === true),
    // O5a (§339) : propriété Chargement, sauf si un don la lève (Expert des arbalètes).
    loading: weapon && (activity.type === "attack") && (item.system.properties?.has("lod") === true) && !rangedFeatsOf(activity.actor, activity, attackMode).loading,
    offhand,
    nick: offhand && !!item.system.masteryOptions?.some(m => m.value === "nick"),
    // M1 (§18.6) : les Attaques multiples d'un monstre, lues dans son texte anglais.
    multiattack: multiattackOf(activity.actor),
    keys: useKeysOf(activity),
    opensMultiattack: !!item && isMultiattackItem(item),
    basic: item ? (basicActionOf(item) ?? declaredBasicsOf(activity)) : null,   // §157 : l'action limitée de Hâte
    utilize: isUtilize(activity),
    fleetStep: fleetStepOf(activity)
  };
}

/** Les objets à part qui font une Lutte ou une Bousculade (« Bousculer » des exemples de Midi-QOL, gardé sur une fiche). */
const UNARMED_OPTION_ITEMS = new Set(["shove", "grapple"]);

/**
 * Lutte et Bousculade (PHB 2024, Frappe à mains nues) : l'activité de sauvegarde de la Frappe à mains nues remplace l'une des
 * attaques de l'action Attaquer — comptée comme une attaque, pas comme une action entière (retour de table du 2026-10-16 :
 * « plus d'action » après une première attaque avec Attaque supplémentaire). De même un objet à part de Lutte ou de
 * Bousculade, qui coûte une action (la fiche du rôdeur de ce retour portait le « Bousculer » de Midi-QOL).
 */
function isUnarmedOption(activity) {
  const item = activity?.item;
  if ( !item ) return false;
  const id = identifierOf(item).id;
  if ( UNARMED_OPTION_ITEMS.has(id) ) return activity.activation?.type === "action";
  return (activity.type === "save") && (item.type === "weapon") && (id === "unarmed-strike");
}

/** Les objets dont l'usage est l'action Utiliser (PHB 2024) : ni arme, ni sort, ni aptitude. */
const UTILIZE_TYPES = new Set(["consumable", "tool", "loot", "equipment", "container"]);

/**
 * B10 (§157) : cette activité est-elle l'action Utiliser — « utiliser un objet non magique » ? Un objet magique demande l'action
 * Magie, que l'action limitée de Hâte ne permet pas ; une attaque (fiole d'acide lancée) est une attaque, pas Utiliser.
 */
export function isUtilize(activity) {
  const item = activity?.item;
  if ( !item || !UTILIZE_TYPES.has(item.type) || (activity.type === "attack") ) return false;
  // Magique : la propriété, ou une rareté (« Activate Alchemy Jug » du DMG, rareté sans la propriété). Limite connue : « Activate
  // Folding Boat » n'a ni l'une ni l'autre et passe pour Utiliser.
  return (item.system.properties?.has("mgc") !== true) && !item.system.rarity;
}

/**
 * Nombre d'attaques qu'ouvre l'action Attaquer. Limite assumée : le système n'expose pas ce
 * nombre, on le déduit (Attaque supplémentaire, guerrier 11 et 20). Un PNJ à Attaques multiples
 * suit son plan (M1, core/monsters/multiattack.mjs) ; si son texte ne se lit pas, on ne le limite pas.
 */
export function attacksPerAction(actor) {
  // §267 : Lenteur — « elle ne peut faire qu'une attaque si elle prend l'action Attaquer ».
  if ( (actor?.effects ?? []).some(e => !e.disabled && !e.isSuppressed && (contentOf(borneItemOf(e))?.entry?.singleAttack === true)) ) return 1;
  // Par `identifierOf` : un item d'un module premium traduit, ou créé sans identifiant, porte un identifiant tiré de son nom
  // traduit (§19.9) — lu brut, « Attaque supplémentaire » n'était pas reconnue et l'action ne donnait qu'une attaque.
  const identifiers = new Set(actor.items.map(i => identifierOf(i).id));
  const has = identifier => identifiers.has(identifier);
  if ( actor.type === "npc" ) return (actor.items.some(isMultiattackItem) && !multiattackOf(actor)) ? 99 : 1;
  const fighter = actor.classes?.fighter?.system.levels ?? 0;
  if ( fighter >= 20 ) return 4;
  if ( fighter >= 11 ) return 3;
  // Lame assoiffée (occultiste 5, §16.25) : une Attaque supplémentaire, réservée à l'arme de pacte — l'arme n'est
  // pas jugée (le budget ne connaît pas l'arme de la seconde attaque).
  // Lame dévorante (occultiste 12, §29) : l'attaque de plus devient deux.
  if ( has("devouring-blade") ) return 3;
  // §298 : « valor-extra-attack » — l'Attaque supplémentaire du Collège de la vaillance, reconnue par sa source.
  // §652 (#346): « bladesinger-extra-attack », the Bladesinger's, recognised the same way.
  return (has("extra-attack") || has("valor-extra-attack") || has("bladesinger-extra-attack") || has("thirsting-blade")) ? 2 : 1;
}

/**
 * Portée d'une activité. Pour une attaque d'arme on lit l'item : la portée préparée de l'activité
 * écrase la portée normale d'une arme de lancer par sa portée longue (vu en jeu : Lance 6/18 m →
 * `activity.range.value = 18`), ce qui ferait perdre le désavantage à portée longue.
 *
 * Une arme de mêlée qui se lance (Dague 20/60) a deux portées selon le **mode d'attaque** choisi
 * dans le dialogue du jet (weapon.mjs:196-205) : son allonge en mêlée, sa portée de lancer en
 * mode « thrown ». Tant que le mode n'est pas connu (à l'utilisation de l'item), on prend la plus
 * généreuse des deux ; c'est au jet d'attaque que la portée est jugée pour de bon.
 * @param {Activity} activity
 * @param {string|null} [attackMode]  Mode d'attaque retenu, s'il est connu.
 */
export function rangeOf(activity, attackMode=null) {
  // §16.43 : la portée de la règle quand les données disent autre chose (Trait ensorcelé : « personnelle » → 18 m).
  const fixed = activity.item ? contentOf(activity.item).entry?.ranges?.[activity.id] : null;
  if ( fixed ) return fixedRange(activity, fixed);
  // Heroes of Faerun F6: the Help on an attack reaches as far as `helpReach` says (Harper Agent), instead of touch.
  const widened = helpRangeOf(activity);
  if ( widened ) return widened;
  const prepared = activity.range ?? {};
  const weapon = (activity.type === "attack") && (activity.item?.type === "weapon") ? activity.item.system.range : null;
  if ( !weapon ) {
    const range = { value: prepared.value ?? prepared.reach ?? null, long: prepared.long ?? null, units: prepared.units };
    // §32 : Sort ample, retenu pour ce sort.
    const distant = (activity.item?.type === "spell") && (range.units !== "self") && pendingMetamagic(activity.actor).includes("distant");
    return attunedReach(activity, cantripRange(activity, spellSniperRange(activity, distant ? distantRange(range) : range)));
  }
  const units = weapon.units ?? prepared.units;
  const reach = weapon.reach ?? prepared.reach ?? null;
  if ( activity.attack?.type?.value === "ranged" ) return { value: weapon.value ?? null, long: weapon.long ?? null, units };
  if ( !canBeThrown(activity) ) return attunedReach(activity, { value: reach, long: null, units });
  if ( attackMode?.startsWith("thrown") ) return { value: weapon.value ?? null, long: weapon.long ?? null, units };
  if ( attackMode ) return { value: reach, long: null, units };
  return { value: Math.max(reach ?? 0, weapon.value ?? 0) || null, long: weapon.long ?? null, units };
}

/**
 * §131 : Sniper de sorts — « quand vous lancez un sort d'une portée d'au moins 3 m qui demande un jet d'attaque, sa portée augmente de
 * 18 m ». La règle `rangedFeat.spellRange` d'un item du lanceur (lue ici : adapter/effects/conditions.mjs importe ce fichier).
 */
function spellSniperRange(activity, range) {
  if ( (activity.item?.type !== "spell") || !Number.isFinite(range.value) || !range.units ) return range;
  // §306 : `spellRange.school` — les sorts de cette école, avec ou sans jet d'attaque (Illusions améliorées : +18 m aux Illusions) ;
  // sans école, ceux qui demandent un jet d'attaque (Sniper de sorts).
  const school = activity.item.system?.school;
  const rule = Array.from(activity.actor?.items ?? []).map(i => contentOf(i).entry?.rangedFeat)
    .find(r => (r?.kind === "spell") && r.spellRange && (r.spellRange.school ? (r.spellRange.school === school) : (activity.type === "attack")));
  if ( !rule ) return range;
  const factors = readUnitFactors();
  let add, least;
  try {
    add = convertLength(rule.spellRange.value, rule.spellRange.units, range.units, factors);
    least = convertLength(10, "ft", range.units, factors);
  } catch { return range; }
  if ( range.value < least - 1e-6 ) return range;
  return { ...range, value: range.value + add, long: Number.isFinite(range.long) ? range.long + add : range.long };
}

/**
 * §236 : Fureur élémentaire améliorée, Incantation puissante — « quand vous lancez un sort mineur de Druide d'une portée d'au moins 3 m,
 * sa portée augmente de 90 m ». La règle `cantripRange` d'un item du lanceur, s'il a l'item d'option qu'elle demande (`requires`).
 * §431 : `requires` peut nommer plusieurs identifiants (celui du Manuel, celui du SRD de dnd5e 6.1) ; l'item doit être de la classe de
 * la règle (`potent-spellcasting` est aussi l'option du Clerc en 6.1).
 */
function cantripRange(activity, range) {
  const item = activity.item;
  const actor = activity.actor;
  if ( (item?.type !== "spell") || (Number(item.system?.level) !== 0) || !Number.isFinite(range.value) || !range.units || !actor ) return range;
  const rule = Array.from(actor.items).map(i => contentOf(i).entry?.cantripRange)
    .find(r => r && (!r.requires || hasClassFeature(actor, r.requires, r.class)));
  if ( !rule || ((spellClassOf(item) || (actor.classes?.[rule.class] ? rule.class : null)) !== rule.class) ) return range;
  const factors = readUnitFactors();
  let add, least;
  try {
    add = convertLength(rule.add.value, rule.add.units, range.units, factors);
    least = convertLength(10, "ft", range.units, factors);
  } catch { return range; }
  if ( range.value < least - 1e-6 ) return range;
  return { ...range, value: range.value + add, long: Number.isFinite(range.long) ? range.long + add : range.long };
}

/** Cette attaque est-elle celle d'une arme de mêlée qui peut aussi se lancer ? */
export function canBeThrown(activity) {
  return (activity.type === "attack") && (activity.item?.type === "weapon")
    && (activity.attack?.type?.value !== "ranged") && (activity.item.system.properties?.has("thr") === true);
}

/** Allonge de mêlée d'une attaque d'arme, avec son unité. */
export function reachOf(activity) {
  const weapon = activity.item?.system.range ?? {};
  return attunedReach(activity, { value: weapon.reach ?? activity.range?.reach ?? null, long: null, units: weapon.units ?? activity.range?.units });
}

/**
 * Position VALIDÉE d'un token : celle de ses données source, c'est-à-dire la destination de son
 * dernier déplacement. Piège de Foundry V14, vu en jeu le 2026-09-20 : `token.x` / `token.y` sont
 * la position VISUELLE, qui suit l'animation. Lue 200 ms après un `moveToken`, elle est encore
 * proche du point de départ : le moteur calculait tout avec un coup de retard (une aura retirée
 * quand on s'approche, remise quand on s'éloigne). Dans un onglet masqué l'animation ne tourne
 * pas et l'écart ne se résorbe jamais. Toute mesure du moteur part donc de `_source`.
 */
export function committedPosition(token) {
  return positionOf(token._source);
}

/**
 * Le centre d'un token en pixels, à hauteur de ses pieds : à sa position validée, ou à `pos` (point de passage, position d'arrivée) ;
 * une taille ou une élévation absente de `pos` est celle du token.
 */
export function tokenCenter(token, pos=committedPosition(token)) {
  const grid = token.parent.grid;
  const width = pos.width ?? token._source?.width ?? 1;
  const height = pos.height ?? token._source?.height ?? 1;
  return { x: pos.x + ((width * grid.sizeX) / 2), y: pos.y + ((height * grid.sizeY) / 2),
    elevation: pos.elevation ?? token._source?.elevation ?? 0 };
}

/**
 * Ce qui fait une position de token, extrait de n'importe quel objet qui la porte (source, point de
 * passage). `depth` (hauteur en cases, champ du cœur V14) passe par la règle du moteur : dnd5e ne le
 * renseigne pas, une créature est tenue pour aussi haute que large (core/movement/space.mjs, P2).
 */
export function positionOf({ x, y, elevation, width, height, depth, shape, level }) {
  return { x, y, elevation, width, height, depth: depthOf({ width, height, depth }), shape, level };
}

/** Le token qui parle dans un message (`speaker.scene` / `speaker.token`), ou null. */
export function speakerTokenOf(message) {
  const { scene, token } = message?.speaker ?? {};
  return (scene && token) ? (game.scenes.get(scene)?.tokens.get(token) ?? null) : null;
}

/** Le token qui utilise une activité. `getUsageToken()` rend déjà un TokenDocument (activity/mixin.mjs:1252). */
export function usageTokenOf(activity) {
  return activity.getUsageToken?.() ?? activity.actor?.token ?? activity.actor?.getActiveTokens()[0]?.document ?? null;
}

/** Centres des cases qu'un token occupe à une position donnée. Géométrie pure : ni murs, ni niveaux. */
function occupiedCenters(token, pos) {
  const grid = token.parent.grid;
  const width = Math.max(pos.width ?? token._source.width ?? 1, 0.5);
  const height = Math.max(pos.height ?? token._source.height ?? 1, 0.5);
  if ( grid.isGridless || !grid.isSquare ) {
    return [{ x: pos.x + ((width * grid.sizeX) / 2), y: pos.y + ((height * grid.sizeY) / 2) }];
  }
  const centers = [];
  // A token smaller than a square (a Tiny one snaps to quarters of a square) stands in the square that holds its own centre.
  const [inX, inY] = [Math.min(width, 1) / 2, Math.min(height, 1) / 2];
  for ( let i = 0; i < Math.ceil(height); i++ ) for ( let j = 0; j < Math.ceil(width); j++ ) {
    centers.push(grid.getCenterPoint({ x: pos.x + ((j + inX) * grid.sizeX), y: pos.y + ((i + inY) * grid.sizeY) }));
  }
  return centers;
}

/**
 * Distance entre deux tokens, unité de la grille, **en trois dimensions** (P2, §14.2) : la plus courte
 * entre deux cases qu'ils occupent, à leur position validée, plus l'écart vertical entre les tranches
 * qu'ils occupent (des pieds à la tête, `depth`) — nul quand elles se chevauchent. La règle de la
 * diagonale est celle de la grille : `measurePath` du cœur la joue en 3D dès que les points portent
 * une élévation (common/grid/square.mjs:542-545, gridless.mjs:167). Un vol à 60 ft au-dessus d'un
 * ennemi n'est plus « adjacent ».
 *
 * `posA` / `posB` : position hypothétique (départ ou arrivée d'un déplacement) à la place. On
 * n'utilise pas `getOccupiedGridSpaceOffsets` du cœur : il part de la position visuelle et écarte
 * les cases masquées par un mur, ce qui n'a rien à faire ici.
 */
export function distanceBetween(a, b, { posA, posB }={}) {
  const grid = a.parent.grid;
  const pa = posA ? { ...committedPosition(a), ...posA } : committedPosition(a);
  const pb = posB ? { ...committedPosition(b), ...posB } : committedPosition(b);
  const gap = verticalGap(verticalExtent(pa, grid.distance), verticalExtent(pb, grid.distance));
  let best = Infinity;
  for ( const p of occupiedCenters(a, pa) ) {
    for ( const q of occupiedCenters(b, pb) ) {
      best = Math.min(best, grid.measurePath([{ x: p.x, y: p.y, elevation: 0 }, { x: q.x, y: q.y, elevation: gap }]).distance);
    }
  }
  return { value: best, units: grid.units };
}

/**
 * L'historique de déplacement du tour d'un token, séparé en dépensé et en téléporté (`blink`, `displace` : actions
 * que le cœur marque `teleport`, CONFIG.Token.movement.actions ; le cœur mesure pourtant un `blink` comme un pas).
 * @returns {{spent: number, excluded: number}}
 */
export function historyCosts(token) {
  return spentMovement((token?.movementHistory ?? []).map(w => ({ cost: w.cost, teleport: CONFIG.Token.movement.actions[w.action]?.teleport === true })));
}

/**
 * Déplacement dépensé ce tour et vitesse de marche, dans l'unité de la grille.
 * @returns {{spent: number, speed: number, units: string}|null}
 */
export function movementOf(combatant, factors) {
  const token = combatant.token;
  const movement = combatant.actor?.system.attributes?.movement;
  if ( !token || !movement ) return null;
  // P2 : plus la hauteur franchie par les escaliers de ce tour, que le cœur ne retient pas (voir walk, adapter/movement/movement.mjs).
  // §16.10 : une téléportation ou un déplacement forcé ne consomme pas de déplacement.
  // §17.2 : plus le déplacement dépensé pour se relever.
  const budget = readBudget(combatant);
  const spent = historyCosts(token).spent + (Number(budget.climbed) || 0) + (Number(budget.stood) || 0) - (Number(budget.jumped) || 0);
  const speed = speedOf(combatant.actor, factors, token._source?.movementAction ?? null, token.parent);
  // Hébétement : une action ou une action Bonus prise, plus de déplacement à ce tour.
  const stored = combatant.getFlag(MODULE_ID, "turn");
  if ( speed && stored && carriesRuleEffect(combatant.actor, "oneThingPerTurn")
    && oneThingStopsMove(stored, freshBudgetFor(combatant)) ) {
    return { spent, ...speed, speed: Math.min(speed.speed, spent) };
  }
  return { spent, ...speed };
}

/**
 * Vitesse d'un acteur, dans l'unité de la grille (hors combat aussi : §67, la réaction qui rejoint l'attaquant) : la marche, ou celle
 * de l'action de déplacement `mode` (§229 : vol, nage, fouissement — `actionSpeed`, core/movement/movement.mjs).
 * §192 : en escalade (`mode` = `climb`), la vitesse d'escalade si la fiche en a une, sinon la marche (le ×2 est dans le coût de dnd5e).
 * `scene` : la scène du token — le déplacement dépensé se compte dans son unité, pas dans celle de la scène que ce client regarde
 * (un MJ sur une autre scène, en mètres, comparait 9 de vitesse à des pieds dépensés). Sans token, la scène affichée.
 * @returns {{speed: number, units: string}|null}
 */
export function speedOf(actor, factors, mode=null, scene=canvas.scene) {
  const movement = actor?.system.attributes?.movement;
  if ( !movement ) return null;
  const gridUnits = scene?.grid.units ?? movement.units;
  const speeds = movement.speeds ?? movement;
  const value = (mode === "climb") ? climbSpeed(speeds).speed : actionSpeed(speeds, mode, CONFIG.DND5E?.movementTypes ?? {});
  let speed = lengthIn(value, movement.units, gridUnits, factors);
  return { speed, units: gridUnits };
}
