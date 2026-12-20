/**
 * Arcana lot 9 (`hitDiceDamage`, Evocation Adept): asked before the damage roll of a spell the bearer casts (of the rule's school), on
 * the caster's client (the damage roll is theirs), like Erupting Spellpower (adapter/damage/surge.mjs). "No" first: without an answer nothing
 * is spent. Accepted: the Hit Point Dice are spent (from the classes that have that die; a creature without classes, from its own pool),
 * the turn is marked when the rule is once per turn, and the roll carries `hitDice` — runtime/characters/fighter.mjs adds "NdF" to the first roll,
 * at its damage type. Choices and offer: core/damage/hit-dice-damage.mjs.
 */

import { MODULE_ID } from "../../constants.mjs";
import { hitDiceDamageOffered, hitDiceChoices } from "../../core/damage/hit-dice-damage.mjs";
import { contentOf } from "../content/content.mjs";
import { askChoice } from "../engine/choices.mjs";
import { castOf } from "../spells/after-cast.mjs";
import { bonusSpent, bonusTurnKey } from "../engine/triggers.mjs";

/** The damage types written on the activity's damage parts. */
const damageTypesOf = activity => Array.from(activity?.damage?.parts ?? []).flatMap(part => Array.from(part.types ?? []));

/** The once-per-turn mark of the rule (`flags.dnd5e-combat.oncePerTurn.<key>`). */
const onceKey = item => `hitDiceDamage-${item.id}`;

/** Unexpended Hit Point Dice by size: dnd5e's `bySize`, or a creature's own pool (`denomination`, `value`). */
export function unexpended(hd) {
  if ( hd?.bySize && Object.keys(hd.bySize).length ) return hd.bySize;
  const die = hd?.denomination ? `d${String(hd.denomination).replace(/^d/, "")}` : null;
  return (die && (Number(hd.value) > 0)) ? { [die]: Number(hd.value) } : {};
}

/** Spends `count` dice of size `die`: from the classes that have it, else (no classes) from the creature's pool. Resolves to the number spent. */
export async function spendHitDice(actor, die, count) {
  const classes = Object.values(actor.classes ?? {});
  if ( !classes.length ) {
    const hd = actor.system?.attributes?.hd;
    const take = Math.min(count, Number(hd?.value) || 0);
    if ( take > 0 ) await actor.update({ "system.attributes.hd.spent": (Number(hd.spent) || 0) + take });
    return take;
  }
  let left = count;
  for ( const cls of classes ) {
    if ( (cls.system.hd.denomination !== die) || (left <= 0) ) continue;
    const take = Math.min(left, cls.system.hd.value);
    if ( take > 0 ) await cls.update({ "system.hd.spent": cls.system.hd.spent + take });
    left -= take;
  }
  return count - left;
}

/**
 * The Hit Point Dice chosen for this damage roll, or null.
 * @param {ChatMessage|null} usage   The spell's usage card.
 * @returns {Promise<{item: string, name: string, formula: string}|null>}
 */
export async function askHitDiceDamage(usage) {
  const cast = castOf(usage);
  const actor = cast?.actor;
  if ( !actor ) return null;
  for ( const item of actor.items ?? [] ) {
    const rule = contentOf(item).entry?.hitDiceDamage;
    if ( !rule ) continue;
    const hd = actor.system?.attributes?.hd;
    const bySize = unexpended(hd);
    const available = Object.values(bySize).reduce((n, v) => n + (Number(v) || 0), 0);
    if ( !hitDiceDamageOffered(rule, { ...cast, damageTypes: damageTypesOf(cast.activity) }, { available, usedThisTurn: bonusSpent(actor, onceKey(item)) }) ) continue;
    const choices = hitDiceChoices(bySize, rule);
    if ( !choices.length ) continue;
    const answer = await askChoice(actor, {
      actor: actor.uuid, item: item.name,
      prompt: game.i18n.format("DND5ECOMBAT.DesDeVie.Question", { item: item.name, spell: cast.spell?.name ?? "" }),
      options: [{ id: "no", label: game.i18n.localize("DND5ECOMBAT.DesDeVie.Non") },
        ...choices.map((c, i) => ({ id: `c${i}`, label: game.i18n.format("DND5ECOMBAT.DesDeVie.Option", { formula: c.formula }) }))]
    });
    const chosen = choices[Number(String(answer?.id ?? "").replace(/^c/, ""))];
    if ( !String(answer?.id ?? "").startsWith("c") || !chosen ) continue;
    const spent = await spendHitDice(actor, chosen.die, chosen.count);
    if ( !spent ) continue;
    const turn = bonusTurnKey();
    if ( (rule.oncePerTurn === true) && turn ) await actor.setFlag(MODULE_ID, `oncePerTurn.${onceKey(item)}`, turn);
    console.log(`${MODULE_ID} | ${item.name}: ${spent}${chosen.die} added to ${cast.spell?.name ?? "the spell"}'s damage`);
    return { item: item.uuid, name: item.name, formula: `${spent}${chosen.die}`, ...(rule.damageType ? { damageType: rule.damageType } : {}) };
  }
  return null;
}
