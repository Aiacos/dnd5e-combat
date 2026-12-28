/**
 * Réactions : qui peut réagir, comment le lui demander, et ce que son choix déclenche.
 *
 * Vérifié :
 *  - requêtes entre clients du cœur : `CONFIG.queries[nom] = (données, {timeout}) => résultat`,
 *    appelées par `user.query(nom, données, {timeout})` (client/config.mjs:2964, user.mjs:289).
 *    La réponse est le signal ; le délai n'est qu'un filet (SPEC §5.3).
 *  - ce qu'un item déclare (fenêtre, cible) vient du registre : content/triggers.mjs, ou
 *    `flags["dnd5e-combat"].triggers` sur l'item (adapter/engine/triggers.mjs)
 *  - Bouclier officiel (packs/_source/spells24/1st-level/shield.yml) : identifiant `shield`,
 *    activité utilitaire, activation « réaction », cible « soi », effet CA +5 jusqu'au début du
 *    prochain tour du lanceur (`expiry: sourceStart`, natif en 6.0).
 *  - utiliser une activité d'attaque enchaîne son jet d'attaque (activity/attack.mjs:68-70).
 */

import { MODULE_ID } from "../../constants.mjs";
import { levelHidden } from "./level-gate.mjs";
import { offersReaction } from "../../core/engine/flow.mjs";
import { reactionAvailable } from "../../core/turn/turn.mjs";
import { eligibleReactions, attributeTargetsAffordable, costsNoReaction } from "../../core/engine/reaction.mjs";
import { stepsOf } from "../../core/engine/triggers.mjs";
import { rollerFor } from "../spells/concentration.mjs";
import { timedWait, answerWaitMs } from "../table/dialogs.mjs";
import { queryPlayer, waitLabel, lateAnswer } from "../table/player-wait.mjs";
import { contentOf, identifierOf } from "../content/content.mjs";
import { summonItemOfActor } from "../summons/summon-item.mjs";
import { chosenMeleeAttack } from "./weapon-choice.mjs";
import { markReactionAdvantage, markReactionDamage, markReactionDisadvantage } from "./marks.mjs";
import { combatantFor, readBudget, currentTurnKey, losesOnlyOneReaction } from "../turn/turn.mjs";
import { cannotReact } from "../../core/turn/reaction-loss.mjs";
import { borneItemOf, comesFromItemEffect } from "./facts.mjs";
import { resolveCounter } from "../spells/counter.mjs";
import { polearmFits } from "../../core/characters/feats.mjs";
import { spendItemUses } from "../turn/uses.mjs";
import { victimsOf } from "../attack/grapple.mjs";
import { attunedReach } from "../characters/attunement.mjs";
import { isSpellCast } from "../items/scrolls.mjs";
import { needsCheck, plainReaction } from "../../core/engine/requests.mjs";
import { logQuiet } from "../../quiet.mjs";
import { slotReactionOptions, slotFollowUp, spendReactionSlot } from "./slot-reactions.mjs";

export const REACTION_QUERY = `${MODULE_ID}.reaction`;

/** §16.47 : l'acteur porte-t-il un effet d'un sort qui interdit les Réactions (`noReactions` : Tentacules de Hadar) ? */
export function reactionsBlocked(actor) {
  return (actor?.effects ?? []).some(blocksReactions);
}

/** §501 : cet effet actif interdit-il les Réactions (`noReactions` de son item d'origine) ? */
export function blocksReactions(e) {
  return !!e && !e.disabled && !e.isSuppressed && effectRule(e, contentOf(borneItemOf(e))?.entry?.noReactions);
}

/** §334 : une règle d'effet vraie pour tous les effets de l'item (`true`), ou pour ceux de la liste (Rayon ralentissant). */
const effectRule = (e, rule) => (rule === true) || (Array.isArray(rule) && rule.some(id => comesFromItemEffect(e, id)));

/** §77 : l'acteur porte-t-il un effet qui ne laisse qu'une action OU une action Bonus par tour (`actionOrBonus` : Nuage fétide) ? */
export function actionOrBonusOnly(actor) {
  return (actor?.effects ?? []).some(e => !e.disabled && !e.isSuppressed && effectRule(e, contentOf(borneItemOf(e))?.entry?.actionOrBonus));
}

/** §23 : le porteur d'un effet d'item `noOpportunityAttacks` (Poigne électrique) ne fait pas d'attaque d'opportunité. */
export function opportunityBlocked(actor) {
  // C12-e : une liste d'effets de l'item — seuls ceux-là (Coup chancelant, pas Coup fendant).
  return (actor?.effects ?? []).some(e => {
    if ( e.disabled || e.isSuppressed ) return false;
    const rule = contentOf(borneItemOf(e))?.entry?.noOpportunityAttacks;
    return (rule === true) || (Array.isArray(rule) && rule.some(id => comesFromItemEffect(e, id)));
  });
}

/** Hors combat la réaction est toujours disponible ; en combat, c'est le budget qui le dit. */
export function reactionState(actor) {
  const combatant = combatantFor(actor);
  return {
    reactionAvailable: combatant ? reactionAvailable(readBudget(combatant), currentTurnKey()) : true,
    // « Ne peut pas réagir » : Neutralisé, mort, ou un effet qui l'interdit. §501 : `reactions.loseOne` — Neutralisé ou l'effet ne lui
    // ont ôté qu'une réaction (runtime/turn/reaction-loss.mjs) ; morte, inconsciente ou pétrifiée, elle ne réagit pas.
    incapacitated: cannotReact({ statuses: Array.from(actor.statuses ?? []), blocked: reactionsBlocked(actor), loseOne: losesOnlyOneReaction(actor) })
  };
}

/**
 * Les réactions qu'un acteur peut proposer, parmi des déclarations déjà retenues pour la fenêtre
 * (runtime/engine/triggers.mjs). Une option par étape `use` : l'activité de réaction de l'item, ou celle
 * que l'étape nomme ; `targetSource` = la réaction vise qui a provoqué la fenêtre.
 */
export function reactionOptions(actor, window, declarations) {
  const eligible = eligibleReactions(declarations, window, reactionState(actor));
  // Arcana lot 9 (6b): a reduction rolled from a formula, without an activity, paid with the Reaction alone (Heat Tolerant, carried by an
  // effect: the effect's item has no activity of its own for it).
  // Heroes of Faerun F5: a `passive` reduction is no reaction: runtime/damage/passive-reductions.mjs takes it off before the window.
  const rolled = eligible.filter(d => !d.passive && !stepsOf(d, "use").length && stepsOf(d, "reduce").some(s => s.formula && !s.slot)).map(d => ({
    activity: null, name: d.name, img: d.img, reduce: true, reduceFormula: stepsOf(d, "reduce").find(s => s.formula && !s.slot).formula,
    damageTypes: d.damageTypes ?? null, free: d.free === true, consume: false, payer: null
  }));
  // Arcana lot 9 (6c): an explosion without a paying activity (Death's Master on an Undead the reactor controls: free).
  const exploding = eligible.filter(d => !stepsOf(d, "use").length && stepsOf(d, "explode").length).map(d => ({
    activity: null, name: d.name, img: d.img, explode: explodeOf(d), free: d.free === true, consume: false, payer: null
  })).filter(o => o.explode);
  // Heroes of Faerun F5 brick 1: a reduction paid with a spell slot, one option per slot level (adapter/engine/slot-reactions.mjs).
  return [...rolled, ...slotReactionOptions(actor, eligible), ...exploding, ...reactionOptionsOf(actor, eligible)];
}

/** Arcana lot 9 (6c): the activity (uuid) the declaration's `explode` step plays around the source, or null. */
function explodeOf(d) {
  const step = stepsOf(d, "explode")[0];
  return (step?.activity && d.item) ? `${d.item}.Activity.${step.activity}` : null;
}

function reactionOptionsOf(actor, eligible) {
  return eligible.flatMap(d => stepsOf(d, "use").map(step => ({
    activity: step.activity ? `${d.item}.Activity.${step.activity}` : d.activity,
    // §72 : une activité nommée de l'item (Bracelet de charme : un sort par activité) — le bouton porte son nom.
    name: activityLabel(d, step), img: d.img, targetSource: step.target === "source", targetSelf: step.target === "self",
    targetTarget: step.target === "target",   // §133 : Protection
    halve: stepsOf(d, "halve").length > 0,
    resistEffects: stepsOf(d, "resist")[0]?.effects ?? null,   // F8: before one's own damage, the effect of the item to place per damage type
    resist: stepsOf(d, "resist").length > 0,   // Défense supérieure du chasseur : la Résistance aux types du coup, ce tour
    endCondition: stepsOf(d, "endCondition").length > 0,
    uncrit: stepsOf(d, "uncrit").length > 0,
    reduce: stepsOf(d, "reduce").length > 0,
    cancel: stepsOf(d, "cancel").length > 0,   // §301 : Feuille morte
    // §493 (B13) : Bouclier d'insectes — les dégâts de la zone épargnent le réacteur (si la source rate sa sauvegarde).
    cancelForSelf: stepsOf(d, "cancelForSelf").length ? { ifSourceFails: stepsOf(d, "cancelForSelf")[0].ifSourceFails === true } : null,
    intercept: stepsOf(d, "intercept").length > 0,   // O8d (§347) : Bouclier antiprojectiles
    reduceBonus: stepsOf(d, "reduce")[0]?.bonus ?? null,
    miss: stepsOf(d, "miss").length > 0,
    // Arcana family 4: the miss holds only if the attacker fails the reaction's save; the attack then lands on another creature.
    missIfSourceFails: stepsOf(d, "miss")[0]?.ifSourceFails === true,
    deflect: stepsOf(d, "deflect").length > 0,
    // Arcana family 4: after a reaction to a miss, a move away from the source (share of the Speed), then a weapon attack against it.
    withdraw: stepsOf(d, "withdraw")[0]?.fraction ?? null,
    strike: stepsOf(d, "strike")[0]?.attack ?? null,
    // Heroes of Faerun F8 (B1): after the use, an ally in reach receives Heroic Inspiration (Inspiring Strike).
    inspire: stepsOf(d, "inspire")[0] ? { within: stepsOf(d, "inspire")[0].within, units: stepsOf(d, "inspire")[0].units, perceives: stepsOf(d, "inspire")[0].perceives === true } : null,
    reroll: stepsOf(d, "reroll").length > 0,   // §489 : Parade d'un monstre — l'attaquant relance son jet
    // Heroes of Faerun F3: a silent declaration plays without a window (core/engine/triggers.mjs, SILENT_MOMENTS).
    silent: d.silent === true,
    free: costsNoReaction(d, step),   // §489, Core#465
    acBonus: step.acBonus ?? null,   // Core#452: the AC it gives (Shield) — runtime/engine/reaction-verdict.mjs adds `stops`
    penalty: stepsOf(d, "penalty")[0]?.formula ?? null,
    bonus: stepsOf(d, "bonus")[0]?.formula ?? null,
    disadvantage: stepsOf(d, "disadvantage").length > 0,
    // Arcana lot 9: Advantage given to the roll the window comes before (an ally's attack or save, one's own attack).
    grantsAdvantage: stepsOf(d, "advantage").length > 0,
    // Arcana lot 9: the reroll forced on a hit keeps the lower of the two rolls (Defensive Divination).
    rerollKeep: stepsOf(d, "reroll")[0]?.keep ?? null,
    absorb: stepsOf(d, "absorb").length > 0,
    interpose: stepsOf(d, "interpose").length > 0,
    redirect: stepsOf(d, "redirect").length > 0,   // §375 : Bouclier de chair
    // Arcana lot 8 (F12): the missed attack again, against another creature (Curving Shot); a use paid with a Bonus Action.
    retarget: stepsOf(d, "retarget")[0] ? { within: stepsOf(d, "retarget")[0].within, units: stepsOf(d, "retarget")[0].units } : null,
    cost: step.cost ?? null,
    // §485 : Indomptable — après la réaction, la sauvegarde d'un effet porté, au choix (runtime/rolls/resave-choice.mjs).
    resave: ownResave(d),
    consume: step.consume !== false,
    // Arcana lot 9 (6b): the summoner whose activity a summon uses as its own reaction (`reactor`); the summon's Reaction is spent.
    payer: d.payer ?? null,
    damageTypes: d.damageTypes ?? null,
    approach: step.approach === true,
    advantage: step.advantage === true,
    // §88 : l'attaque se fait avec une arme de corps à corps de l'acteur ; l'activité de l'item paie et donne le dé (Riposte).
    weapon: step.weapon === true,
    chooseWeapon: step.choose === true,
    // Arcana lot 9 (6c): after the use, the declaration's explosion around the source (Death's Master, paid with a Reaction and a slot).
    explode: explodeOf(d)
  // §133 : une attaque d'arme en réaction n'a pas besoin d'une activité de l'item qui paie (Sentinelle n'en a aucune).
  })).filter(o => (o.activity || o.weapon) && (!o.activity || affordable(o.activity)) && (!o.weapon || meleeAttacksOf(actor).options.length)
    // §375 : une attaque à détourner vers… personne — seulement si le réacteur agrippe une créature.
    && (!o.redirect || victimsOf(actor.token ?? actor.getActiveTokens?.(false, true)?.[0] ?? null).length)));
}

/** §485 : l'étape `resave` à `own` d'une déclaration, réduite à ce que la fenêtre transporte ; null sans elle. */
function ownResave(d) {
  const step = stepsOf(d, "resave").find(s => "own" in s);
  return step ? { own: step.own, advantage: step.advantage === true } : null;
}

/**
 * §28 : une réaction qu'on ne peut pas payer n'est pas proposée (Bouclier sans emplacement, Calque illusoire déjà utilisé). Sort
 * lancé par un emplacement (`method` « spell » ou « pact ») : un emplacement libre de son niveau ou plus. Activité qui consomme
 * les utilisations de son propre item : il en reste une.
 * §66 : la copie d'un sort qu'une capacité lance (activité « cast », `flags.dnd5e.cachedFor` : Magie protectrice du Mage du Monster
 * Manual 2024, qui lance Contresort ou Bouclier) ne prend pas d'emplacement — dnd5e fait payer l'activité qui la lance
 * (activity/mixin.mjs:609, `spellSlot: false`) : ce sont SES utilisations qui comptent.
 */
export function affordable(activityUuid) {
  const activity = fromUuidSync(activityUuid, { strict: false });
  if ( levelHidden(activity) ) return false;
  // §301 : une activité nommée que l'item n'a pas (deux items de même identifiant : l'Énergie psionique du guerrier et du roublard).
  if ( !activity && /\.Activity\./.test(activityUuid ?? "") && fromUuidSync(activityUuid.split(".Activity.")[0], { strict: false }) ) return false;
  const item = activity?.item;
  if ( !item ) return true;
  const linked = (item.type === "spell") ? (item.system.linkedActivity ?? null) : null;
  if ( linked ) return linkedAffordable(linked);
  const spells = item.actor?.system?.spells ?? {};
  const level = Number(item.system.level) || 0;
  if ( (item.type === "spell") && (level > 0) && ["spell", "pact", undefined, ""].includes(item.system.method) ) {
    const slot = Object.entries(spells).some(([key, v]) => {
      const lvl = (key === "pact") ? Number(v?.level) : Number(key.replace("spell", ""));
      return (lvl >= level) && ((Number(v?.value) || 0) > 0);
    });
    if ( !slot ) return false;
  }
  // Arcana bench C2: an attribute the activity spends (Vestige Recovery: a Pact Magic slot, `spells.pact.value`) — none left, not offered.
  if ( !attributeTargetsAffordable(activity.consumption?.targets, path => foundry.utils.getProperty(item.actor?.system ?? {}, path)) ) return false;
  const ownUses = (activity.consumption?.targets ?? []).some(t => (t.type === "itemUses") && !t.target);
  if ( ownUses && Number(item.system.uses?.max) && !((Number(item.system.uses.value) || 0) > 0) ) return false;
  // §94 : les utilisations de l'activité elle-même (Cri surnaturel : bonus de maîtrise par repos long).
  const activityUses = (activity.consumption?.targets ?? []).some(t => t.type === "activityUses");
  if ( activityUses && Number(activity.uses?.max) && !((Number(activity.uses.value) || 0) > 0) ) return false;
  // §88 : les utilisations d'un AUTRE item (les manœuvres : Supériorité martiale ; dnd5e a déjà ramené la cible, uuid de compendium ou
  // identifiant, à l'id de l'item de l'acteur — data/activity/base-activity.mjs, `_remapConsumptionTarget`).
  for ( const t of activity.consumption?.targets ?? [] ) {
    if ( (t.type !== "itemUses") || !t.target ) continue;
    const other = item.actor?.items.get(t.target);
    if ( other && Number(other.system.uses?.max) && !((Number(other.system.uses.value) || 0) > 0) ) return false;
  }
  return true;
}

/** §66 : l'activité « cast » qui lance la copie d'un sort a-t-elle encore de quoi payer (utilisations de son item ou les siennes) ? */
function linkedAffordable(linked) {
  for ( const target of linked.consumption?.targets ?? [] ) {
    if ( target.type === "itemUses" ) {
      const source = (target.target ? linked.actor?.items.get(target.target) : null) ?? linked.item;
      if ( Number(source?.system.uses?.max) && !((Number(source.system.uses.value) || 0) > 0) ) return false;
    }
    if ( (target.type === "activityUses") && Number(linked.uses?.max) && !((Number(linked.uses.value) || 0) > 0) ) return false;
  }
  return true;
}

/** Les attaques de mêlée dont un acteur dispose pour une attaque d'opportunité, et sa meilleure allonge. */
export function meleeAttacksOf(actor) {
  const options = [];
  let reach = 0;
  let units = "ft";
  for ( const item of actor.items ) {
    // « Une attaque de corps à corps avec une arme ou une attaque à mains nues » (PHB 2024, Attaques d'opportunité) :
    // pour un personnage, ses seuls items d'arme équipés (l'Attaque à mains nues en est un) — ni sort (Crosse des druides,
    // Fouet épineux), ni capacité (Pacte de la lame), ni consommable (parchemin) ; pour un monstre, ses armes et ses
    // attaques naturelles (capacité à attaque d'arme : Griffes, Morsure).
    const weaponItem = item.type === "weapon";
    // §428 : l'Attaque à mains nues ne se « tient » pas — elle compte toujours, équipée ou non. Celle que le moteur pose sur les
    // personnages est créée non équipée (adapter/turn/basics.mjs) : un personnage qui n'avait qu'un arc en main n'avait aucune attaque de
    // corps à corps, donc aucune attaque d'opportunité (vu en jeu par l'utilisateur, le 2026-11-12).
    const held = item.system.equipped || (identifierOf(item).id === "unarmed-strike");
    if ( actor.type === "character" ? (!weaponItem || !held) : !(weaponItem || (item.type === "feat")) ) continue;
    for ( const activity of item.system.activities ?? [] ) {
      if ( (activity.type !== "attack") || (activity.attack?.type?.value !== "melee") ) continue;
      if ( !["weapon", "unarmed"].includes(activity.attack?.type?.classification) ) continue;
      options.push({ activity: activity.uuid, name: item.name, img: item.img });
      const own = attunedReach(activity, { value: activity.range?.reach ?? item.system.range?.reach ?? 5, units: activity.range?.units ?? item.system.range?.units ?? "ft" });
      if ( own.value > reach ) ({ value: reach, units } = own);
    }
  }
  return { options, reach, units };
}

/**
 * §136 : Maître d'hast, Attaque réactive — les attaques de corps à corps des armes tenues qui la permettent (bâton, lance, arme
 * Lourde à Allonge), et la plus grande allonge qu'elles donnent ; rien sans un item `reactiveStrike`.
 */
export function reactiveStrikesOf(actor) {
  const out = { options: [], reach: 0, units: "ft" };
  if ( !actor?.items.some(i => contentOf(i).entry?.reactiveStrike === true) ) return out;
  for ( const item of actor.items ) {
    if ( (item.type !== "weapon") || !item.system.equipped ) continue;
    if ( !polearmFits({ baseItem: item.system.type?.baseItem, properties: item.system.properties }) ) continue;
    for ( const activity of item.system.activities ?? [] ) {
      if ( (activity.type !== "attack") || (activity.attack?.type?.value !== "melee") ) continue;
      out.options.push({ activity: activity.uuid, name: item.name, img: item.img });
      const r = activity.range?.reach ?? item.system.range?.reach ?? 5;
      if ( r > out.reach ) { out.reach = r; out.units = activity.range?.units ?? item.system.range?.units ?? "ft"; }
    }
  }
  return out;
}

/**
 * Arcana family 2: the reactions an actor's items offer when a hostile creature comes within a distance of it (`onApproach`:
 * Dissuader, Repel) — worn items only (equipped, and attuned when required), activities it can still pay for. One entry per item,
 * with its distance; the option poses the activity's area (an Emanation on the bearer).
 * @returns {Array<{distance: number, units: string, option: object}>}
 */
export function approachReactionsOf(actor) {
  const out = [];
  for ( const item of actor?.items ?? [] ) {
    const rule = contentOf(item).entry?.onApproach;
    if ( !rule ) continue;
    if ( (item.system?.equipped === false) || ((item.system?.attunement === "required") && (item.system?.attuned !== true)) ) continue;
    const activity = item.system.activities?.get?.(rule.activity);
    if ( !activity || !affordable(activity.uuid) ) continue;
    out.push({ distance: rule.distance, units: rule.units ?? "ft",
      option: { activity: activity.uuid, name: activity.name ? `${item.name} : ${activity.name}` : item.name, img: item.img, template: true } });
  }
  return out;
}

/**
 * §16.26 : Sort réactif (Mage de guerre) — les sorts qu'un acteur peut lancer à la place d'une attaque d'opportunité, s'il
 * porte un item `reactiveSpell` : une action d'incantation, une seule créature visée, sans zone, qui fait quelque chose à
 * la cible (attaque, sauvegarde, dégâts), à portée autre que personnelle ; préparé, ou toujours disponible (sort mineur, pacte, inné, à volonté).
 */
/** §418 : le réglage de monde « Réactions » (déclaré par runtime/engine/flow.mjs). */
function reactionMode() {
  try { return game.settings.get(MODULE_ID, "reactionPrompts"); } catch { return "level"; }
}

export function reactiveSpellsOf(actor) {
  if ( !actor?.items.some(i => contentOf(i).entry?.reactiveSpell === true) ) return [];
  const options = [];
  for ( const item of actor.items ) {
    if ( item.type !== "spell" ) continue;
    const level = item.system.level ?? 0;
    const ready = (level === 0) || item.system.prepared || ["pact", "innate", "atwill", "always"].includes(item.system.method);
    if ( !ready ) continue;
    // « Ne viser que cette créature » : pas un sort qui pose une zone ou invoque (même par une activité sœur), ni un sort
    // personnel (Crosse des druides, Lame de feu).
    // « Un temps d'incantation d'une action » : celui du sort (Flammes, Lame de feu se lancent en action Bonus, leur attaque
    // ne vient qu'après).
    if ( (item.system.activation?.type ?? "action") !== "action" ) continue;
    const activities = [...(item.system.activities ?? [])];
    if ( item.system.target?.template?.type || activities.some(x => x.target?.template?.type || (x.type === "summon")) ) continue;
    for ( const activity of activities ) {
      if ( !["attack", "save", "damage"].includes(activity.type) ) continue;
      if ( activity.range?.units === "self" ) continue;
      const count = Number(activity.target?.affects?.count || 1);
      if ( (count !== 1) || ["self", "space", "area"].includes(activity.target?.affects?.type) ) continue;
      options.push({ activity: activity.uuid, name: game.i18n.format("DND5ECOMBAT.SortReactif", { name: item.name }), img: item.img });
      break;   // une option par sort
    }
  }
  return options;
}

/**
 * Demande à celui qui contrôle l'acteur s'il réagit : son joueur s'il est connecté, sinon le MJ actif — depuis n'importe quel client :
 * les portes d'avant l'attaque et du Contresort tournent chez l'attaquant, et sans ce renvoi la fenêtre de réaction d'un PNJ s'ouvrait
 * chez le JOUEUR qui attaquait (corrigé le 2026-09-29, §38.6). Ne lève jamais : pas de réponse = pas de réaction.
 * @param {Actor} actor
 * @param {object} payload  { actor, prompt: {key, data}, options: [{activity, name, img}], target? }
 * @returns {Promise<{used: string, message: string|null}|null>}
 */
export async function askReaction(actor, payload) {
  // §418 : le réglage « Réactions » (cadre « Déroulement ») — pas proposée, pas prise : celui qui la veut l'utilise lui-même. L'outil de
  // scénario (`auto`, la première option sans fenêtre) n'est pas une question : il passe.
  if ( !payload?.auto && !offersReaction(reactionMode(), { playerOwned: actor?.hasPlayerOwner === true }) ) {
    console.debug(`${MODULE_ID} | reaction of ${actor?.name}: not offered (setting)`);
    return null;
  }
  const userId = rollerFor(actor) ?? game.users.activeGM?.id ?? null;
  try {
    if ( userId && (userId !== game.user.id) ) return await queryPlayer(game.users.get(userId), REACTION_QUERY, payload,
      { timeout: answerWaitMs(), actor, label: waitLabel("Reaction") });
    return await handleReactionQuery(payload);
  } catch(err) {
    console.warn(`${MODULE_ID} | reaction of ${actor.name}: no answer`, err);
    return null;
  }
}

/**
 * Côté de celui qui réagit : la fenêtre de choix, puis l'utilisation de l'activité choisie. C'est
 * lui qui l'utilise : ses ressources, ses dés.
 */
/**
 * §67 : rejoindre la source avant la réaction (`use … approach`). Le chemin et la marche sont au runtime (runtime/engine/actions.mjs,
 * `reactionApproach`), qui s'inscrit ici : l'adaptateur n'importe pas le runtime.
 */
/** Le nom du bouton d'une option : l'item, suivi du nom de l'activité visée quand elle en a un (« Bracelet de charme : Cécité/surdité »). */
function activityLabel(d, step) {
  if ( !step.activity ) return d.name;
  const activity = fromUuidSync(`${d.item}.Activity.${step.activity}`, { strict: false });
  // Le sort d'une activité « cast » : sa copie sur la fiche (traduite par Babele), sinon le compendium (son index peut être en anglais).
  const own = activity?.name || (activity?.type === "cast"
    ? (activity.cachedSpell?.name ?? fromUuidSync(activity.spell?.uuid ?? "", { strict: false })?.name) : null);
  return own ? `${d.name} : ${own}` : d.name;
}

/** Core#452: the button of a reaction that raises the AC — its name, and whether this hit will miss (`stops`), in this client's language. */
function verdictLabel(option) {
  if ( typeof option.stops !== "boolean" ) return option.name;
  return game.i18n.format(`DND5ECOMBAT.${option.stops ? "ReactionCoupArrete" : "ReactionCoupPasse"}`, { item: option.name, n: option.acBonus });
}

let approachSource = null;

/** Les cibles d'un jet d'attaque, comme dnd5e les écrit (data/chat-message/fields/targets-field.mjs:32) ; null sans token. */
function targetDescriptors(tokenDoc) {
  const token = tokenDoc?.document ?? tokenDoc;
  const actor = token?.actor;
  if ( !actor ) return null;
  const ac = actor.statuses?.has("coverTotal") ? null : actor.system.attributes?.ac?.value;
  return [{ actor: actor.uuid, ac: ac ?? null, img: token.texture?.src, name: token.name, token: token.uuid }];
}
export function setReactionApproach(fn) { approachSource = fn; }

/** §403 : le contre-Contresort — la porte (runtime/engine/gates.mjs) qu'un sort lancé en réaction passe avant de partir ; false : contré. */
let reactionSpellGate = null;
export function setReactionSpellGate(fn) { reactionSpellGate = fn; }
/** Core#475: the range question of a reaction attack (runtime/engine/reaction-range.mjs); false: given up, nothing spent. */
let reactionRangeGate = null; export function setReactionRangeGate(fn) { reactionRangeGate = fn; }

export async function handleReactionQuery(payload, { user=null, timeout=null }={}) {
  const late = lateAnswer(timeout);   // the asking side gave up: nothing is used
  // §471 : d'un autre client qu'un MJ, ce client ne répond que pour
  // une créature qu'il contrôle et que l'expéditeur ne contrôle pas (sinon celui-ci se serait posé la question lui-même, `askReaction`),
  // la fenêtre est toujours posée, et l'utilisation ne garde que les formes légitimes (core/engine/requests.mjs). Refus de sécurité : non forçable.
  const untrusted = needsCheck(user);
  const { actor: actorUuid, prompt, options, target, auto=false, castLevel=null } = untrusted ? plainReaction(payload) : payload;
  const actor = await fromUuid(actorUuid);
  if ( untrusted && (!actor?.isOwner || actor.testUserPermission?.(user, "OWNER")) ) {
    console.warn(`${MODULE_ID} | reaction query from ${user.name} refused: ${actor?.name ?? actorUuid} is not answered here`);
    return null;
  }
  // Core#452: a reaction the hit lands through (`stops: false`) is never the default, so that Enter does not spend a slot: the first other
  // one, as when it was not offered, else not to react.
  const first = options.findIndex(o => o.stops !== false);
  const buttons = options.map((o, i) => ({ action: `use${i}`, label: o.label ?? verdictLabel(o), icon: "fa-solid fa-bolt", default: i === first }));
  buttons.push({ action: "none", label: game.i18n.localize("DND5ECOMBAT.NePasReagir"), default: first < 0 });
  // Sans réponse dans le délai : pas de réaction (elle n'est pas dépensée sans consentement).
  // `auto` (outil de scénario, `usageConfig["dnd5e-combat"].autoReact`) : la première option, sans fenêtre.
  const choice = auto ? "use0" : await timedWait({
    window: { title: game.i18n.format("DND5ECOMBAT.ReactionTitre", { name: actor?.name ?? "" }) },
    classes: ["dnd5e-combat-reaction"],
    position: { width: 520 },
    content: `<p>${game.i18n.format(`DND5ECOMBAT.${prompt.key}`, prompt.data)}</p>`,
    buttons
  }, { fallback: "none", awaiting: { actor, kind: "reaction" } });
  const option = options[Number(String(choice ?? "").replace("use", ""))];
  if ( !choice?.startsWith?.("use") || !option || late(option.name) ) return null;

  // §72 : une réaction qui vise le réacteur lui-même ; sinon la source, si la fenêtre en a une.
  const selfToken = option.targetSelf ? (actor?.token ?? actor?.getActiveTokens?.(false, true)?.[0] ?? null) : null;
  if ( selfToken ) (selfToken.object ?? selfToken).setTarget?.(true, { releaseOthers: true });
  else if ( target ) {
    const token = (await fromUuid(target))?.object;
    token?.setTarget(true, { releaseOthers: true });
  }
  // Arcana lot 9 (6b): a reduction rolled from a formula, without an activity (Heat Tolerant) — the die in clear, nothing used; the asking
  // side spends the Reaction (runtime/engine/reactions.mjs, `askOwnDamageReactions`).
  if ( !option.activity && option.reduceFormula ) {
    if ( option.slot && !(await spendReactionSlot(actor, option.slot)) ) return null;
    const reduce = Math.max(0, await rollInClear(actor, option.reduceFormula, "DND5ECOMBAT.Reduction", option.name));
    return { reduce, reduceTypes: option.damageTypes ?? null, formulaOnly: true, free: option.free === true, name: option.name, used: null, message: null };
  }
  // Arcana lot 9 (6c): an explosion with nothing to use first (free, or paid with the Reaction alone by the asking side).
  if ( !option.activity && option.explode ) {
    return { explode: option.explode, formulaOnly: true, free: option.free === true, name: option.name, used: null, message: null };
  }
  let activity = option.activity ? await fromUuid(option.activity) : null;
  // Arcana lot 9 (6b): a summon reacting with its summoner's activity (`payer`) — only if this actor really is that summoner's summon.
  const payer = (activity && option.payer && (activity.actor?.uuid === option.payer) && summonedBy(actor, option.payer)) ? activity.actor : null;
  // §471 : l'activité est celle du réacteur (ses ressources, ses dés), d'où que vienne la question.
  if ( activity && !payer && (activity.actor?.uuid !== actor?.uuid) ) {
    console.warn(`${MODULE_ID} | reaction of ${actor?.name}: activity ${option.activity} is not theirs, refused`);
    return null;
  }
  // §88, §133: a reaction attack with a melee attack of the actor, picked when `choose` (weapon-choice.mjs). Core#475: range confirmed first.
  if ( option.weapon ) {
    const attacks = meleeAttacksOf(actor).options;
    const weapon = await fromUuid((option.chooseWeapon ? await chosenMeleeAttack(actor, attacks, option.name, { auto }) : attacks[0]?.activity) ?? "");
    if ( !weapon ) return null;
    if ( !option.approach && reactionRangeGate && (!(await reactionRangeGate(weapon, target, () => late(option.name))) || late(option.name)) ) return null;
    if ( activity ) {
      await payWithoutUse(activity);
      const formula = riderFormula(activity);
      if ( formula ) markReactionDamage(weapon.uuid, formula, option.name);
    }
    activity = weapon;
  }
  if ( !activity ) return null;
  if ( option.approach && target && approachSource ) {
    const reached = await approachSource(actor, await fromUuid(target), activity).catch(err => console.error(`${MODULE_ID} | reaction approach`, err));
    if ( reached === null ) return null;   // the walk was given up or refused: nothing used, nothing spent
  }
  // §19.6 : « … contre cet ennemi, avec l'avantage » (Riposte) — marque lue au jet qui suit, sur ce client.
  if ( option.advantage ) markReactionAdvantage(option.activity, option.name);
  // §134 : Rapide — l'attaque d'opportunité contre ce porteur a le Désavantage (marque lue au jet, comme l'avantage ci-dessus).
  if ( option.hampered && activity?.uuid ) markReactionDisadvantage(activity.uuid, option.hampered);
  // Marquée confirmée (la question vient d'être posée) et payée par la réaction, quel que soit
  // son type d'activation : une attaque d'opportunité est une action d'arme utilisée en réaction.
  // §34 : une réaction ne pose pas de gabarit au milieu d'une fenêtre (Éclat protecteur : « une Émanation de 9 m pour repérer »,
  // `prompt: true`) — dnd5e attendrait le clic de pose (activity/mixin.mjs:451, 833) et la fenêtre resterait bloquée.
  // §38 : `consume: false` — la réaction ne consomme rien d'elle-même (Égide projetée : c'est la réserve qui paie les dégâts).
  // §67 bis : une attaque contre la source — dnd5e lance le jet d'attaque juste après l'utilisation (attack.mjs:68,
  // `_triggerSubsequentActions`) en lisant les cibles de l'utilisateur à cet instant (attack.mjs:84) ; la résolution de l'action
  // qui a ouvert la fenêtre peut les avoir relâchées entre-temps, et le jet partait sans cible (rien à résoudre). Le jet est donc
  // lancé ici, sa cible écrite dans le message.
  const aimed = (activity?.type === "attack") ? targetDescriptors(target ? await fromUuid(target) : null) : null;
  // §211 : une action préparée (Se tenir prêt) — l'effet de concentration qui retenait le sort tombe avant qu'il parte ; le sort part
  // sans emplacement, au niveau dépensé (`usage`), et sa zone se pose (`template` : la fenêtre n'attend pas de résolution).
  // §471 : seulement un effet du réacteur lui-même (l'effet de concentration qui retenait le sort), jamais un autre document.
  for ( const uuid of option.drop ?? [] ) {
    const held = await fromUuid(uuid);
    if ( (held?.documentName === "ActiveEffect") && actor && (held.parent?.uuid === actor.uuid) ) await held.delete();
    else console.warn(`${MODULE_ID} | reaction of ${actor?.name}: ${uuid} is not one of their effects, not removed`);
  }
  // §403 : un sort lancé en réaction (Contresort, Bouclier) peut lui-même être contré — la porte consulte les ennemis qui le voient ; contré,
  // il ne part pas (la Réaction est perdue, l'emplacement non) et la fenêtre qui l'a ouvert continue comme sans réaction.
  if ( reactionSpellGate && isSpellCast(activity.item) ) {
    const goes = await reactionSpellGate(activity, actor).catch(err => { console.error(`${MODULE_ID} | counter-counterspell`, err); return true; });
    if ( (goes === false) || late(option.name) ) return null;
  }
  // REA-77 (#443): an area with no template placed (REA-17) acts on the creature the reaction is aimed at — the message carries it as
  // its only target (`givenTargets`, §104) instead of waiting for a template that never comes. No creature designated: unchanged.
  const given = (!option.template && activity.target?.template?.type) ? (selfToken ?? (target ? await fromUuid(target) : null)) : null;
  const givenTargets = targetDescriptors(given);
  const results = await activity.use({ [MODULE_ID]: { confirmed: true }, ...(option.template ? {} : { create: { measuredTemplate: false } }),
    ...(option.consume === false ? { consume: false } : {}), ...(option.usage ?? {}),
    ...(aimed ? { subsequentActions: false } : {}) }, { configure: false }, {
    data: { ...(givenTargets ? { system: { targets: givenTargets } } : {}),
      flags: { [MODULE_ID]: { cost: option.free ? "free" : (option.cost ?? "reaction"), reaction: !option.cost, ...(option.reduce ? { reduceOnly: true } : {}),
      ...(payer ? { reactor: actor.uuid } : {}), ...(givenTargets ? { givenTargets: true } : {}), ...(option.flags ?? {}) } } }
  });
  if ( results && aimed ) activity.rollAttack({}, {}, { data: { system: { origin: results.message?.id, targets: aimed } } });
  // §24 : Parade — le jet de l'activité (un soin dans les données, que le moteur n'applique pas : `reduceOnly`) est le montant retiré
  // aux dégâts de l'attaque. dnd5e lance ce jet de lui-même à l'utilisation (heal.mjs:60) ; on l'attend un peu.
  // Heroes of Faerun F5 brick 1: a spell cast with a slot whose reduction the Core rolls (Backlash), then its follow-up question.
  let reduce = (results && option.reduceFormula) ? Math.max(0, await rollInClear(actor, option.reduceFormula, "DND5ECOMBAT.Reduction", option.name)) : 0;
  if ( results && option.then ) await slotFollowUp(actor, option, target);
  if ( results && option.reduce && !option.reduceFormula ) {
    const usage = results.message?.id;
    for ( let waited = 0; usage && !reduce && (waited < 8000); waited += 200 ) {
      const roll = game.messages.contents.findLast(m => ["healing", "damage"].includes(m.type) && (m._source.system?.origin === usage));
      reduce = Math.max(0, (roll?.rolls ?? []).reduce((sum, r) => sum + (r.total ?? 0), 0));
      if ( !reduce ) await new Promise(resolve => setTimeout(resolve, 200));
    }
    // §31 : le bonus que la règle ajoute au jet des données (Endurance de la pierre : + Constitution).
    if ( reduce && option.reduceBonus ) {
      try { reduce += Number(Roll.safeEval(Roll.replaceFormulaData(option.reduceBonus, actor.getRollData()))) || 0; }
      catch(err) { logQuiet(err); /* formule illisible : le jet seul */ }
    }
  }
  // §33 : Mots cinglants — le dé retiré au jet d'attaque (runtime/engine/reactions.mjs l'ajoute à la CA pour rejuger) ; §36 : Présage cosmique,
  // Fortune — le dé ajouté au jet d'attaque de l'allié.
  // Arcana lot 9 (6b): with a summon reacting for its summoner, the dice are the summoner's (Intercept Attack: its Proficiency Bonus).
  const roller = payer ?? actor;
  const penalty = (results && option.penalty) ? await rollInClear(roller, option.penalty, "DND5ECOMBAT.Penalite", option.name) : 0;
  const bonus = (results && option.bonus) ? await rollInClear(roller, option.bonus, "DND5ECOMBAT.Bonus", option.name) : 0;
  // §66 : contresort à la manière de 2014 (`counter`) — c'est celui qui contre qui fait son test, ici, avec ses dés ; la porte
  // (runtime/engine/gates.mjs) lit la réponse au lieu d'attendre une sauvegarde du lanceur.
  const counter = (results && (castLevel !== null)) ? await resolveCounter(actor, activity.item, castLevel) : null;
  return results ? { counter, reduce, reduceTypes: option.damageTypes ?? null, penalty, bonus, disadvantage: option.disadvantage === true,
    grantsAdvantage: option.grantsAdvantage === true, rerollKeep: (option.rerollKeep === "lower") ? "lower" : null, used: option.activity, name: option.name, message: results.message?.id ?? null, halve: option.halve === true,
    resist: option.resist === true, resistEffect: option.resistEffect ?? null, resistType: option.resistType ?? null,
    uncrit: option.uncrit === true, miss: option.miss === true, missIfSourceFails: option.missIfSourceFails === true, deflect: option.deflect === true,
    withdraw: Number(option.withdraw) || null, strike: ["ranged", "melee"].includes(option.strike) ? option.strike : null, reroll: option.reroll === true, absorb: option.absorb === true, interpose: option.interpose === true,
    endCondition: option.endCondition === true, cancel: option.cancel === true,
    cancelForSelf: option.cancelForSelf ? { ifSourceFails: option.cancelForSelf.ifSourceFails === true } : null, intercept: option.intercept === true, redirect: option.redirect === true,
    // Arcana bench C6: Curving Shot's new attack (runtime/engine/reactions.mjs reads `answer.retarget`; the answer used to leave it out).
    retarget: option.retarget ? { within: option.retarget.within, units: option.retarget.units } : null,
    inspire: option.inspire ? { within: option.inspire.within, units: option.inspire.units, perceives: option.inspire.perceives === true } : null,
    explode: (typeof option.explode === "string") ? option.explode : null } : null;
}

/** Arcana lot 9 (6b): was this actor summoned by the actor of that uuid (`flags.dnd5e.summon.origin`: an item of the summoner)? */
export function summonedBy(actor, summonerUuid) {
  const item = summonItemOfActor(actor);
  return !!item?.actor && (item.actor.uuid === summonerUuid) && (item.actor !== actor);
}

/** §88 : dépense ce que l'activité consomme d'utilisations d'items (Riposte : un dé de supériorité), sans l'utiliser. */
export async function payWithoutUse(activity) {
  for ( const t of activity.consumption?.targets ?? [] ) {
    if ( t.type !== "itemUses" ) continue;
    const item = t.target ? activity.actor?.items.get(t.target) : activity.item;
    if ( !item?.system.uses?.max ) continue;
    const cost = Number(t.value) || 1;
    await spendItemUses(item, cost);
  }
}

/** §88 : la formule de la première part de dégâts de l'activité, lue avec les données de l'acteur (« @scale…die » → « 1d8 »). */
function riderFormula(activity) {
  const part = activity?.damage?.parts?.[0];
  if ( !part ) return null;
  const raw = part.custom?.enabled ? part.custom.formula : (part.number && part.denomination ? `${part.number}d${part.denomination}` : null);
  return raw ? Roll.replaceFormulaData(raw, activity.getRollData?.() ?? activity.actor?.getRollData() ?? {}) : null;
}

/** Un dé de réaction lancé en clair (sa carte dans le chat) ; son total, 0 si la formule est illisible. */
export async function rollInClear(actor, formula, flavorKey, item) {
  try {
    const roll = await new Roll(formula, actor.getRollData()).evaluate();
    await roll.toMessage({ speaker: ChatMessage.implementation.getSpeaker({ actor }), flavor: game.i18n.format(flavorKey, { item }) });
    return roll.total;
  } catch(err) {
    console.warn(`${MODULE_ID} | ${item}: unreadable die`, err);
    return 0;
  }
}

/**
 * CA actuelle d'un token, comme le système la décrit sur un message d'attaque (targets-field.mjs:38).
 * §624: `sheet` — the sheet's AC even under the Total Cover status: the verdict judged this target through a cover condition
 * ("No cover" stacked on it, or a forced attack) and keeps its own cover bonus.
 */
export async function currentAc(tokenUuid, { sheet=false }={}) {
  const actor = (await fromUuid(tokenUuid))?.actor;
  if ( !actor ) return null;
  return (!sheet && actor.statuses.has("coverTotal")) ? null : actor.system.attributes?.ac?.value ?? null;
}
