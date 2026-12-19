/**
 * A successful saving throw that turns the spell back on its caster (item key `saveReflect`), offered to the bearer after the save
 * (runtime/engine/engine-messages.mjs). Two shapes:
 *  - the Staff of Enchantment: a charge and a Reaction; the spell comes back as if the bearer had cast it (a copy of the spell on the bearer);
 *  - F8, `by: "caster"` (Holy Star of Mystra): no charge, the bearer needs the item's effect; the spell stays its caster's: that caster plays
 *    the same activity again against himself, at the level he cast it, with his own DC, and what depends on his concentration depends on it.
 * Active GM only (the offer goes to the bearer's client through the Core's choice window).
 */

import { MODULE_ID } from "../../constants.mjs";
import { saveReflectApplies } from "../../core/rolls/save-resist.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { comesFromItemEffect } from "../../adapter/engine/triggers.mjs";
import { concentrationOn } from "../../adapter/summons/summons.mjs";
import { combatantFor, readBudget, writeBudget } from "../../adapter/turn/turn.mjs";
import { strikeAgainst } from "../../adapter/areas/areas.mjs";
import { askChoice } from "../../adapter/engine/choices.mjs";
import { log, loc } from "../shared.mjs";

/** Whether the creature carries an active effect that comes from this effect of the item. */
function carries(actor, ref) {
  return Array.from(actor?.appliedEffects ?? []).some(e => !e.disabled && !e.isSuppressed && comesFromItemEffect(e, ref));
}

/** The spell level the card was cast at (the spell's level and what the slot added). */
function castLevel(carrier, spell) {
  return (Number(spell.system?.level) || 0) + (Number(carrier.system?.scaling) || 0);
}

/**
 * What an offer of the bearer is asked about, read from the card of the spell and its resolution. `area`: the activity makes a template.
 * @returns {{isSpell: boolean, school: string|null, targets: number, level: number, area: boolean}}
 */
export function reflectContext(carrier, resolution) {
  const activity = carrier?.getAssociatedActivity?.();
  const spell = activity?.item;
  return { isSpell: spell?.type === "spell", school: spell?.system?.school ?? null, targets: (resolution.targets ?? []).length,
    level: spell ? castLevel(carrier, spell) : 0, area: !!activity?.target?.template?.type };
}

/** `saveReflect`: offered to the bearer who has what the rule asks and a Reaction; accepted, what it costs is spent. */
export async function offerSaveReflect(saver, carrier, resolution) {
  const spell = carrier?.getAssociatedActivity?.()?.item;
  if ( !saver || !spell?.actor || (spell.actor === saver) ) return null;
  const against = reflectContext(carrier, resolution);
  const combatant = combatantFor(saver);
  const budget = combatant ? readBudget(combatant) : null;
  const reaction = budget ? ((budget.reaction ?? 1) >= 1) : null;
  for ( const item of saver.items ?? [] ) {
    const rule = contentOf(item).entry?.saveReflect;
    const charges = item.system?.uses?.value ?? 0;
    const effect = !!rule?.whileEffect && carries(saver, rule.whileEffect);
    if ( (item.system?.equipped === false) || !saveReflectApplies(rule, against, { charges, reaction, effect }) ) continue;
    const activity = item.system.activities?.get(rule.activity);
    if ( !activity ) continue;
    const answer = await askChoice(saver, { actor: saver.uuid, item: item.name,
      prompt: loc(rule.by ? "RenvoyerSort.QuestionSans" : "RenvoyerSort.Question", { spell: spell.name, caster: spell.actor.name }),
      options: [{ id: "no", label: loc("RenvoyerSort.Non") },
        { id: "reflect", label: loc("RenvoyerSort.Oui", { item: rule.by ? item.name : activity.name }) }] });
    // The answer comes from a client: only what this offer listed is taken.
    if ( answer?.id !== "reflect" ) continue;
    if ( !rule.whileEffect ) await item.update({ "system.uses.spent": (item.system.uses.spent ?? 0) + 1 });
    if ( budget ) await writeBudget(combatant, { ...budget, reaction: Math.max(0, (budget.reaction ?? 1) - 1) });
    log(`${item.name}: ${saver.name} turns ${spell.name} back on ${spell.actor.name} (Reaction${rule.whileEffect ? "" : ", 1 charge"})`);
    return { item, by: rule.by ?? null };
  }
  return null;
}

/**
 * The spell turned back. `by: "caster"`: the original activity, played by its caster against himself, at the level it was cast, with
 * his DC; the effects it places hang on his concentration for it (when he holds one). Otherwise a copy of the spell on the bearer, marked
 * and replaced at the next turn-back, whose activity plays against the original caster — nothing else is spent.
 */
export async function reflectSpell(reflect, saver, carrier) {
  const original = carrier.getAssociatedActivity();
  const spell = original.item;
  const scene = carrier.speaker?.scene ? game.scenes.get(carrier.speaker.scene) : canvas.scene;
  const tokenOf = actor => actor?.getActiveTokens?.(false, true)?.find(t => t.parent === scene) ?? null;
  const target = tokenOf(spell.actor);
  if ( reflect.by === "caster" ) {
    if ( !target ) return;
    const concentration = concentrationOn(spell)?.id ?? null;
    await strikeAgainst(original, target, target, { flavor: "DND5ECOMBAT.RenvoyerSort.CarteLanceur", scaling: Number(carrier.system?.scaling) || 0, concentration });
    return;
  }
  const source = tokenOf(saver);
  if ( !source || !target ) return;
  const stale = saver.items.filter(i => i.getFlag(MODULE_ID, "reflected")).map(i => i.id);
  if ( stale.length ) await saver.deleteEmbeddedDocuments("Item", stale);
  const data = spell.toObject();
  delete data._id;
  data.name = loc("RenvoyerSort.Copie", { spell: spell.name });
  data.flags = { ...(data.flags ?? {}), [MODULE_ID]: { ...(data.flags?.[MODULE_ID] ?? {}), reflected: true } };
  if ( data.flags.dnd5e ) delete data.flags.dnd5e.cachedFor;
  data.system.method = "innate";
  data.system.sourceClass = "";
  const [copy] = await saver.createEmbeddedDocuments("Item", [data]);
  const activity = copy?.system.activities?.get(original.id);
  if ( activity ) await strikeAgainst(activity, source, target, { flavor: "DND5ECOMBAT.RenvoyerSort.Carte" });
}
