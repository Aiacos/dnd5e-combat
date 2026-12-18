/**
 * What a caster's own effects set against casting a spell (item key `spellFailure`): a failure chance (Slow) and a saving throw to cast
 * (Power Word Pain, Spellfire Storm). Asked before anything is spent, by the gate of a spell cast as an action or a Bonus Action and by the
 * gate of a spell cast as a Reaction. Kept apart from gates.mjs, which has no room left.
 */

import { identifierOf, contentOf } from "../../adapter/content/content.mjs";
import { originActorOf, borneItemOf } from "../../adapter/engine/facts.mjs";
import { failureFor, savesToCast, spellFailed } from "../../core/spells/spell-failure.mjs";
import { log, loc, say, locEsc, notice, waitForDice } from "../shared.mjs";

/** A chat card that says what the gate decided (read by the scenarios: flag `gate`). */
function tell(actor, key, data, gate, details=[]) {
  return say({ actor }, [locEsc(key, data), ...details], { gate });
}

/* -------------------------------------------- */
/*  §283 : échec d'un sort (Lenteur)             */
/* -------------------------------------------- */

/**
 * Ce que les effets du lanceur opposent à ce sort, ou null : `{ chance, saves }` — la règle d'échec au d100 (Lenteur) et, Arcana
 * family 3, the saving throws to cast (`spellFailure.save`, Power Word Pain: DC of the effect's origin).
 */
export function failureAgainst(activity, actor) {
  const rules = [];
  for ( const effect of actor?.effects ?? [] ) {
    if ( effect.disabled || effect.isSuppressed ) continue;
    // Not the caster's concentration on Slow: only the creatures it slows (`borneItemOf`).
    const item = borneItemOf(effect);
    const rule = item ? contentOf(item).entry?.spellFailure : null;
    if ( !rule ) continue;
    const dc = rule.save ? Number(originActorOf(effect)?.system?.attributes?.spell?.dc) : null;
    rules.push({ ...rule, name: item.name, ...(rule.save ? { dc } : {}) });
  }
  if ( !rules.length ) return null;
  const properties = activity.item.system?.properties;
  const chance = failureFor(rules, properties);
  const saves = savesToCast(rules, properties);
  return (chance || saves.length) ? { chance, saves } : null;
}

/**
 * Arcana family 3 (`spellFailure.save`, Power Word Pain): the caster's saving throw to cast, shown and awaited; true if the spell goes
 * through. Failed: the spell is lost before anything is spent (the slot is kept).
 */
async function passSaveToCast(activity, origin, rule) {
  const rolls = await origin.actor.rollSavingThrow({ ability: rule.save, target: rule.dc }, { configure: false },
    { data: { flavor: loc("PorteSauvegardeLancer", { item: rule.name, spell: activity.item.name }) } });
  const roll = rolls?.[0] ?? null;
  const total = roll?.total ?? null;
  const failed = !Number.isFinite(total) || (total < rule.dc);
  log(`${origin.name} casts ${activity.item.name} under ${rule.name}: ${rule.save} saving throw ${total ?? "?"} vs DC ${rule.dc} -> ${failed ? "the spell is lost" : "the spell goes through"}`);
  await tell(origin.actor, failed ? "PorteSortPerduSauvegarde" : "PorteSortTenuSauvegarde", { name: origin.name, spell: activity.item.name, item: rule.name, total: total ?? "—", dc: rule.dc },
    { kind: "spellFailure", spell: identifierOf(activity.item).id, caster: origin.uuid, save: rule.save, total, dc: rule.dc, failed });
  if ( failed ) notice(origin, { key: "Retour.SortRate", data: { spell: activity.item.name } }, "refused", { all: true, action: "spellFails", outcome: "failure" });
  return !failed;
}

/** The d100 (Slow) then each saving throw to cast (Power Word Pain); true if the spell goes through. */
export async function passFailures(activity, origin, failure) {
  if ( failure.chance && !(await passFailure(activity, origin, failure.chance)) ) return false;
  for ( const rule of failure.saves ) if ( !(await passSaveToCast(activity, origin, rule)) ) return false;
  return true;
}

/** Le d100 de l'échec, montré et attendu ; true si le sort passe. */
async function passFailure(activity, origin, rule) {
  const roll = await new Roll("1d100").evaluate();
  const message = await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ token: origin }),
    flavor: loc("PorteEchecJet", { item: rule.name, chance: rule.chance, spell: activity.item.name })
  });
  await waitForDice(message);
  const failed = spellFailed(rule.chance, roll.total);
  log(`${origin.name} casts ${activity.item.name} under ${rule.name}: d100 ${roll.total} vs ${rule.chance}% -> ${failed ? "the spell fails" : "the spell goes through"}`);
  await tell(origin.actor, failed ? "PorteSortRate" : "PorteSortPasse", { name: origin.name, spell: activity.item.name, item: rule.name, roll: roll.total, chance: rule.chance },
    { kind: "spellFailure", spell: identifierOf(activity.item).id, caster: origin.uuid, roll: roll.total, chance: rule.chance, failed });
  if ( failed ) notice(origin, { key: "Retour.SortRate", data: { spell: activity.item.name } }, "refused", { all: true, action: "spellFails", outcome: "failure" });
  return !failed;
}
