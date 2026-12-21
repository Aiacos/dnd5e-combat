/**
 * The Rogue's Sneak Attack and Cunning Strike (SPEC §20).
 *
 *  - On the author's client, at the damage roll of an attack (`dnd5e.preRollDamageV2`): if Sneak Attack applies
 *    (core/characters/sneak.mjs: Finesse or ranged weapon, Advantage or ally within 1.50 m of the target without Disadvantage,
 *    once per turn), its dice are added to the roll, of the weapon's type — minus those of the Cunning Strikes chosen just before
 *    (adapter/engine/messages.mjs, `rollDamageForAttack`) —, with the extra parts (Assassinate on the first round). The critical
 *    doubles them like the others.
 *    The roll carries `flags["dnd5e-combat"].sneak`: the item, the dice rolled, the Strikes chosen, the target.
 *  - On the active GM, once the attack is resolved and its damage applied (`dnd5e-combat.resolution`): each Cunning Strike
 *    "occurs immediately after the attack's damage is dealt" — its saving throw plays on the target (Poison,
 *    Trip, Daze, Knock Out, Obscure: adapter/areas/areas.mjs, `strikeAgainst`), or Withdraw opens to the author a
 *    move of half its Speed without an Opportunity Attack.
 *  - §223 (#16): world setting "Sneak Attack: automatic / ask". In "ask" mode, the author decides on this hit
 *    in the Cunning Strike window (adapter/characters/sneak.mjs, `askHitOptions`); refused, it stays available for another hit
 *    of the turn.
 *    The item's damage activity ("Self" in the Player's Handbook data: it struck the rogue) is no longer rolled:
 *    it says that Sneak Attack will come on the next eligible hit and, in "ask" mode, reserves it for that hit (without a
 *    question).
 * Limit: a damage roll made outside the engine (card button) has Sneak Attack, without a Cunning Strike question.
 */

import { MODULE_ID } from "../../constants.mjs";
import { STEPS } from "../../core/engine/action.mjs";
import { settleStrikes, affordableStrikes, diceFormula } from "../../core/characters/sneak.mjs";
import { oldDefaultStep } from "../../core/support/world-defaults.mjs";
import { sneakAttackFor, attackMessageFor, markSneakSpent, sneakBonusesOf, strikeOptionsOf, strikeMaxOf, sneakItemOf, sneakSpent, sneakMode,
  armSneak, sneakArmed, SNEAK_MODE_SETTING, SNEAK_MODES, SNEAK_SETTLED_SETTING, sneakDefaultFacts } from "../../adapter/characters/sneak.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { strikeAgainst } from "../../adapter/areas/areas.mjs";
import { combatantFor, readBudget, writeBudget, movementOf } from "../../adapter/turn/turn.mjs";
import { readUnitFactors } from "../../adapter/movement/units.mjs";
import { tokenOf } from "../../adapter/engine/facts.mjs";
import { route } from "../router.mjs";
import { enqueue } from "../queue.mjs";
import { log, loc, notice, logQuiet } from "../shared.mjs";
import { endUsage } from "../engine/lifecycle.mjs";
import { restoreHiding } from "../vision/hide.mjs";

/** Labels for the reasons why Sneak Attack does not apply (log only). */
const WHY = Object.freeze({
  spent: "already used this turn", notWeapon: "not a weapon attack", weaponKind: "weapon neither Finesse nor Ranged",
  disadvantage: "Disadvantage on the roll", noAdvantage: "neither Advantage nor an ally within 5 feet of the target"
});

function onPreRollDamage(config, dialog, message) {
  const activity = config.subject;
  const actor = activity?.actor;
  if ( !actor || !config.rolls?.length ) return true;
  const origin = foundry.utils.getProperty(message ?? {}, "data.system.origin") ?? null;
  // The damage roll may be that of a variant (M5): the attack is the one of the attack roll attached to the same message.
  const attackMessage = attackMessageFor(origin, activity);
  const attack = attackMessage ? (fromUuidSync(attackMessage.system?.activity?.uuid ?? "", { strict: false }) ?? activity) : null;
  const sneak = attack ? sneakAttackFor(attack, attackMessage) : null;
  if ( !sneak ) return true;
  if ( sneak.issue ) { log(`Sneak Attack: no (${WHY[sneak.issue] ?? sneak.issue})`); return true; }
  // §223: the author kept it for another hit ("ask" setting).
  if ( config[MODULE_ID]?.sneak === false ) { log("Sneak Attack: kept for another hit"); return true; }

  const options = affordableStrikes(strikeOptionsOf(actor, sneak.target), sneak.dice.number);
  const { strikes, dice } = settleStrikes(config[MODULE_ID]?.strikes ?? [], options, { dice: sneak.dice.number, max: strikeMaxOf(actor) });
  // Of the weapon's type: the one the first roll carries (the type chosen, for a weapon that offers several).
  const type = config.rolls[0]?.options?.type ?? Array.from(attack.item?.system?.damage?.base?.types ?? [])[0] ?? null;
  const data = activity.getRollData();
  const push = (formula, rollData=data) => config.rolls.push({ data: rollData, parts: [formula], options: { type, types: type ? [type] : [], properties: [] } });
  // The scale value's modifiers (Murderous Intent: "min3") stay on this part only, for the dice left after Cunning Strikes.
  if ( dice > 0 ) push(diceFormula(sneak.dice, dice));
  const bonuses = sneakBonusesOf(actor);
  for ( const b of bonuses ) push(b.formula, b.data);
  markSneakSpent(actor).catch(err => console.warn(`${MODULE_ID} | Sneak Attack: turn not marked`, err));
  if ( sneakArmed(actor) ) armSneak(actor, false).catch(logQuiet);
  foundry.utils.setProperty(message, `data.flags.${MODULE_ID}.sneak`, {
    item: sneak.item.uuid, dice, faces: sneak.dice.faces, ...(sneak.dice.modifiers ? { modifiers: sneak.dice.modifiers } : {}), strikes, target: sneak.target.uuid, source: sneak.source.uuid,
    bonuses: bonuses.map(b => b.name)
  });
  log(`Sneak Attack: +${dice}d${sneak.dice.faces} ${type ?? ""}${strikes.length ? ` (Cunning Strikes: ${strikes.join(", ")})` : ""}${bonuses.length ? `; ${bonuses.map(b => `${b.name} +${b.formula}`).join(", ")}` : ""}`);
  return true;
}

/* -------------------------------------------- */
/*  After the damage: the Cunning Strikes       */
/* -------------------------------------------- */

const seen = new Set();

/** Withdraw: "immediately after the attack, you move up to half your Speed without provoking Opportunity Attacks". */
async function withdraw(sourceToken) {
  const combatant = sourceToken?.actor ? combatantFor(sourceToken.actor) : null;
  const own = combatant && (game.combat?.combatant?.id === combatant.id);
  if ( !own ) { log(`Withdraw: ${sourceToken?.name ?? "?"} is not on their turn, nothing to open (up to the GM)`); return; }
  const movement = movementOf(combatant, readUnitFactors());
  if ( !movement ) return;
  const budget = readBudget(combatant);
  const extra = movement.speed / 2;
  await writeBudget(combatant, { ...budget, bonusMove: (Number(budget.bonusMove) || 0) + extra, disengaged: true });
  notice(sourceToken, loc("Sournoise.Repli", { n: extra, units: movement.units }), "gain");
  log(`Withdraw: ${sourceToken.name} can move ${extra} more ${movement.units}, without provoking Opportunity Attacks`);
}

/**
 * §236: Supreme Sneak, Stealth Attack — "if you have the Hide action's Invisible condition, this attack doesn't end it if you
 * end the turn behind Three-Quarters Cover or Total Cover". The attack roll has already removed the hidden condition
 * (runtime/vision/hide.mjs, which keeps what it removed): it is given back, and the end of the turn judges the cover
 * (runtime/vision/hide.mjs, `stealthAttackCheck`).
 */
async function stealthAttack(sourceToken) {
  const actor = sourceToken?.actor;
  if ( !actor ) return;
  const restored = await restoreHiding(actor);
  log(restored ? `Stealth Attack: ${actor.name} stays hidden until the end of the turn (cover is judged then)` : `Stealth Attack: ${actor.name} was not hidden`);
}

async function onResolution(resolution) {
  if ( (resolution?.step !== STEPS.DONE) || !resolution.plan?.attack || seen.has(resolution.id) ) return;
  const damage = game.messages.get(resolution.damageRoll?.messageId ?? "");
  const sneak = damage?.getFlag(MODULE_ID, "sneak");
  if ( !sneak?.strikes?.length ) return;
  seen.add(resolution.id);
  const hit = (resolution.targets ?? []).find(t => (t.token === sneak.target) && (t.hit === true));
  const target = hit ? fromUuidSync(sneak.target, { strict: false }) : null;
  const source = fromUuidSync(sneak.source ?? "", { strict: false }) ?? tokenOf(fromUuidSync(resolution.source ?? "", { strict: false }));
  if ( !target?.actor || !source?.actor ) return;
  const options = strikeOptionsOf(source.actor, target);
  for ( const key of sneak.strikes ) {
    const option = options.find(o => o.key === key);
    if ( !option ) continue;
    if ( option.withdraw ) { await withdraw(source); continue; }
    if ( option.keepsHidden ) { await stealthAttack(source); continue; }
    // A target dropped to 0 HP by the damage no longer has a saving throw to make.
    if ( (target.actor.system.attributes?.hp?.value ?? 0) <= 0 ) { log(`${option.label}: ${target.name} is at 0 Hit Points, not applicable`); continue; }
    log(`${option.label}: ${target.name} makes their saving throw (${source.name}'s Cunning Strike)`);
    await strikeAgainst(option.activity, source, target);
  }
}

/* -------------------------------------------- */
/*  §223: the item's activity                   */
/* -------------------------------------------- */

/**
 * The Sneak Attack damage activity (`dnd5e.preUseActivity`, on the client of whoever uses it): never rolled — its
 * data make it target the rogue. It says instead when Sneak Attack will come, and in "ask" mode reserves it for the
 * next eligible hit of this turn.
 */
function onPreUseActivity(activity) {
  const actor = activity?.actor;
  if ( (activity?.type !== "damage") || !actor || !contentOf(activity.item).entry?.sneakAttack ) return true;
  // The hook's activity is that of a clone of the item (dnd5e, documents/activity/mixin.mjs:229): compared by id.
  if ( sneakItemOf(actor)?.id !== activity.item?.id ) return true;
  let text;
  if ( sneakSpent(actor) ) text = loc("Sournoise.ActiviteDejaUtilisee");
  else if ( sneakMode() !== "ask" ) text = loc("Sournoise.ActiviteAuto");
  else {
    const armed = !sneakArmed(actor);
    armSneak(actor, armed).catch(err => console.warn(`${MODULE_ID} | Sneak Attack: not reserved`, err));
    text = loc(armed ? "Sournoise.ActiviteReservee" : "Sournoise.ActiviteLiberee");
    log(`Sneak Attack: ${armed ? "reserved for the next eligible hit" : "reservation released"} (${actor.name})`);
  }
  ui.notifications.info(text);
  endUsage(activity);   // #418: this activity is never launched, its creature is free again
  return false;
}

/**
 * §713 (#358): the default became « ask » for new worlds. At the first `ready` after that, a world that was already in use and whose GM
 * never chose a value gets « auto » written (what it did until now); the decision is recorded so it is taken once. Not a repair of
 * the world's documents, so not a Diagnostic task (§177): a setting the engine writes for the GM, as ui/welcome.mjs does for its notices.
 */
export async function settleSneakDefault() {
  const step = oldDefaultStep(sneakDefaultFacts());
  if ( step.write ) {
    await game.settings.set(MODULE_ID, SNEAK_MODE_SETTING, "auto");
    log("Sneak Attack: world already in use, « auto » kept (new default is « ask »)");
  }
  if ( step.settle ) await game.settings.set(MODULE_ID, SNEAK_SETTLED_SETTING, true);
}

export function registerSneak() {
  game.settings.register(MODULE_ID, SNEAK_MODE_SETTING, {
    name: `DND5ECOMBAT.Reglage.${SNEAK_MODE_SETTING}.Nom`, hint: `DND5ECOMBAT.Reglage.${SNEAK_MODE_SETTING}.Aide`, scope: "world", config: true,
    type: String, choices: Object.fromEntries(SNEAK_MODES.map(m => [m, `DND5ECOMBAT.Reglage.${SNEAK_MODE_SETTING}.${m}`])), default: "ask"
  });
  game.settings.register(MODULE_ID, SNEAK_SETTLED_SETTING, { scope: "world", config: false, type: Boolean, default: false });
  route("ready", settleSneakDefault, { executor: true, label: "Sneak Attack default for existing worlds" });
  route("dnd5e.preUseActivity", onPreUseActivity, { cancellable: true, label: "Sneak Attack: item activity not redirected" });
  route("dnd5e.preRollDamageV2", onPreRollDamage, { cancellable: true, label: "Sneak Attack" });
  route(`${MODULE_ID}.resolution`, resolution => enqueue(`sneak:${resolution?.id}`, () => onResolution(resolution)),
    { executor: true, label: "Cunning Strikes not played" });
}
