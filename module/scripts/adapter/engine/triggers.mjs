/**
 * The trigger registry seen from dnd5e 6.0: what the items of an actor declare,
 * all content layers together (adapter/content/content.mjs), in canonical form and with their
 * provenance. The facts are in adapter/engine/facts.mjs.
 */

import { MODULE_ID } from "../../constants.mjs";
import { normalize, select, stepsOf, holds } from "../../core/engine/triggers.mjs";
import { contentOf, identifierOf, summonRuleOf } from "../content/content.mjs";
import { summonAnswers } from "../../core/summons/summon-source.mjs";
import { unpreparedSpell } from "../turn/resources.mjs";
import { turnKeyOf } from "../turn/turn.mjs";
import { originItemOf, originRulesOf, factsFor, comesFromItemEffect, weaponKind, swornEnemyOf, tokenOf } from "./facts.mjs";
import { hasReactionAdvantage, takeReactionAdvantage, hasReactionDisadvantage, takeReactionDisadvantage } from "./marks.mjs";
import { markModifiers } from "../attack/mastery.mjs";
import { exclusiveWeaponHindrances } from "../../core/attack/attack.mjs";
import { isVanilla } from "../table/vanilla-state.mjs";
import { summonItemOfActor } from "../summons/summon-item.mjs";
import { shownActivityOf, usesHolderOf } from "../turn/uses.mjs";
import { tidyDice } from "../../core/rolls/formula-tidy.mjs";
import { spentInCast } from "../spells/once-per-cast.mjs";
import { oncePerTurnScope, takenThisTurn, markTargets } from "../../core/damage/once-per-target.mjs";
export { factsFor, originItemOf, tokenOf, comesFromItemEffect } from "./facts.mjs";

/**
 * What an item declares. Each declaration knows where it comes from (item, Reaction activity).
 * `via: "effect"` declarations do not concern the item's bearer but the creatures that carry
 * an effect of the item (declarationsOfEffects): `all` returns them anyway, for validation.
 */
export function declarationsOfItem(item, { all=false }={}) {
  const list = contentOf(item).entry?.triggers ?? [];
  if ( !list.length ) return [];
  const activities = Array.from(item.system?.activities ?? []);
  const reaction = activities.find(a => a.activation?.type === "reaction") ?? activities[0];
  return list.map(d => normalize(d, {
    item: item.uuid, name: item.name, img: item.img,
    identifier: identifierOf(item).id,
    activity: reaction?.uuid ?? null
  // Arcana lot 9 (6b): a declaration taken by a summon (`reactor`) is not the item's actor's own (summonerDeclarations).
  })).filter(d => all || ((d.via === null) && !d.reactor));
}

/**
 * Arcana lot 9 (6b): what a summoned creature is, for the rules that name a summon (`reactor`, an aura's `carrier`, `summonZone`,
 * `wardsAtZero.for`) — its summoner (the actor of the item that summoned it, `flags.dnd5e.summon.origin`), whether it is a familiar
 * (`summon.familiar` on that item), and that item's identifier. Null for a creature nobody summoned, or placed « without DAS » (SUI-83).
 * @returns {{summoner: Actor, familiar: boolean, identifier: string|null, item: Item}|null}
 */
export function summonInfoOf(actor) {
  const item = summonItemOfActor(actor);
  const summoner = item?.actor ?? null;
  if ( !summoner || (summoner === actor) ) return null;
  return { summoner, item, familiar: summonRuleOf(item)?.familiar === true, identifier: identifierOf(item).id ?? null };
}

/**
 * Arcana lot 9 (6b): the declarations of a summon's summoner that this summon takes as its own reactions (`reactor: "familiar"` or
 * `"summon"`, `summonedBy`): Warlike Familiar, Intercept Attack. Each carries `payer`, the summoner's uuid — the summon's Reaction is
 * spent, the activity (the summoner's) is used and paid by the summoner.
 */
export function summonerDeclarations(actor) {
  const info = summonInfoOf(actor);
  if ( !info ) return [];
  const out = [];
  for ( const item of info.summoner.items ?? [] ) {
    if ( !wornOrNotEquipment(item) || !preparedOrNotSpell(item) ) continue;
    for ( const d of declarationsOfItem(item, { all: true }) ) {
      if ( !d.reactor || (d.via !== null) || !summonAnswers(d.reactor, d.summonedBy ?? null, info) ) continue;
      out.push({ ...d, payer: info.summoner.uuid });
    }
  }
  return out;
}

/**
 * O6 (§342): a piece of equipment (ring, cloak, wondrous item, armor, shield) declares nothing if it is not worn, or not attuned
 * when it requires it — the "Ring of Evasion" in the bag does not offer its Reaction. Weapons, features and spells: unchanged.
 */
export function wornOrNotEquipment(item) {
  if ( item?.type !== "equipment" ) return true;
  if ( item.system?.equipped === false ) return false;
  return (item.system?.attunement !== "required") || (item.system?.attuned === true);
}

/**
 * §484: the actor's items whose `rollDisadvantage` hits this roll (`kind`: "check" or "save") — the condition looks at the actor
 * itself (`self.*`: in sunlight, in Bright Light, in running water). Returns their names.
 * @param {Actor} actor
 * @param {"check"|"save"} kind
 * @param {TokenDocument|null} [token]
 * @returns {string[]}
 */
export function declaredRollDisadvantage(actor, kind, token=null, roll=null) {
  return declaredRollMode(actor, kind, token, "rollDisadvantage", roll).filter(r => !r.uses).map(r => r.name);
}

/** The counterpart, for Advantage (`rollAdvantage`: Bloodied Frenzy, "while Bloodied, Advantage on saving throws"). */
export function declaredRollAdvantage(actor, kind, token=null, roll=null) {
  return declaredRollMode(actor, kind, token, "rollAdvantage", roll).filter(r => !r.uses).map(r => r.name);
}

/**
 * Arcana lot 9 (Familiar Friend, Helpful Friend): the `rollAdvantage` rules paid with a use of an activity of their item (`uses`) that
 * hold for this roll and still have a use. The roll is offered with Advantage; the use is spent only if it is made with it.
 * @param {{skill?: string, tool?: string}|null} roll  The roll's configuration (`proficient`: the skill or tool used).
 * @returns {Array<{name: string, item: Item, activity: Activity, holder: {left: number, spend: Function}}>}
 */
export function paidRollAdvantage(actor, kind, token=null, roll=null) {
  return declaredRollMode(actor, kind, token, "rollAdvantage", roll).filter(r => r.uses).flatMap(r => {
    const activity = r.item.system?.activities?.get?.(r.uses) ?? null;
    const holder = activity ? usesHolderOf(activity) : null;
    return (holder?.left > 0) ? [{ name: r.name, item: r.item, activity, holder }] : [];
  });
}

/** Arcana lot 9: `proficient` — a check made with a skill or a tool the creature is proficient in (not a plain ability check). */
function proficientRoll(actor, roll) {
  const trait = roll?.skill ? actor?.system?.skills?.[roll.skill] : roll?.tool ? actor?.system?.tools?.[roll.tool] : null;
  return !!trait && ((Number(trait.value ?? trait.effectValue ?? trait.proficient) || 0) >= 1);
}

function declaredRollMode(actor, kind, token, key, roll=null) {
  const out = [];
  let facts = null;
  for ( const item of actor?.items ?? [] ) {
    const rule = contentOf(item).entry?.[key];
    if ( !rule?.on?.includes?.(kind) || !wornOrNotEquipment(item) ) continue;
    if ( (rule.proficient === true) && !proficientRoll(actor, roll) ) continue;
    facts ??= factsFor({ self: actor, selfToken: tokenOf(actor, token) });
    if ( holds(rule.if ?? null, facts) ) out.push({ name: item.name, item, uses: rule.uses ?? null });
  }
  return out;
}

/**
 * Issue #145: a spell that waits to be prepared declares nothing — an unprepared Shield does not offer its Reaction. The same
 * rule as at casting (adapter/turn/resources.mjs, `unpreparedSpell`); the copy of a spell that an item casts (`cachedFor`) is
 * not concerned.
 */
export function preparedOrNotSpell(item) {
  return !unpreparedSpell(item) || !!item.getFlag?.("dnd5e", "cachedFor");
}

/** What all of an actor's items declare (for itself). */
export function declarationsOf(actor) {
  const out = [];
  for ( const item of actor?.items ?? [] ) {
    if ( wornOrNotEquipment(item) && preparedOrNotSpell(item) ) out.push(...declarationsOfItem(item));
  }
  return out;
}


/**
 * What the effects carried by an actor declare (SPEC §16, "repeated save" brick): the
 * `via: "effect"` declarations of the item each Active Effect comes from, with the effect and the activity that
 * applied it (`system.origin.activity`, dnd5e 6's effects tray).
 */
export function declarationsOfEffects(actor) {
  const out = [];
  for ( const effect of actor?.effects ?? [] ) {
    if ( effect.disabled || effect.isSuppressed ) continue;
    // §395: an effect applied by an action cast without DAS stays dnd5e's business until it ends.
    if ( isVanilla(effect) ) continue;
    // The caster's CONCENTRATION effect comes from the same item: it does not carry the target's rule. Seen in play on
    // 2026-09-24: the Wizard "replayed" the Hold Person save at the end of its turn, succeeded, and its Concentration dropped —
    // along with the Zombie's Paralyzed.
    if ( effect.statuses?.has?.("concentrating") || (effect.getFlag?.("dnd5e", "type") === "concentration") ) continue;
    const origin = originRulesOf(effect);
    if ( !origin ) continue;
    for ( const d of origin.item ? declarationsOfItem(origin.item, { all: true }) : declarationsWithoutItem(origin, effect) ) {
      if ( d.via !== "effect" ) continue;
      if ( d.fromEffect && !comesFromItemEffect(effect, d.fromEffect) ) continue;
      // §594: carried only by the engine's mark of that name (the item's data may have no effect of its own).
      if ( d.fromMark && (effect.getFlag?.(MODULE_ID, "mark") !== d.fromMark) ) continue;
      out.push({ ...d, effect: effect.uuid, activity: effect.system?.origin?.activity ?? d.activity, source: origin.actor?.uuid ?? null });
    }
  }
  return out;
}

/**
 * §888: the declarations of an effect whose item is gone (deleted, used up without its card), from the identifier it kept. `item` and
 * `activity` are null: a step that needs them (a repeated save, dice read in an activity) is not played, one that only needs the effect
 * (`remove`, `consume`, Advantage) is.
 */
function declarationsWithoutItem({ id, entry }, effect) {
  return (entry?.triggers ?? []).map(d => normalize(d, { item: null, name: effect.name, img: effect.img, identifier: id, activity: null }));
}

/**
 * The marks that an attack roll consumes (SPEC §16.12, B10): among the effects carried by the target and the attacker,
 * those whose `preAttackRoll` declaration holds for this roll and carries a `consume` step on the right side — `target`
 * for a mark on the target (Guiding Bolt), `source` for a mark on the attacker (Vicious Mockery).
 * @returns {Array<{effect: string, name: string, side: "target"|"source", bearer: string}>}  Uuids of the effects to remove.
 */
export function consumedMarks(sourceToken, targetToken, activity, attackMode=null) {
  const source = sourceToken?.actor ?? null;
  const target = targetToken?.actor ?? null;
  if ( !source || !target ) return [];
  const facts = factsFor({ source, target, activity, sourceToken, targetToken, attackMode });
  const out = [];
  for ( const [side, bearer] of [["target", target], ["source", source]] ) {
    for ( const d of select(declarationsOfEffects(bearer), "preAttackRoll", facts) ) {
      if ( !stepsOf(d, "consume").some(s => s.side === side) ) continue;
      if ( !out.some(o => o.effect === d.effect) ) out.push({ effect: d.effect, name: d.name, side, bearer: bearer.name });
    }
  }
  return out;
}

/**
 * Advantage and Disadvantage the content declares for ONE attack (SPEC §16, B6: moment `preAttackRoll`):
 * the attacker's items (Pack Tactics), and the effects borne by the attacker as by the target
 * (`via: "effect"`: Faerie Fire on the target, Protection from Evil and Good on the target) — the
 * condition of each declaration says which side it looks at (`target.hasEffect`, `source.hasEffect`).
 * By item name, without duplicates; `attackModifiers` (core/effects/conditions.mjs) is what makes reasons of them.
 * @param {TokenDocument} sourceToken
 * @param {TokenDocument} targetToken
 * @param {Activity} activity
 * @returns {{advantage: string[], disadvantage: string[]}}
 */
/**
 * §16.46: the formulas that the declarations add to the attack roll (`attackBonus`: "Blade Ward", "-1d4"), with the name
 * of what grants them.
 * @returns {Array<{name: string, formula: string}>}
 */
export function declaredAttackBonuses(sourceToken, targetToken, activity, attackMode=null) {
  const source = sourceToken?.actor ?? null;
  const target = targetToken?.actor ?? null;
  if ( !source || !target ) return [];
  const declarations = [...declarationsOf(source), ...declarationsOfEffects(source), ...declarationsOfEffects(target)];
  const facts = factsFor({ source, target, activity, sourceToken, targetToken, attackMode });
  const out = [];
  for ( const d of select(declarations, "preAttackRoll", facts) ) {
    for ( const step of stepsOf(d, "attackBonus") ) out.push({ name: d.name, formula: step.formula });
  }
  return out;
}

/** `attackMode`: the mode of the roll ("thrown"…): a thrown dagger is no melee attack for the declarations that ask (F2, a defence against ranged attacks). */
export function declaredAttackModifiers(sourceToken, targetToken, activity, attackMode=null) {
  const source = sourceToken?.actor ?? null;
  const target = targetToken?.actor ?? null;
  const out = { advantage: [], disadvantage: [] };
  if ( !source || !target ) return out;
  // §334: and the `defends` declarations of the target's items (Displacer Beast's Displacement: Disadvantage against it).
  const declarations = [...declarationsOf(source).filter(d => d.defends !== true), ...declarationsOfEffects(source), ...declarationsOfEffects(target),
    ...declarationsOf(target).filter(d => d.defends === true)];
  const facts = factsFor({ source, target, activity, sourceToken, targetToken, attackMode });
  for ( const d of select(declarations, "preAttackRoll", facts) ) {
    for ( const type of ["advantage", "disadvantage"] ) {
      if ( stepsOf(d, type).length && !out[type].includes(d.name) ) out[type].push(d.name);
    }
  }
  // §19.6: a Reaction played "with Advantage" (Riposte), marked on this client just before its roll.
  const promised = activity?.uuid && hasReactionAdvantage(activity.uuid) ? takeReactionAdvantage(activity.uuid) : null;
  if ( promised && !out.advantage.includes(promised) ) out.advantage.push(promised);
  // §134: an Opportunity Attack against a bearer of "Rapide", marked just before its roll.
  const hamper = activity?.uuid && hasReactionDisadvantage(activity.uuid) ? takeReactionDisadvantage(activity.uuid) : null;
  if ( hamper && !out.disadvantage.includes(hamper) ) out.disadvantage.push(hamper);
  // §132: the Critical Hit marks (Crusher: Advantage against the marked creature; Slasher: Disadvantage on its attacks).
  for ( const e of target.effects ?? [] ) if ( (e.getFlag?.(MODULE_ID, "critMark")?.side === "against") && !out.advantage.includes(e.name) ) out.advantage.push(e.name);
  for ( const e of source.effects ?? [] ) if ( (e.getFlag?.(MODULE_ID, "critMark")?.side === "by") && !out.disadvantage.includes(e.name) ) out.disadvantage.push(e.name);
  // C12-e: Multiattack Defense — the attacker that hit this bearer during this turn.
  for ( const e of source.effects ?? [] ) if ( (e.getFlag?.(MODULE_ID, "hitDefense")?.against === target.uuid) && !out.disadvantage.includes(e.name) ) out.disadvantage.push(e.name);
  // §353: Advantage against the favored enemy (Oathbow).
  const sworn = swornEnemyOf(activity, targetToken);
  if ( sworn && !out.advantage.includes(sworn) ) out.advantage.push(sworn);
  // O8e (§348): Disadvantage with other weapons (Berserker Axe, Oathbow).
  for ( const name of exclusiveWeaponHindrances(exclusiveRules(sourceToken), weaponAttackItem(activity)) ) {
    if ( !out.disadvantage.includes(name) ) out.disadvantage.push(name);
  }
  // §21: the marks of weapon mastery properties — Sap (the attacker's Disadvantage), Vex (Advantage against this target).
  const marks = markModifiers(sourceToken, targetToken, activity);
  for ( const type of ["advantage", "disadvantage"] ) for ( const name of marks[type] ) if ( !out[type].includes(name) ) out[type].push(name);
  return out;
}

/** O8e (§348): the id of the weapon of a weapon attack (not an Unarmed Strike), or null. */
function weaponAttackItem(activity) {
  if ( (activity?.type !== "attack") || (activity.item?.type !== "weapon") || (weaponKind(activity) === "unarmed") ) return null;
  return activity.item.id;
}

/**
 * O8e (§348): the `exclusiveWeapon` rules of the attacker's attuned weapons — always active, or as long as a living creature
 * in the scene carries the `whileEffect` effect from this weapon (the favored enemy of the Oathbow).
 */
function exclusiveRules(sourceToken) {
  const actor = sourceToken?.actor;
  const out = [];
  for ( const item of actor?.items ?? [] ) {
    const rule = contentOf(item).entry?.exclusiveWeapon;
    if ( !rule || ((item.system?.attunement === "required") && (item.system?.attuned !== true)) ) continue;
    const active = (rule === true) || (sourceToken.parent?.tokens ?? []).some(t => t.actor && (t.actor !== actor)
      && ((t.actor.system?.attributes?.hp?.value ?? 1) > 0) && !t.actor.statuses?.has?.("dead")
      && t.actor.effects.some(e => !e.disabled && comesFromItemEffect(e, rule.whileEffect) && (originItemOf(e) === item)));
    out.push({ item: item.id, name: item.name, active });
  }
  return out;
}

/* -------------------------------------------- */
/*  Bonus damage: once per turn, by choice       */
/* -------------------------------------------- */

/** The combat turn of a "once per turn" part (§19.9: any turn, in combat), or null outside combat. */
export function bonusTurnKey() {
  return game.combat?.started ? turnKeyOf(game.combat) : null;
}

/** Has this "once per turn" part (`once`: the declaration's identifier) already been used this turn? */
export function bonusSpent(actor, once) {
  const turn = bonusTurnKey();
  return !!once && !!turn && (actor?.getFlag(MODULE_ID, `oncePerTurn.${once}`) === turn);
}

/** The key of a bonus damage declaration: what marks it "once per turn" and what the author accepts (`ask`). */
export const bonusKeyOf = d => d.identifier ?? d.name;

/** The flag (on the attacker) that holds the turn and the targets of a part limited to once per turn and per target. */
const targetMarkPath = key => `oncePerTarget.${key}`;

/**
 * `oncePerTurn: "target"` (core/damage/once-per-target.mjs): has this target already taken the part this turn? Always false for a part
 * limited another way, and outside a combat. The mark is the attacker's own, so two attackers with the feature count apart.
 * @param {Actor} actor           The attacker.
 * @param {{oncePerTurn?: true|"target", identifier?: string, name: string}} d  The declaration.
 * @param {TokenDocument} targetToken
 */
export function bonusTakenBy(actor, d, targetToken) {
  if ( oncePerTurnScope(d.oncePerTurn) !== "target" ) return false;
  return takenThisTurn(actor?.getFlag(MODULE_ID, targetMarkPath(bonusKeyOf(d))), bonusTurnKey(), targetToken?.uuid);
}

/** Marks these targets as having taken the part this turn (on the attacker's client, which owns the actor). */
export function markBonusTaken(actor, key, targetUuids) {
  const turn = bonusTurnKey();
  if ( !turn ) return Promise.resolve();
  return actor.setFlag(MODULE_ID, targetMarkPath(key), markTargets(actor.getFlag(MODULE_ID, targetMarkPath(key)), turn, targetUuids));
}

/**
 * Core#321: the `preDamageRoll` bonus damage parts that leave their type to the author (a list of types, Conjure Minor Elementals: acid,
 * cold, fire or lightning) and hold against at least one of these targets — the engine asks which type before the roll
 * (adapter/engine/messages.mjs), runtime/engine/triggers.mjs puts it on the part. Same declarations as `matching` reads at that moment: the author's
 * items, the effects they carry, and their summoner's.
 * @param {{actor: Actor, activity: Activity, sourceToken: TokenDocument|null, targetTokens: TokenDocument[], pickedType?: string|null}} context
 *   `pickedType`: the activity's damage type the author picked before (Core#356, `activity.dealsType`).
 * @returns {Array<{key: string, name: string, types: string[], ask: boolean}>}  `ask`: a part the author may also leave out (§223).
 */
export function bonusTypeChoicesFor({ actor, activity, sourceToken, targetTokens, pickedType=null }) {
  if ( !actor || !activity ) return [];
  const declarations = [...declarationsOf(actor), ...declarationsOfEffects(actor), ...summonerDeclarations(actor)];
  const out = new Map();
  for ( const targetToken of targetTokens ?? [] ) {
    if ( !targetToken?.actor ) continue;
    const facts = factsFor({ actor, source: actor, target: targetToken.actor, activity, sourceToken, targetToken, pickedType });
    for ( const d of select(declarations, "preDamageRoll", facts) ) {
      // F7: a `maximize` declaration adds no part (adapter/damage/maximize.mjs asks it once the roll is final).
      if ( stepsOf(d, "maximize").length ) continue;
      // Core#358: a once-per-turn part already spent this turn is not rolled again (runtime/engine/triggers.mjs): no type to ask.
      if ( ((d.oncePerTurn === true) && bonusSpent(actor, bonusKeyOf(d))) || bonusTakenBy(actor, d, targetToken) ) continue;
      const types = [stepsOf(d, "damage")[0]?.damageType].flat().filter(t => t && (t !== "weapon"));
      if ( (types.length > 1) && !out.has(bonusKeyOf(d)) ) out.set(bonusKeyOf(d), { key: bonusKeyOf(d), name: d.name, types, ask: !!d.ask });
    }
  }
  return Array.from(out.values());
}

/**
 * §223 (#12): the `preDamageRoll` bonus damage the author chooses to put or not on this hit (`ask`, Dreadful Strike) — those
 * whose condition holds against this target, not yet taken this turn, and whose activity that keeps count of them still has a
 * use. Without a target, none. Core#356: `pickedType`, the activity's damage type the author picked before, for
 * `activity.dealsType`.
 * @returns {Array<{key: string, name: string, formula: string, damageType: string|null, uses: Activity|null, left: number,
 *   crit?: true}>}  `crit`: the choice makes the hit a Critical Hit (step `crit`), no damage part.
 */
export function optionalBonusesFor({ actor, activity, sourceToken, targetToken=null, targetTokens=null, pickedType=null, cast=null }) {
  // Core#358: a save or area spell asks once for all its targets (`targetTokens`); like the roll (DAMAGE.md DAM-04), a part is offered
  // only when every target justifies it — one for one target only (DAM-11), when one does.
  const targets = (targetTokens ?? [targetToken]).filter(t => t?.actor);
  if ( !actor || !targets.length ) return [];
  const holding = targets.map(t => select(declarationsOf(actor), "preDamageRoll",
    factsFor({ actor, source: actor, target: t.actor, activity, sourceToken, targetToken: t, pickedType })).filter(d => !bonusTakenBy(actor, d, t)));
  const out = [];
  // Core#358 (DAM-11): a part for one target only is offered when one target justifies it, for those targets only.
  const all = [...new Map(holding.flat().map(d => [bonusKeyOf(d), d])).values()];
  for ( const d of all ) {
    // The caster in its own area is never the one target: the roll leaves the origin out (runtime/engine/triggers.mjs).
    const self = sourceToken?.document ?? sourceToken;
    const holders = targets.filter((t, i) => holding[i].some(o => bonusKeyOf(o) === bonusKeyOf(d))
      && ((d.oneTarget !== true) || !self || (t.uuid !== self.uuid)));
    if ( (d.oneTarget === true) ? !holders.length : (holders.length < targets.length) ) continue;
    // F7: a `maximize` declaration is no part to tick here: it is asked once the roll is final (adapter/damage/maximize.mjs).
    if ( !d.ask || stepsOf(d, "maximize").length || ((d.oncePerTurn === true) && bonusSpent(actor, bonusKeyOf(d))) ) continue;
    // Core#358 (DAM-05): a once-per-cast part the cast already used (`cast`: its first usage message) is not offered again.
    if ( (d.oncePerCast === true) && spentInCast(cast, bonusKeyOf(d)) ) continue;
    const item = fromUuidSync(d.item ?? "", { strict: false });
    // §438: the activity visible at this level, and what keeps its count (its uses, or the item's: Manual 3.0.0).
    const uses = (d.ask.uses && item) ? shownActivityOf(item, d.ask.uses) : null;
    const left = uses ? (usesHolderOf(uses)?.left ?? 0) : Infinity;
    if ( d.ask.uses && (!uses || !(left > 0)) ) continue;
    const formula = stepsOf(d, "damage").map(s => {
      try { return tidyDice(Roll.replaceFormulaData(s.formula, (item ?? activity.item)?.getRollData?.() ?? {}, { missing: "0" })); } catch { return s.formula; }
    }).join(" + ");
    const damageType = [stepsOf(d, "damage")[0]?.damageType].flat()[0] ?? null;
    // Arcana family 5: `crit` — the choice turns the hit into a Critical Hit instead of adding damage (adapter/engine/messages.mjs).
    const crit = stepsOf(d, "crit").length > 0;
    const one = (d.oneTarget === true) ? { targets: holders.map(t => ({ uuid: t.uuid, name: t.name })) } : {};
    out.push({ key: bonusKeyOf(d), name: d.name, formula, damageType, uses, left, ...(crit ? { crit: true } : {}), ...one });
  }
  return out;
}
