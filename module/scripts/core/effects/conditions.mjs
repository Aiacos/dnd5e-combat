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

/** Attacker conditions that give it Disadvantage on the attack. */
const ATTACKER_DISADVANTAGE = ["blinded", "frightened", "prone", "restrained"];
/** Attacker conditions that give it Advantage on the attack. */
const ATTACKER_ADVANTAGE = ["invisible"];
/** Target conditions that give Advantage to whoever attacks it. */
const TARGET_ADVANTAGE = ["blinded", "paralyzed", "petrified", "restrained", "stunned", "unconscious"];
/** Target conditions that give Disadvantage to whoever attacks it. */
const TARGET_DISADVANTAGE = ["invisible", "dodging"];
/** Conditions that automatically fail Strength and Dexterity saving throws. */
const AUTO_FAIL_SAVE = ["paralyzed", "petrified", "stunned", "unconscious"];
/** Conditions that turn any attack that hits from 5 ft or less into a Critical Hit. */
const AUTO_CRITICAL = ["paralyzed", "unconscious"];

/**
 * @typedef {object} Reason
 * @property {"attacker"|"target"|"situation"|"content"} who
 * @property {string} key  dnd5e condition identifier, situation key ("longRange", "closeCombat", "proneFar"),
 *                         or, for "content", the name of the item that declares it (SPEC §16, B6).
 */

/**
 * Conditions that VISION subsumes when we know who sees whom (2024 rules, "unseen attackers and
 * targets"): Blinded and Invisible are worth only what they let one see or not — and Blindsight
 * sees an invisible creature. Without vision facts, these conditions keep their flat effect.
 */
const SUBSUMED_BY_VISION = ["blinded", "invisible"];

/**
 * Sources of Advantage and Disadvantage for an attack against ONE target.
 * @param {object} context
 * @param {string[]} context.attacker       Conditions of the attacker.
 * @param {string[]} context.target         Conditions of the target.
 * @param {boolean} context.adjacent        The target is within 5 ft.
 * @param {boolean} context.ranged          Ranged attack (ranged weapon, thrown weapon, ranged spell).
 * @param {boolean} [context.longRange]     Target beyond normal range.
 * @param {boolean} [context.closeCombat]   A valid enemy stands within 5 ft of the attacker.
 * @param {{attackerSees: boolean, targetSees: boolean}|null} [context.vision]
 *        Who sees whom, if known (P1): attacking without seeing = Disadvantage, attacking without being seen = Advantage.
 * @param {boolean|null} [context.grappledElsewhere]
 *        Grappled (2024 rule): Disadvantage on attacks against any target other than the creature grappling it.
 *        true = the attacker is Grappled and the target is not its grappler; null = unknown (no Disadvantage).
 * @param {boolean} [context.helped]
 *        Help (2024): an ally of the attacker has distracted the target — Advantage.
 * @param {boolean} [context.headlock]
 *        Faerun F8: the target is Grappled by an ally of the attacker (not the attacker) who has Headlock — advantage.
 * @param {string|null} [context.flankedWith]
 *        Flanking (§369, optional rule): the name of the ally standing on the other side of the target — Advantage on
 *        melee attacks. null: no flanking (or rule disabled).
 * @param {"off"|"advantage"|"bonus"} [context.flankingMode]
 *        The flanking rule in force: only "advantage" gives Advantage ("bonus" gives a flat +2, see `flankingAttackBonus`).
 * @param {boolean|null} [context.frightenedSourceSeen]
 *        Frightened: "while the source of the fear is in line of sight". false = no known source is
 *        in sight, the condition does not hinder the attack; null = source unknown or not judged, the condition applies.
 * @param {string[]} [context.attackerConditions]
 *        The attacker's conditions dnd5e lists as giving Disadvantage on this attack roll (#491: Poisoned, Heavily Encumbered…).
 * @param {{advantage?: string[], disadvantage?: string[]}} [context.declared]
 *        What the content declares (§16, B6: Faerie Fire, Pack Tactics…), by item name.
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
    // Dodge (2024): Disadvantage only if the target sees the attacker.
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
  // §369: Flanking (optional rule of the 2014 DMG, setting `flanking`) — the name of the ally who catches the target from behind.
  if ( flankedWith && !ranged && (flankingMode === "advantage") ) advantage.push({ who: "situation", key: "flanking", ally: String(flankedWith) });
  // Prone: Advantage for whoever is adjacent, Disadvantage for all the others.
  if ( target.includes("prone") ) (adjacent ? advantage : disadvantage).push({ who: "target", key: adjacent ? "prone" : "proneFar" });
  if ( ranged && longRange ) disadvantage.push({ who: "situation", key: "longRange" });
  if ( ranged && closeCombat ) disadvantage.push({ who: "situation", key: "closeCombat" });
  // §214: armor worn without training — Disadvantage on Strength or Dexterity attacks.
  if ( untrainedArmor ) disadvantage.push({ who: "situation", key: "untrainedArmor" });
  // O5a (§339): Heavy weapon wielded without 13 in Strength (melee) or in Dexterity (ranged).
  if ( heavyTooWeak ) disadvantage.push({ who: "situation", key: "heavyWeapon" });
  // §20: Elusive — "no attack roll can have Advantage against you": the reasons for Advantage no longer count.
  if ( elusive ) return { advantage: [], disadvantage };
  return { advantage, disadvantage };
}

/** The Disadvantage reasons of the attacker's own conditions: no target is needed to judge them. */
export const attackerConditionReasons = conditions => conditions.map(key => ({ who: "attacker", key }));

/**
 * The roll's mode: as soon as there is at least one Advantage AND one Disadvantage, they all cancel out,
 * whatever their number.
 * @returns {1|0|-1}
 */
export function netMode({ advantage, disadvantage }) {
  if ( advantage.length && !disadvantage.length ) return 1;
  if ( disadvantage.length && !advantage.length ) return -1;
  return 0;
}

/**
 * Several targets, one roll: we only decide if all the targets give the same mode.
 * @param {Array<{advantage: Reason[], disadvantage: Reason[]}>} perTarget
 * @returns {{mode: 1|0|-1, agreed: boolean}}
 */
export function combineTargets(perTarget) {
  const modes = new Set(perTarget.map(netMode));
  if ( modes.size <= 1 ) return { mode: perTarget.length ? netMode(perTarget[0]) : 0, agreed: true };
  return { mode: 0, agreed: false };
}

/**
 * §480: the Disadvantage decided by the engine, dismissed by hand at the moment of the roll (Discord, Archibald, 2026-11-13).
 * dnd5e lets the player choose: the Advantage key (Alt) combines it with the Disadvantage (both: normal roll,
 * D20Roll.applyKeybindings), the "Advantage" or "Normal" button of the roll window replaces it
 * (D20RollConfigurationDialog#_finalizeConfig). Neither sets
 * `options.advantage`: a real source of Advantage (an effect, the engine) sets it, and then the normal roll is the rule.
 * @param {{agreed?: boolean, advantage?: object[], disadvantage?: object[]}|null} modifiers  The engine's reasons (flag
 *   `modifiers`).
 * @param {{advantage?: boolean, advantageMode?: number}|null} options  The options of the roll made.
 * @returns {"cancelled"|"replaced"|null}  Normal roll or with Advantage despite the Disadvantage; null otherwise.
 */
export function manualModeOverride(modifiers, options) {
  if ( !modifiers?.agreed || !modifiers.disadvantage?.length || modifiers.advantage?.length ) return null;
  if ( !options || options.advantage ) return null;
  if ( options.advantageMode === 1 ) return "replaced";
  if ( options.advantageMode === 0 ) return "cancelled";
  return null;
}

/** Is an attack that hits this target automatically a Critical Hit? */
export function isAutoCritical(targetStatuses, adjacent) {
  return adjacent && AUTO_CRITICAL.some(s => targetStatuses.includes(s));
}

/**
 * The condition that automatically fails this saving throw, or null.
 * @param {string[]} statuses
 * @param {string} ability  Ability of the saving throw ("str", "dex"…).
 */
export function autoFailSave(statuses, ability) {
  if ( !["str", "dex"].includes(ability) ) return null;
  return AUTO_FAIL_SAVE.find(s => statuses.includes(s)) ?? null;
}

/** Conditions that make a spell with a verbal component impossible (Silence 2024: casting such a spell is impossible). */
const NO_VERBAL = ["silenced"];

/**
 * The condition that prevents casting this spell, or null. Only the verbal component is at issue: a spell
 * cast by an item that waives it ("cast" activity, dnd5e 6 `documents/activity/cast.mjs:171-174`) goes through.
 * @param {string[]} statuses
 * @param {{spell: boolean, verbal: boolean}} use  Is the item used a spell, and does it keep its V component?
 */
export function verbalSpellBlocked(statuses, { spell, verbal }) {
  if ( !spell || !verbal ) return null;
  return NO_VERBAL.find(s => statuses.includes(s)) ?? null;
}

/** Conditions that incapacitate (2024 rules: Incapacitated, and the conditions that cause it). */
export const INCAPACITATING = Object.freeze(["incapacitated", "paralyzed", "petrified", "stunned", "unconscious", "dead"]);

/**
 * Does this creature, 5 ft from the attacker, give it Disadvantage on a ranged attack? (2024 PHB "Ranged Attacks in Close
 * Combat": "an enemy who can see you and who isn't under the Incapacitated condition".) A dead creature hinders
 * no one; `seesAttacker` null (vision out of service): we don't know, it hinders.
 * @param {{hostile: boolean, statuses: string[], dead?: boolean, seesAttacker?: boolean|null}} other
 */
export function hampersRangedAttack({ hostile, statuses, dead=false, seesAttacker=null }) {
  if ( !hostile || dead ) return false;
  if ( INCAPACITATING.some(s => statuses.includes(s)) ) return false;
  return seesAttacker !== false;
}

/**
 * Does a grapple still hold? (2024 rule) It ends if the grappler is Incapacitated or if the
 * distance between it and the target exceeds the reach of the grapple.
 * @param {object} context
 * @param {string[]} context.grapplerStatuses  Conditions of the grappler.
 * @param {boolean} context.withinReach        Is the target still within reach of the grapple?
 */
export function grappleHolds({ grapplerStatuses, withinReach }) {
  if ( INCAPACITATING.some(s => grapplerStatuses.includes(s)) ) return false;
  return withinReach;
}

/* -------------------------------------------- */
/*  §17.3: what the conditions forbid           */
/* -------------------------------------------- */

/**
 * Incapacitated (2024): "you can't take any action, Bonus Action, or Reaction". Also for the conditions that
 * cause it (Stunned, Paralyzed, Petrified, Unconscious) and Dead.
 * §409: also for any spell cast (`castsSpell`: ritual, spell of one minute or more) and any long activity (`longActivation`:
 * minute, hour, day).
 * §821: a legendary action too (`legendary`), though it costs nothing of the turn budget (Monster Manual 2024, "Parts of a Stat Block").
 * @param {{statuses: string[], cost: string|null, castsSpell?: boolean, longActivation?: boolean, legendary?: boolean}} use  User's conditions, cost.
 * @returns {string[]}  ["incapacitated"], ["incapacitatedCasting"] (spell or long activity without action cost), or [].
 */
export function conditionUseIssues({ statuses, cost, noReactions=false, actionOrBonus=false, budget=null, castsSpell=false, longActivation=false,
  legendary=false }) {
  // §409 (issue #44): casting a spell (ritual or casting time of one minute or more included) or a long activity requires acting,
  // turn after turn — an Incapacitated creature cannot, whatever the cost read.
  const acting = ["action", "bonus", "reaction"].includes(cost);
  if ( !acting && !castsSpell && !longActivation && !legendary ) return [];
  if ( INCAPACITATING.some(s => statuses.includes(s)) ) return [(acting || (legendary && !castsSpell)) ? "incapacitated" : "incapacitatedCasting"];
  if ( !acting ) return [];
  // §16.47: "can't take a Reaction" (Arms of Hadar).
  if ( (cost === "reaction") && noReactions ) return ["noReactions"];
  // §77: "an action or a Bonus Action on its turn, not both" (Dretch's Fetid Cloud, Slow) — the other already spent.
  if ( actionOrBonus && budget ) {
    const actionTaken = (budget.action < 1) || ((budget.attacks?.used ?? 0) > 0);
    if ( ((cost === "action") && (budget.bonus < 1)) || ((cost === "bonus") && actionTaken) ) return ["actionOrBonus"];
  }
  return [];
}

/**
 * Charmed (2024): "you can't attack the charmer or target the charmer with damaging abilities or magical
 * effects".
 * @param {{attack: boolean, damage: boolean, magical: boolean}} use
 */
export function forbiddenAgainstCharmer({ attack, damage, magical }) {
  return !!(attack || damage || magical);
}

/**
 * "A creature that you can see" in the description (English, or French of the PHB-fr: "une créature que vous
 * voyez", "parmi celles que vous voyez"). A point or space that one sees does not count: only the target counts.
 */
const SIGHT_PATTERN = /\b(?:creatures?|targets?|one|ones)\b[^.<]{0,40}\b(?:that )?you can see\b|\b(?:cr[ée]atures?|cibles?|celles|ceux)\b[^.<]{0,40}\bque vous (?:voyez|pouvez voir)\b/i;
export function requiresSight(text) {
  return SIGHT_PATTERN.test(String(text ?? ""));
}

/**
 * Frightened (2024): "you can't willingly move closer to the source of your fear". One point of the path
 * closer to the source than the start is enough.
 * @param {number} start      Distance to the source at the start.
 * @param {number[]} steps    Distance to the source at each point of the path.
 */
export function movesCloser(start, steps) {
  return steps.some(d => d < start - 1e-6);
}

/* -------------------------------------------- */
/*  §16.47: spell rules                         */
/* -------------------------------------------- */

/**
 * What a use ends among the `breaksOn` effects of its author: an attack roll (at the roll), a use
 * with damage, a spell. An attack only counts at the roll (invisibility benefits the roll itself).
 * @param {{attack: boolean, damage: boolean, spell: boolean}} use
 * @returns {string[]}  The moments reached.
 */
export function breakMoments({ attack, damage, spell }) {
  const out = [];
  if ( attack ) out.push("attack");
  if ( damage ) out.push("damage");
  if ( spell ) out.push("spell");
  return out;
}

/**
 * §438: the moments that end an item's effect — those of the whole item (`breaksOn`), plus those of the activity that placed it
 * (`breaksOnActivity`), when known.
 * @param {object} entry              The content entry of the original item.
 * @param {string|null} activityId    The activity that placed the effect.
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

/** The conditions of `cures` that the target really has. */
export function curable(statuses, cures) {
  return (cures ?? []).filter(s => statuses.includes(s));
}

/** "If you or your allies are fighting it": the target is in combat, hostile to the caster. */
export function fightingAdvantage({ targetInCombat, hostile }) {
  return !!(targetInCombat && hostile);
}

/**
 * Automatic success or failure of a saving throw according to the creature's type (`saveAutoSuccess.types`, `saveAutoFail.types`):
 * Flesh to Stone — a Construct succeeds; Blight — a Plant fails. The automatic failure takes precedence if both apply.
 * @param {{success?: string[], fail?: string[]}} rules  the types declared by the item
 * @param {string|null|undefined} type                   the creature's type
 * @returns {{autoFail: string}|{autoSucceed: string}|null}  the reason, in the format `type:<type>`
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
