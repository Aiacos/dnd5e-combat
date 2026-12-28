/**
 * What the conditions (2024 rules) change to a roll, when it depends on TWO creatures or on the situation. Pure functions, no
 * dependency on Foundry.
 *
 * One owner per effect. What dnd5e 6 itself applies to the bearer's own rolls is not done again here: ability checks (Poisoned, Heavily
 * Encumbered), saving throws (Restrained, Dodging, Heavily Encumbered), Exhaustion's penalty, Initiative. Its table
 * (`CONFIG.DND5E.conditionEffects`) also lists who has Disadvantage on ATTACK rolls, but no code of dnd5e reads those two entries
 * (6.1.2, #491): the engine applies them, read by the adapter (`attackConditionsOf`) and given here as `attackerConditions`. The
 * attacker's conditions absent from that table (Restrained, Prone, Blinded, Frightened) are listed below.
 */

import { dodgeLost } from "../turn/dodge.mjs";

/** États de l'attaquant qui lui donnent un désavantage à l'attaque. */
const ATTACKER_DISADVANTAGE = ["blinded", "frightened", "prone", "restrained"];
/** États de l'attaquant qui lui donnent un avantage à l'attaque. */
const ATTACKER_ADVANTAGE = ["invisible"];
/** États de la cible qui donnent un avantage à qui l'attaque. */
const TARGET_ADVANTAGE = ["blinded", "paralyzed", "petrified", "restrained", "stunned", "unconscious"];
/** États de la cible qui donnent un désavantage à qui l'attaque. */
const TARGET_DISADVANTAGE = ["invisible", "dodging"];
/** États qui font échouer d'office les sauvegardes de Force et de Dextérité. */
const AUTO_FAIL_SAVE = ["paralyzed", "petrified", "stunned", "unconscious"];
/** États qui transforment en coup critique toute attaque qui touche à 5 ft ou moins. */
const AUTO_CRITICAL = ["paralyzed", "unconscious"];

/**
 * @typedef {object} Reason
 * @property {"attacker"|"target"|"situation"|"content"} who
 * @property {string} key  Identifiant d'état dnd5e, clé de situation ("longRange", "closeCombat", "proneFar"),
 *                         ou, pour "content", le nom de l'item qui le déclare (SPEC §16, B6).
 */

/**
 * États que la VISION subsume quand on sait qui voit qui (règles 2024, « attaquants et cibles non
 * vus ») : Aveuglé et Invisible ne valent que par ce qu'ils font voir ou non — et une vision
 * aveugle voit un invisible. Sans faits de vision, ces états gardent leur effet forfaitaire.
 */
const SUBSUMED_BY_VISION = ["blinded", "invisible"];

/**
 * Sources d'avantage et de désavantage d'une attaque contre UNE cible.
 * @param {object} context
 * @param {string[]} context.attacker       États de l'attaquant.
 * @param {string[]} context.target         États de la cible.
 * @param {boolean} context.adjacent        La cible est à 5 ft ou moins.
 * @param {boolean} context.ranged          Attaque à distance (arme à distance, arme lancée, sort à distance).
 * @param {boolean} [context.longRange]     Cible au-delà de la portée normale.
 * @param {boolean} [context.closeCombat]   Un ennemi valide se tient à 5 ft de l'attaquant.
 * @param {{attackerSees: boolean, targetSees: boolean}|null} [context.vision]
 *        Qui voit qui, si on le sait (P1) : attaquer sans voir = désavantage, attaquer sans être vu = avantage.
 * @param {boolean|null} [context.grappledElsewhere]
 *        Agrippé (règle 2024) : désavantage aux attaques contre toute cible autre que celui qui agrippe.
 *        true = l'attaquant est agrippé et la cible n'est pas son agrippeur ; null = inconnu (pas de désavantage).
 * @param {boolean} [context.helped]
 *        Soutien (2024) : un allié de l'attaquant a distrait la cible — avantage.
 * @param {boolean} [context.headlock]
 *        Faerun F8: the target is Grappled by an ally of the attacker (not the attacker) who has Headlock — advantage.
 * @param {string|null} [context.flankedWith]
 *        Prise en tenaille (§369, règle optionnelle) : le nom de l'allié qui se tient de l'autre côté de la cible — avantage au
 *        corps à corps. null : pas de tenaille (ou règle désactivée).
 * @param {"off"|"advantage"|"bonus"} [context.flankingMode]
 *        The flanking rule in force: only "advantage" gives Advantage ("bonus" gives a flat +2, see `flankingAttackBonus`).
 * @param {boolean|null} [context.frightenedSourceSeen]
 *        Effrayé : « tant que la source de la peur est en vue ». false = aucune source connue n'est
 *        en vue, l'état ne gêne pas l'attaque ; null = source inconnue ou non jugée, l'état s'applique.
 * @param {string[]} [context.attackerConditions]
 *        The attacker's conditions dnd5e lists as giving Disadvantage on this attack roll (#491: Poisoned, Heavily Encumbered…).
 * @param {{advantage?: string[], disadvantage?: string[]}} [context.declared]
 *        Ce que le contenu déclare (§16, B6 : Lueurs féeriques, Tactique de meute…), par nom d'item.
 * @returns {{advantage: Reason[], disadvantage: Reason[]}}
 */
export function attackModifiers({ attacker, target, adjacent, ranged, longRange=false, closeCombat=false, vision=null, frightenedSourceSeen=null, grappledElsewhere=null, helped=false, flankedWith=null, flankingMode="advantage", declared=null, elusive=false, untrainedArmor=false, heavyTooWeak=false, headlock=false, attackerConditions=[] }) {
  const advantage = (declared?.advantage ?? []).map(key => ({ who: "content", key }));
  const disadvantage = (declared?.disadvantage ?? []).map(key => ({ who: "content", key }));
  const kept = key => !vision || !SUBSUMED_BY_VISION.includes(key);
  for ( const key of ATTACKER_ADVANTAGE ) if ( attacker.includes(key) && kept(key) ) advantage.push({ who: "attacker", key });
  for ( const key of ATTACKER_DISADVANTAGE ) {
    if ( !attacker.includes(key) || !kept(key) ) continue;
    if ( (key === "frightened") && (frightenedSourceSeen === false) ) continue;
    disadvantage.push({ who: "attacker", key });
  }
  // A condition already counted above keeps its own rule (Frightened's source, Blinded and sight): never named twice.
  disadvantage.push(...attackerConditionReasons(attackerConditions.filter(key => !ATTACKER_DISADVANTAGE.includes(key))));
  for ( const key of TARGET_ADVANTAGE ) if ( target.includes(key) && kept(key) ) advantage.push({ who: "target", key });
  for ( const key of TARGET_DISADVANTAGE ) {
    if ( !target.includes(key) || !kept(key) ) continue;
    // Esquive (2024) : désavantage seulement si la cible voit l'attaquant.
    if ( (key === "dodging") && vision && !vision.targetSees ) continue;
    // §728 (#395): lost while Incapacitated or at Speed 0 (the conditions only; a Speed set to 0 otherwise: the budget, runtime).
    if ( (key === "dodging") && dodgeLost({ statuses: target }) ) continue;
    disadvantage.push({ who: "target", key });
  }
  if ( vision ) {
    if ( !vision.attackerSees ) disadvantage.push({ who: "target", key: "unseen" });
    if ( !vision.targetSees ) advantage.push({ who: "attacker", key: "unseen" });
  }
  if ( grappledElsewhere === true ) disadvantage.push({ who: "attacker", key: "grappled" });
  if ( helped === true ) advantage.push({ who: "situation", key: "helped" });
  // Faerun F8 (Street Justice, Headlock): the target is Grappled by an ally of the attacker whose feat gives its allies Advantage.
  if ( headlock === true ) advantage.push({ who: "situation", key: "headlock" });
  // §369 : prise en tenaille (règle optionnelle du DMG 2014, réglage `flanking`) — le nom de l'allié qui prend la cible à revers.
  if ( flankedWith && !ranged && (flankingMode === "advantage") ) advantage.push({ who: "situation", key: "flanking", ally: String(flankedWith) });
  // À terre : avantage pour qui est au contact, désavantage pour tous les autres.
  if ( target.includes("prone") ) (adjacent ? advantage : disadvantage).push({ who: "target", key: adjacent ? "prone" : "proneFar" });
  if ( ranged && longRange ) disadvantage.push({ who: "situation", key: "longRange" });
  if ( ranged && closeCombat ) disadvantage.push({ who: "situation", key: "closeCombat" });
  // §214 : armure portée sans formation — Désavantage aux attaques de Force ou de Dextérité.
  if ( untrainedArmor ) disadvantage.push({ who: "situation", key: "untrainedArmor" });
  // O5a (§339) : arme Lourde maniée sans 13 en Force (corps à corps) ou en Dextérité (distance).
  if ( heavyTooWeak ) disadvantage.push({ who: "situation", key: "heavyWeapon" });
  // §20 : Insaisissable — « aucun jet d'attaque ne peut avoir l'Avantage contre vous » : les raisons d'avantage ne comptent plus.
  if ( elusive ) return { advantage: [], disadvantage };
  return { advantage, disadvantage };
}

/** The Disadvantage reasons of the attacker's own conditions: no target is needed to judge them. */
export const attackerConditionReasons = conditions => conditions.map(key => ({ who: "attacker", key }));

/**
 * Le mode du jet : dès qu'il y a au moins un avantage ET un désavantage, ils s'annulent tous,
 * quel que soit leur nombre.
 * @returns {1|0|-1}
 */
export function netMode({ advantage, disadvantage }) {
  if ( advantage.length && !disadvantage.length ) return 1;
  if ( disadvantage.length && !advantage.length ) return -1;
  return 0;
}

/**
 * Plusieurs cibles, un seul jet : on ne tranche que si toutes les cibles donnent le même mode.
 * @param {Array<{advantage: Reason[], disadvantage: Reason[]}>} perTarget
 * @returns {{mode: 1|0|-1, agreed: boolean}}
 */
export function combineTargets(perTarget) {
  const modes = new Set(perTarget.map(netMode));
  if ( modes.size <= 1 ) return { mode: perTarget.length ? netMode(perTarget[0]) : 0, agreed: true };
  return { mode: 0, agreed: false };
}

/**
 * §480 : le Désavantage décidé par le moteur, écarté à la main au moment du jet (Discord, Archibald, 2026-11-13). dnd5e laisse le joueur
 * choisir : la touche d'Avantage (Alt) le combine au Désavantage (les deux : jet normal, D20Roll.applyKeybindings), le bouton « Avantage »
 * ou « Normal » de la fenêtre de jet le remplace (D20RollConfigurationDialog#_finalizeConfig). Ni l'un ni l'autre ne pose
 * `options.advantage` : une vraie source d'Avantage (un effet, le moteur) le pose, et alors le jet normal est la règle.
 * @param {{agreed?: boolean, advantage?: object[], disadvantage?: object[]}|null} modifiers  Les raisons du moteur (flag `modifiers`).
 * @param {{advantage?: boolean, advantageMode?: number}|null} options  Les options du jet lancé.
 * @returns {"cancelled"|"replaced"|null}  Jet normal ou à l'Avantage malgré le Désavantage ; null sinon.
 */
export function manualModeOverride(modifiers, options) {
  if ( !modifiers?.agreed || !modifiers.disadvantage?.length || modifiers.advantage?.length ) return null;
  if ( !options || options.advantage ) return null;
  if ( options.advantageMode === 1 ) return "replaced";
  if ( options.advantageMode === 0 ) return "cancelled";
  return null;
}

/** Une attaque qui touche cette cible est-elle d'office un coup critique ? */
export function isAutoCritical(targetStatuses, adjacent) {
  return adjacent && AUTO_CRITICAL.some(s => targetStatuses.includes(s));
}

/**
 * L'état qui fait échouer d'office cette sauvegarde, ou null.
 * @param {string[]} statuses
 * @param {string} ability  Caractéristique de la sauvegarde ("str", "dex"…).
 */
export function autoFailSave(statuses, ability) {
  if ( !["str", "dex"].includes(ability) ) return null;
  return AUTO_FAIL_SAVE.find(s => statuses.includes(s)) ?? null;
}

/** États qui rendent impossible un sort à composante verbale (Silence 2024 : lancer un tel sort y est impossible). */
const NO_VERBAL = ["silenced"];

/**
 * L'état qui empêche de lancer ce sort, ou null. Seule la composante verbale est en cause : un sort
 * lancé par un objet qui en dispense (activité « cast », dnd5e 6 `documents/activity/cast.mjs:171-174`) passe.
 * @param {string[]} statuses
 * @param {{spell: boolean, verbal: boolean}} use  L'item utilisé est-il un sort, et garde-t-il sa composante V ?
 */
export function verbalSpellBlocked(statuses, { spell, verbal }) {
  if ( !spell || !verbal ) return null;
  return NO_VERBAL.find(s => statuses.includes(s)) ?? null;
}

/** États qui neutralisent (règles 2024 : Neutralisé, et les états qui l'entraînent). */
export const INCAPACITATING = Object.freeze(["incapacitated", "paralyzed", "petrified", "stunned", "unconscious", "dead"]);

/**
 * Cette créature, à 5 ft de l'attaquant, lui donne-t-elle le désavantage à une attaque à distance ? (PHB 2024 « Attaques à
 * distance en combat rapproché » : « un ennemi qui vous voit et qui ne subit pas l'état Neutralisé ».) Un mort ne gêne
 * personne ; `seesAttacker` null (vision hors service) : on ne sait pas, elle gêne.
 * @param {{hostile: boolean, statuses: string[], dead?: boolean, seesAttacker?: boolean|null}} other
 */
export function hampersRangedAttack({ hostile, statuses, dead=false, seesAttacker=null }) {
  if ( !hostile || dead ) return false;
  if ( INCAPACITATING.some(s => statuses.includes(s)) ) return false;
  return seesAttacker !== false;
}

/**
 * Une empoignade tient-elle encore ? (règle 2024) Elle cesse si l'agrippeur est neutralisé ou si la
 * distance entre lui et la cible dépasse la portée de l'empoignade.
 * @param {object} context
 * @param {string[]} context.grapplerStatuses  États de l'agrippeur.
 * @param {boolean} context.withinReach        La cible est-elle encore à portée de l'empoignade ?
 */
export function grappleHolds({ grapplerStatuses, withinReach }) {
  if ( INCAPACITATING.some(s => grapplerStatuses.includes(s)) ) return false;
  return withinReach;
}

/* -------------------------------------------- */
/*  §17.3 : ce que les états interdisent        */
/* -------------------------------------------- */

/**
 * Neutralisé (2024) : « vous ne pouvez effectuer aucune action, action Bonus ni Réaction ». Aussi pour les états qui
 * l'entraînent (Étourdi, Paralysé, Pétrifié, Inconscient) et Mort.
 * §409 : aussi pour tout sort lancé (`castsSpell` : rituel, sort d'une minute ou plus) et toute activité longue (`longActivation` :
 * minute, heure, jour).
 * §821: a legendary action too (`legendary`), though it costs nothing of the turn budget (Monster Manual 2024, "Parts of a Stat Block").
 * @param {{statuses: string[], cost: string|null, castsSpell?: boolean, longActivation?: boolean, legendary?: boolean}} use  États de l'utilisateur, coût.
 * @returns {string[]}  ["incapacitated"], ["incapacitatedCasting"] (sort ou activité longue sans coût d'action), ou [].
 */
export function conditionUseIssues({ statuses, cost, noReactions=false, actionOrBonus=false, budget=null, castsSpell=false, longActivation=false,
  legendary=false }) {
  // §409 (issue #44) : lancer un sort (rituel ou temps d'incantation d'une minute ou plus compris) ou une activité longue demande d'agir,
  // tour après tour — un Neutralisé ne le peut pas, quel que soit le coût lu.
  const acting = ["action", "bonus", "reaction"].includes(cost);
  if ( !acting && !castsSpell && !longActivation && !legendary ) return [];
  if ( INCAPACITATING.some(s => statuses.includes(s)) ) return [(acting || (legendary && !castsSpell)) ? "incapacitated" : "incapacitatedCasting"];
  if ( !acting ) return [];
  // §16.47 : « ne peut pas prendre de Réaction » (Tentacules de Hadar).
  if ( (cost === "reaction") && noReactions ) return ["noReactions"];
  // §77 : « une action ou une action Bonus lors de son tour, pas les deux » (Nuage fétide du Dretch, Lenteur) — l'autre déjà dépensée.
  if ( actionOrBonus && budget ) {
    const actionTaken = (budget.action < 1) || ((budget.attacks?.used ?? 0) > 0);
    if ( ((cost === "action") && (budget.bonus < 1)) || ((cost === "bonus") && actionTaken) ) return ["actionOrBonus"];
  }
  return [];
}

/**
 * Charmé (2024) : « vous ne pouvez pas attaquer celui qui vous a charmé ni le cibler avec une capacité infligeant des
 * dégâts ou un effet magique ».
 * @param {{attack: boolean, damage: boolean, magical: boolean}} use
 */
export function forbiddenAgainstCharmer({ attack, damage, magical }) {
  return !!(attack || damage || magical);
}

/**
 * « Une créature que vous pouvez voir » dans la description (anglais, ou français du PHB-fr : « une créature que vous
 * voyez », « parmi celles que vous voyez »). Un point ou un espace que l'on voit ne compte pas : seule la cible compte.
 */
const SIGHT_PATTERN = /\b(?:creatures?|targets?|one|ones)\b[^.<]{0,40}\b(?:that )?you can see\b|\b(?:cr[ée]atures?|cibles?|celles|ceux)\b[^.<]{0,40}\bque vous (?:voyez|pouvez voir)\b/i;
export function requiresSight(text) {
  return SIGHT_PATTERN.test(String(text ?? ""));
}

/**
 * Effrayé (2024) : « vous ne pouvez pas vous rapprocher volontairement de la source de votre peur ». Un point du chemin
 * plus proche de la source que le départ suffit.
 * @param {number} start      Distance à la source au départ.
 * @param {number[]} steps    Distance à la source à chaque point du chemin.
 */
export function movesCloser(start, steps) {
  return steps.some(d => d < start - 1e-6);
}

/* -------------------------------------------- */
/*  §16.47 : règles de sorts                    */
/* -------------------------------------------- */

/**
 * Ce qu'une utilisation fait cesser parmi les effets `breaksOn` de son auteur : un jet d'attaque (au jet), une utilisation
 * à dégâts, un sort. Une attaque ne compte qu'au jet (l'invisibilité profite au jet lui-même).
 * @param {{attack: boolean, damage: boolean, spell: boolean}} use
 * @returns {string[]}  Les moments atteints.
 */
export function breakMoments({ attack, damage, spell }) {
  const out = [];
  if ( attack ) out.push("attack");
  if ( damage ) out.push("damage");
  if ( spell ) out.push("spell");
  return out;
}

/**
 * §438 : les moments qui font cesser un effet d'item — ceux de l'item entier (`breaksOn`), plus ceux de l'activité qui l'a posé
 * (`breaksOnActivity`), quand elle est connue.
 * @param {object} entry              L'entrée de contenu de l'item d'origine.
 * @param {string|null} activityId    L'activité qui a posé l'effet.
 * @returns {string[]}
 */
export function effectBreakMoments(entry, activityId=null) {
  const out = new Set(entry?.breaksOn ?? []);
  for ( const m of ((activityId && entry?.breaksOnActivity?.[activityId]) || []) ) out.add(m);
  return [...out];
}

/**
 * Mind Sliver against a concentrating target (Discord, 2026-12-06): an effect that ends on its bearer's next saving throw (`breaksOn`
 * or `breaksOnActivity` "save") is placed before the damage of the same activity. dnd5e asks for the Concentration save as soon as the
 * damage lands and the engine rolls it at once: placed after, the effect raced that save (missing from it, or consumed by it unseen).
 * `effectsFirst` (Aid, §303) asks the same order for another reason.
 * @param {object} entry  The content entry of the activity's item.
 * @returns {boolean}
 */
export function effectsBeforeDamage(entry) {
  if ( entry?.effectsFirst === true ) return true;
  if ( (entry?.breaksOn ?? []).includes("save") ) return true;
  return Object.values(entry?.breaksOnActivity ?? {}).some(moments => (moments ?? []).includes("save"));
}

/**
 * The effects a saving throw consumes (`breaksOn: ["save"]`) are those its bearer already carried when that save began — never the one
 * the save itself places (Mind Sliver's own Intelligence save). `present`: the ids read when the roll started, on the rolling client
 * (`dnd5e.preRollSavingThrowV2`); none read: every effect counts. Replaces a comparison of the server's `_stats.createdTime` with the
 * client's clock, which a few hundred milliseconds of clock skew defeated when the save followed the effect closely (a Concentration
 * save right after Mind Sliver's damage).
 * @param {string} effectId
 * @param {Set<string>|null} present
 * @returns {boolean}
 */
export function presentAtSaveStart(effectId, present) {
  return !present || present.has(effectId);
}

/** Les états de `cures` que la cible porte vraiment. */
export function curable(statuses, cures) {
  return (cures ?? []).filter(s => statuses.includes(s));
}

/** « Si vous ou vos alliés la combattez » : la cible est en combat, hostile au lanceur. */
export function fightingAdvantage({ targetInCombat, hostile }) {
  return !!(targetInCombat && hostile);
}

/**
 * Réussite ou échec d'office d'une sauvegarde selon le type de la créature (`saveAutoSuccess.types`, `saveAutoFail.types`) :
 * Pétrification — une Créature artificielle réussit ; Flétrissement — une Plante rate. L'échec d'office prime s'il y a les deux.
 * @param {{success?: string[], fail?: string[]}} rules  les types déclarés par l'item
 * @param {string|null|undefined} type                   le type de la créature
 * @returns {{autoFail: string}|{autoSucceed: string}|null}  la raison, au format `type:<type>`
 */
export function typeAutoSave({ success=[], fail=[] }={}, type) {
  if ( !type ) return null;
  if ( (fail ?? []).includes(type) ) return { autoFail: `type:${type}` };
  if ( (success ?? []).includes(type) ) return { autoSucceed: `type:${type}` };
  return null;
}

/**
 * Evasion (§20) and where it comes from: an item the creature owns (`evasion: true`, Rogue, Monk), or — Arcana family 2 — an
 * effect it bears that an `evasion: "effect"` item placed (its own effect or an aura copy: Aura of Evasion). Either way, not while
 * Incapacitated ("a creature with the Incapacitated condition doesn't gain any benefit").
 * @param {{statuses?: string[], items?: Array<true|string|undefined>, effects?: Array<true|string|undefined>}} facts
 *   `items`: the `evasion` rule of each item owned; `effects`: the `evasion` rule of the item each active effect comes from.
 * @returns {boolean}
 */
export function hasEvasion({ statuses=[], items=[], effects=[] }={}) {
  if ( statuses.some(s => INCAPACITATING.includes(s)) ) return false;
  return items.includes(true) || effects.includes("effect");
}
