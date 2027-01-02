/**
 * The turn as seen from dnd5e 6.0 and the Foundry V14 core: combatant, persistent budget, cost
 * of an activity, distances, movement.
 *
 * Verified:
 *  - a player can modify the `flags` of their own combatant (common/documents/combatant.mjs:76-84):
 *    the budget lives there, readable by all, correctable by its owner and by the GM
 *  - the core keeps each token's movement history and clears it at the start of its turn
 *    (client/documents/combat.mjs:1106, token.mjs:371): the engine recounts nothing, it reads
 *  - speeds: `system.attributes.movement.speeds.<type>` in 6.0, unit in `movement.units`
 */

import { UTILIZE_TYPES } from "../../core/turn/objects.mjs";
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

/** The actors of the combat's scene (unlinked tokens included), once each. */
export function combatSceneActors(combat) {
  const scene = combat?.scene ?? canvas.scene;
  return [...new Set((scene?.tokens ?? []).map(t => t.actor).filter(Boolean))];
}

/** An actor's combatant in the current combat, or null outside combat. */
export function combatantFor(actor) {
  if ( !actor || !game.combat?.started ) return null;
  // §236: two combatants for the same creature (Thief's Reflexes) — the one whose turn it is, otherwise the first.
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

/** The current game turn ("combat.round.turn"), for "one Reaction per turn" (§19.6). */
export function currentTurnKey() {
  const c = game.combat;
  return c?.started ? turnKeyOf(c) : null;
}

/** The key of a given combat turn (`{ round, turn }`, the `prior` of `combatTurnChange`), as `currentTurnKey` formats it, or null. */
export function turnKeyAt(combat, entry) {
  return entry ? turnKey(combat.id, { round: entry.round, turn: entry.turn, extra: extraAt(combat, entry) }) : null;
}

/** An actor's Reactions per round (content `reactions.perRound`, for example three), otherwise one. */
export function reactionsPerRound(actor) {
  let n = 1;
  for ( const item of actor?.items ?? [] ) n = Math.max(n, contentOf(item).entry?.reactions?.perRound ?? 1);
  return n;
}

/**
 * §503 (B23): the restriction that a use imposes for the rest of the turn (`afterUse.onlyCantrips` of its item) —
 * `{ castTime, item }`, or null. A spell cast by a "cast" activity of a feature (copy marked `cachedFor` = the activity,
 * documents/activity/cast.mjs:140) reads the feature's rule; `afterUse.activity` reserves it for one of its activities.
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

/** §501: does one of the actor's items declare `reactions.loseOne` ("it loses only one Reaction")? */
export function losesOnlyOneReaction(actor) {
  return (actor?.items ?? []).some(item => contentOf(item).entry?.reactions?.loseOne === true);
}

/** Fresh budget of a combatant, at its Reactions per round. */
export function freshBudgetFor(combatant) {
  return { ...freshBudget({ reactions: reactionsPerRound(combatant?.actor) }), limited: carriesRuleEffect(combatant?.actor, "limitedAction") ? 1 : 0 };
}

/**
 * Does the actor carry the effect that the content of its origin item names under `key` (§157 `limitedAction`: "Hasted" of Haste;
 * §158 `noActions`: "Stinking Poison" of Stinking Cloud)? `effect`: look only at that one.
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
  // §158: Stinking Cloud — "cannot take an action or a Bonus Action" while it carries the effect. Read here, not written: resetting
  // the budget at the turn change could happen AFTER the effect applied at the start of the turn and undo it (seen on 2026-10-12).
  if ( carriesRuleEffect(combatant.actor, "noActions") ) return { ...budget, action: 0, bonus: 0, limited: 0 };
  // §285: Confusion — "cannot take a Bonus Action".
  if ( carriesRuleEffect(combatant.actor, "noBonus") ) return { ...budget, bonus: 0 };
  // Dazed — "only one of these things: move, take an action or take a Bonus Action" (core/turn/one-thing.mjs).
  if ( carriesRuleEffect(combatant.actor, "oneThingPerTurn") ) {
    return oneThingBudget(budget, freshBudgetFor(combatant), historyCosts(combatant.token).spent > 0);
  }
  return budget;
}

export async function writeBudget(combatant, budget) {
  await combatant.setFlag(MODULE_ID, "turn", budget);
}

/** §31, §188: does the activity replace an attack of the Attack action? The whole item (`true`), or those activities. */
function replacesAttack(item, activity) {
  const r = contentOf(item).entry?.replacesAttack;
  return (r === true) || (Array.isArray(r) && r.includes(activity?.id));
}

/**
 * §298 (second pass C3): a spell cast in place of attacks of the Attack action — War Magic (Eldritch Knight 3: a Wizard
 * cantrip), Extra Attack of the College of Valor (a cantrip), Improved War Magic (Eldritch Knight 18: a
 * level 1 or 2 Wizard spell, for two attacks). Key `spellsInAttack: { maxLevel, class?, attacks? }` on the feature; the spell
 * must be cast with an action.
 * §652: each feature allows ONE casting per Attack action; `used` lists the features already used in the current one. A spell
 * below a feature's `minLevel` (a cantrip through Improved War Magic) is `low`. Returns the cheapest fitting feature still free,
 * else the cheapest refusal (already used, then too low) — a forceable refusal —, or null when no feature lets this spell
 * replace attacks.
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
 * The cost of an activity to the turn budget (§137: also read by the interface, `api.ui.cost`): the data's activation,
 * unless a rule says otherwise.
 */
export function costFor(activity) {
  const item = activity.item;
  // §31: an activity that "replaces one of your attacks" (Breath) counts as an attack of the Attack action — §90: even
  // without activation in the data (Commander's Strike: "when you take the Attack action").
  const replaces = replacesAttack(item, activity);
  // §134: Observant, Quick Search — "you can take the Search action as a Bonus Action": the Bonus Action if it is
  // free, otherwise the action.
  const quickSearch = (item?.system?.identifier === "dnd5e-combat-search")
    && Array.from(activity.actor?.items ?? []).some(i => contentOf(i).entry?.quickSearch === true);
  const searchCost = quickSearch ? (((() => { const c = combatantFor(activity.actor); return c ? (readBudget(c).bonus ?? 1) : 1; })() >= 1) ? "bonus" : "action") : null;
  // §490 (B08): a command to a companion (`commands`) without activation in the data is paid at the cost of its rule
  // (Bonus Action by default).
  const commanding = contentOf(item)?.entry?.commands ?? null;
  return searchCost ?? costOf(activity.activation?.type) ?? (commanding ? (commanding.cost ?? "bonus") : null) ?? (replaces ? "action" : null);
}

/**
 * §236: "Fleet Step" — "when you take a Bonus Action other than Step of the Wind, you can also use Step of the Wind right after".
 * "free": the activity that the `fleetStep` rule names; "opens": any other (the core opens only on a Bonus Action);
 * null without the rule.
 */
function fleetStepOf(activity) {
  const rule = Array.from(activity?.actor?.items ?? []).map(i => contentOf(i).entry?.fleetStep).find(Boolean);
  if ( !rule ) return null;
  return ((identifierOf(activity.item ?? {}).id === rule.item) && (activity.id === rule.activity)) ? "free" : "opens";
}

/**
 * What an activity asks of the budget (the core's UseRequest). `costOverride`: "use my Reaction".
 * `attackMode`: the attack mode if known. `offhand` is dnd5e's mode for a Light weapon
 * (data/item/weapon.mjs:188-195; the damage there already loses the positive modifier, attack-data.mjs:426);
 * Nick is read in the mastery properties the actor has mastered for this weapon (`masteryOptions`, weapon.mjs:331).
 * `linked`: another activity triggered this use (dnd5e `usageConfig.cause.activity`, kept on the usage card as the string `system.cause`).
 */
export function requestFor(activity, costOverride=null, { attackMode=null, linked=false }={}) {
  const item = activity.item;
  const weapon = item?.type === "weapon";
  const offhand = weapon && (attackMode?.endsWith("offhand") === true);
  const spellSlot = (item?.type === "spell") && ((item.system.level ?? 0) > 0)
    && !["atwill", "innate", "ritual"].includes(item.system.method)
    && (activity.consumption?.spellSlot !== false)
    // §144: a spell cast by another object ("cast" activity: Favored Enemy, magic item) is a copy marked `cachedFor`; dnd5e
    // never makes it spend a slot (activity/mixin.mjs: `consume.spellSlot = !linked && …`) — nor the "one spell slot spell per
    // turn" rule.
    && !item.getFlag?.("dnd5e", "cachedFor")
    // Core#467: nor does a use triggered by another activity (`linked`: the "forward" free casting dnd5e adds to a granted spell — read on
    // the forward itself before the use, for an interface), nor a spell granted at will (runtime/spells/components.mjs lifts its slot).
    && !linked && (activity.type !== "forward") && !atWillCast(activity);
  // §298: a spell cast in the Attack action (War Magic: "replace one of the attacks") — counted as attacks when
  // the Attack action has enough of them: those that remain, or, the action not yet taken, those it would open. Otherwise it is
  // the ordinary Magic action.
  // §652: one casting per feature in an Attack action — past it, the spell stays in the Attack action (a forceable refusal)
  // unless an action is still free to cast it as an ordinary Magic action.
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
    // §503 (B23): the spell used (level), for "no more spells this turn, except a cantrip".
    spell: (item?.type === "spell") ? { level: Number(item.system.level) || 0 } : null,
    weapon: weapon ? (item.id ?? null) : null,
    lightWeapon: weapon && (item.system.properties?.has("lgt") === true),
    // O5a (§339): Loading property, unless a feat lifts it (Crossbow Expert).
    loading: weapon && (activity.type === "attack") && (item.system.properties?.has("lod") === true) && !rangedFeatsOf(activity.actor, activity, attackMode).loading,
    offhand,
    nick: offhand && !!item.system.masteryOptions?.some(m => m.value === "nick"),
    // M1 (§18.6): a monster's Multiattack, read from its English text.
    multiattack: multiattackOf(activity.actor),
    keys: useKeysOf(activity),
    opensMultiattack: !!item && isMultiattackItem(item),
    basic: item ? (basicActionOf(item) ?? declaredBasicsOf(activity)) : null,   // §157: Haste's limited action
    utilize: isUtilize(activity),
    fleetStep: fleetStepOf(activity)
  };
}

/** Standalone items that perform a Grapple or a Shove (Midi-QOL examples "Shove", kept on a sheet). */
const UNARMED_OPTION_ITEMS = new Set(["shove", "grapple"]);

/**
 * Grapple and Shove (PHB 2024, Unarmed Strike): the Unarmed Strike's save activity replaces one of the
 * attacks of the Attack action — counted as an attack, not as a whole action (table feedback of 2026-10-16:
 * "no more action" after a first attack with Extra Attack). Likewise a standalone Grapple or
 * Shove item, which costs an action (the ranger's sheet from that feedback carried Midi-QOL's "Shove").
 */
function isUnarmedOption(activity) {
  const item = activity?.item;
  if ( !item ) return false;
  const id = identifierOf(item).id;
  if ( UNARMED_OPTION_ITEMS.has(id) ) return activity.activation?.type === "action";
  return (activity.type === "save") && (item.type === "weapon") && (id === "unarmed-strike");
}

/**
 * B10 (§157): is this activity the Utilize action — "use a nonmagical object"? A magic item requires the Magic
 * action, which Haste's limited action does not allow; an attack (a thrown vial of acid) is an attack, not Utilize.
 */
export function isUtilize(activity) {
  const item = activity?.item;
  if ( !item || !UTILIZE_TYPES.has(item.type) || (activity.type === "attack") ) return false;
  // Magic: the property, or a rarity ("Activate Alchemy Jug" of the DMG, rarity without the property). Known limitation: "Activate
  // Folding Boat" has neither and passes for Utilize.
  return (item.system.properties?.has("mgc") !== true) && !item.system.rarity;
}

/**
 * Number of attacks the Attack action opens. Accepted limit: the system does not expose this
 * number, it is deduced (Extra Attack, fighter 11 and 20). An NPC with Multiattack
 * follows its plan (M1, core/monsters/multiattack.mjs); if its text cannot be read, it is not limited.
 */
export function attacksPerAction(actor) {
  // §267: Slow — "it can make only one attack if it takes the Attack action".
  if ( (actor?.effects ?? []).some(e => !e.disabled && !e.isSuppressed && (contentOf(borneItemOf(e))?.entry?.singleAttack === true)) ) return 1;
  // By `identifierOf`: an item from a translated premium module, or created without an identifier, carries an identifier
  // derived from its translated name (§19.9) — read raw, "Attaque supplémentaire" was not recognized and the action gave only
  // one attack.
  const identifiers = new Set(actor.items.map(i => identifierOf(i).id));
  const has = identifier => identifiers.has(identifier);
  if ( actor.type === "npc" ) return (actor.items.some(isMultiattackItem) && !multiattackOf(actor)) ? 99 : 1;
  const fighter = actor.classes?.fighter?.system.levels ?? 0;
  if ( fighter >= 20 ) return 4;
  if ( fighter >= 11 ) return 3;
  // Thirsting Blade (warlock 5, §16.25): one Extra Attack, reserved to the pact weapon — the weapon is
  // not judged (the budget does not know the weapon of the second attack).
  // Devouring Blade (warlock 12, §29): the extra attack becomes two.
  if ( has("devouring-blade") ) return 3;
  // §298: "valor-extra-attack" — the Extra Attack of the College of Valor, recognized by its source.
  // §652 (#346): "bladesinger-extra-attack", the Bladesinger's, recognised the same way.
  return (has("extra-attack") || has("valor-extra-attack") || has("bladesinger-extra-attack") || has("thirsting-blade")) ? 2 : 1;
}

/**
 * Range of an activity. For a weapon attack we read the item: the activity's prepared range
 * overrides the normal range of a thrown weapon with its long range (seen in play: Spear 6/18 m →
 * `activity.range.value = 18`), which would lose the Disadvantage at long range.
 *
 * A melee weapon that can be thrown (Dagger 20/60) has two ranges depending on the **attack mode** chosen
 * in the roll dialog (weapon.mjs:196-205): its melee reach, its throwing range in
 * "thrown" mode. As long as the mode is not known (on use of the item), the more
 * generous of the two is taken; it is at the attack roll that the range is truly judged.
 * @param {Activity} activity
 * @param {string|null} [attackMode]  Chosen attack mode, if known.
 */
export function rangeOf(activity, attackMode=null) {
  // §16.43: the rule's range when the data says something else (Witch Bolt: "personal" → 18 m).
  const fixed = activity.item ? contentOf(activity.item).entry?.ranges?.[activity.id] : null;
  if ( fixed ) return fixedRange(activity, fixed);
  // Heroes of Faerun F6: the Help on an attack reaches as far as `helpReach` says (Harper Agent), instead of touch.
  const widened = helpRangeOf(activity);
  if ( widened ) return widened;
  const prepared = activity.range ?? {};
  const weapon = (activity.type === "attack") && (activity.item?.type === "weapon") ? activity.item.system.range : null;
  if ( !weapon ) {
    const range = { value: prepared.value ?? prepared.reach ?? null, long: prepared.long ?? null, units: prepared.units };
    // §32: Distant Spell, held for this spell.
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
 * §131: Spell Sniper — "when you cast a spell with a range of at least 3 m that requires an attack roll, its range increases by
 * 18 m". The `rangedFeat.spellRange` rule of an item of the caster (read here: adapter/effects/conditions.mjs imports this
 * file).
 */
function spellSniperRange(activity, range) {
  if ( (activity.item?.type !== "spell") || !Number.isFinite(range.value) || !range.units ) return range;
  // §306: `spellRange.school` — spells of this school, with or without an attack roll (Improved Illusions: +18 m to Illusions);
  // without a school, those that require an attack roll (Spell Sniper).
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
 * §236: Improved Elemental Fury, Potent Spellcasting — "when you cast a Druid cantrip with a range of at least 3 m,
 * its range increases by 90 m". The `cantripRange` rule of a caster item, if it has the option item it requires (`requires`).
 * §431: `requires` may name several identifiers (the Manual's, that of dnd5e 6.1's SRD); the item must be of the rule's
 * class (`potent-spellcasting` is also the Cleric's option in 6.1).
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

/** Is this attack that of a melee weapon that can also be thrown? */
export function canBeThrown(activity) {
  return (activity.type === "attack") && (activity.item?.type === "weapon")
    && (activity.attack?.type?.value !== "ranged") && (activity.item.system.properties?.has("thr") === true);
}

/** Melee reach of a weapon attack, with its unit. */
export function reachOf(activity) {
  const weapon = activity.item?.system.range ?? {};
  return attunedReach(activity, { value: weapon.reach ?? activity.range?.reach ?? null, long: null, units: weapon.units ?? activity.range?.units });
}

/**
 * VALIDATED position of a token: that of its source data, that is, the destination of its
 * last movement. Foundry V14 trap, seen in play on 2026-09-20: `token.x` / `token.y` are
 * the VISUAL position, which follows the animation. Read 200 ms after a `moveToken`, it is still
 * close to the starting point: the engine computed everything one step behind (an aura removed
 * when approaching, restored when moving away). In a hidden tab the animation does not run
 * and the gap never closes. Every engine measurement therefore starts from `_source`.
 */
export function committedPosition(token) {
  return positionOf(token._source);
}

/**
 * The center of a token in pixels, at the height of its feet: at its validated position, or at `pos` (waypoint, arrival position);
 * a size or an elevation absent from `pos` is the token's.
 */
export function tokenCenter(token, pos=committedPosition(token)) {
  const grid = token.parent.grid;
  const width = pos.width ?? token._source?.width ?? 1;
  const height = pos.height ?? token._source?.height ?? 1;
  return { x: pos.x + ((width * grid.sizeX) / 2), y: pos.y + ((height * grid.sizeY) / 2),
    elevation: pos.elevation ?? token._source?.elevation ?? 0 };
}

/**
 * What makes a token position, extracted from any object that carries it (source,
 * waypoint). `depth` (height in cells, V14 core field) goes through the engine's rule: dnd5e does not
 * fill it in, a creature is taken to be as tall as it is wide (core/movement/space.mjs, P2).
 */
export function positionOf({ x, y, elevation, width, height, depth, shape, level }) {
  return { x, y, elevation, width, height, depth: depthOf({ width, height, depth }), shape, level };
}

/** The token that speaks in a message (`speaker.scene` / `speaker.token`), or null. */
export function speakerTokenOf(message) {
  const { scene, token } = message?.speaker ?? {};
  return (scene && token) ? (game.scenes.get(scene)?.tokens.get(token) ?? null) : null;
}

/** The token that uses an activity. `getUsageToken()` already returns a TokenDocument (activity/mixin.mjs:1252). */
export function usageTokenOf(activity) {
  return activity.getUsageToken?.() ?? activity.actor?.token ?? activity.actor?.getActiveTokens()[0]?.document ?? null;
}

/** Centers of the cells a token occupies at a given position. Pure geometry: no walls, no levels. */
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
 * Distance between two tokens, grid unit, **in three dimensions** (P2, §14.2): the shortest
 * between two cells they occupy, at their validated position, plus the vertical gap between the slices
 * they occupy (from feet to head, `depth`) — zero when they overlap. The diagonal rule
 * is the grid's: the core's `measurePath` plays it in 3D as soon as the points carry
 * an elevation (common/grid/square.mjs:542-545, gridless.mjs:167). A flier at 60 ft above an
 * enemy is no longer "adjacent".
 *
 * `posA` / `posB`: hypothetical position (start or arrival of a movement) instead. We
 * do not use the core's `getOccupiedGridSpaceOffsets`: it starts from the visual position and discards
 * the cells hidden by a wall, which has no place here.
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
 * §891: how far a token goes when it is set down elsewhere, in the grid's unit: from one square of its space to the same square of its
 * new space, the change of height included. "Teleports up to 30 feet" is this distance; "a space within 30 feet of it" is
 * `distanceBetween`, nearest square to nearest square, which for a creature w squares wide is w - 1 squares less.
 * Without a grid or on hexagons, both take the centre of the space, so they agree on the flat.
 * @param {TokenDocument} token
 * @param {{x: number, y: number, elevation?: number}} to  Top-left corner of the arrival.
 * @returns {number}
 */
export function displacementOf(token, to) {
  const from = committedPosition(token);
  const [a] = occupiedCenters(token, from);
  const [b] = occupiedCenters(token, { ...from, x: to.x, y: to.y });
  const rise = Math.abs((to.elevation ?? from.elevation ?? 0) - (from.elevation ?? 0));
  return token.parent.grid.measurePath([{ x: a.x, y: a.y, elevation: 0 }, { x: b.x, y: b.y, elevation: rise }]).distance;
}

/**
 * The movement history of a token's turn, split into spent and teleported (`blink`, `displace`: actions
 * that the core marks `teleport`, CONFIG.Token.movement.actions; the core nevertheless measures a `blink` as a step).
 * @returns {{spent: number, excluded: number}}
 */
export function historyCosts(token) {
  return spentMovement((token?.movementHistory ?? []).map(w => ({ cost: w.cost, teleport: CONFIG.Token.movement.actions[w.action]?.teleport === true })));
}

/**
 * Movement spent this turn and walking speed, in the grid unit.
 * @returns {{spent: number, speed: number, units: string}|null}
 */
export function movementOf(combatant, factors) {
  const token = combatant.token;
  const movement = combatant.actor?.system.attributes?.movement;
  if ( !token || !movement ) return null;
  // P2: plus the height crossed by this turn's staircases, which the core does not retain (see walk,
  // adapter/movement/movement.mjs).
  // §16.10: a teleportation or a forced movement does not consume movement.
  // §17.2: plus the movement spent to stand up.
  const budget = readBudget(combatant);
  const spent = historyCosts(token).spent + (Number(budget.climbed) || 0) + (Number(budget.stood) || 0) - (Number(budget.jumped) || 0);
  const speed = speedOf(combatant.actor, factors, token._source?.movementAction ?? null, token.parent);
  // "Dazed": an action or Bonus Action taken, no more movement this turn.
  const stored = combatant.getFlag(MODULE_ID, "turn");
  if ( speed && stored && carriesRuleEffect(combatant.actor, "oneThingPerTurn")
    && oneThingStopsMove(stored, freshBudgetFor(combatant)) ) {
    return { spent, ...speed, speed: Math.min(speed.speed, spent) };
  }
  return { spent, ...speed };
}

/**
 * Speed of an actor, in the grid's unit (outside combat too: §67, the reaction that reaches the attacker): walking, or that
 * of the movement action `mode` (§229: flying, swimming, burrowing — `actionSpeed`, core/movement/movement.mjs).
 * §192: when climbing (`mode` = `climb`), the climb speed if the sheet has one, otherwise walking (the ×2 is in dnd5e's cost).
 * `scene`: the token's scene — the movement spent is counted in its unit, not in that of the scene this client is viewing
 * (a GM on another scene, in meters, compared a speed of 9 to feet spent). Without a token, the displayed scene.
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
