/**
 * Bardic Inspiration (SPEC §33): "once within the hour, when the creature fails a D20 Test, it can roll the Bardic Inspiration
 * die and add the result to it, which can turn the failure into a success". The inspired creature bears the "Inspired" effect of
 * the bard's item (origin: the `bardic-inspiration` item); the die is the bard's scale (`@scale.bard.inspiration`, d6 → d12).
 *
 * The engine offers it on the rolls it reads: an attack roll that misses a target, a failed save — to the creature's player
 * (otherwise to the GM), before the verdict leaves for the core (runtime/engine/engine.mjs). The die is rolled openly, the
 * effect removed.
 */

import { MODULE_ID } from "../../constants.mjs";
import { formulaShown } from "../../core/rolls/formula-text.mjs";
import { originItemOf, comesFromItemEffect } from "../engine/facts.mjs";
import { aurasOf } from "../areas/auras.mjs";
import { helpReach } from "../../core/rolls/roll-bonus-help.mjs";
import { identifierOf, contentOf } from "../content/content.mjs";
import { askChoice } from "../engine/choices.mjs";
import { maximizeDialogConfig } from "../damage/maximize.mjs";
import { combatantFor, readBudget, writeBudget } from "../turn/turn.mjs";
import { inspirationOffer } from "../../core/characters/inspiration.mjs";
import { activityOffered, riderActivity, rerollFormula, rerollOffered, paidReroll, rerollQuestion, rollBonusAnswers, rollBonusFormula, turnedToSuccess } from "../../core/rolls/reroll.mjs";
import { distanceBetween } from "../turn/turn.mjs";
import { lengthIn } from "../movement/units.mjs";
import { seesBetween } from "../vision/vision.mjs";
import { areEnemies } from "../table/factions.mjs";
import { luckAlreadySpent } from "../../core/rolls/luck-before.mjs";
import { lowerSaveOffered } from "../../core/rolls/lowers-save.mjs";
import { d20Facts } from "../rolls/heroic.mjs";
import { logQuiet } from "../../quiet.mjs";

const t = (key, data) => game.i18n.format(`DND5ECOMBAT.Inspiration.${key}`, data ?? {});

/** A bard's Inspiration die (`@scale.bard.inspiration`, d6 → d12), "1d6" by default. */
export function inspirationDieOf(bard) {
  try {
    const die = Roll.replaceFormulaData("@scale.bard.inspiration", bard?.getRollData?.() ?? {}, { missing: "" }).trim();
    if ( /^\d*d\d+$/.test(die) ) return die.startsWith("d") ? `1${die}` : die;
  } catch(err) { logQuiet(err); /* the d6 */ }
  return "1d6";
}

/** The inspiration the actor carries: the effect and the die formula; null if it has none. */
export function inspirationOf(actor) {
  for ( const effect of actor?.appliedEffects ?? actor?.effects ?? [] ) {
    if ( effect.disabled || effect.isSuppressed ) continue;
    const item = originItemOf(effect);
    if ( !item || (identifierOf(item).id !== "bardic-inspiration") ) continue;
    return { effect, formula: inspirationDieOf(item.actor), bard: item.actor?.name ?? "", source: item.actor ?? null };
  }
  return null;
}

/**
 * §113: what a bard can give — the Bardic Inspiration item, the activity that places the "Inspired" effect and its die, if it
 * has a use left; null otherwise.
 */
export function inspirationSourceOf(bard) {
  const item = bard?.items?.find(i => identifierOf(i).id === "bardic-inspiration");
  const activities = Array.from(item?.system?.activities ?? []);
  const activity = activities.find(a => a.effects?.length) ?? activities[0];
  if ( !activity || !(usesLeftFor(activity) > 0) ) return null;
  return { item, activity, formula: inspirationDieOf(bard) };
}

/**
 * The question (the creature's player, otherwise the GM), then the die: returns the result to add, or 0 (declined, no inspiration).
 * @param {Actor} actor
 * @param {{what: string, total: number, needed: number|null, test?: boolean}} context  The failed roll: "attack" or "save", its
 *   total, the threshold; `needed` null for a free check (§113), whose DC the engine does not know. §148: `test` — a check whose DC
 *   is known (carried by the roll): the question says so.
 */
export async function offerInspiration(actor, { what, total, needed, test=false, save=false, seconds=null }) {
  const inspiration = inspirationOf(actor);
  if ( !inspiration ) return 0;
  // §148: known threshold — nothing on a success, nor when even the die's highest result would not be enough (the die is
  // not wasted).
  let max = null;
  try { max = new Roll(inspiration.formula).evaluateSync({ maximize: true }).total; } catch(err) { logQuiet(err); /* unknown formula: we offer it */ }
  const offer = inspirationOffer({ total, needed, max });
  if ( offer !== "offer" ) return 0;
  const answer = await askChoice(actor, {
    actor: actor.uuid, item: t("Nom"),
    // §242: a requested saving throw, hidden DC — not "Check (…)".
    prompt: ((needed === null) && save) ? t("QuestionSave", { what, total, formula: inspiration.formula })
      : (needed === null) ? t("QuestionTest", { what, total, formula: inspiration.formula })
      : test ? t("QuestionDD", { what, total, needed, gap: needed - total, formula: inspiration.formula })
      : t("Question", { what, total, needed, formula: inspiration.formula }),
    // "No" first: with no answer within the timeout, askChoice takes the first option — the inspiration is not spent without
    // consent (user's choice on 2026-09-29, like Dark One's Own Luck).
    options: [{ id: "no", label: t("Non") }, { id: "yes", label: t("Oui", { formula: inspiration.formula }) }],
    ...(Number(seconds) > 0 ? { seconds } : {})
  });
  if ( answer?.id !== "yes" ) return 0;
  const roll = await new Roll(inspiration.formula).evaluate();
  await roll.toMessage({ speaker: ChatMessage.implementation.getSpeaker({ actor }), flavor: t("Carte", { name: actor.name, bard: inspiration.bard }) });
  await inspiration.effect.delete().catch(err => console.warn(`${MODULE_ID} | inspiration not removed`, err));
  return roll.total;
}

/**
 * §94: the activity roll's formula, read before it pays — "@consumed.hd" ("Sustained Symbiosis": "spend a Hit Die, roll it")
 * becomes the die that the consumption will spend (the largest or the smallest remaining). null if nothing to roll.
 */
export function rollFormulaOf(activity) {
  let formula = activity?.roll?.formula;
  if ( !formula ) return null;
  if ( formula.includes("@consumed.hd") ) {
    const hd = activity.actor?.system?.attributes?.hd;
    const which = activity.consumption?.targets?.find(t => t.type === "hitDice")?.target;
    const die = (which === "smallest") ? hd?.smallestAvailable : hd?.largestAvailable;
    if ( !die || (die === "d0") ) return null;
    formula = formula.replaceAll("@consumed.hd", `1${die}`);
  }
  return formula;
}

/**
 * What is left to pay for the activity: the smallest number of remaining uses among those it consumes — of its item, or
 * of another (§90: maneuvers pay from Combat Superiority; dnd5e has already brought the target back to the id of the actor's
 * item, `_remapConsumptionTarget`). Infinity if nothing is counted.
 */
export function usesLeftFor(activity) {
  let left = Infinity;
  const count = item => (item && Number(item.system.uses?.max)) ? Math.max(0, Number(item.system.uses.value) || 0) : Infinity;
  for ( const t of activity?.consumption?.targets ?? [] ) {
    // §94: the uses of the activity itself ("Steel Yourself": once per Long Rest), the Hit Dice ("Sustained Symbiosis").
    if ( t.type === "activityUses" ) { if ( Number(activity.uses?.max) ) left = Math.min(left, Math.max(0, Number(activity.uses.value) || 0)); continue; }
    if ( t.type === "hitDice" ) { left = Math.min(left, Math.max(0, Number(activity.actor?.system?.attributes?.hd?.value) || 0)); continue; }
    if ( t.type !== "itemUses" ) continue;
    left = Math.min(left, count(t.target ? activity.actor?.items.get(t.target) : activity.item));
  }
  if ( left === Infinity ) left = count(activity?.item);
  return left;
}

/**
 * §38: a die that the creature adds to ITS OWN roll, after having seen it (content key `rollBonus: { activity, on, skills }` —
 * Dark One's Own Luck: "add 1d10 to your ability check or saving throw; after seeing the roll, before its effects; once
 * per roll"; §90: Precision Attack, Ambush, "Commanding Presence", Tactical Assessment). Offered if enough is left to pay; yes:
 * the activity is used by dnd5e (its consumptions spent), its roll (`roll.formula`) rolled openly and returned. Returns the result
 * to add, or 0. `needed` absent (a check with no known DC): the question gives only the total.
 * @param {Actor} actor
 * @param {{kind: "save"|"check"|"attack"|"initiative", what: string, total: number, needed?: number, skill?: string,
 *   statuses?: string[]}} context  `statuses`: the conditions that the save avoids or ends (Survivor).
 */
/**
 * Gap survey (2026-10-22): Combat Inspiration (College of Valor 3) — "a creature that has a Bardic Inspiration die from
 * you can use it in these ways. Defense: when it is hit by an attack roll, it can take a Reaction to roll the die and
 * add the result to its AC against that attack, which can make it miss. Offense: just after hitting, it can roll the die
 * and add the result to the attack's damage." The actor's inspiration, if its bard has the feature (key `combatInspiration`).
 */
function combatInspirationOf(actor) {
  const inspiration = inspirationOf(actor);
  if ( !inspiration?.source?.items?.some?.(i => contentOf(i).entry?.combatInspiration === true) ) return null;
  return inspiration;
}

/** Could the creature defend itself with Combat Inspiration? (pre-check of the "hit" window, without the attack) */
export function hasCombatInspiration(actor) {
  return !!combatInspirationOf(actor);
}

/** The die rolled openly and the inspiration spent. */
async function spendCombatInspiration(actor, inspiration, key) {
  const roll = await new Roll(inspiration.formula).evaluate();
  await roll.toMessage({ speaker: ChatMessage.implementation.getSpeaker({ actor }), flavor: t(key, { name: actor.name, bard: inspiration.bard, total: roll.total }),
    flags: { [MODULE_ID]: { combatInspiration: { kind: key, total: roll.total } } } });
  await inspiration.effect.delete().catch(err => console.warn(`${MODULE_ID} | inspiration not removed`, err));
  return roll.total;
}

/**
 * Combat Inspiration, Attack: on the author's client, before the damage roll of a hit. Returns the die's result (added to the
 * damage by runtime/characters/feats.mjs), or 0.
 */
export async function offerCombatInspirationDamage(actor) {
  const inspiration = combatInspirationOf(actor);
  if ( !inspiration ) return 0;
  const answer = await askChoice(actor, { actor: actor.uuid, item: t("Nom"), prompt: t("VaillanceDegats", { formula: inspiration.formula }),
    options: [{ id: "no", label: t("Non") }, { id: "yes", label: t("Oui", { formula: inspiration.formula }) }] });
  return (answer?.id === "yes") ? spendCombatInspiration(actor, inspiration, "VaillanceCarteDegats") : 0;
}

/**
 * Combat Inspiration, Defense: the creature hit ("hit" window, runtime/engine/reactions.mjs), if its Reaction is free, the hit
 * is not critical and the die can make it miss. `auto`: the answer without a question (`autoReact: "first"`). Returns the die,
 * added to the AC to judge again; 0 otherwise. The Reaction is spent.
 */
export async function offerCombatInspirationDefense(actor, { total, ac, critical=false, auto=false }) {
  const inspiration = critical ? null : combatInspirationOf(actor);
  if ( !inspiration || !Number.isFinite(total) || !Number.isFinite(ac) ) return 0;
  let max = Infinity;
  try { max = new Roll(inspiration.formula).evaluateSync({ maximize: true }).total; } catch(err) { logQuiet(err); /* unknown formula: we offer it */ }
  if ( total >= ac + max ) return 0;
  const combatant = combatantFor(actor);
  if ( combatant && !((readBudget(combatant).reaction ?? 1) >= 1) ) return 0;
  if ( !auto ) {
    const answer = await askChoice(actor, { actor: actor.uuid, item: t("Nom"), prompt: t("VaillanceDefense", { total, ac, formula: inspiration.formula }),
      options: [{ id: "no", label: t("Non") }, { id: "yes", label: t("Oui", { formula: inspiration.formula }) }] });
    if ( answer?.id !== "yes" ) return 0;
  }
  if ( combatant ) { const budget = readBudget(combatant); await writeBudget(combatant, { ...budget, reaction: Math.max(0, (budget.reaction ?? 1) - 1) }); }
  return spendCombatInspiration(actor, inspiration, "VaillanceCarteDefense");
}

/** §129: the kept d20 of a roll (the one that counts, after Advantage / Disadvantage), or null. */
export function keptD20(roll) {
  const die = roll?.dice?.find?.(d => d.faces === 20);
  const kept = die?.results?.filter(r => r.active && !r.discarded) ?? [];
  return (kept.length === 1) ? kept[0].result : null;
}

/** §280: the item uses that the activity cost are returned; the rule's item loses one (if it counts any). */
async function refundFailed(activity, item) {
  for ( const t of activity.consumption?.targets ?? [] ) {
    if ( t.type !== "itemUses" ) continue;
    // A target by identifier (DDB Importer data: "moxie") rather than by id.
    const paid = t.target ? (activity.actor?.items.get(t.target) ?? activity.actor?.items.find(i => identifierOf(i).id === t.target)) : activity.item;
    const spent = Number(paid?.system?.uses?.spent) || 0;
    if ( paid && spent ) await paid.update({ "system.uses.spent": Math.max(0, spent - (Number(t.value) || 1)) });
  }
  const uses = item.system?.uses;
  if ( Number(uses?.max) ) await item.update({ "system.uses.spent": Math.min(Number(uses.max), (Number(uses.spent) || 0) + 1) });
  console.log(`${MODULE_ID} | ${item.name}: still failed, cost refunded and the feature is spent`);
}

/**
 * What a paid reroll does to the roll. One d20 is rolled again (`1d20`, bonus on top): with Advantage or Disadvantage only the lowest of
 * the two d20s is replaced and the kept die is read again (core/rolls/reroll.mjs, `paidReroll`) — the kept die used to be replaced
 * whatever the other one said. `sets` (the d20 becomes a fixed value) and `advantage` (two new d20s) are decided by their own text:
 * the kept die is replaced, as before.
 * @param {object} reroll  The rule's `reroll`.
 * @param {Roll} roll      The new roll, bonus included.
 * @param {{d20: number, dice: {values: number[], mode: string|null}|null}} old  The kept d20, and every d20 of the roll.
 * @returns {{added: number, replaced: number, flag: object}}
 */
function rerolled(reroll, roll, { d20, dice }) {
  if ( Number.isInteger(reroll?.sets) || (reroll?.advantage === true) || !(dice?.values?.length > 1) ) {
    return { added: roll.total - d20, replaced: d20, flag: {} };
  }
  const die = roll.dice.find(d => d.faces === 20)?.total ?? roll.total;
  const out = paidReroll({ ...dice, d20 }, die, roll.total - die);
  return { added: out.added, replaced: out.replaced, flag: { kept: out.kept } };
}

/**
 * The d20 facts `offerRollBonus` reads from a d20 roll: the kept die (`d20`) and every d20 rolled with the roll's mode (`dice`, for a
 * paid reroll with Advantage or Disadvantage). `heroic`: the result of a Heroic Inspiration reroll of that roll, whose dice are the
 * ones in play (`values`, `kept`). #468: `lucky`, the roll was made with a Luck Point spent in its window.
 * @param {Roll} roll
 * @param {{kept?: number, values?: number[]}|null} [heroic]
 * @returns {{d20: number|null, dice: {values: number[], mode: string|null}|null, lucky: boolean}}
 */
export function d20Context(roll, heroic=null) {
  const facts = d20Facts(roll);
  const values = heroic?.values ?? facts?.values ?? null;
  return { d20: heroic?.kept ?? keptD20(roll), dice: values ? { values, mode: facts?.mode ?? null } : null,
    lucky: !!roll?.options?.[MODULE_ID]?.luck };
}

export async function offerRollBonus(actor, { kind, what, total, needed=null, skill=null, statuses=[], d20=null, dice=null, ability=null,
  seconds=null, spell=false, magical=false, weapon=null, helping=null, lucky=false }) {
  // Arcana lot 5 (F3): after the die, a roll that now succeeds plays what follows it (`then`, `afterRollBonus`).
  const done = async (item, rule, added) => {
    await destroyWhenSpent(actor, item, rule);
    return followUp(actor, item, rule, { total, added, needed, helping });
  };
  for ( const item of actor?.items ?? [] ) {
    const rule = contentOf(item).entry?.rollBonus;
    if ( !rule || !(rule.on ?? []).includes(kind) ) continue;
    // Arcana lot 5 (F3): `magic`, `withItem`, `others` (core/rolls/reroll.mjs) — opt-in filters, a rule without them answers as before.
    if ( !rollBonusAnswers(rule, { magical, withItem: !!weapon && (weapon === item), helping: !!helping }) ) continue;
    if ( luckAlreadySpent(rule, { lucky, helping: !!helping }) ) continue;   // #468
    if ( helping && !helpReaches(actor, helping, rule.others) ) continue;
    // Heroes of Faerun F5 brick 4: only while one of the item's effects is on the bearer (Noble Scion's transformation); a help paid
    // with the Reaction needs a bearer able to react.
    if ( rule.whileEffect && !wearsEffect(actor, rule.whileEffect) ) continue;
    if ( rule.reaction && (cannotHelp(actor) || !reactionLeft(actor)) ) continue;
    // O6 (§342): a ring or a wondrous item works only when worn, and attuned if it requires it.
    if ( (item.type === "equipment") && ((item.system?.equipped === false) || ((item.system?.attunement === "required") && !item.system?.attuned)) ) continue;
    // Seeking spell: "if you make an attack roll for a spell and miss" — not a weapon attack.
    if ( rule.spellAttack && !((kind === "attack") && spell) ) continue;
    if ( (kind === "check") && rule.skills && !rule.skills.includes(skill) ) continue;
    if ( rule.statuses && !rule.statuses.some(s => statuses.includes(s)) ) continue;
    // §133: only a save of these abilities (Mage Slayer, Guarded Mind: Intelligence, Wisdom, Charisma).
    if ( rule.abilities && !rule.abilities.includes(ability) ) continue;
    // Arcana bench C3: a rider activity is offered through the copy its enchantment added; still hidden (not unlocked), not at all.
    const activity = riderActivity(item.system.activities?.get(rule.activity), item.system.activities);
    // Arcana bench C3: an activity dnd5e hides (a rider not unlocked yet) is not offered — its use would be refused.
    if ( !activityOffered(activity) ) continue;
    // §133: `succeed` — the failed save becomes a success (Mage Slayer, Guarded Mind): what is added is the gap to the DC.
    if ( rule.succeed ) {
      const left = usesLeftFor(activity);
      if ( !activity || !Number.isFinite(needed) || (total >= needed) || !(left > 0) ) continue;
      const answer = await askChoice(actor, {
        actor: actor.uuid, item: item.name, ...(Number(seconds) > 0 ? { seconds } : {}),
        prompt: game.i18n.format("DND5ECOMBAT.EspritGarde.Question", { what, total, needed, item: item.name, left: Number.isFinite(left) ? left : "∞" }),
        options: [{ id: "no", label: game.i18n.localize("DND5ECOMBAT.BonusJet.Non") }, { id: "yes", label: game.i18n.localize("DND5ECOMBAT.EspritGarde.Oui") }]
      });
      if ( answer?.id !== "yes" ) continue;
      const used = await activity.use({ [MODULE_ID]: { confirmed: true } }, { configure: false }, { create: false }).catch(logQuiet);
      if ( !used ) return 0;
      if ( rule.reaction ) await spendReaction(actor);
      await ChatMessage.create({ speaker: ChatMessage.implementation.getSpeaker({ actor }),
        content: `<p>${game.i18n.format("DND5ECOMBAT.EspritGarde.Carte", { item: item.name, name: actor.name, what })}</p>`,
        flags: { [MODULE_ID]: { rollBonus: { item: identifierOf(item).id, kind, added: needed - total, succeed: true } } } });
      return done(item, rule, needed - total);
    }
    // Gap survey (2026-10-22): Fanatical Focus — "once per active Rage, if you fail a saving throw, you can reroll it
    // with a bonus equal to your Rage damage; you must use the new roll". What is added can be negative.
    // §280: without `during`, the rule's activity pays for the reroll ("Unshakeable": one Moxie point, a failed save).
    if ( rule.reroll && !rule.reroll.during ) {
      const left = usesLeftFor(activity);
      if ( !activity || !(left > 0) || !rerollOffered(rule.reroll, { d20, total, needed }) ) continue;
      // Arcana lot 5 (F3): a reroll that may answer another creature's roll (`others`: Reweave Fate) is a Reaction when its activity is one.
      const reacting = (rule.others && (activity.activation?.type === "reaction")) ? combatantFor(actor) : null;
      if ( reacting && !((readBudget(reacting).reaction ?? 1) >= 1) ) continue;
      const bonus = rule.reroll.bonus ?? "0";
      // Arcana bench C3: the question shows the bonus resolved ("+1", not "+@classes.fighter.levels").
      const bonusShown = formulaShown(bonus, actor.getRollData());
      const fixed = Number.isInteger(rule.reroll.sets);
      const answer = await askChoice(actor, {
        actor: actor.uuid, item: item.name, ...(Number(seconds) > 0 ? { seconds } : {}),
        // The reroll that an activity pays for is not "once per Rage": its own question, which states the Advantage
        // if there is one.
        prompt: game.i18n.format(`DND5ECOMBAT.Relance.${rerollQuestion(rule.reroll, needed)}`,
          { what, total, needed, d20, bonus: bonusShown, item: item.name, sets: rule.reroll.sets }),
        options: [{ id: "no", label: game.i18n.localize("DND5ECOMBAT.BonusJet.Non") },
          { id: "yes", label: fixed ? game.i18n.format("DND5ECOMBAT.Relance.OuiFixe", { sets: rule.reroll.sets })
            : game.i18n.localize("DND5ECOMBAT.Relance.Oui") }]
      });
      if ( answer?.id !== "yes" ) continue;
      const used = await activity.use({ [MODULE_ID]: { confirmed: true } }, { configure: false }, { create: false }).catch(logQuiet);
      if ( !used ) return 0;
      // §298: an activity that consumes nothing in the data (Indomitable) — the use of its item is spent here.
      if ( !(activity.consumption?.targets ?? []).some(t => ["itemUses", "activityUses"].includes(t.type)) && Number(item.system.uses?.max) ) {
        await item.update({ "system.uses.spent": (Number(item.system.uses.spent) || 0) + 1 });
      }
      const roll = await new Roll(rerollFormula(rule.reroll), actor.getRollData()).evaluate();
      const outcome = rerolled(rule.reroll, roll, { d20, dice });
      const added = outcome.added;
      await roll.toMessage({ speaker: ChatMessage.implementation.getSpeaker({ actor }),
        flavor: game.i18n.format(`DND5ECOMBAT.Relance.${fixed ? "CarteFixe" : "Carte"}`,
          { item: item.name, name: actor.name, what, sum: total + added, sets: rule.reroll.sets }),
        flags: { [MODULE_ID]: { rollBonus: { item: identifierOf(item).id, kind, added, reroll: { old: outcome.replaced, new: roll.total, ...outcome.flag } } } } });
      if ( reacting ) { const budget = readBudget(reacting); await writeBudget(reacting, { ...budget, reaction: Math.max(0, (budget.reaction ?? 1) - 1) }); }
      return done(item, rule, added);
    }
    if ( rule.reroll ) {
      const during = (actor.appliedEffects ?? actor.effects ?? []).find(e => !e.disabled && (identifierOf(originItemOf(e) ?? {}).id === rule.reroll.during));
      if ( !during || during.getFlag(MODULE_ID, "rerolled") || !Number.isInteger(d20) || !Number.isFinite(needed) || (total >= needed) ) continue;
      const answer = await askChoice(actor, {
        actor: actor.uuid, item: item.name, ...(Number(seconds) > 0 ? { seconds } : {}),
        prompt: game.i18n.format("DND5ECOMBAT.Relance.Question", { what, total, needed, d20, bonus: rule.reroll.bonus, item: item.name }),
        options: [{ id: "no", label: game.i18n.localize("DND5ECOMBAT.BonusJet.Non") }, { id: "yes", label: game.i18n.localize("DND5ECOMBAT.Relance.Oui") }]
      });
      if ( answer?.id !== "yes" ) continue;
      await during.setFlag(MODULE_ID, "rerolled", true);
      const roll = await new Roll(`1d20 + ${rule.reroll.bonus}`, actor.getRollData()).evaluate();
      const outcome = rerolled(rule.reroll, roll, { d20, dice });
      const added = outcome.added;
      await roll.toMessage({ speaker: ChatMessage.implementation.getSpeaker({ actor }),
        flavor: game.i18n.format("DND5ECOMBAT.Relance.Carte", { item: item.name, name: actor.name, what, sum: total + added }),
        flags: { [MODULE_ID]: { rollBonus: { item: identifierOf(item).id, kind, added, reroll: { old: outcome.replaced, new: roll.total, ...outcome.flag } } } } });
      return added;
    }
    // §129: Lucky — the d20 rerolled, the better one kept: the d20 of the roll must be known.
    if ( rule.luck && !Number.isInteger(d20) ) continue;
    // §280: a "when you fail" die (Swagger) is not offered on a check that already succeeded, when the DC is known.
    if ( rule.failRefund && Number.isFinite(needed) && (total >= needed) ) continue;
    // The activity's formula, its references resolved: the question shows "1d10", not "@scale.bard.inspiration".
    // #354: `formula` on the rule — the activity pays, the rule says what is rolled.
    const raw = rule.luck ? "1d20" : rollBonusFormula(rule, rollFormulaOf(activity));
    const formula = raw ? formulaShown(raw, activity?.getRollData?.() ?? actor.getRollData()) : raw;
    const left = usesLeftFor(activity);
    if ( !activity || !formula || !(left > 0) ) continue;
    // §94: a Reaction activity ("Sustained Symbiosis", "Steel Yourself") is offered only if the Reaction is free; it is spent.
    const reaction = activity.activation?.type === "reaction";
    const combatant = reaction ? combatantFor(actor) : null;
    if ( combatant && !((readBudget(combatant).reaction ?? 1) >= 1) ) continue;
    const shown = Number.isFinite(left) ? left : "∞";
    const answer = await askChoice(actor, {
      actor: actor.uuid, item: item.name,
      prompt: rule.luck ? game.i18n.format((needed === null) ? "DND5ECOMBAT.Chance.QuestionTest" : "DND5ECOMBAT.Chance.Question", { what, total, needed, d20, item: item.name, left: shown })
        : (needed === null) ? game.i18n.format("DND5ECOMBAT.BonusJet.QuestionTest", { what, total, formula, item: item.name, left: shown })
        : game.i18n.format("DND5ECOMBAT.BonusJet.Question", { what, total, needed, formula, item: item.name, left: shown }),
      // "Keep the roll" first: with no answer within the timeout, askChoice takes the first option — a use is not spent
      // without consent.
      options: [{ id: "no", label: game.i18n.localize("DND5ECOMBAT.BonusJet.Non") },
        { id: "yes", label: rule.luck ? game.i18n.localize("DND5ECOMBAT.Chance.Oui") : game.i18n.format("DND5ECOMBAT.BonusJet.Oui", { formula }) }]
    });
    if ( answer?.id !== "yes" ) continue;
    // Activity uses with no maximum in the data ("Steel Yourself": "once per Long Rest", not numbered): dnd5e would
    // refuse the use for lack of something to pay with — nothing to count, it is done without consuming.
    const untracked = (activity.consumption?.targets ?? []).some(t => t.type === "activityUses") && !Number(activity.uses?.max);
    const used = await activity.use({ [MODULE_ID]: { confirmed: true }, ...(untracked ? { consume: false } : {}) }, { configure: false }, { create: false }).catch(logQuiet);
    if ( !used ) return 0;
    if ( combatant ) { const budget = readBudget(combatant); await writeBudget(combatant, { ...budget, reaction: Math.max(0, (budget.reaction ?? 1) - 1) }); }
    const roll = await new Roll(formula, activity.getRollData?.() ?? actor.getRollData()).evaluate();
    // §129: Lucky — what is added is the gap between the new d20 and the old one, if it is better.
    const added = rule.luck ? Math.max(0, roll.total - d20) : roll.total;
    await roll.toMessage({ speaker: ChatMessage.implementation.getSpeaker({ actor }),
      flavor: rule.luck ? game.i18n.format("DND5ECOMBAT.Chance.Carte", { item: item.name, name: actor.name, what, old: d20, d20: roll.total, sum: total + added })
        : game.i18n.format("DND5ECOMBAT.BonusJet.CarteTotal", { item: item.name, name: actor.name, what, total, sum: total + roll.total }),
      flags: { [MODULE_ID]: { rollBonus: { item: identifierOf(item).id, kind, added, ...(rule.luck ? { luck: { old: d20, new: roll.total } } : {}) } } } });
    // §280: failed again (DC known) — what the activity cost is returned, and the item loses a use: "you regain the spent point
    // and cannot use this feature before a rest".
    if ( rule.failRefund && Number.isFinite(needed) && ((total + added) < needed) ) await refundFailed(activity, item);
    return done(item, rule, added);
  }
  return 0;
}

/**
 * Arcana bench C3 (`rollBonus.destroys`, Lucky Foot: "the foot disintegrates"): once the rule's activity has spent the item's last use,
 * the item is removed, with a card for the whole table. dnd5e's own `autoDestroy` exists on consumables only.
 */
export async function destroyWhenSpent(actor, item, rule) {
  if ( (rule?.destroys !== true) || !item?.parent ) return;
  const max = Number(item.system.uses?.max) || 0;
  if ( max && ((Number(item.system.uses?.spent) || 0) < max) ) return;
  await ChatMessage.create({ speaker: ChatMessage.implementation.getSpeaker({ actor }),
    content: `<p>${game.i18n.format("DND5ECOMBAT.RollBonus.Destroyed", { item: item.name, name: actor.name })}</p>` });
  await item.delete();
  console.log(`${MODULE_ID} | ${item.name}: last use spent, the item is gone`);
}

/** The token of an actor on the current scene (its own for a synthetic actor), or null. */
function sceneTokenOf(actor) {
  if ( actor?.isToken ) return actor.token ?? null;
  const tokens = actor?.getActiveTokens?.(false, true) ?? [];
  return tokens.find(t => t.parent === canvas?.scene) ?? tokens[0] ?? null;
}

/**
 * Arcana lot 5 (F3): can the helper reach the creature it helps — within `others` (range, units), and seen (unknown sight: yes)? Arcana
 * lot 9: with `others.allies`, an ally only.
 */
function helpReaches(helper, helped, others) {
  const from = sceneTokenOf(helper);
  const to = sceneTokenOf(helped);
  if ( !from || !to || (from.parent !== to.parent) || !others ) return false;
  // Arcana lot 9: `allies` — only a creature that is not hostile to the helper (Defensive Divination: "an ally").
  if ( (others.allies === true) && ((from === to) || areEnemies(from, to)) ) return false;
  // Heroes of Faerun F5 brick 4: `others.aura` — as far as that aura of the helper reaches, sight not required ("in your aura").
  const reach = helpReach(others, others.aura ? (aurasOf(helper).find(a => a.key === others.aura) ?? null) : null);
  if ( !reach ) return false;
  const units = from.parent.grid?.units;
  const within = distanceBetween(from, to).value <= lengthIn(reach.range, reach.units ?? units, units) + 1e-6;
  return within && (!!others.aura || ((seesBetween(helper, helped) ?? true) === true));
}

/** Heroes of Faerun F5 brick 4: is one of these effects of an item (by id, or a copy of it) active on the actor? */
export const wearsEffect = (actor, ids) => (actor?.appliedEffects ?? actor?.effects ?? [])
  .some(e => !e.disabled && !e.isSuppressed && ids.some(id => comesFromItemEffect(e, id)));

/** Heroes of Faerun F5 brick 4: out of combat the Reaction is always there; in combat, the budget says. */
export const reactionLeft = actor => { const combatant = combatantFor(actor); return !combatant || ((readBudget(combatant).reaction ?? 1) >= 1); };

export async function spendReaction(actor) {
  const combatant = combatantFor(actor);
  if ( !combatant ) return;
  const budget = readBudget(combatant);
  await writeBudget(combatant, { ...budget, reaction: Math.max(0, (budget.reaction ?? 1) - 1) });
}

/** Incapacitated, or out of Hit Points: cannot help (a Reaction). */
const cannotHelp = actor => !!(actor?.statuses?.has("incapacitated") || actor?.statuses?.has("unconscious") || actor?.statuses?.has("dead")
  || ((actor?.system?.attributes?.hp?.value ?? 1) <= 0));

/** Does one of the creature's items declare `rollBonus.others` for this kind of roll? */
const helpsWith = (actor, kind) => actor.items.some(i => {
  const r = contentOf(i).entry?.rollBonus;
  return !!r?.others && (r.on ?? []).includes(kind);
});

/**
 * Arcana lot 5 (F3): are there, on the roller's scene, creatures that may help with this kind of roll? Read before anything is
 * asked, so that a table without such content behaves exactly as before.
 */
export function othersMayHelp(roller, kind) {
  const own = sceneTokenOf(roller);
  return !!own?.parent?.tokens?.some(t => t.actor && (t !== own) && helpsWith(t.actor, kind));
}

/**
 * Arcana lot 5 (F3): another creature's die or reroll on a roll that just failed (`rollBonus.others`: Arcane Omens on a failed save
 * of a creature it sees within 30 feet; Reweave Fate on a failed d20 test within 60 feet). Each creature of the scene whose item
 * declares it, in turn, until one adds something; asked to its own owner. Returns what is added, or 0.
 * @param {Actor} roller  The creature whose roll failed.
 * @param {object} context  As `offerRollBonus`.
 */
export async function offerOthersRollBonus(roller, context) {
  const own = sceneTokenOf(roller);
  if ( !own?.parent ) return 0;
  for ( const token of own.parent.tokens ) {
    const helper = token.actor;
    if ( !helper || (token === own) || (helper === roller) || token.hidden || cannotHelp(helper) || !helpsWith(helper, context.kind) ) continue;
    const added = await offerRollBonus(helper, { ...context, what: `${context.what} (${roller.name})`, helping: roller });
    if ( added ) return added;
  }
  return 0;
}

/**
 * Arcana lot 5 (F3): the activity used, without dnd5e's window, on a creature (its token targeted; a healing rolled here, as
 * runtime/characters/felled.mjs). Returns true when the activity was used.
 */
async function useActivityOn(activity, actor) {
  const token = sceneTokenOf(actor);
  if ( token?.object && canvas?.ready ) canvas.tokens.setTargets([token.id]);
  const used = await activity.use({ subsequentActions: false, [MODULE_ID]: { confirmed: true } }, { configure: false },
    { data: { speaker: ChatMessage.implementation.getSpeaker({ actor: activity.actor }) } }).catch(logQuiet);
  if ( used?.message && (activity.type === "heal") ) {
    await activity.rollDamage({}, maximizeDialogConfig(null, activity.actor) ?? { configure: false }, { data: { system: { origin: used.message.id } } });
  }
  return !!used;
}

/**
 * Arcana lot 5 (F3): what follows a die or a reroll that turned a failure into a success (DC known) — the rule's own `then` activity,
 * used on the creature whose roll it was, without asking (Reweave Fate: Temporary Hit Points "if the creature succeeds"); then, on the
 * bearer, each item whose `afterRollBonus.item` names this one offers its activity (Indomitable Teleport after Indomitable). Returns
 * `added`, unchanged.
 */
async function followUp(actor, item, rule, { total, added, needed, helping }) {
  if ( !turnedToSuccess({ total, added, needed }) ) return added;
  const then = rule.then ? item.system.activities?.get(rule.then) : null;
  if ( then ) {
    const ok = await useActivityOn(then, helping ?? actor).catch(err => { console.error(`${MODULE_ID} | ${item.name}`, err); return false; });
    if ( ok ) console.log(`${MODULE_ID} | ${item.name}: ${then.name || then.id} after a successful roll`);
  }
  const id = identifierOf(item).id;
  for ( const other of actor.items ) {
    const after = contentOf(other).entry?.afterRollBonus;
    if ( !id || (after?.item !== id) ) continue;
    const activity = riderActivity(other.system.activities?.get(after.activity), other.system.activities);
    if ( !activity || !activityOffered(activity) || !(usesLeftFor(activity) > 0) ) continue;
    const answer = await askChoice(actor, {
      actor: actor.uuid, item: other.name,
      prompt: game.i18n.format("DND5ECOMBAT.RollBonus.After", { item: other.name, activity: activity.name || other.name, source: item.name }),
      options: [{ id: "no", label: game.i18n.localize("DND5ECOMBAT.BonusJet.Non") }, { id: "yes", label: game.i18n.localize("DND5ECOMBAT.AfterCast.Yes") }]
    });
    if ( answer?.id !== "yes" ) continue;
    await activity.use({ [MODULE_ID]: { confirmed: true } }, { configure: false }, {}).catch(err => console.error(`${MODULE_ID} | ${other.name}`, err));
    console.log(`${MODULE_ID} | ${other.name}: ${activity.name || activity.id} after ${item.name}`);
  }
  return added;
}

/**
 * Arcana family 3 (`lowersSave`, Tenacious Spell): a creature succeeded on the first save of a spell cast by `caster` — each item of
 * the caster that declares `lowersSave` offers its activity (paid by dnd5e: Channel Divinity), its roll subtracted from the save.
 * Asked to the caster's owner; "Keep" first, so no answer spends nothing. Returns what is subtracted, or 0.
 * @param {Actor} caster
 * @param {{saver: Actor, spell: Item, total: number, needed: number, repeated?: boolean, done?: boolean}} context
 */
export async function offerSaveLowering(caster, { saver, spell, total, needed, repeated=false, done=false }) {
  if ( !caster || !saver || (caster === saver) || !Number.isFinite(needed) ) return 0;
  for ( const item of caster.items ?? [] ) {
    const rule = contentOf(item).entry?.lowersSave;
    if ( !rule ) continue;
    const offered = lowerSaveOffered({ succeeded: total >= needed, isSpell: spell?.type === "spell", repeated,
      sees: seesBetween(caster, saver), done });
    if ( !offered ) return 0;
    const activity = item.system.activities?.get(rule.activity);
    const raw = rollFormulaOf(activity);
    const left = usesLeftFor(activity);
    if ( !activity || !raw || !(left > 0) ) continue;
    const formula = formulaShown(raw, activity.getRollData?.() ?? caster.getRollData());
    const name = activity.name || item.name;
    const answer = await askChoice(caster, {
      actor: caster.uuid, item: item.name,
      prompt: game.i18n.format("DND5ECOMBAT.AbaisserSauvegarde.Question", { name: saver.name, spell: spell.name, total, needed, formula,
        activity: name, left: Number.isFinite(left) ? left : "∞" }),
      options: [{ id: "no", label: game.i18n.localize("DND5ECOMBAT.AbaisserSauvegarde.Non") },
        { id: "yes", label: game.i18n.format("DND5ECOMBAT.AbaisserSauvegarde.Oui", { formula }) }]
    });
    if ( answer?.id !== "yes" ) continue;
    const used = await activity.use({ [MODULE_ID]: { confirmed: true } }, { configure: false }, { create: false }).catch(logQuiet);
    if ( !used ) return 0;
    const roll = await new Roll(formula, activity.getRollData?.() ?? caster.getRollData()).evaluate();
    await roll.toMessage({ speaker: ChatMessage.implementation.getSpeaker({ actor: caster }),
      flavor: game.i18n.format("DND5ECOMBAT.AbaisserSauvegarde.Carte", { activity: name, name: saver.name, spell: spell.name, total,
        sum: total - roll.total, needed }),
      flags: { [MODULE_ID]: { lowersSave: { item: identifierOf(item).id, saver: saver.uuid, spell: spell.uuid, subtracted: roll.total } } } });
    return roll.total;
  }
  return 0;
}
