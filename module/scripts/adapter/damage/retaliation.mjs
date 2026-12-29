/**
 * Retaliation (SPEC §16.9, brick B9): a creature hit by an attack deals damage to the attacker — Fire
 * Shield, Armor of Agathys, Corrosive Form. Read and played in Foundry; the rule (when) is a declaration of the registry
 * (moment `isHit`, step `damage` with `to: "source"`), judged BEFORE the attack's damage is applied ("while
 * you have these Temporary Hit Points" is judged at the moment of the hit), played AFTER.
 *
 * Verified in dnd5e 6.0.3:
 *  - a damage activity gives its roll configuration, scaled by `item.scaledClone(scaling)` as does
 *    the use message (documents/chat-message.mjs, `getAssociatedItem`), by `getDamageConfig()`
 *    (data/activity/base-activity.mjs): `rolls[] = { parts, data, options }`;
 *  - an effect applied by the tray keeps the casting level: `flags.dnd5e.scaling` (effect-application.mjs,
 *    `_prepareEffectData`) — the engine's trace (adapter/effects/traces.mjs) writes it likewise;
 *  - `DamageRoll.toMessage(rolls, messageData)` (dice/basic-roll.mjs): a roll card with no associated activity, which the
 *    engine does not take for the damage of a resolution (adapter/engine/messages.mjs, `readDamageMessage`).
 */

import { MODULE_ID } from "../../constants.mjs";
import { select, stepsOf } from "../../core/engine/triggers.mjs";
import { declarationsOf, declarationsOfEffects, factsFor } from "../engine/triggers.mjs";
import { applyDamageToToken } from "../engine/messages.mjs";
import { describeTarget, cardScaling } from "../areas/areas.mjs";
import { currentTurnKey } from "../turn/turn.mjs";
import { spentThisTurn } from "../../core/turn/once-per-turn.mjs";
import { logQuiet } from "../../quiet.mjs";

/** Where a once-per-turn retaliation keeps its mark: the effect that carries it (as a shield's), else the bearer. */
const TURN_FLAG = "retaliationTurn";
const markHolder = (declaration, bearer) => (declaration.effect ? fromUuidSync(declaration.effect, { strict: false }) : null) ?? bearer;
const markKey = declaration => `${TURN_FLAG}.${declaration.identifier ?? "item"}`;

/** Heroes of Faerun F4: has this once-per-turn retaliation already answered during the turn in progress? */
function answeredThisTurn(declaration, bearer) {
  if ( declaration.oncePerTurn !== true ) return false;
  return spentThisTurn(markHolder(declaration, bearer)?.getFlag?.(MODULE_ID, markKey(declaration)), currentTurnKey());
}

/** Notes that a once-per-turn retaliation answers now (written before its damage is played, so a second hit of the same resolution finds it). */
export async function markRetaliation({ declaration }, bearerToken) {
  const key = currentTurnKey();
  if ( (declaration.oncePerTurn !== true) || !key ) return;
  await markHolder(declaration, bearerToken?.actor)?.setFlag?.(MODULE_ID, markKey(declaration), key).catch(logQuiet);
}

/**
 * §86: retaliation by a save (step `save`, `to: "source"`) — the attacker makes the save of an activity of the item
 * (Holy Aura: Constitution, Blinded on a failure). Same shape as `pulseAgainst` (adapter/areas/areas.mjs): a new use
 * message of the activity (at the casting level of the effect borne), the attacker as sole target, marked `areaTick` — nothing
 * is spent, the usual save resolution applies (caster's DC, effects on a failure). Active GM only.
 * @returns {Promise<ChatMessage|null>}
 */
export async function saveRetaliation({ declaration, step }, { bearerToken, attackerToken }) {
  if ( !attackerToken?.actor ) return null;
  const item = fromUuidSync(declaration.item ?? "", { strict: false });
  const effect = declaration.effect ? fromUuidSync(declaration.effect, { strict: false }) : null;
  const scaling = effect?.getFlag?.("dnd5e", "scaling") ?? 0;
  const scaled = (scaling && item?.scaledClone) ? item.scaledClone(scaling) : item;
  const activity = scaled?.system?.activities?.get(step.activity);
  if ( !activity ) return null;
  const card = await activity.item.system.getCardData({ activity });
  return ChatMessage.implementation.create({
    type: "usage",
    speaker: ChatMessage.implementation.getSpeaker({ actor: item.actor ?? undefined }),
    flavor: game.i18n.format("DND5ECOMBAT.RiposteSauvegarde", { item: declaration.name ?? item.name, attacker: attackerToken.name, bearer: bearerToken?.name ?? "" }),
    // §406: the carried effect's scaling on the card (`system.scaling`) — the resolution reads the activity again through
    // `getAssociatedActivity({ scaled: true })`, which takes it from there; `getCardData` does not give it.
    system: { ...card, ...cardScaling(activity, effect), targets: [describeTarget(attackerToken)] },
    flags: { core: { canPopout: true }, [MODULE_ID]: { areaTick: { event: "retaliation", source: bearerToken?.uuid ?? null, token: attackerToken.uuid } } }
  });
}

/**
 * The retaliations triggered by an attack that hits, judged before its damage.
 * @param {object} context
 * @param {TokenDocument} context.bearerToken    The creature that was hit.
 * @param {TokenDocument} context.attackerToken  The attacker.
 * @param {Activity} context.activity            The attack activity.
 * @param {string|null} context.attackMode       The roll's attack mode ("thrown": not melee).
 * @returns {Array<{declaration: object, step: object}>}
 */
export function retaliationsFor({ bearerToken, attackerToken, activity, attackMode=null }) {
  const bearer = bearerToken?.actor;
  const attacker = attackerToken?.actor;
  if ( !bearer || !attacker || (bearer === attacker) ) return [];
  const declarations = [...declarationsOf(bearer), ...declarationsOfEffects(bearer)];
  const facts = factsFor({ source: attacker, target: bearer, activity, sourceToken: attackerToken, targetToken: bearerToken, attackMode });
  return select(declarations, "isHit", facts).filter(d => !answeredThisTurn(d, bearer)).flatMap(d => [...stepsOf(d, "damage"), ...stepsOf(d, "save")]
    .filter(s => s.to === "source").map(step => ({ declaration: d, step })));
}

/** A retaliation's damage rolls: the item's damage activity (at the casting level), or the declared formula. */
/**
 * A declared formula with its roll data filled in, a die count left in parentheses written plainly: `(@scaling)d8` reads `1d8` on
 * the card, not `(1)d8` (§594). The roll is the same; only what the table reads changes.
 */
function plainFormula(formula, data) {
  return Roll.replaceFormulaData(String(formula), data ?? {}).replace(/\((\d+)\)(?=d\d)/g, "$1");
}

async function rollsFor({ declaration, step }, bearer) {
  const item = fromUuidSync(declaration.item ?? "", { strict: false });
  const effect = declaration.effect ? fromUuidSync(declaration.effect, { strict: false }) : null;
  if ( step.activity ) {
    const scaling = effect?.getFlag?.("dnd5e", "scaling") ?? 0;
    const scaled = (scaling && item?.scaledClone) ? item.scaledClone(scaling) : item;
    const activity = scaled?.system?.activities?.get(step.activity);
    if ( !activity?.getDamageConfig ) return [];
    const config = activity.getDamageConfig({});
    return (config.rolls ?? []).filter(r => r.parts?.length)
      .map(r => new CONFIG.Dice.DamageRoll(r.parts.join(" + "), r.data ?? activity.getRollData(), r.options ?? {}));
  }
  const data = item?.getRollData?.() ?? bearer.getRollData();
  return [new CONFIG.Dice.DamageRoll(plainFormula(step.formula, data), data, { type: step.damageType, types: [step.damageType], properties: ["mgc"] })];
}

/**
 * Plays a retaliation: damage roll (card visible to all, in the name of the creature that was hit), then damage applied to
 * the attacker through the system's method (Resistances and Immunities included). Active GM only.
 * @returns {Promise<object|null>}  Log entry (HP before / after) for the undo, or null.
 */
export async function retaliate(retaliation, { bearerToken, attackerToken }) {
  const bearer = bearerToken?.actor;
  const attacker = attackerToken?.actor;
  if ( !bearer || !attacker ) return null;
  const rolls = await rollsFor(retaliation, bearer);
  if ( !rolls.length ) return null;
  for ( const roll of rolls ) await roll.evaluate();
  const { declaration } = retaliation;
  const message = await CONFIG.Dice.DamageRoll.toMessage(rolls, {
    speaker: ChatMessage.implementation.getSpeaker({ actor: bearer, token: bearerToken }),
    flavor: game.i18n.format("DND5ECOMBAT.Riposte", { item: declaration.name, attacker: attackerToken.name }),
    flags: { [MODULE_ID]: { retaliation: { item: declaration.identifier, bearer: bearerToken.uuid, attacker: attackerToken.uuid } } }
  });
  const damages = dnd5e.dice.aggregateDamageRolls(rolls, { respectProperties: true }).map(roll => ({
    properties: new Set(roll.options.properties ?? []),
    type: roll.options.type ?? retaliation.step.damageType,
    value: Math.max(0, roll.total)
  }));
  const entry = await applyDamageToToken(attackerToken.uuid, damages, message);
  return entry ? { ...entry, name: declaration.name } : null;
}

/**
 * Damage rolled by the engine and applied to a creature (SPEC §19): the outcome damage of a resolution (moments hit,
 * failedSave: "A target takes an extra 5 (2d4) necrotic damage if it fails") and that of the bearer of an effect on
 * their turn (Melf's Acid Arrow). Same path as a retaliation: roll card visible to all, then `applyDamageToToken`
 * (Resistances and Immunities included). `step`: `{ formula, damageType }` or `{ activity }` (damage activity of
 * `item`, at level `scaling`). `multiplier`: 0.5 for a successful save. Active GM only.
 * @returns {Promise<object|null>}  Log entry (HP before / after), or null.
 */
export async function inflict({ step, item=null, scaling=0, speaker, targetUuid, flavor, flags={}, multiplier=1, properties=["mgc"] }) {
  if ( !(multiplier > 0) ) return null;
  let rolls;
  if ( step.activity ) {
    const scaled = (scaling && item?.scaledClone) ? item.scaledClone(scaling) : item;
    // §153: an older copy of the item, without the declared activity (the Searing Smite of the Handbook's pregenerated
    // characters), takes the activity that carries the damage dice — like the smite itself (adapter/characters/smite.mjs, §128).
    const dice = a => (a.damage?.parts ?? []).some(p => (p.number && p.denomination) || p.custom?.formula);
    const activity = scaled?.system?.activities?.get(step.activity)
      ?? scaled?.system?.activities?.find?.(a => a.getDamageConfig && dice(a)) ?? null;
    if ( activity && (activity.id !== step.activity) ) console.log(`${MODULE_ID} | ${item?.name}: activity ${step.activity} missing, damage from "${activity.name}"`);
    if ( !activity?.getDamageConfig ) return null;
    const config = activity.getDamageConfig({});
    rolls = (config.rolls ?? []).filter(r => r.parts?.length)
      .map(r => new CONFIG.Dice.DamageRoll(r.parts.join(" + "), r.data ?? activity.getRollData(), r.options ?? {}));
  }
  else {
    const data = item?.getRollData?.() ?? {};
    // `properties`: magical by default (spells, features); §21: Graze keeps the weapon's (an ordinary weapon is not).
    rolls = [new CONFIG.Dice.DamageRoll(plainFormula(step.formula, data), data, { type: step.damageType, types: [step.damageType], properties })];
  }
  if ( !rolls.length ) return null;
  for ( const roll of rolls ) await roll.evaluate();
  const message = await CONFIG.Dice.DamageRoll.toMessage(rolls, { speaker, flavor, flags: { [MODULE_ID]: flags } });
  const damages = dnd5e.dice.aggregateDamageRolls(rolls, { respectProperties: true }).map(roll => ({
    properties: new Set(roll.options.properties ?? []),
    type: roll.options.type ?? step.damageType,
    value: Math.max(0, roll.total)
  }));
  return applyDamageToToken(targetUuid, damages, message, { multiplier });
}
