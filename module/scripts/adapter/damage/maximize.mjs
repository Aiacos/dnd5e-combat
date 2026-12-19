/**
 * Heroes of Faerun F7, brick 2: « take the maximum of each die instead of rolling » (Boon of Exquisite Radiance, Boon of Poison Mastery),
 * rules in core/damage/maximize.mjs. The question is asked on the roller's client, once the damage roll is FINAL: its parts built (what
 * every `dnd5e.preRollDamageV2` handler added: the activity's own parts, a smite, a coating, an accepted bonus part) and, with dnd5e's
 * damage dialog, once the dialog is closed. dnd5e names that moment itself: `dialog.applicationClass.configure` (dice/basic-roll.mjs,
 * `buildConfigure`), awaited between the pre-roll hooks and the evaluation. No prototype is touched: the actor who holds no such
 * declaration gets exactly the dialog configuration it had; the others get a class that does what dnd5e does and asks in between.
 * What is chosen is carried by the rolls themselves, through Foundry's own `maximize` option (so a Critical Hit's doubled dice count too):
 * a whole roll evaluates with it; a type is applied die by die, to the dice whose flavour (`1d4[poison]`) or, with none, whose part's type is
 * the one named — dnd5e keeps a flavoured term inside the part it was written in. A maximized roll says so in
 * `options["dnd5e-combat"].maximized` (the boon's name) and `.scope` ("roll" or "type").
 */

import { MODULE_ID } from "../../constants.mjs";
import { select, stepsOf } from "../../core/engine/triggers.mjs";
import { diceToMaximize, rollTypes } from "../../core/damage/maximize.mjs";
import { declarationsOf } from "../engine/triggers.mjs";
import { factsFor } from "../engine/facts.mjs";
import { askChoice } from "../engine/choices.mjs";
import { shownActivityOf, usesHolderOf } from "../turn/uses.mjs";
import { engineDamageDialog } from "./damage-dialog.mjs";

/** The `maximize` declarations of an actor's items. */
const declarationsFor = actor => declarationsOf(actor).filter(d => stepsOf(d, "maximize").length);

/** The dice terms already put at their maximum (by an earlier offer on the same roll). */
const DONE = new WeakSet();
/** The rolls whose evaluation was already wrapped as a whole. */
const WHOLE = new WeakSet();

/** The damage type a term names as its flavour (`1d4[radiant]`), else null. */
const flavorType = term => {
  const flavor = String(term?.flavor ?? "").toLowerCase().trim();
  return (flavor in CONFIG.DND5E.damageTypes) ? flavor : null;
};

/** The dice terms of a list of terms (a parenthesis too), each with the damage type it names, else the one it inherits. */
function diceOf(terms, inherited, out=[]) {
  for ( const term of terms ?? [] ) {
    const type = flavorType(term) ?? inherited;
    if ( term instanceof foundry.dice.terms.DiceTerm ) out.push({ term, type });
    else if ( term.roll?.terms ) diceOf(term.roll.terms, type, out);
  }
  return out;
}

/**
 * The part of a built roll that the rules read: its chosen type, else the list it offers, the types its terms carry as flavours (dnd5e keeps
 * `1d4[radiant]` inside the part it was written in: a damage bonus is added to the first part), and its dice one by one.
 */
function partOf(roll) {
  const own = roll.options?.type ?? null;
  const dice = diceOf(roll.terms, own);
  return { type: own, types: roll.options?.types ?? [], flavors: [...new Set((roll.terms ?? []).map(flavorType).filter(Boolean).concat(dice.map(d => d.type).filter(t => t && (t !== own))))],
    dice: dice.map(d => ({ type: d.type, done: DONE.has(d.term) })), terms: dice.map(d => d.term) };
}

/**
 * The offers for this damage roll: each `maximize` declaration of the actor whose condition holds on the whole roll (`roll.dealsType`) against
 * a creature, and whose activity still has a use.
 * @param {{actor: Actor5e, activity: Activity, sourceToken: TokenDocument|null, targetTokens: TokenDocument[], rolls: Roll[], pickedType?: string|null}} context
 * @returns {Array<{declaration: object, item: Item5e, uses: object, holder: object, step: object}>}
 */
export function maximizeOffersFor({ actor, activity, sourceToken, targetTokens, rolls, pickedType=null }) {
  const parts = rolls.map(partOf);
  const targets = (targetTokens ?? []).filter(t => t?.actor);
  if ( !actor || !targets.length || !rollTypes(parts).length ) return [];
  const out = [];
  for ( const d of declarationsFor(actor) ) {
    const holds = targets.some(t => select([d], "preDamageRoll", factsFor({ actor, source: actor, target: t.actor, activity, sourceToken, targetToken: t,
      pickedType, rollTypes: rollTypes(parts) })).length);
    if ( !holds ) continue;
    const item = fromUuidSync(d.item ?? "", { strict: false });
    const uses = item ? shownActivityOf(item, d.ask?.uses) : null;
    const holder = uses ? usesHolderOf(uses) : null;
    if ( !holder || !(holder.left > 0) ) continue;
    const step = stepsOf(d, "maximize")[0];
    if ( !diceToMaximize(parts, step).length ) continue;
    out.push({ declaration: d, item, uses, holder, step });
  }
  return out;
}

/**
 * Puts dice at their maximum. `indices`: `[part, die]` pairs of the step (core/damage/maximize.mjs `diceToMaximize`); `scope` "roll" wraps the
 * evaluation of each rolled part (Foundry's `maximize` option), "type" wraps the evaluation of the chosen dice terms only. Instance
 * wrappers, nothing on a prototype. Every roll touched says so in its options.
 */
export function applyMaximized(rolls, name=null) {
  for ( const roll of rolls ?? [] ) {
    const mark = name ?? roll.options?.[MODULE_ID]?.maximized;
    if ( !mark || WHOLE.has(roll) ) continue;
    WHOLE.add(roll);
    const evaluate = roll.evaluate;
    roll.evaluate = function(options={}) { return evaluate.call(this, { ...options, maximize: true }); };
    roll.options[MODULE_ID] = { ...(roll.options[MODULE_ID] ?? {}), maximized: mark, scope: "roll" };
  }
}

function maximize(rolls, parts, pairs, step, name) {
  if ( step.dice === "roll" ) {
    const touched = [...new Set(pairs.map(([i]) => i))].map(i => rolls[i]);
    applyMaximized(touched, name);
    for ( const [i, j] of pairs ) DONE.add(parts[i].terms[j]);
    return;
  }
  for ( const [i, j] of pairs ) {
    const term = parts[i].terms[j];
    if ( DONE.has(term) ) continue;
    DONE.add(term);
    const evaluate = term.evaluate;
    term.evaluate = function(options={}) { return evaluate.call(this, { ...options, maximize: true }); };
    const roll = rolls[i];
    roll.options[MODULE_ID] = { ...(roll.options[MODULE_ID] ?? {}), maximized: name, scope: roll.options[MODULE_ID]?.scope ?? "type" };
  }
}

/**
 * The question, then the choice applied: for each offer, « No » first; « Yes » spends the use and puts the dice at their maximum. On the
 * roller's client (the dice are theirs), asked as every other choice of the engine (`askChoice`: the roller's window, the GM's if nobody answers).
 * @param {Roll[]} rolls   The built, unevaluated damage rolls.
 * @param {object} config  dnd5e's process configuration of the roll (`subject` is the activity).
 * @param {object} message dnd5e's message configuration (its targets are the card's).
 */
export async function offerMaximum(rolls, config, message) {
  const activity = config?.subject;
  const actor = activity?.actor;
  if ( !actor || !rolls?.length ) return;
  const carded = (foundry.utils.getProperty(message ?? {}, "data.system.targets") ?? [])
    .map(t => fromUuidSync(t.token ?? "", { strict: false })).filter(Boolean);
  const targetTokens = (carded.length ? carded : Array.from(game.user.targets).map(t => t.document)).filter(t => t.actor && (t.actor !== actor));
  const sourceToken = actor.getActiveTokens?.(false, true)?.[0] ?? null;
  console.log(`${MODULE_ID} | maximum: ${activity.item?.name}: ${rolls.length} roll(s) dealing [${rollTypes(rolls.map(partOf)).join(", ")}], ${targetTokens.length} target(s)`);
  const asked = new Set();
  const key = o => `${o.item.uuid}.${o.uses.id}`;
  const next = () => maximizeOffersFor({ actor, activity, sourceToken, targetTokens, rolls, pickedType: config[MODULE_ID]?.damageType ?? null })
    .find(o => !asked.has(key(o)));
  // One offer at a time, asked again after each answer: a use spent by an accepted one is no longer there for the next.
  for ( let offer = next(); offer; offer = next() ) {
    asked.add(key(offer));
    const whole = offer.step.dice === "roll";
    const parts = rolls.map(partOf);
    const answer = await askChoice(actor, {
      actor: actor.uuid, item: offer.item.name,
      prompt: game.i18n.format(whole ? "DND5ECOMBAT.Maximize.QuestionRoll" : "DND5ECOMBAT.Maximize.QuestionType", { item: offer.item.name,
        activity: activity.item?.name ?? "", type: game.i18n.localize(CONFIG.DND5E.damageTypes[offer.step.damageType]?.label ?? offer.step.damageType ?? "") }),
      options: [{ id: "no", label: game.i18n.localize("DND5ECOMBAT.Maximize.No") }, { id: "yes", label: game.i18n.localize("DND5ECOMBAT.Maximize.Yes") }]
    });
    if ( answer?.id !== "yes" ) { console.log(`${MODULE_ID} | ${offer.item.name}: maximum declined for ${activity.item?.name}`); continue; }
    await offer.holder.spend().catch(err => console.warn(`${MODULE_ID} | ${offer.item.name}: use not spent`, err));
    maximize(rolls, parts, diceToMaximize(parts, offer.step), offer.step, offer.item.name);
    console.log(`${MODULE_ID} | ${offer.item.name}: ${activity.item?.name} damage dice at their maximum (${whole ? "whole roll" : offer.step.damageType})`);
  }
}

/** What dnd5e does for a roll with no dialog (`configure: false`, dice/basic-roll.mjs `buildConfigure`): the built rolls, no window. */
class DirectRolls {
  static maximizing = true;
  static async configure(config, dialog, message) {
    const rolls = (config.rolls ?? []).map((roll, index) => {
      dialog.options?.buildConfig?.(config, roll, null, index);
      for ( const hookName of config.hookNames ?? [] ) Hooks.callAll(`dnd5e.postBuild${hookName.capitalize()}RollConfig`, config, roll, index);
      return CONFIG.Dice.DamageRoll.fromConfig(roll, config);
    });
    await offerMaximum(rolls, config, message);
    return rolls;
  }
}

let WithDialog = null;
const withDialog = () => {
  const Base = engineDamageDialog();
  if ( !Base ) return DirectRolls;
  return WithDialog ??= class extends Base {
    static maximizing = true;

    /** @override Asks once the dialog has closed: the damage type it let the author pick is final. */
    static async configure(config, dialog, message) {
      const rolls = await super.configure(config, dialog, message);
      await offerMaximum(rolls, config, message);
      return rolls;
    }
  };
};

/**
 * The `dialog` argument of `activity.rollDamage` for an actor who holds a `maximize` declaration, or null for everyone else (then the
 * caller keeps `damageDialogConfig(mode)` as it was). `mode`: as `damageDialogConfig`.
 * @param {string|null} mode
 * @param {Actor5e} actor
 */
export function maximizeDialogConfig(mode, actor) {
  if ( !declarationsFor(actor).length ) return null;
  return { configure: true, applicationClass: mode ? withDialog() : DirectRolls };
}

/**
 * The pre-roll hook of a client that keeps « Rolls without dialog » (ui/pointer-offers.mjs) would set `dialog.configure = false`, which makes
 * dnd5e ignore the application class and so skip the question. For a roll whose class asks the maximum, the dialog is skipped by swapping
 * in the class that builds the rolls without a window instead.
 * @param {object} dialog  dnd5e's dialog configuration of the roll.
 */
export function skipDamageDialog(dialog) {
  if ( dialog?.applicationClass?.maximizing === true ) dialog.applicationClass = DirectRolls;
  else if ( dialog ) dialog.configure = false;
}
