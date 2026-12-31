/**
 * The trigger registry at work: publish a moment, find what hooks onto it, and
 * execute here the steps that nobody else executes (bonus damage). The reactions
 * (runtime/engine/reactions.mjs) and the areas (runtime/areas/areas.mjs) consult the same registry.
 */

import { MODULE_ID } from "../../constants.mjs";
import { select, stepsOf, BEARER_MOMENTS, SELF_DAMAGE_WINDOWS, damagedByOriginSide, sameActivity, spareBearer } from "../../core/engine/triggers.mjs";
import { declarationsOf, declarationsOfEffects, summonerDeclarations, factsFor, tokenOf, consumedMarks, bonusTurnKey, bonusSpent, bonusKeyOf, bonusTakenBy, markBonusTaken, declaredRollDisadvantage, declaredRollAdvantage, paidRollAdvantage } from "../../adapter/engine/triggers.mjs";
import { identifierOf } from "../../adapter/content/content.mjs";
import { comesFromItemEffect, originItemOf, weaponStepType } from "../../adapter/engine/facts.mjs";
import { usageTokenOf, speakerTokenOf, turnKeyAt } from "../../adapter/turn/turn.mjs";
import { resaveAgainst, openCountedResave, adoptCountedResave } from "../../adapter/areas/areas.mjs";
import { casterInSight } from "../../adapter/effects/conditions.mjs";
import { tallySettled } from "../../core/rolls/tally.mjs";
import { turnWentBack } from "../../core/turn/turn.mjs";
import { leaveTrace } from "../../adapter/effects/traces.mjs";
import { foreignDamageShare, disarmForeignDamageShare } from "../../adapter/support/interop.mjs";
import { inflict } from "../../adapter/damage/retaliation.mjs";
import { isDeadActor } from "../../adapter/health/death.mjs";
import { applyDamageInOrder } from "../../adapter/health/hp-order.mjs";
import { enqueue } from "../queue.mjs";
import { route } from "../router.mjs";
import { log, loc, say, locEsc, notice, logQuiet } from "../shared.mjs";
import { takenParts, returnedDamage } from "../../core/damage/damage-return.mjs";
import { sideOf } from "../../adapter/table/factions.mjs";
import { samePlane } from "../../adapter/vision/plane.mjs";
import { shownActivityOf, usesHolderOf } from "../../adapter/turn/uses.mjs";
import { tidyDice } from "../../core/rolls/formula-tidy.mjs";
import { castOfDamageRoll, spendInCast, spentInCast } from "../../adapter/spells/once-per-cast.mjs";
import { pickedType } from "../../core/damage/damage-type.mjs";
import { oncePerTurnScope } from "../../core/damage/once-per-target.mjs";
import { pickOneTarget } from "../../core/engine/action.mjs";
import { removalWaits } from "../../core/effects/effect-ends.mjs";
import { attackModeOf } from "../../adapter/turn/usage-cost.mjs";

export { playSilentReactions } from "./silent-reactions.mjs";

/**
 * The save activity to replay: the one the effect comes from, or, for an effect placed by an attack whose save is
 * chained (sibling save, onHit.save, §19.6), its item's save.
 */
export function saveActivityOf(activity) {
  if ( !activity || (activity.type === "save") ) return activity;
  return activity.item?.system?.activities?.find?.(a => a.type === "save") ?? activity;
}

/**
 * C12-e: the save that a `resave` step declares itself (`ability`) — at the activity caster's spell DC.
 * @returns {{ability: string, dc: number}|null}
 */
function declaredSave(activity, ability) {
  const dc = Number(activity?.item?.actor?.system?.attributes?.spell?.dc);
  return Number.isFinite(dc) ? { ability, dc } : null;
}

/** Makes a moment known to the passive consumers (SPEC §5.6). */
export function announce(moment, context) {
  Hooks.callAll(`${MODULE_ID}.${moment}`, context);
}

/**
 * The declarations of `context.actor` that hook into this moment, without publishing anything: those of its
 * items, and, at the "bearer's" moments (its turn, being attacked), those carried by the effects placed on it
 * (`via: "effect"`).
 */
export function matching(moment, context) {
  if ( !context.actor ) return [];
  // §225: nothing hooks across planes (reaction, bonus damage, protecting an ally) — the Ethereal touches only the Ethereal.
  const others = [context.source ?? context.sourceToken, context.target ?? context.targetToken].filter(Boolean);
  if ( others.some(other => !samePlane(context.actor, other)) ) return [];
  // O9h (§363): an effect borne by the author also adds its bonus damage (Potion of Pugilism: the drunk potion no longer exists).
  // Arcana lot 9 (6b): Heat Tolerant, a reaction carried by an effect, before one's own damage (`takesDamage`).
  const own = (BEARER_MOMENTS.includes(moment) || (moment === "preDamageRoll") || SELF_DAMAGE_WINDOWS.includes(moment))
    ? [...declarationsOf(context.actor), ...declarationsOfEffects(context.actor)]
    : declarationsOf(context.actor);
  // Arcana lot 9 (6b): a summon reacts with its summoner's declarations that name it (`reactor`: Warlike Familiar, Intercept Attack).
  const declarations = [...own, ...summonerDeclarations(context.actor)];
  // F3: a window that holds the resolution knows the roll's mode (a thrown dagger is no melee attack), unless the caller states it.
  const facts = (context.resolution && (context.attackMode == null)) ? { ...context, attackMode: attackModeOf(context.resolution) } : context;
  return select(declarations, moment, factsFor(facts));
}

/** Publishes the moment, and returns what hooks into it. */
export function fire(moment, context) {
  announce(moment, context);
  return matching(moment, context);
}

/* -------------------------------------------- */
/*  Bonus damage (preDamageRoll)                */
/* -------------------------------------------- */

const partKey = s => `${s.name}|${s.formula}|${s.damageType}`;

/** §594: a formula of zero dice only (« 0d8 », « (0)d8 »). */
const noDice = formula => /^\s*\(?\s*0\s*\)?\s*d\s*\d+\s*$/.test(String(formula ?? ""));

/**
 * On the author's client, before the damage roll dialog: the declarations of their items
 * that hook into `preDamageRoll` add their part to the roll (Hex). A roll applies to all
 * its targets: a part is added only if each target justifies it; otherwise this is said.
 */
function onPreRollDamage(config, dialog, message) {
  const activity = config.subject;
  const source = activity?.actor;
  if ( !activity || !source || !canvas?.ready || !config.rolls ) return true;
  const origin = usageTokenOf(activity);
  // §373: the targets of the hit itself (damage roll card, like maximizeOnHit) first — the user's selection may have been
  // released between the attack and this roll (a grapple after the hit resolved in the meantime); otherwise the selection.
  const carded = (foundry.utils.getProperty(message ?? {}, "data.system.targets") ?? [])
    .map(t => fromUuidSync(t.token ?? "", { strict: false })).filter(Boolean);
  const targets = (carded.length ? carded : Array.from(game.user.targets).map(t => t.document)).filter(t => (t !== origin) && t.actor);
  if ( !targets.length ) return true;

  // Core#356 (§661): the type the author picked before the roll (Chromatic Orb: the engine's window, §16.27; runtime/areas/areas.mjs puts it on the
  // activity's rolls). Declarations read it (`activity.dealsType`), and a `damageType: "weapon"` step deals it when the first part offers
  // it. dnd5e's own dialog picks after this hook: a roll made through it alone has no pick here, and every listed type counts.
  const picked = config[MODULE_ID]?.damageType ?? null;
  // `damageType: "weapon"`: the weapon's type (the activity's first damage part, else the item's).
  const weaponType = weaponStepType(activity, picked);
  const typeOf = s => (s.damageType === "weapon") ? weaponType : s.damageType;
  const perTarget = targets.map(target => fire("preDamageRoll", { actor: source, source, target: target.actor, activity, sourceToken: origin, targetToken: target, pickedType: picked })
    // `oncePerTurn: "target"`: this target already took the part this turn, it is not rolled for it (core/damage/once-per-target.mjs).
    .filter(d => {
      const taken = bonusTakenBy(source, d, target);
      if ( taken ) log(`bonus damage: ${d.name} already taken by ${target.name} this turn`);
      return !taken;
    })
    .flatMap(d => stepsOf(d, "damage").filter(s => typeOf(s)).map(s => ({ name: d.name, formula: s.formula, damageType: typeOf(s),
      once: (d.oncePerTurn === true) ? bonusKeyOf(d) : null, onceTarget: (oncePerTurnScope(d.oncePerTurn) === "target") ? bonusKeyOf(d) : null, perCast: (d.oncePerCast === true) ? bonusKeyOf(d) : null, spends: s.spends ?? null, identifier: d.identifier ?? null,
      key: bonusKeyOf(d), ask: d.ask ?? null, item: d.item ?? null, oneTarget: d.oneTarget === true }))));
  const candidates = new Map(perTarget.flat().map(s => [partKey(s), s]));
  if ( !candidates.size ) return true;
  // §223 (#12): an optional part (`ask`, Dreadful Strike) is added only if the author accepted it before the roll
  // (adapter/engine/messages.mjs, `rollDamageForAttack`); a roll made outside the engine has none.
  const accepted = config[MODULE_ID]?.acceptedBonuses ?? [];
  for ( const s of Array.from(candidates.values()).filter(x => x.ask && !accepted.includes(x.key)) ) {
    candidates.delete(partKey(s));
    log(`bonus damage: ${s.name} not chosen`);
  }
  if ( !candidates.size ) return true;
  // §19.9: "once per turn" ("Pull of Death") — any turn, in combat; marked on the author's actor.
  const turn = bonusTurnKey();
  // #291 (§569): « once per cast » (Elemental Affinity: « one damage roll of that spell ») — every ray, dart or leap of one cast shares it.
  const cast = castOfDamageRoll(message);
  const spent = s => bonusSpent(source, s.once) || spentInCast(cast, s.perCast);
  // Core#358 (DAMAGE.md DAM-04, DAM-11): a part for one target only needs only the target it goes to — the author's choice
  // (`bonusTargets`, adapter/engine/messages.mjs) among the targets that justify it, else the first of them.
  const holders = s => targets.filter((t, i) => perTarget[i].some(o => partKey(o) === partKey(s))).map(t => t.uuid);
  for ( const s of Array.from(candidates.values()).filter(x => x.oneTarget) ) {
    const token = pickOneTarget(config[MODULE_ID]?.bonusTargets?.[s.key] ?? null, holders(s));
    const target = targets.find(t => t.uuid === token);
    if ( target ) Object.assign(s, { target: token, targetName: target.name });
  }
  const agreed = Array.from(candidates.values()).filter(s => !spent(s) && (s.oneTarget ? !!s.target : perTarget.every(list => list.some(o => partKey(o) === partKey(s)))));
  for ( const s of agreed ) {
    if ( s.once && turn ) source.setFlag(MODULE_ID, `oncePerTurn.${s.once}`, turn).catch(err => console.warn(`${MODULE_ID} | ${s.name}: turn not marked`, err));
    // Once per turn and per target: every target of the roll took the part now (the one target it went to, for `oneTarget`).
    if ( s.onceTarget && turn ) markBonusTaken(source, s.onceTarget, s.target ? [s.target] : targets.map(t => t.uuid))
      .catch(err => console.warn(`${MODULE_ID} | ${s.name}: targets not marked`, err));
  }
  for ( const s of agreed.filter(x => x.perCast) ) spendInCast(cast, s.perCast);
  for ( const s of Array.from(candidates.values()).filter(spent) ) log(`bonus damage: ${s.name} already used this ${s.perCast ? "cast" : "turn"}`);
  const dropped = Array.from(candidates.values()).filter(s => !agreed.includes(s) && !spent(s));
  if ( dropped.length ) ui.notifications.warn(loc("DegatsBonusDivergents", { names: dropped.map(s => s.name).join(", ") }));

  // §74: a part that spends an effect of its item carried by the author (Zephyr Strike) — it ends, this damage is the last.
  for ( const s of agreed.filter(x => x.spends) ) {
    const spent = (source.appliedEffects ?? source.effects ?? []).filter(e => comesFromItemEffect(e, s.spends)
      && (!s.identifier || (identifierOf(originItemOf(e) ?? {}).id === s.identifier)));
    for ( const e of spent ) e.delete().then(() => log(`${s.name}: "${e.name}" spent`), err => console.warn(`${MODULE_ID} | ${e.name}: not removed`, err));
  }
  // §223: an optional part spends a use of the activity that keeps count (Dreadful Strike: Wisdom per Long Rest).
  for ( const s of agreed.filter(x => x.ask?.uses) ) {
    const uses = usesHolderOf(shownActivityOf(fromUuidSync(s.item ?? "", { strict: false }), s.ask.uses));
    if ( uses ) uses.spend()
      .then(() => log(`${s.name}: one use spent`), err => console.warn(`${MODULE_ID} | ${s.name}: use not spent`, err));
  }
  const data = activity.getRollData();
  // §438: the formula written with the actor's data and its computed dice groups (`2d(6 + 2 * min(1, floor(5 / 11)))` → `2d6`),
  // for the roll and for what the card shows of it.
  for ( const s of agreed ) {
    // §594: `@scaling` is the step of the item that declares the part (a cantrip that enchanted the weapon: its step at the caster's
    // level), not the weapon's (always 0).
    const own = s.item ? fromUuidSync(s.item, { strict: false }) : null;
    const ownScaling = (own && (own !== activity.item) && /@scaling/.test(s.formula)) ? own.getRollData?.()?.scaling : null;
    try { s.formula = tidyDice(Roll.replaceFormulaData(s.formula, ownScaling ? { ...data, scaling: ownScaling } : data, { missing: "0" })); } catch(err) { logQuiet(err); }
  }
  // §594: a part that scales to no die at this level (« 0d8 » below the cantrip's first step) adds nothing.
  for ( const s of agreed.filter(x => noDice(x.formula)) ) log(`bonus damage: ${s.name} has no die at this level (${s.formula})`);
  agreed.splice(0, agreed.length, ...agreed.filter(x => !noDice(x.formula)));
  for ( const s of agreed ) {
    // Same shape as a part of the system (data/activity/base-activity.mjs:933-939); the critical
    // applies to all the parts of the roll, bonus dice included (2024 rule).
    // §161: a list of types (Conjure Minor Elementals: acid, cold, fire, lightning). Core#321: the part deals the one the author
    // chose before the roll (adapter/engine/messages.mjs, `bonusTypes`), else the first; the list stays, for dnd5e's dialog when it
    // is shown.
    const types = [s.damageType].flat();
    const type = pickedType(types, config[MODULE_ID]?.bonusTypes?.[s.key]);
    if ( types.length > 1 ) s.chosenType = type;
    // `bonusPart`: the type of the spell's own parts (runtime/areas/areas.mjs, §16.27) does not overwrite it.
    const one = s.target ? { oneTarget: s.target } : {};
    config.rolls.push({ data, parts: [s.formula], options: { type, types, properties: [], [MODULE_ID]: { bonusPart: s.key, ...one },
      ...(s.target ? { flavor: loc("DegatsBonusUneCible", { name: s.name, target: s.targetName }) } : {}) } });
    log(`bonus damage: ${s.name} +${s.formula} ${type}${types.length > 1 ? ` (of ${types.join("/")})` : ""}${s.target ? ` for ${s.targetName} only` : ""}`);
  }
  if ( agreed.length ) foundry.utils.setProperty(message, `data.flags.${MODULE_ID}.bonuses`, agreed);
  return true;
}

/* -------------------------------------------- */
/*  Creature's turn (startOfTurn, endOfTurn)      */
/* -------------------------------------------- */

/**
 * A turn declaration, apart from the others: a step that fails (effect already removed, roll refused) is logged under the name of
 * the declaration, and the creature's other effects still play their turn.
 */
async function apart(d, token, moment, play) {
  try { await play(); }
  catch(err) { console.error(`${MODULE_ID} | ${d.name}: turn trigger failed on ${token.name} (${moment})`, err); }
}

/**
 * A creature's turn starts or ends, wherever it is: the declarations carried by its effects
 * (Hold Person: "repeats the save at the end of each of its turns") replay the saving throw
 * of the original activity (adapter/areas/areas.mjs, resaveAgainst). §19: they also deal damage to it
 * (`damage`, `to: "bearer"`: Melf's Acid Arrow, "Inflict Nightmares"), then the effect can drop (`remove`).
 * Active GM only; one queue per creature.
 */
function turnMoment(moment, combatant, turnKey=null) {
  const token = combatant?.token;
  const actor = token?.actor;
  if ( !actor ) return;
  return enqueue(`turn:${token.uuid}`, async () => {
    // §484: the creature is also `self` — a trait that looks at the creature itself (`self.inSunlight`).
    const declarations = fire(moment, { actor, target: actor, source: null, targetToken: token, self: actor, selfToken: token });
    for ( const d of declarations ) await apart(d, token, moment, async () => {
      // §484: a creature trait (no placed effect) deals it damage on its turn (Sunlight Hypersensitivity).
      if ( d.via === null ) return selfDamage(d, token, moment);
      // §42.2: "at the end of its NEXT turn" — an effect that the engine drops itself (`remove`) and that was placed
      // during this turn waits for the next one (`placedOn`, recorded when placed: runtime/spells/cantrips.mjs).
      // #351 (§657): a `remove` marked `currentTurn` ends with the turn it was placed in (Steady Aim: "on the current turn").
      const removes = stepsOf(d, "remove");
      if ( removes.length && removalWaits({ turnKey, currentTurn: removes.some(s => s.currentTurn === true),
        placedOn: turnKey ? ((await fromUuid(d.effect ?? ""))?.getFlag?.(MODULE_ID, "placedOn") ?? null) : null }) ) return;
      // Repeated save and damage of the bearer together: the damage counts only if the save is failed (Thorn of
      // For example: a save at each start of turn, 1d6 damage if it fails; §19.6) — it
      // travels with the save card, which the resolution applies (runtime/engine/engine.mjs, `resave.onFail`).
      const bearerDamage = stepsOf(d, "damage").filter(s => s.to === "bearer");
      const resaves = stepsOf(d, "resave");
      for ( const step of resaves ) {
        const effect = await fromUuid(d.effect ?? "");
        // An effect placed by an HP tier (`hpTiers`) may not name its activity: the item's.
        const origin = (await fromUuid(d.activity ?? "")) ?? (step.ability ? (await fromUuid(d.item ?? ""))?.system?.activities?.contents?.[0] : null);
        const activity = saveActivityOf(origin);
        // C12-e: `ability` — the save the data lacks (Power Word Stun), at the caster's spell DC.
        const declared = step.ability ? declaredSave(activity, step.ability) : null;
        if ( !effect || ((activity?.type !== "save") && !declared) ) { log(`${d.name}: repeated saving throw impossible (effect or save activity not found)`); continue; }
        // §43.1: the counter's failure threshold is reached — no more saves.
        if ( step.tally && tallySettled(effect.getFlag(MODULE_ID, "tally")) ) continue;
        // A counted first stage (`tally.effect`) asks ONE save per effect: while its own card is open, no other is asked. A card whose effect
        // is gone (a second breath replaced it) follows the new effect instead of leaving it with none.
        if ( step.tally?.effect ) {
          const { own, orphan } = openCountedResave(token.uuid, step.tally.effect, effect.uuid);
          if ( own ) { log(`${d.name}: a repeated saving throw is still open for ${token.name}, none asked (${moment})`); continue; }
          if ( orphan ) { await adoptCountedResave(orphan, effect); log(`${d.name}: the open repeated save now answers for the new "${effect.name}"`); continue; }
        }
        // §403: Compulsion — the save is replayed only after the walk imposed by the caster (runtime/spells/compulsion.mjs).
        if ( step.ifCompelled ) {
          if ( !effect.getFlag(MODULE_ID, "compelled")?.moved ) { log(`${d.name}: ${token.name} was not directed this turn, no saving throw`); continue; }
          await effect.unsetFlag(MODULE_ID, "compelled");
        }
        // §42.2: Fear — the save is replayed only if the creature ends its turn without seeing the caster.
        if ( step.unlessSeesOrigin && casterInSight(token, effect, activity.item?.actor ?? null) ) {
          log(`${d.name}: ${token.name} still sees the caster, no saving throw (${moment})`);
          continue;
        }
        log(`${d.name}: ${token.name} repeats the saving throw (${moment})`);
        const onFail = bearerDamage.length
          ? { item: d.item, identifier: d.identifier, name: d.name, scaling: effect.getFlag?.("dnd5e", "scaling") ?? 0,
            steps: bearerDamage.map(({ formula, damageType, activity: id }) => ({ formula, damageType, activity: id })) }
          : null;
        // §37: `keep` (succeeded, the effect stays) and `onFail: "dodge"` (failed, the Dodge action)
        // — Bestow Curse, "Cursed Actions".
        await resaveAgainst(effect, activity, token, moment, { onFail, keep: step.keep === true, dodge: step.onFail === "dodge", tally: step.tally ?? null, save: declared,
          exhaustion: step.exhaustion ?? 0,
          // §495 (block B15): the condition ladder — its rungs are effects of the item carrying the rule.
          stages: step.stages ? { item: d.item ?? null, stages: step.stages, onSuccess: step.onSuccess ?? "down", critEnds: step.critEnds === true } : null });
      }
      if ( resaves.length && bearerDamage.length ) return;
      for ( const step of bearerDamage ) {
        const effect = await fromUuid(d.effect ?? "");
        if ( !effect ) continue;
        const item = await fromUuid(d.item ?? "");
        // §157: a healing activity (Heroism: Temporary Hit Points at the start of each turn) goes through the same path —
        // its dice have the type "temphp" or "healing", which dnd5e applies as healing.
        const heals = (item?.system?.activities?.get?.(step.activity ?? "")?.type === "heal") || ["healing", "temphp"].includes(step.damageType);
        // Issue #40: a dead creature no longer takes the damage of its turn.
        if ( spareBearer({ dead: isDeadActor(actor), heals }) ) { log(`${d.name}: ${token.name} is dead, no damage (${moment})`); continue; }
        await inflict({
          step, item, scaling: effect.getFlag?.("dnd5e", "scaling") ?? 0, targetUuid: token.uuid,
          speaker: ChatMessage.implementation.getSpeaker({ token }),
          flavor: loc(heals ? "SoinsPorteur" : "DegatsPorteur", { item: d.name, name: token.name }),
          flags: { bearerDamage: { item: d.identifier, effect: d.effect, moment } }
        });
        log(`${d.name}: ${token.name} takes its damage (${moment})`);
      }
      if ( stepsOf(d, "remove").length ) {
        const effect = await fromUuid(d.effect ?? "");
        if ( effect ) { await effect.delete(); log(`${d.name}: the effect ends on ${token.name} (${moment})`); }
      }
    });
  });
}

/**
 * §484: the damage a trait deals its bearer on its turn (`to: "self"`, no placed effect) —
 * "at the start of its turn in sunlight, it takes 20 radiant damage"; the condition (`if`) was already met by `fire`.
 * A dead creature no longer takes it (issue #40).
 */
async function selfDamage(d, token, moment) {
  const actor = token.actor;
  const steps = stepsOf(d, "damage").filter(s => s.to === "self");
  if ( !steps.length ) return;
  const item = await fromUuid(d.item ?? "");
  for ( const step of steps ) {
    const heals = (item?.system?.activities?.get?.(step.activity ?? "")?.type === "heal") || ["healing", "temphp"].includes(step.damageType);
    if ( spareBearer({ dead: isDeadActor(actor), heals }) ) { log(`${d.name}: ${token.name} is dead, no damage (${moment})`); continue; }
    await inflict({
      step, item, targetUuid: token.uuid,
      speaker: ChatMessage.implementation.getSpeaker({ token }),
      flavor: loc(heals ? "SoinsPorteur" : "DegatsPorteur", { item: d.name, name: token.name }),
      flags: { selfDamage: { item: d.identifier, moment } }
    });
    log(`${d.name}: ${token.name} takes its own trait's damage (${moment})`);
  }
}

/**
 * §334: at the start of a creature's turn, the effects it placed on others (`originTurnStart`, carried by the effect)
 * — their bearer takes its damage ("Submersion", "Whirlwind", "Chewing": "at the start of each of the …'s turns").
 */
function originTurnMoment(combatant) {
  const origin = combatant?.actor;
  const scene = combatant?.token?.parent;
  if ( !origin || !scene ) return;
  const tasks = [];
  for ( const token of scene.tokens ) {
    const actor = token.actor;
    if ( !actor || (actor === origin) || !actor.effects?.size ) continue;
    tasks.push(enqueue(`turn:${token.uuid}`, async () => {
      const declarations = fire("originTurnStart", { actor, target: actor, source: origin, targetToken: token });
      for ( const d of declarations ) await apart(d, token, "originTurnStart", async () => {
        const item = await fromUuid(d.item ?? "");
        if ( !item?.actor || (item.actor.uuid !== origin.uuid) ) return;
        const effect = await fromUuid(d.effect ?? "");
        if ( !effect ) return;
        for ( const step of stepsOf(d, "damage").filter(s => s.to === "bearer") ) {
          // Issue #40: nor those of the turn of the creature that placed the effect.
          if ( spareBearer({ dead: isDeadActor(actor), heals: false }) ) { log(`${d.name}: ${token.name} is dead, no damage (start of ${origin.name}'s turn)`); continue; }
          await inflict({
            step, item, scaling: effect.getFlag?.("dnd5e", "scaling") ?? 0, targetUuid: token.uuid,
            speaker: ChatMessage.implementation.getSpeaker({ token }),
            flavor: loc("DegatsPorteur", { item: d.name, name: token.name }),
            flags: { bearerDamage: { item: d.identifier, effect: d.effect, moment: "originTurnStart" } }
          });
          log(`${d.name}: ${token.name} takes its damage (start of ${origin.name}'s turn)`);
        }
      });
    }));
  }
  return Promise.all(tasks);
}

function onTurnChange(combat, prior, current) {
  // "Previous turn": the turn left does not end, the one returned to does not restart — no damage or save replayed.
  if ( turnWentBack(prior, current) ) return;
  // Tasks go back to the router: a queue that fails is logged under the registration's label, instead of being lost.
  return Promise.all([
    turnMoment("endOfTurn", combat.combatants.get(prior?.combatantId), turnKeyAt(combat, prior)),
    turnMoment("startOfTurn", combat.combatants.get(current?.combatantId)),
    originTurnMoment(combat.combatants.get(current?.combatantId))
  ]);
}

/* -------------------------------------------- */
/*  Marks consumed at the attack roll (B10)     */
/* -------------------------------------------- */

/**
 * An attack roll has just been made (`attack` message, hit or miss): the marks it concerns drop — Guiding
 * Bolt ("the next attack against it"), Vicious Mockery ("its next attack"). They gave their
 * advantage or their disadvantage to the roll (B6, adapter/engine/triggers.mjs, `declaredAttackModifiers`). Active GM only.
 * The attack that PLACES the mark (Guiding Bolt) places it after its own roll: it does not consume it.
 */
async function onAttackRolled(message) {
  const sourceToken = speakerTokenOf(message);
  if ( !sourceToken ) return;
  const activity = message.getAssociatedActivity?.() ?? null;
  const removed = new Set();
  for ( const t of message.system?.targets ?? [] ) {
    const targetToken = fromUuidSync(t.token, { strict: false });
    for ( const mark of consumedMarks(sourceToken, targetToken, activity, message.rolls?.[0]?.options?.attackMode ?? null) ) {
      if ( removed.has(mark.effect) ) continue;
      removed.add(mark.effect);
      const effect = await fromUuid(mark.effect);
      if ( !effect ) continue;
      await effect.delete();
      log(`${mark.name}: ${mark.bearer}'s mark consumed by ${sourceToken.name}'s attack`);
    }
  }
}

/* -------------------------------------------- */
/*  Damage taken by an effect's bearer (isDamaged)      */
/* -------------------------------------------- */

/**
 * The creature has just lost HP or Temporary Hit Points, wherever the damage comes from (engine
 * resolution, system tray, token bar): `dnd5e.damageActor`, emitted on all clients by
 * `onUpdateHP` (data/actor/templates/attributes.mjs) when the total HP + Temporary Hit Points drops. The effects
 * it carries react (`via: "effect"`): B8 `remove` — the effect ends (Sleep, Hypnotic Pattern);
 * B4 `resave` — it replays the save ("Domination", Hideous Laughter). Active GM only.
 * Limit: at 0 HP with no Temporary Hit Points, HP no longer drop and the hook does not fire.
 */
/** Delay after which the noted author of the last damage no longer counts (HP written by hand afterwards have none). */
const DAMAGER_FRESH_MS = 10000;

/**
 * §65: `dnd5e.preApplyDamage`, on the applying client: the damage's author (the damage message's actor — engine card
 * in `origin`, dnd5e button in `originatingMessage`) goes out in the same write as the HP; unknown (token bar,
 * typed damage), it is cleared. Read by `onDamaged` for the `by: "originSide"` declarations.
 */
function recordDamager(actor, amount, updates, options) {
  if ( !(amount > 0) || !actor ) return;
  const message = [options?.origin, options?.originatingMessage].find(m => m instanceof ChatMessage) ?? null;
  const damager = message?.getAssociatedActor?.() ?? null;
  // §294: the activity the damage comes from, for `by: "otherActivity"`.
  const activity = message?.getAssociatedActivity?.()?.uuid ?? null;
  // §499: the parts taken (type, amount, multiplier), noted when computing that same damage (same `options` object).
  const parts = options ? (CALCULATED.get(options) ?? null) : null;
  updates[`flags.${MODULE_ID}.damagedBy`] = { uuid: damager?.uuid ?? null, activity, at: Date.now(), parts };
}

/** §499: the parts dnd5e computed for an application in progress, by its `options` object (computation then application, same call). */
const CALCULATED = new WeakMap();

/** §499: `dnd5e.calculateDamage` (actor.mjs, after Resistances) — the parts, kept for `recordDamager`. A preview is not applied. */
function noteCalculated(actor, damages, options) {
  if ( options && (typeof options === "object") ) CALCULATED.set(options, takenParts(damages));
}

/** §499: the noted author of the last damage, if fresh: `{ uuid, activity, parts }`, or null. */
function freshDamager(actor) {
  const noted = actor?.getFlag?.(MODULE_ID, "damagedBy");
  return (noted && ((Date.now() - (noted.at ?? 0)) <= DAMAGER_FRESH_MS)) ? noted : null;
}

/**
 * §499 (B19): the same-amount riposte (`damage { to: "source", same }`) — the author of the damage the bearer has just taken
 * takes it in turn (their own Resistances count), card and notice for the whole table.
 */
async function returnDamage(actor, d, step, noted) {
  const attacker = noted?.uuid ? fromUuidSync(noted.uuid, { strict: false }) : null;
  if ( !attacker || (attacker === actor) || (attacker.uuid === actor.uuid) || !((attacker.system?.attributes?.hp?.value ?? 0) > 0) ) {
    log(`${d.name}: no attacker to return the damage to`);
    return;
  }
  const damages = returnedDamage(noted.parts ?? [], { same: step.same, damageType: step.damageType ?? null });
  if ( !damages.length ) { log(`${d.name}: nothing to return (${noted.parts ? "no part kept" : "damage parts unknown"})`); return; }
  const n = damages.reduce((sum, p) => sum + p.value, 0);
  // null: the attacker is gone meanwhile, nothing was applied and nothing is told.
  if ( !(await applyDamageInOrder(attacker, damages.map(p => ({ value: p.value, type: p.type })))) ) return;
  const types = damages.map(p => CONFIG.DND5E.damageTypes?.[p.type]?.label ?? p.type).join(", ");
  log(`${d.name}: ${attacker.name} takes ${n} damage back (${damages.map(p => `${p.value} ${p.type}`).join(", ")})`);
  const attackerToken = tokenOf(attacker);
  await say({ actor }, locEsc("RenvoiDegats.Carte", { item: d.name, name: attacker.name, n, types }),
    { returned: { item: d.identifier, from: actor.uuid, to: attacker.uuid, amount: n, damages } });
  if ( attackerToken ) notice(attackerToken, { key: "RenvoiDegats.Avis", data: { n } }, "info", { all: true, action: "damageReturned", outcome: "success" });
}

/** The disposition of an actor's token on the displayed scene, or null. */
function dispositionOf(actor) {
  const token = actor ? tokenOf(actor) : null;
  return (token?.document ?? token)?.disposition ?? null;
}

/** §181: the side of an actor's token on the displayed scene, or null. */
function sideOfActor(actor) {
  const token = actor ? tokenOf(actor) : null;
  return token ? sideOf(token) : null;
}

/** §65: does the damage the actor has just taken come from the effect's caster or one of their allies? */
function byOriginSide(actor, d) {
  const noted = actor.getFlag(MODULE_ID, "damagedBy");
  if ( !noted?.uuid || ((Date.now() - (noted.at ?? 0)) > DAMAGER_FRESH_MS) ) return false;
  const damager = fromUuidSync(noted.uuid, { strict: false });
  const origin = d.source ? fromUuidSync(d.source, { strict: false }) : null;
  return damagedByOriginSide({ damager: damager?.uuid ?? null, origin: origin?.uuid ?? null,
    damagerDisposition: dispositionOf(damager), originDisposition: dispositionOf(origin),
    damagerSide: sideOfActor(damager), originSide: sideOfActor(origin) });
}

/** §294: does the damage the actor has just taken come from an activity other than the one that placed the effect? Unknown: yes. */
function byOtherActivity(actor, d) {
  const noted = actor.getFlag(MODULE_ID, "damagedBy");
  if ( !noted?.activity || ((Date.now() - (noted.at ?? 0)) > DAMAGER_FRESH_MS) ) return true;
  return !sameActivity(noted.activity, d.activity);
}

function onDamaged(actor, changes) {
  if ( !(changes?.total < 0) || !actor ) return;
  const token = tokenOf(actor);
  const tokenDocument = token?.document ?? token ?? null;
  // §499: the activity and the types of the damage taken, if known and fresh (`activity.isMelee`, `damage.hasType`).
  const noted = freshDamager(actor);
  const hurtBy = noted?.activity ? fromUuidSync(noted.activity, { strict: false }) : null;
  const damageTypes = noted?.parts ? [...new Set(noted.parts.map(p => p.type))] : null;
  const declarations = matching("isDamaged", { actor, target: actor, source: null, targetToken: tokenDocument, activity: hurtBy, damageTypes })
    .filter(d => (d.via === "effect") && d.effect)
    // §65: "if you or your allies deal it damage" (Suggestion) — other damage does not count.
    .filter(d => (d.by !== "originSide") || byOriginSide(actor, d))
    .filter(d => (d.by !== "otherActivity") || byOtherActivity(actor, d));
  if ( !declarations.length ) return;
  return enqueue(`damaged:${actor.uuid}`, async () => {
    for ( const d of declarations ) {
      const effect = await fromUuid(d.effect);
      if ( !effect ) continue;   // already removed (two declarations of the same item, or removed in the meantime)
      if ( stepsOf(d, "remove").length ) {
        await effect.delete();
        log(`${d.name}: ends on ${actor.name}, who just took damage`);
        await say({ actor }, locEsc("FinSurDegats", { name: actor.name, item: d.name }),
          { ended: { effect: d.effect, item: d.identifier, actor: actor.uuid, moment: "isDamaged" } });
        continue;
      }
      // Warding Bond (§16.11): the effect's caster takes the same amount (or the declared formula).
      for ( const step of stepsOf(d, "damage").filter(s => s.to === "origin") ) {
        // §156: the engine always shares; a module that would do so too is disarmed beforehand (below), and again here if needed.
        const owner = await disarmForeignDamageShare(effect).catch(logQuiet);
        if ( owner ) log(`${d.name}: damage sharing by ${owner} disarmed, the engine shares`);
        const origin = await fromUuid(d.source ?? "");
        if ( !origin || (origin === actor) || !((origin.system?.attributes?.hp?.value ?? 0) > 0) ) continue;
        const amount = step.formula ? (await new Roll(step.formula).evaluate()).total : -changes.total;
        if ( !(amount > 0) ) continue;
        // In the creature's turn (adapter/health/hp-order.mjs): the area that hurt the bearer may be hurting its protector right now.
        // null: the protector is gone meanwhile, nothing was applied and nothing is told.
        if ( !(await applyDamageInOrder(origin, step.formula ? [{ value: amount, type: step.damageType }] : amount)) ) continue;
        log(`${d.name}: ${origin.name} takes ${amount} damage along with ${actor.name}`);
        await say({ actor: origin }, locEsc("PartageDegats", { name: origin.name, item: d.name, n: amount, bearer: actor.name }),
          { shared: { item: d.identifier, from: actor.uuid, to: origin.uuid, amount } });
      }
      // §499 (B19): the same-amount riposte.
      for ( const step of stepsOf(d, "damage").filter(s => (s.to === "source") && ("same" in s)) ) await returnDamage(actor, d, step, noted);
      const resave = stepsOf(d, "resave")[0];
      if ( !resave ) continue;
      const activity = saveActivityOf(await fromUuid(d.activity ?? ""));
      if ( (activity?.type !== "save") || !tokenDocument ) { log(`${d.name}: saving throw on damage impossible (save activity or token not found)`); continue; }
      log(`${d.name}: ${actor.name} repeats the saving throw (damage taken)`);
      await resaveAgainst(effect, activity, tokenDocument, "isDamaged", { advantage: resave.advantage === true });
    }
  });
}

/**
 * §156: an effect whose item declares damage sharing toward the caster (Warding Bond), which another module marks to
 * do so too (BLFX, after the effect's creation): its mark is disarmed — otherwise the caster would pay twice.
 */
async function onEffectMarked(effect) {
  if ( !foreignDamageShare(effect) || (effect.parent?.documentName !== "Actor") ) return;
  const shares = declarationsOfEffects(effect.parent)
    .some(d => (d.effect === effect.uuid) && [d.on].flat().includes("isDamaged") && stepsOf(d, "damage").some(s => s.to === "origin"));
  if ( !shares ) return;
  const owner = await disarmForeignDamageShare(effect);
  if ( owner ) log(`${effect.name}: damage sharing by ${owner} disarmed, the engine shares`);
}

/**
 * §484: on the client that rolls, an ability check (skills, Initiative) or a saving throw with the Disadvantage that a trait
 * declares conditionally (`rollDisadvantage`: "in sunlight, Disadvantage on ability checks"). The dnd5e roll window
 * shows it; the GM can dismiss it by hand.
 */
const onPreRollDisadvantage = kind => (config, dialog) => {
  const actor = config?.subject;
  const roll = config?.rolls?.[0];
  if ( (actor?.documentName !== "Actor") || !roll ) return true;
  const traits = { skill: config.skill ?? null, tool: config.tool ?? null };
  const names = declaredRollDisadvantage(actor, kind, null, traits);
  // The counterpart (`rollAdvantage`): dnd5e itself combines both when the roll has one and the other.
  const favoured = declaredRollAdvantage(actor, kind, null, traits);
  // Arcana lot 9 (Helpful Friend): a paid Advantage is offered only through dnd5e's roll dialog (Advantage preselected, the player may
  // pick Normal); the use is spent after the roll, if it was made with Advantage (`onRolledPaidAdvantage`).
  const paid = (dialog?.configure !== false) ? paidRollAdvantage(actor, kind, null, traits) : [];
  if ( paid.length ) {
    paidPending.set(actor.uuid, { name: paid[0].name, activity: paid[0].activity.uuid, at: Date.now() });
    favoured.push(paid[0].name);
  } else paidPending.delete(actor.uuid);
  if ( !names.length && !favoured.length ) return true;
  roll.options ??= {};
  if ( names.length ) roll.options.disadvantage = true;
  if ( favoured.length ) roll.options.advantage = true;
  const what = `${actor.name}: ${kind} (${config.ability ?? config.skill ?? "?"})`;
  if ( names.length ) log(`${what} with Disadvantage (${names.join(", ")})`);
  if ( favoured.length ) log(`${what} with Advantage (${favoured.join(", ")})`);
  return true;
};

/** Arcana lot 9: the paid Advantage offered to the roll an actor is configuring (one at a time per actor, forgotten after 10 minutes). */
const paidPending = new Map();
const PAID_TTL = 600000;

/**
 * Arcana lot 9 (Helpful Friend): after a check, the use of the paid Advantage offered for it is spent if the roll was made with
 * Advantage; a visual and sound feedback for the whole table.
 */
async function onRolledPaidAdvantage(rolls, data) {
  const actor = data?.subject;
  const pending = actor ? paidPending.get(actor.uuid) : null;
  if ( !pending ) return;
  paidPending.delete(actor.uuid);
  if ( (Date.now() - pending.at > PAID_TTL) || (rolls?.[0]?.hasAdvantage !== true) ) return;
  const activity = await fromUuid(pending.activity);
  const holder = activity ? usesHolderOf(activity) : null;
  if ( !holder?.left ) return;
  await holder.spend();
  const token = actor.token ?? actor.getActiveTokens?.(false, true)?.[0] ?? null;
  if ( token ) notice(token, pending.name, "gain", { all: true, action: "command", outcome: "success" });
  log(`${actor.name}: ${pending.name}, a use spent for Advantage on the check`);
}

/** §884: removes the traces that this usage message left on its user. */
async function dropTraces(message) {
  const actor = message.getAssociatedActivity?.()?.actor ?? message.getAssociatedActor?.();
  const traces = Array.from(actor?.effects ?? []).filter(e => e.getFlag(MODULE_ID, "trace") && (e._source.system?.origin?.message === message.uuid));
  for ( const trace of traces ) await trace.delete();
  if ( traces.length ) log(`${actor.name}: use given up, trace removed (${traces.map(t => t.name).join(", ")})`);
}

export function registerTriggers() {
  route("dnd5e.preRollAbilityCheckV2", onPreRollDisadvantage("check"), { label: "declared Disadvantage on ability checks" });
  route("dnd5e.preRollSavingThrowV2", onPreRollDisadvantage("save"), { label: "declared Disadvantage on saving throws" });
  // Arcana lot 9 (Helpful Friend): the paid Advantage's use, spent after the check (skills and tools fire their own hook).
  for ( const hook of ["dnd5e.rollAbilityCheck", "dnd5e.rollSkill", "dnd5e.rollToolCheck"] ) {
    route(hook, onRolledPaidAdvantage, { label: "paid Advantage: use not spent" });
  }
  route("createActiveEffect", onEffectMarked, { executor: true, label: "Warding Bond: foreign damage sharing not disarmed" });
  route("updateActiveEffect", onEffectMarked, { executor: true, label: "Warding Bond: foreign damage sharing not disarmed" });
  route("dnd5e.preRollDamageV2", onPreRollDamage, { cancellable: true, label: "trigger bonus damage" });
  route("combatTurnChange", onTurnChange, { executor: true, label: "creature's turn: triggers interrupted" });
  route("dnd5e.calculateDamage", noteCalculated, { label: "damage taken: parts not noted" });
  route("dnd5e.preApplyDamage", recordDamager, { label: "damage taken: source not recorded" });
  route("dnd5e.damageActor", onDamaged, { executor: true, label: "damage taken: bearer's effects not handled" });
  // Trace of a use (§16.9, content `trace: true`): not for an area replay or a repeated saving throw.
  // Marks consumed (§16.12, B10): at the attack roll message.
  route("createChatMessage", async message => {
    if ( message.type === "attack" ) return onAttackRolled(message);
    if ( (message.type !== "usage") || message.getFlag(MODULE_ID, "areaTick") || message.getFlag(MODULE_ID, "resave") ) return;
    const effect = await leaveTrace(message);
    if ( effect ) log(`${effect.name}: trace placed on ${effect.parent?.name}`);
    // §884: given up while the trace was being placed (a jump refused at once): the card is already gone.
    if ( effect && !game.messages.has(message.id) ) await dropTraces(message);
  }, { executor: true, label: "trace or mark not handled" });
  // §884: a use given up takes back the trace it left on its user (the Advantage a jump gives). A card the GM deletes is not that.
  route("deleteChatMessage", message => ((message.type === "usage") && message.getFlag(MODULE_ID, "cancelled")) ? dropTraces(message) : null,
    { executor: true, label: "use given up: trace not removed" });
}
