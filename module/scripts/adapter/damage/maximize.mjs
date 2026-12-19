/**
 * Heroes of Faerun F7, brick 2: « take the maximum of each die instead of rolling » (Boon of Exquisite Radiance, Boon of Poison Mastery),
 * rules in core/damage/maximize.mjs. The question is asked on the roller's client, once the damage roll is FINAL: its parts built (what
 * every `dnd5e.preRollDamageV2` handler added: the activity's own parts, a smite, a coating, an accepted bonus part) and, with dnd5e's
 * damage dialog, once the dialog is closed. dnd5e names that moment itself: `dialog.applicationClass.configure` (dice/basic-roll.mjs,
 * `buildConfigure`), awaited between the pre-roll hooks and the evaluation. No prototype is touched: the actor who holds no such
 * declaration gets exactly the dialog configuration it had; the others get a class that does what dnd5e does and asks in between.
 * What is chosen is carried by the rolls themselves: each maximized roll evaluates with Foundry's own `maximize` option (so a Critical
 * Hit's doubled dice count too) and says so in `options["dnd5e-combat"].maximized`.
 */

import { MODULE_ID } from "../../constants.mjs";
import { select, stepsOf } from "../../core/engine/triggers.mjs";
import { partsToMaximize, rollTypes } from "../../core/damage/maximize.mjs";
import { declarationsOf } from "../engine/triggers.mjs";
import { factsFor } from "../engine/facts.mjs";
import { askChoice } from "../engine/choices.mjs";
import { shownActivityOf, usesHolderOf } from "../turn/uses.mjs";
import { engineDamageDialog } from "./damage-dialog.mjs";

/** The `maximize` declarations of an actor's items. */
const declarationsFor = actor => declarationsOf(actor).filter(d => stepsOf(d, "maximize").length);

/** The part of a built roll that the rules read: its chosen type, else the list it offers. */
const partOf = roll => ({ type: roll.options?.type ?? null, types: roll.options?.types ?? [] });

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
    if ( !partsToMaximize(parts, step).length ) continue;
    out.push({ declaration: d, item, uses, holder, step });
  }
  return out;
}

/**
 * Makes these rolls evaluate with every die at its maximum (Foundry's `maximize` option) and says so in their options. A roll that says it
 * already (the extra critical dice built from a maximized roll, runtime/attack/criticals.mjs) only gets the evaluation.
 */
export function applyMaximized(rolls, name=null) {
  for ( const roll of rolls ?? [] ) {
    const mark = name ?? roll.options?.[MODULE_ID]?.maximized;
    if ( !mark || Object.hasOwn(roll, "evaluate") ) continue;
    const evaluate = roll.evaluate;
    roll.evaluate = function(options={}) { return evaluate.call(this, { ...options, maximize: true }); };
    roll.options[MODULE_ID] = { ...(roll.options[MODULE_ID] ?? {}), maximized: mark };
  }
}

const maximize = (rolls, indices, name) => applyMaximized(indices.map(i => rolls[i]), name);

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
    const answer = await askChoice(actor, {
      actor: actor.uuid, item: offer.item.name,
      prompt: game.i18n.format(whole ? "DND5ECOMBAT.Maximize.QuestionRoll" : "DND5ECOMBAT.Maximize.QuestionType", { item: offer.item.name,
        activity: activity.item?.name ?? "", type: game.i18n.localize(CONFIG.DND5E.damageTypes[offer.step.damageType]?.label ?? offer.step.damageType ?? "") }),
      options: [{ id: "no", label: game.i18n.localize("DND5ECOMBAT.Maximize.No") }, { id: "yes", label: game.i18n.localize("DND5ECOMBAT.Maximize.Yes") }]
    });
    if ( answer?.id !== "yes" ) { console.log(`${MODULE_ID} | ${offer.item.name}: maximum declined for ${activity.item?.name}`); continue; }
    await offer.holder.spend().catch(err => console.warn(`${MODULE_ID} | ${offer.item.name}: use not spent`, err));
    maximize(rolls, partsToMaximize(rolls.map(partOf), offer.step), offer.item.name);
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
