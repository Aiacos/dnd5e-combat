/**
 * Ce qu'un message d'utilisation de dnd5e 6.0 demande au moteur : le PLAN de la machine d'action
 * (core/engine/action.mjs) et ses cibles. Une activité sans plan garde son comportement natif.
 *
 * Vérifié dans dnd5e 6.0.3 :
 *  - le message d'utilisation (`type: "usage"`) porte `system.targets` et retrouve son activité par
 *    `getAssociatedActivity()` (documents/chat-message.mjs:690)
 *  - utiliser une activité d'attaque enchaîne son jet d'attaque (activity/attack.mjs:68-70) ; les
 *    activités `damage` et `heal` lancent ELLES-MÊMES leur jet à l'utilisation
 *    (damage.mjs:51, heal.mjs:60) — l'auteur n'a pas à le relancer ; une activité `save` ne lance rien
 *  - un soin crée un message `type: "healing"` (heal.mjs:69-73), de même forme qu'un message de dégâts
 *  - pour un sort à gabarit, le message est créé AVANT la pose de la zone
 *    (activity/mixin.mjs:293-296) : ses cibles ne valent rien, on attend la région
 *
 * Inventaire des packs 2024 du système (2026-09-21), ce qui a décidé des formes couvertes :
 * attaque avec effet au toucher 44 · activités `damage` 45 · `heal` 49 · utilitaire à effet 118 ·
 * sauvegarde 380 · attaque + sauvegarde sur le même item : 2 seulement — le chaînage s'y DÉCLARE
 * (`onHit.save` = id de l'activité de sauvegarde, dans le contenu ou `flags["dnd5e-combat"].onHit`
 * de l'item). Les attaques du Monster Manual, elles, se reconnaissent à leur forme et à leur amorce
 * (SPEC §18.4, M2, `core/monsters/riders.mjs`) ; leur porte de taille aussi (M3).
 */

import { MODULE_ID } from "../../constants.mjs";
import { usageMetamagic } from "../characters/metamagic.mjs";
import { OUTCOME_STEPS } from "../../core/content/content.mjs";
import { OUTCOME_DAMAGE, OUTCOME_GRAPPLE } from "../../core/engine/action.mjs";
import { placesOwnResistance } from "../../core/damage/turn-resistance.mjs";
import { typedResistEffects } from "../../core/damage/typed-resistance.mjs";
import { hitInsteadChoice } from "../../core/attack/hit-instead.mjs";
import { siblingSaveOf, soleSaveOf, sizeGateOf } from "../../core/monsters/riders.mjs";
import { chargeOnlyEffects } from "../../core/monsters/variants.mjs";
import { variantPlanOf, useTimeVariant, advantageVariantOf } from "../monsters/variants.mjs";
import { contentOf, castItemOf, entryOfIdentifier, identifierOf, rangeUnitsOf } from "../content/content.mjs";
import { sculptFor } from "../../core/characters/sculpt.mjs";
import { declaredBasicsOf } from "../turn/basics.mjs";
import { projectilesOf } from "../spells/projectiles.mjs";
import { declarationsOfItem } from "./triggers.mjs";
import { originItemOf } from "./facts.mjs";
import { isSpellCast, spellLevelOf, spellSchoolOf } from "../items/scrolls.mjs";
import { templateOf } from "../areas/template.mjs";
import { isPotion, potionOfCast } from "../items/potions.mjs";
import { speakerTokenOf } from "../turn/turn.mjs";
import { unplacedLightsOf } from "../vision/carried-lights.mjs";

/** Clé stable d'un effet de l'activité (`_id` pour un effet de l'item, `uuid` pour un effet de référence). */
export const effectKey = e => e._id ?? e.uuid;

/**
 * L'effet d'un profil d'activité (`activity.effects[i]`), lu sans attendre : sur l'item, ou par `fromUuidSync` pour une
 * référence par UUID (null si elle n'est pas en mémoire, un index de compendium si elle n'y est qu'indexée). Remplace le
 * getter `profile.effect`, que dnd5e 6.0 déprécie (retiré en 6.2, `applied-effect-field.mjs:36`) au profit de `getEffect()`,
 * asynchrone quand le profil porte un `uuid` (§126). Là où l'on peut attendre, `await profile.getEffect()`.
 */
export const effectOfProfile = (profile, item) => (profile?._id ? item?.effects?.get?.(profile._id) : null)
  ?? (profile?.uuid ? fromUuidSync(profile.uuid, { strict: false }) : null) ?? null;

/**
 * Les effets que l'activité applique au niveau où elle est lancée : `applicableEffects` de dnd5e, qui filtre les profils
 * par `level.min`/`level.max` d'après `relevantLevel` (le niveau du sort de la copie mise à l'échelle,
 * `getAssociatedActivity({ scaled: true })`) — dnd5e 6.0.3, dnd5e.mjs:20091-20096 et :20165-20169. Sans ce filtre, Aide
 * posait ses huit effets « Niveau N : +X PV max » à la fois.
 */
export const applicableEffectsOf = activity => [...(activity?.applicableEffects ?? activity?.effects ?? []), ...poolEffectsOf(activity)];

/**
 * §37 : les effets de l'item que le contenu fait proposer par cette activité sans qu'elle les relie (`choice.pool`) — « Curse
 * Ability » de la Malédiction ne relie aucune de ses six malédictions de caractéristique. Même forme qu'un profil d'effet de
 * l'activité (`_id`, `effect`, `getEffect`), pour le plan, la question et l'application.
 */
export function poolEffectsOf(activity) {
  const item = activity?.item;
  const ids = item ? (contentOf(item).entry?.choice?.pool?.[activity.id] ?? []) : [];
  return ids.map(id => item.effects?.get(id)).filter(Boolean).map(effect => ({ _id: effect.id, effect, getEffect: async () => effect }));
}

/**
 * Les effets de l'activité, avec leur moment. `condition` (facultative) : ce que la cible doit remplir pour les recevoir,
 * en JSON comme la condition d'une étape (M3 : porte de taille).
 * §158, §226 : aucun pour un item `zoneEffects`, quel que soit le type de l'activité — ses effets sont portés par la zone (le
 * comportement `applyActiveEffect` du cœur, adapter/areas/zone-effects.mjs) ; posés en plus sur les cibles, ils ne partaient jamais.
 */
const effectsOf = (activity, when, condition=null) => (contentOf(activity.item).entry?.zoneEffects === true) ? []
  : applicableEffectsOf(activity).filter(e => !(contentOf(activity.item).entry?.dropsEffects ?? []).includes(effectKey(e))).map(e => ({
    id: effectKey(e), activity: activity.uuid, when: when(e), ...(condition ? { if: JSON.stringify(condition) } : {})
  }));

/** M5 (§18.8) : la variante d'attaque que la situation désigne, pour la première cible du message. */
function attackVariant(message, activity, targets) {
  const attacker = speakerTokenOf(message);
  const target = targets[0]?.token ? fromUuidSync(targets[0].token) : null;
  return attacker ? useTimeVariant(activity, attacker, target) : null;
}

/**
 * M5 (§18.8) : effets de l'attaque de BASE que sa variante de charge porte aussi — ils ne valent qu'après une charge
 * (Défense du Sanglier : « … moved 20+ feet straight toward it …, the target … has the Prone condition »).
 */
function chargeOnly(activity) {
  const plan = variantPlanOf(activity.item);
  return (plan && (plan.base === activity.id)) ? chargeOnlyEffects(plan) : [];
}

/** Les activités de l'item, en liste (`system.activities` est une collection). */
const activitiesOf = item => Array.from(item?.system?.activities?.values?.() ?? []);

/**
 * M3 (§18.4) : « If the target is a Large or smaller creature, it has the Prone condition ». La taille se lit dans
 * `target.affects.special` de l'activité ou dans la phrase « If the target is… » de la description.
 * @returns {object|null}  condition `{ "target.sizeAtMost": "lg" }`
 */
function sizeGate(activity) {
  const item = activity.item;
  const size = sizeGateOf({
    special: activity.target?.affects?.special ?? "",
    description: item?.system?.description?.value ?? "",
    specialOf: id => item?.system?.activities?.get?.(id)?.target?.affects?.special ?? ""
  });
  return size ? { "target.sizeAtMost": size } : null;
}

/**
 * La condition que la cible doit remplir pour recevoir les effets de l'attaque : la porte de taille (M3), et celle que le contenu
 * déclare (§71, `effectsIf` : « si la cible tombe à 0 PV en raison de cette attaque » → `{ "target.atZero": true }`, jugée après
 * les dégâts). Les deux : toutes deux.
 */
function effectGate(activity) {
  const conditions = [sizeGate(activity), contentOf(activity.item).entry?.effectsIf ?? null].filter(Boolean);
  return (conditions.length > 1) ? { all: conditions } : (conditions[0] ?? null);
}

/**
 * L'activité lance-t-elle des dégâts ? On lit la configuration du jet que dnd5e préparerait (`getDamageConfig`), pas
 * la seule liste des parties : une partie peut être vide (« Grapple » de la Main de Bigby : ni dés ni formule), et des
 * dégâts peuvent venir d'ailleurs (les flammes de la Sphère de feu : partie vide, `(niveau)d6` ajouté par l'invocation,
 * §16.15). Sans cette méthode, la liste des parties.
 */
function hasDamageParts(activity) {
  // §81 : des dégâts que la donnée met là où la règle n'en donne pas (Frappe piégeuse : sur la sauvegarde du lancement).
  if ( contentOf(activity.item).entry?.noDamage?.includes(activity.id) ) return false;
  if ( typeof activity.getDamageConfig !== "function" ) return (activity.damage?.parts?.length ?? 0) > 0;
  try { return (activity.getDamageConfig({})?.rolls ?? []).some(r => (r.parts ?? []).some(part => String(part ?? "").trim())); }
  catch { return (activity.damage?.parts?.length ?? 0) > 0; }
}

/**
 * `abilities` : toutes les caractéristiques permises (Lutte / Bousculade : Force OU Dextérité, au choix de
 * la cible) ; chaque cible jette la meilleure pour elle (adapter/rolls/saves.mjs). `ability` : la première,
 * pour ce qui ne dépend que d'une (échec d'office, journal).
 * @returns {{ability: string, abilities: string[], dc: number, onSave: string, activity: string}|null}
 */
function saveOf(activity) {
  const dc = activity.save?.dc?.value;
  const abilities = Array.from(activity.save?.ability ?? []).filter(Boolean);
  if ( !Number.isFinite(dc) || !abilities.length ) return null;
  // §92 : la règle prime sur la donnée (`saveDamage` : Foulée effroyable, rien sur une réussite).
  const onSave = contentOf(activity.item).entry?.saveDamage?.[activity.id] ?? activity.damage?.onSave ?? "half";
  return { ability: abilities[0], abilities, dc, onSave, activity: activity.uuid };
}

/** Descripteurs de cible du message, réduits à ce que le cœur attend. */
const messageTargets = message => (message.system.targets ?? []).map(t => ({
  token: t.token, actor: t.actor, name: t.name, ac: t.ac ?? null
}));

/** Celui qui parle dans le message, comme cible (activité qui ne vise que soi). */
function selfTarget(message) {
  const actorId = message.speaker?.actor;
  // §133 : une réaction utilisée sur le client d'un joueur qui n'a pas son token sélectionné (Parade du Duelliste défensif) parle sans
  // token (`speaker.token` null) : le token actif de l'acteur.
  const token = speakerTokenOf(message)
    ?? (actorId ? (game.actors.get(actorId)?.getActiveTokens?.(false, true)?.[0] ?? null) : null);
  return token?.actor ? [{ token: token.uuid, actor: token.actor.uuid, name: token.name, ac: null }] : [];
}

/** §345 : les enchantements appliqués à l'item depuis ce profil (`flags.dnd5e.enchantmentProfile`, dnd5e activity/enchant.mjs:165). */
export function enchantedBy(item, profile) {
  return Array.from(item?.effects?.values?.() ?? []).filter(e => !e.disabled && (e.getFlag?.("dnd5e", "enchantmentProfile") === profile));
}

/**
 * La sauvegarde qu'une attaque qui touche impose : celle que l'item déclare, sinon la sauvegarde sœur que la forme
 * de l'item annonce (M2, Griffe de la Goule).
 */
function chainedSave(activity) {
  const item = activity.item;
  const onHit = item ? contentOf(item).entry?.onHit : null;
  // §345 : une sauvegarde qui ne vaut que sous un enchantement de l'item (la lame enduite de la Dague venimeuse).
  if ( onHit?.whileEnchanted && !enchantedBy(item, onHit.whileEnchanted).length ) return null;
  // `"sole"` : la seule sauvegarde de l'item — celle qu'un enchantement lui a ajoutée (Épée de blessure), d'id imprévisible.
  const declared = (onHit?.save === "sole") ? soleSaveOf(activitiesOf(item)) : onHit?.save;
  const id = item ? (declared ?? ((onHit?.save === "sole") ? null
    : siblingSaveOf(activitiesOf(item), item.system?.description?.value ?? ""))) : null;
  const sibling = id ? activity.item.system.activities?.get(id) : null;
  if ( sibling?.type !== "save" ) return null;
  const save = saveOf(sibling);
  return save ? { save: { ...save, chained: true }, effects: saveEffectsOf(sibling) } : null;
}

/**
 * `hitInstead` (Energy Bow, Arrow of Restraint): the sibling save an attack of this item may play instead of its damage, or null —
 * the declared activity, or with `"sole"` the item's only save (an activity added by an enchantment changes id each time).
 * @param {Activity} activity
 * @returns {Activity|null}
 */
export function hitInsteadSiblingOf(activity) {
  const item = activity?.item;
  const rule = ((activity?.type === "attack") && item) ? contentOf(item).entry?.hitInstead : null;
  if ( !rule ) return null;
  const id = (rule.activity === "sole") ? soleSaveOf(activitiesOf(item)) : rule.activity;
  const sibling = id ? item.system.activities?.get(id) : null;
  return (sibling?.type === "save") ? sibling : null;
}

/**
 * `hitInstead` chosen on the usage card (`flags["dnd5e-combat"].hitInstead: "instead"`): the sibling's save, chained to the hit,
 * and its effects — the attack then deals no damage. null: the attack as it is.
 */
function hitInsteadPlan(message, activity) {
  if ( hitInsteadChoice(message?.getFlag?.(MODULE_ID, "hitInstead")) !== "instead" ) return null;
  const sibling = hitInsteadSiblingOf(activity);
  const save = sibling ? saveOf(sibling) : null;
  return save ? { save: { ...save, chained: true }, effects: saveEffectsOf(sibling) } : null;
}

/**
 * Les étapes d'issue que le contenu déclare pour cet item (SPEC §16 : `move`, `status` sur `hit` ou
 * `failedSave`), portées par le plan avec leur condition ; le cœur les filtre par cible comme les effets,
 * l'adaptateur juge `if` au moment d'appliquer.
 * @param {Item5e} item
 * @param {string} moment   "hit" | "failedSave"
 * @param {string} when     "always" | "failedSave"
 */
/**
 * Les items dont les déclarations valent pour une utilisation de cet item, chacun une seule fois (§445) : l'item ; l'item qui a lancé
 * cette copie de sort (`castItemOf`) — les dégâts « en plus » d'une créature qui lance un sort valent pour sa copie, pas pour le sort de
 * tout le monde ; C12-h, les items qui l'enchantent (Décharge répulsive posée sur n'importe quel tour de magie de l'occultiste).
 * dnd5e pose sur la copie d'un sort lancé par une activité « cast » un enchantement (« Spell Changes », activity/cast.mjs) dont l'origine
 * est cette activité (`system.origin.activity`) : sans la règle « une fois », la capacité qui lance le sort comptait deux fois — lanceur
 * et enchanteur — et ses dégâts en plus tombaient deux fois. Deux enchantements d'un même item ne le comptent pas deux fois non plus.
 * @param {Item5e} item
 * @returns {Item5e[]}
 */
export function outcomeSourcesOf(item) {
  if ( !item ) return [];
  const enchanters = Array.from(item.effects?.values?.() ?? []).filter(e => !e.disabled && (e.isAppliedEnchantment ?? (e.type === "enchantment")))
    .map(e => originItemOf(e)).filter(i => i?.documentName === "Item");   // l'origine d'un enchantement est l'activité
  const out = [];
  for ( const source of [item, castItemOf(item), ...enchanters] ) if ( source && !out.includes(source) ) out.push(source);
  return out;
}

function outcomeStepsOf(item, moment, when) {
  if ( !item ) return [];
  const out = [];
  for ( const d of outcomeSourcesOf(item).flatMap(i => declarationsOfItem(i)) ) {
    if ( !d.on.includes(moment) ) continue;
    // La condition voyage en JSON : écrite telle quelle dans un flag, Foundry éclaterait ses clés à points
    // (`"target.sizeAtMost"` → `{ target: { sizeAtMost } }`), vu en jeu le 2026-09-24 (scénario `traction`).
    for ( const step of d.do ) {
      // Dégâts d'issue (sans destinataire : la cible atteinte) ; `onSave: "half"` : aussi sur une réussite, à moitié.
      const outcomeDamage = (step.type === "damage") && !("to" in step);
      if ( !OUTCOME_STEPS.includes(step.type) && !outcomeDamage ) continue;
      const stepWhen = (outcomeDamage && (step.onSave === "half")) ? "always" : when;
      // §594: `from` — the item that declares the step (a spell that enchanted the weapon), for a mark that must point at it.
      out.push({ when: stepWhen, if: d.if ? JSON.stringify(d.if) : null, name: d.name, from: d.item ?? null, ...step });
    }
  }
  return out;
}

/**
 * Les effets de l'activité de sauvegarde, avec leur moment : `savedEffects` du contenu (réussite seulement), `onSave` ;
 * `failMargins` (§19.6) : un écart de sauvegarde exigé (« si elle rate le jet de 5 ou plus »).
 */
function saveEffectsOf(activity) {
  const entry = activity.item ? contentOf(activity.item).entry : null;
  // §158 : rien pour une zone `zoneEffects` (`effectsOf`) — Tempête radieuse de Jallarzi : Aveuglé, Assourdi « tant qu'elle est dans
  // le Cylindre ».
  const saved = new Set(entry?.savedEffects ?? []);
  const margins = entry?.failMargins ?? {};
  // K9 (§330) : la porte de taille (M3) vaut aussi pour les effets d'une sauvegarde (Coup de bouclier, Constriction : « si la cible est
  // de taille G ou inférieure ») — elle ne valait que pour ceux d'une attaque. K12 (§333) : `effectsIf` aussi (Protection ésotérique :
  // « si la cible est un Mort-vivant »).
  return effectsOf(activity, e => saved.has(effectKey(e)) ? "saved" : (e.onSave === true ? "always" : "failedSave"), effectGate(activity))
    .map(e => (margins[e.id] ? { ...e, margin: margins[e.id] } : e));
}

/** Sauvegarde répétée (brique « resave ») : le message ne demande que la sauvegarde, rien n'est appliqué. */
function resavePlan(message, activity, common, targets) {
  // C12-e : la sauvegarde déclarée par le contenu (`resave.ability`), quand l'activité n'en a pas.
  const declared = message.getFlag(MODULE_ID, "resave")?.save;
  const save = declared ? { ability: declared.ability, abilities: [declared.ability], dc: declared.dc, onSave: "none", activity: activity.uuid } : saveOf(activity);
  if ( !save ) return null;
  return { ...common, targets, plan: { save: { ...save, chained: false }, damage: null, effects: [], steps: [] } };
}

/**
 * Le nom d'un effet de l'activité, pour la question posée à l'auteur. Lu sur l'item (ou la référence de compendium déjà en
 * cache), pas par `profile.effect` : dnd5e 6.0 le déprécie au profit de `getEffect()`, asynchrone (un avertissement par effet,
 * dix-huit pour Assistance).
 */
const effectLabel = (e, item) => effectOfProfile(e, item)?.name ?? e.uuid ?? e._id;

/**
 * Effets EXCLUSIFS (contenu `choice: { effects: "one" }`, Maléfice) : le plan porte la question,
 * une option par effet propre à l'activité ; le cœur retient l'application jusqu'à la réponse.
 * Rien à choisir avec un seul effet.
 */
function withChoice(activity, plan) {
  // §53 : la potion qui a fait lancer ce sort en impose un effet (`potionEffect` : Croissance → agrandir) — pas de question.
  const potion = potionOfCast(activity?.item);
  const imposed = potion?.identifier ? entryOfIdentifier(potion.identifier)?.potionEffect : null;
  // L'effet est donné, pas subi : pas de sauvegarde (celle d'Agrandissement/rapetissement vaut pour une cible non consentante).
  if ( imposed ) return { ...plan, save: null, effects: (plan.effects ?? []).filter(e => e.id === imposed).map(e => ({ ...e, when: "always" })) };
  const choice = activity.item ? contentOf(activity.item).entry?.choice : null;
  // §504 (B24) : « au lieu d'infliger des dégâts, la créature peut agripper la cible » — sur une attaque qui fait des dégâts.
  if ( choice?.outcome && plan.attack && plan.damage ) {
    const escapeDc = choice.grapple?.escapeDc ?? null;
    return { ...plan, choice: { prompt: choice.prompt ?? game.i18n.localize("DND5ECOMBAT.ChoixIssue.Question"), outcome: { escapeDc },
      options: [{ id: OUTCOME_DAMAGE, label: game.i18n.localize("DND5ECOMBAT.ChoixIssue.Degats") },
        { id: OUTCOME_GRAPPLE, label: escapeDc ? game.i18n.format("DND5ECOMBAT.ChoixIssue.AgripperDD", { dc: escapeDc }) : game.i18n.localize("DND5ECOMBAT.ChoixIssue.Agripper") }] } };
  }
  if ( choice?.effects !== "one" ) return plan;   // `pool` seul : effets reliés, rien à choisir (§53)
  // Une attaque qui enchaîne sa sauvegarde sœur (§19.8 : poussée ou Agrippée) : les effets de la sœur.
  const chained = plan.save?.chained ? activity.item.system.activities?.get(plan.save.activity?.split(".").pop()) : null;
  const own = applicableEffectsOf(chained ?? activity).map(e => ({ id: effectKey(e), label: effectLabel(e, (chained ?? activity).item) }));
  if ( own.length < 2 ) return plan;
  // K3 (§324) : tiré au dé — les options dans l'ordre du texte (`order`), celles qu'il ne nomme pas à la suite.
  const order = choice.order ?? [];
  const rank = o => { const i = order.indexOf(o.id.split(".").pop()); return (i < 0) ? order.length : i; };
  const options = choice.roll ? [...own].sort((a, b) => rank(a) - rank(b)) : own;
  return { ...plan, choice: { prompt: choice.prompt ?? null, options, ...(choice.roll ? { roll: true } : {}), ...(choice.perTarget ? { perTarget: true } : {}) } };
}

/**
 * §53 : le sort qu'une potion fait lancer est-il pour le buveur ? Oui (« vous gagnez l'effet du sort »), sauf la potion qui « permet
 * de lancer » le sort sur une autre créature (`castTargets` : Amitié avec les animaux).
 */
export function potionCastsOnDrinker(item) {
  const potion = potionOfCast(item);
  return !!potion && !entryOfIdentifier(potion.identifier)?.castTargets;
}

/**
 * @param {ChatMessage} message  Message de type "usage".
 * @returns {{activity: string, source: string|null, origin: string, plan: object, targets: object[],
 *   area: boolean}|null}  null : rien à résoudre, le comportement natif reste.
 */
export function readUsage(message) {
  const usage = readPlan(message);
  if ( !usage ) return null;
  const activity = message.getAssociatedActivity?.({ scaled: true });
  // Une sauvegarde répétée n'applique rien (`resavePlan`) : pas de question d'effet exclusif — l'effet choisi au lancer est déjà posé
  // (vu le 2026-10-26 : Cécité/Surdité reposait « choisir un effet » à chaque fin de tour, et la sauvegarde restait en attente).
  const plan = message.getFlag?.(MODULE_ID, "resave") ? usage.plan : withChoice(activity, usage.plan);
  return { ...usage, plan: casterRules(activity, plan, message) };
}

/**
 * §28 : ce que les aptitudes du lanceur changent au plan d'un sort — Sort mineur appuyé (`potent` : un tour de magie à dégâts,
 * raté ou sauvegardé, fait la moitié des dégâts) ; Façonneur de sorts (`sculpt` : dans un sort d'Évocation à sauvegarde,
 * jusqu'à 1 + son niveau alliés réussissent d'office et ne subissent rien).
 */
function casterRules(activity, plan, message=null) {
  const item = activity?.item;
  const actor = activity?.actor;
  if ( !actor ) return plan;
  const spell = isSpellCast(item);
  const sculpt = plan.save ? sculptOf(activity, spell, message) : null;
  if ( !spell ) return sculpt ? { ...plan, ...sculpt } : plan;   // §48 : un parchemin aussi
  const has = key => actor.items.some(i => contentOf(i).entry?.[key] === true);
  const level = spellLevelOf(item);
  const out = { ...plan };
  if ( plan.damage && (level === 0) && has("potentCantrip") ) out.potent = true;
  // §157 : l'item lui-même fait la moitié des dégâts sur un raté (Flèche acide de Melf) — même règle, pour lui seul.
  if ( plan.damage && plan.attack && (contentOf(item).entry?.halfOnMiss === true) ) out.potent = true;
  // §296 : « 1 + le niveau du sort » — le niveau auquel il est lancé (dnd5e note la montée sur le message : `system.scaling` ; §406 : pas
  // dans ses flags, que dnd5e 6 n'écrit plus).
  // Arcana lot 9 (F14): the rule may be set (core/characters/sculpt.mjs) — any school, a fixed count, the caster too, a bonded creature.
  if ( sculpt ) Object.assign(out, sculpt);
  // §32 : Métamagie portée par la carte — Sort prévenant : autant d'alliés que le modificateur de Charisme (au moins un) réussissent
  // d'office, comme le Façonneur de sorts ; Sort intensifié : la première cible hostile a le Désavantage (adapter/rolls/saves.mjs).
  const meta = usageMetamagic(message);
  if ( plan.save && meta.includes("careful") ) out.sculpt = Math.max(out.sculpt ?? 0, Math.max(1, Number(actor.system.abilities?.cha?.mod) || 0));
  if ( plan.save && meta.includes("heightened") ) out.heightened = true;
  return out;
}

/**
 * Arcana lot 9 (F14): what the caster's `sculptSpells` rules spare in this use, as plan fields — `sculpt` (allies), `sculptSelf`,
 * `sculptBonds` (identifiers of the bonded items whose other wearer is spared); null when nothing.
 */
function sculptOf(activity, spell, message) {
  const rules = activity.actor.items.filter(i => contentOf(i).entry?.sculptSpells)
    .map(i => ({ rule: contentOf(i).entry.sculptSpells, identifier: identifierOf(i).id, usesLeft: Number(i.system?.uses?.value) || 0 }));
  if ( !rules.length ) return null;
  const level = spell ? spellLevelOf(activity.item) + (Number(message?.system?.scaling) || 0) : 0;
  const found = sculptFor(rules, { spell, school: spell ? spellSchoolOf(activity.item) : null, level, area: !!templateOf(activity)?.type });
  if ( !found ) return null;
  return { ...(found.count ? { sculpt: found.count } : {}), ...(found.self ? { sculptSelf: true } : {}),
    ...(found.bonds.length ? { sculptBonds: found.bonds } : {}) };
}

/**
 * L'activité attend-elle la pose de son gabarit ? Pas une ruée en ligne droite (§57, Frappe du vent) : son gabarit de ligne
 * n'est pas posé, les créatures près du trajet sont les cibles du message (`flags.dnd5e-combat.dash`).
 */
// §86 : le gabarit de la donnée, ou celui que le contenu fournit (adapter/areas/template.mjs).
const templated = (activity, message) => !!templateOf(activity)?.type && !message.getFlag?.(MODULE_ID, "dash");

function readPlan(message) {
  const activity = message.getAssociatedActivity?.({ scaled: true });
  if ( !activity ) return null;
  const common = { activity: activity.uuid, source: message.getAssociatedActor?.()?.uuid ?? null, origin: message.id, area: false };
  // Image miroir (§16.25) : « portée personnelle », sans type de cible dans dnd5e — ses répliques se posent sur le lanceur.
  // §51 : portée « personnelle », sans zone, utilisée sans cible désignée — c'est l'utilisateur (la Potion de guérison du Guide
  // du maître : « personnelle », cible « une créature » sans nombre ; sans cela, personne n'était soigné). Les soins seulement :
  // une capacité utilitaire à portée personnelle (Rage…) a ses effets posés par d'autres chemins.
  // §101 : de même une potion « au toucher » (Potion de guérison importante du Guide du maître, seule de sa famille à porter
  // « contact, une créature ») : boire ou faire boire — désignée, la cible ; sans cible, le buveur.
  // O9f (§359) : une potion ou une huile « au toucher » qui n'est pas un soin (Huile éthérée : son effet sur personne) suit la même règle.
  const untargetedSelf = !activity.target?.template?.type && !(message.system?.targets?.length)
    && (((activity.type === "heal") && (rangeUnitsOf(activity) === "self")) || (isPotion(activity.item) && (activity.range?.units === "touch")));
  // §53 : une potion « sur soi » est pour le buveur, quel que soit le type d'activité (Invisibilité, Force de géant, Potion de
  // poison…) et même si une autre créature est encore visée ; de même le sort qu'une potion fait lancer (Rapidité : Hâte,
  // Croissance…), quelle que soit sa portée — « quand vous buvez cette potion, vous gagnez l'effet du sort ».
  // Issue #31 : « Faire boire » (menu du moteur, `administer`) — une potion de soins « personnelle » (Guide du maître) va à la
  // créature désignée : la règle 2024 permet de boire ou de faire boire une potion.
  const administered = (activity.type === "heal") && !!message.getFlag?.(MODULE_ID, "administer") && !!(message.system?.targets?.length);
  const potionSelf = !activity.target?.template?.type && !administered
    && ((isPotion(activity.item) && (activity.range?.units === "self")) || potionCastsOnDrinker(activity.item));
  // §124 : une capacité que le contenu déclare « sur soi » (`ranges` : { units: "self" } — Champion ancestral, Nimbe sacré) vise le
  // lanceur, même si les données disent « une créature ».
  const declaredSelf = contentOf(activity.item).entry?.ranges?.[activity.id]?.units === "self";
  const self = (activity.target?.affects?.type === "self") || untargetedSelf || potionSelf || declaredSelf
    || (!!activity.item && (contentOf(activity.item).entry?.duplicates === true));
  const targets = self ? selfTarget(message) : messageTargets(message);
  if ( message.getFlag?.(MODULE_ID, "resave") ) return resavePlan(message, activity, common, targets);

  switch ( activity.type ) {
    case "attack": {
      const chain = chainedSave(activity);
      // M5 (§18.8) : la variante qui vaut avant le jet (charge, En sang, cible agrippée) donne ses effets et ses dégâts ;
      // l'attaque reste celle de base (même jet). La variante « avantage » se juge au jet de dégâts.
      const variant = attackVariant(message, activity, targets);
      const source = variant?.activity ?? activity;
      const advantage = advantageVariantOf(activity);
      // `hitInstead`: the author gave up the damage for the sibling save — no damage roll, the save on a hit, nothing on a miss.
      const instead = hitInsteadPlan(message, activity);
      if ( instead ) return { ...common, targets, plan: { attack: true, damage: null, save: instead.save, variant: null,
        damageFrom: [], effects: instead.effects, steps: [...outcomeStepsOf(activity.item, "failedSave", "failedSave"),
          ...outcomeStepsOf(activity.item, "savedSave", "saved")] } };
      return { ...common, targets, plan: {
        attack: true,
        damage: hasDamageParts(activity) ? "author" : null,
        save: chain?.save ?? null,
        variant: variant ? { activity: variant.activity.uuid, kind: variant.kind, name: variant.activity.name } : null,
        damageFrom: [variant?.activity.uuid, advantage?.uuid].filter(Boolean),
        effects: [...effectsOf(source, () => "always", effectGate(source)).filter(e => variant || !chargeOnly(activity).includes(e.id)), ...(chain?.effects ?? [])],
        steps: [...outcomeStepsOf(activity.item, "hit", "always"), ...(chain ? [...outcomeStepsOf(activity.item, "failedSave", "failedSave"),
          ...outcomeStepsOf(activity.item, "savedSave", "saved")] : [])]
      } };
    }
    case "save": {
      const save = saveOf(activity);
      if ( !save ) {
        // Donnée d'item abîmée et non réparable (adapter/rolls/saves.mjs, repairSaveAbility) : on le dit au lieu de se taire.
        console.warn(`${MODULE_ID} | ${activity.item?.name}: saving throw without ability or DC, not automated`, activity);
        if ( game.user.isGM ) ui.notifications.warn(game.i18n.format("DND5ECOMBAT.SauvegardeIncomplete", { item: activity.item?.name }));
        return null;
      }
      return { ...common, targets, area: templated(activity, message), plan: {
        save: { ...save, chained: false },
        damage: hasDamageParts(activity) ? "author" : null,
        effects: saveEffectsOf(activity),
        steps: [...outcomeStepsOf(activity.item, "failedSave", "failedSave"), ...outcomeStepsOf(activity.item, "savedSave", "saved")]
      } };
    }
    case "damage":
      // §89 : une activité de dégâts dont le contenu retire les dégâts (`noDamage` : Feinte) pose encore ses effets, comme un utilitaire.
      if ( !hasDamageParts(activity) ) {
        const effects = effectsOf(activity, () => "always");
        return effects.length ? { ...common, targets, plan: { effects } } : null;
      }
      // Une activité de dégâts utilisée après le toucher (Frappe occulte, §16.19) porte les étapes « au toucher » du contenu.
      // À gabarit (Nuage de dagues, Croissance d'épines, §16.20), c'est une zone : ses cibles sont ceux qu'elle recouvre.
      // Rejouée par une zone (`areaTick`), personne n'a cliqué : c'est le moteur qui lance les dés.
      // Projectile magique (§16.27) : chaque projectile est un lancement à part, dont le moteur lance les dégâts
      // (runtime/spells/projectiles.mjs coupe le jet enchaîné de dnd5e et enchaîne les suivants).
      const dart = projectilesOf(activity.item)?.attack === false;
      return { ...common, targets, area: templated(activity, message), plan: {
        damage: (message.getFlag?.(MODULE_ID, "areaTick") || dart) ? "author" : "system", effects: effectsOf(activity, () => "always"),
        steps: outcomeStepsOf(activity.item, "hit", "always") } };
    case "heal":
      if ( !activity.healing?.formula ) return null;
      // §24 : Parade — le « soin » n'est qu'un montant retiré aux dégâts (adapter/engine/reactions.mjs) : rien à appliquer.
      if ( message.getFlag?.(MODULE_ID, "reduceOnly") ) return null;
      // §164 : rejouée par une zone (Lumière guérisseuse d'Invocation de céleste), personne n'a cliqué — le moteur lance les soins.
      // §296 : une réserve à répartir (`healPool` : Survivance, Guérison de groupe) — runtime/effects/cure.mjs l'applique, pas le jet de dnd5e.
      if ( contentOf(activity.item).entry?.healPool?.activities?.includes(activity.id) ) {
        const effects = effectsOf(activity, () => "always");
        return effects.length ? { ...common, targets, plan: { effects } } : null;
      }
      return { ...common, targets, plan: { damage: message.getFlag?.(MODULE_ID, "areaTick") ? "author" : "system", heal: true, effects: effectsOf(activity, () => "always") } };
    case "utility": {
      // A carried light whose activity offers the light effect saved on the item: lighting it already gives that light
      // (adapter/vision/carried-lights.mjs), placed a second time it would outlive the source. Disabled by the GM, it is not placed either.
      const unplaced = unplacedLightsOf(activity.item);
      const effects = effectsOf(activity, () => "always").filter(e => !unplaced.includes(e.id));
      // §226 : Silence — ses effets n'existent que dans sa zone (`effectsOf` n'en rend aucun) : rien à résoudre.
      if ( !effects.length ) return null;
      // Une activité qui prend une action de base (Ruse : Se cacher, §20) : le moteur la fait (runtime/vision/hide.mjs) ; l'effet
      // « Hiding » de l'item n'est pas posé.
      if ( declaredBasicsOf(activity) ) return null;
      // §90 : un dé ajouté à la CA (Chassé-croisé : un effet par valeur du dé dans la donnée) — runtime/characters/maneuver-dice.mjs pose le bon.
      if ( contentOf(activity.item).entry?.rolledAc?.activity === activity.id ) return null;
      // Défense supérieure du chasseur : la donnée porte un effet de Résistance par type de dégâts, que dnd5e poserait tous.
      // Prise en Réaction, l'étape `resist` pose celle du coup (runtime/engine/reactions.mjs) ; à la main, la carte les laisse au joueur.
      // F8: a typed Resistance (Effulgent Spheres) is placed by the Core in a reaction and, by hand, after a question (runtime/damage/typed-resistance.mjs).
      if ( placesOwnResistance(contentOf(activity.item).entry, activity.id)
        && (message.getFlag?.(MODULE_ID, "reaction") || typedResistEffects(contentOf(activity.item).entry, activity.id)) ) {
        return null;
      }
      // §72 : un test en opposition (`contest`) — l'effet ne se pose que gagné (runtime/rolls/contest.mjs).
      const contest = contentOf(activity.item).entry?.contest;
      if ( contest && (!contest.activity || (contest.activity === activity.id)) ) return null;
      // O9h (§363) : une émanation sur soi qui pose ses effets (Poussière de disparition : « vous et chaque créature dans 3 m ») — ses
      // cibles sont ceux qu'elle recouvre, comme une zone de sauvegarde.
      return { ...common, targets, ...(!self && (rangeUnitsOf(activity) === "self") && activity.target?.template?.type ? { area: templated(activity, message) } : {}),
        plan: { effects } };
    }
    case "check": {
      // §402 : une activité de test que le contenu déclare porteuse d'effets (`checkPoses` : Dédale — la donnée en fait un test, le
      // texte bannit d'office) pose ses effets sur la cible, sans test ; le test d'évasion reste celui de `actionEnds`.
      if ( contentOf(activity.item).entry?.checkPoses !== true ) return null;
      const effects = effectsOf(activity, () => "always");
      return effects.length ? { ...common, targets, plan: { effects } } : null;
    }
    default:
      return null;
  }
}
