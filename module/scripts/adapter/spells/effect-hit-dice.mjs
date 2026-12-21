/**
 * Hit Dice spent after a spell for the bearer of an effect (core/spells/effect-hit-dice.mjs), read and written in Foundry: the slot a usage
 * card spent, the effects a creature carries that bring the rule, the modifier written on the effect, and the dice spent for the healing.
 */

import { MODULE_ID } from "../../constants.mjs";
import { afterCastRules } from "../../core/spells/after-cast.mjs";
import { slotLevelSpent, healingFormula } from "../../core/spells/effect-hit-dice.mjs";
import { contentOf, identifierOf, entryOfIdentifier } from "../content/content.mjs";
import { originItemOf, comesFromItemEffect } from "../engine/facts.mjs";
import { hitDiceAtMaximum } from "../characters/bountiful-health.mjs";
import { maximizeDice } from "../../core/health/bountiful-health.mjs";
import { logQuiet } from "../../quiet.mjs";
import { unexpended, spendHitDice } from "../damage/hit-dice-damage.mjs";

/** F8 C (Boon of Bountiful Health): Hit Dice spent to regain Hit Points are rolled at their maximum. */
const atMaximum = (actor, formula) => hitDiceAtMaximum(actor) ? maximizeDice(formula) : formula;

/**
 * The flags of the effect, written when it was placed: the modifier (the caster's spellcasting modifier) and the identifier of the spell that placed
 * it. The effect then stands alone: the caster may be gone, his spell with him (a creature deleted, a spell forgotten), an hour later.
 */
export const MOD_FLAG = "hitDiceMod";
export const FROM_FLAG = "hitDiceFrom";

/** The rules `via: "effect"` an item declares. */
export const effectRulesOf = item => afterCastRules(contentOf(item).entry?.afterCast).filter(rule => rule.via === "effect");

/** The level of the spell slot the usage card spent (dnd5e's record of its consumption), or null: no slot spent. */
export function slotSpentBy(message, actor) {
  return slotLevelSpent(message?.system?.deltas?.actor, Number(actor?.system?.spells?.pact?.level) || 0);
}

/**
 * The spellcasting modifier of the creature that cast the spell: the ability the spell is cast with, else the creature's own. Read once, at the
 * cast (the effect keeps it: the caster may be gone an hour later).
 */
export function castingModOf(item) {
  const actor = item?.actor;
  if ( !actor ) return 0;
  const ability = item.system?.activities?.contents?.find(a => a.spellcastingAbility)?.spellcastingAbility;
  const mod = actor.system?.abilities?.[ability]?.mod ?? actor.system?.attributes?.spell?.mod;
  return Number(mod) || 0;
}

/** Writes the caster's modifier on a new effect that carries the rule (on the active GM, at `createActiveEffect`). Rends the modifier, or null. */
export async function writeModOn(effect) {
  const item = originItemOf(effect);
  if ( !item || effect.getFlag(MODULE_ID, MOD_FLAG) !== undefined ) return null;
  if ( !effectRulesOf(item).some(rule => comesFromItemEffect(effect, rule.effect)) ) return null;
  const mod = castingModOf(item);
  await effect.update({ [`flags.${MODULE_ID}.${MOD_FLAG}`]: mod, [`flags.${MODULE_ID}.${FROM_FLAG}`]: identifierOf(item).id });
  return mod;
}

/**
 * The effects the actor bears that bring the rule: `{ effect, rule, mod }`. What the effect says of itself counts (the spell's identifier and the
 * modifier, written at the cast); an effect placed by hand, with no flags, reads both from the spell that placed it, when it is still there.
 */
export function carriedRules(actor) {
  const out = [];
  for ( const effect of actor?.appliedEffects ?? [] ) {
    if ( effect.disabled || effect.isSuppressed ) continue;
    const from = effect.getFlag(MODULE_ID, FROM_FLAG);
    const item = from ? null : originItemOf(effect);
    const rules = from ? afterCastRules(entryOfIdentifier(from)?.afterCast).filter(rule => rule.via === "effect") : (item ? effectRulesOf(item) : []);
    for ( const rule of rules ) {
      if ( !comesFromItemEffect(effect, rule.effect) ) continue;
      const written = effect.getFlag(MODULE_ID, MOD_FLAG);
      out.push({ effect, rule, mod: (written === undefined) ? castingModOf(item) : Number(written) || 0 });
    }
  }
  return out;
}

/** The actor's unspent Hit Dice by size. */
export const unspentBySize = actor => unexpended(actor?.system?.attributes?.hd);

/**
 * Spends the dice (by size) and heals the actor with their roll plus the modifier. What is spent is what the actor still has: a count is cut to
 * the dice left. The roll is made BEFORE any die is spent, so a roll that fails loses nothing; a card that fails to post still leaves the healing
 * and the spent dice (the healing is applied from the roll, not the card). Rends `{ roll, spent, message }` (`message` null if it was not posted),
 * or null when nothing was spent.
 * @param {Actor} actor
 * @param {Object<string, number>} counts  Dice to spend by size.
 * @param {number} mod
 * @param {string} flavor
 */
export async function spendAndHeal(actor, counts, mod, flavor) {
  const left = unspentBySize(actor);
  const planned = {};
  for ( const [die, count] of Object.entries(counts) ) {
    const n = Math.min(Number(count) || 0, Number(left[die]) || 0);
    if ( n > 0 ) planned[die] = n;
  }
  if ( !Object.keys(planned).length ) return null;
  const roll = await new CONFIG.Dice.DamageRoll(atMaximum(actor, healingFormula(planned, mod)), {}, { type: "healing" }).evaluate();
  const spent = {};
  for ( const [die, count] of Object.entries(planned) ) {
    const n = await spendHitDice(actor, die, count);
    if ( n > 0 ) spent[die] = n;
  }
  if ( !Object.keys(spent).length ) return null;
  const message = await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: `${flavor} — ${healingFormula(spent, 0)}` })
    .catch(err => { logQuiet(err); return null; });
  return { roll, spent, message };
}
