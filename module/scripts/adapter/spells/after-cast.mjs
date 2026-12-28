/**
 * After casting one's own spell (content key `afterCast`, core/spells/after-cast.mjs), read in Foundry: what the cast was (from its usage
 * message) and who the feature's activity can be used on.
 *
 * Checked in dnd5e 6.1: a usage message (`type: "usage"`) names its activity (`getAssociatedActivity`) and item; its
 * `system.scaling` holds the steps above the spell's base level (data/chat-message/usage-message-data.mjs), `system.targets` the
 * targets the caster had.
 */

import { MODULE_ID } from "../../constants.mjs";
import { slotLevelSpent } from "../../core/spells/effect-hit-dice.mjs";
import { contentOf } from "../content/content.mjs";
import { spellSchoolOf } from "../items/scrolls.mjs";
import { combatantFor, isOwnTurn, speakerTokenOf, distanceBetween } from "../turn/turn.mjs";
import { creatureTypeOf, tokenOf } from "../engine/facts.mjs";
import { seesBetween } from "../vision/vision.mjs";
import { lengthIn } from "../movement/units.mjs";
import { isObjectToken } from "../movement/bodies.mjs";

/** Spell preparation methods that cast with a spell slot (as the Arcane Ward's recharge, adapter/damage/absorb.mjs). */
const SLOT_METHODS = Object.freeze(["spell", "prepared", "always", "pact"]);

/** Core keys that say a spell ends a condition. */
const CURE_KEYS = Object.freeze(["cures", "curesAll", "endsCurses"]);

/** What the spell does, for a rule's `does`: restores Hit Points, summons, ends a condition. */
function doesOf(activity, spell) {
  const does = [];
  if ( activity?.type === "heal" ) does.push("heal");
  if ( activity?.type === "summon" ) does.push("summon");
  const entry = contentOf(spell).entry ?? {};
  if ( CURE_KEYS.some(k => k in entry) ) does.push("cure");
  return does;
}

/**
 * The cast a usage message records, for core/spells/after-cast.mjs `castMatches`; null when it is not the use of a spell.
 * @param {ChatMessage} message
 * @returns {{isSpell: boolean, school: string|null, level: number, slot: boolean, slotSpent: boolean, castTime: string|null, does: string[],
 *   ownTurn: boolean, spell: Item, activity: Activity, actor: Actor, token: TokenDocument|null}|null}
 */
export function castOf(message) {
  if ( message?.type !== "usage" ) return null;
  const activity = message.getAssociatedActivity?.() ?? null;
  const spell = activity?.item ?? message.getAssociatedItem?.() ?? null;
  const actor = message.getAssociatedActor?.() ?? activity?.actor ?? null;
  if ( !spell || !actor || (spell.type !== "spell") ) return null;
  const base = Number(spell.system?.level) || 0;
  const level = base ? base + (Number(message.system?.scaling) || 0) : 0;
  const method = spell.system?.method ?? spell.system?.preparation?.mode ?? null;
  const slot = (level >= 1) && (!method || SLOT_METHODS.includes(method));
  const slotSpent = slotLevelSpent(message.system?.deltas?.actor, Number(actor.system?.spells?.pact?.level) || 0) !== null;
  const combatant = combatantFor(actor);
  // A Quickened spell (Metamagic) is cast with a Bonus Action: its casting time is no longer one action (the card carries the options used).
  const quickened = [message.flags?.[MODULE_ID]?.metamagic].flat().includes("quickened");
  const declared = activity?.activation?.type ?? null;
  return {
    isSpell: true, school: spellSchoolOf(spell), level, slot, slotSpent, castTime: (quickened && (declared === "action")) ? "bonus" : declared,
    does: doesOf(activity, spell),
    ownTurn: !combatant || isOwnTurn(combatant), spell, activity, actor, token: speakerTokenOf(message)
  };
}

/**
 * The same description for a slot the Core spent itself, with no usage card (a smite, a spell readied).
 * @param {Actor} actor
 * @param {Item} spell
 * @param {number} level  The slot's level.
 * @param {Activity|null} activity  The spell's activity, its first one when absent.
 */
export function castWithoutCard(actor, spell, level, activity=null) {
  const used = activity ?? spell.system?.activities?.contents?.[0] ?? null;
  const combatant = combatantFor(actor);
  return {
    isSpell: true, school: spellSchoolOf(spell), level, slot: true, slotSpent: true, castTime: used?.activation?.type ?? null,
    does: doesOf(used, spell), ownTurn: !combatant || isOwnTurn(combatant), spell, activity: used, actor, token: tokenOf(actor)
  };
}

/**
 * What an activity that gives a feature's use back costs, apart from that use (a negative consumption on its own item): `payment`, to be read
 * by `usesLeftFor` (adapter/characters/inspiration.mjs), and the name of what is spent.
 * @param {Activity} activity
 * @returns {{payment: object, name: string}}
 */
export function restorePrice(activity) {
  const targets = (activity.consumption?.targets ?? []).filter(t => Number(t.value) > 0);
  const paid = targets.map(t => (t.type === "itemUses") ? activity.actor?.items.get(t.target) : null).find(Boolean);
  return { payment: { actor: activity.actor, item: activity.item, uses: activity.uses, consumption: { targets } }, name: paid?.name ?? activity.name };
}

/** The tokens of the spell's targets (`system.targets` of its usage message). */
function spellTargetTokens(message) {
  return (message?.system?.targets ?? []).map(t => fromUuidSync(t.token ?? "", { strict: false })).filter(t => t?.actor);
}

/**
 * Who the feature's activity can be used on, for a rule's `target`: the caster ("self"), one of the spell's targets
 * ("spellTarget"), or a creature the caster sees within the activity's range ("creature"); `creatureTypes` narrows the last two.
 * @returns {TokenDocument[]}
 */
export function afterCastCandidates(rule, cast, activity, message) {
  const mode = rule?.target ?? "self";
  const origin = cast?.token ?? null;
  if ( mode === "self" ) return origin ? [origin] : [];
  const types = rule.creatureTypes ?? null;
  const typed = t => !types || types.includes(creatureTypeOf(t.actor));
  const alive = t => (t.actor.system?.attributes?.hp?.value ?? 1) > 0;
  if ( mode === "spellTarget" ) return spellTargetTokens(message).filter(t => typed(t) && alive(t));
  if ( !origin?.parent ) return [];
  const range = activity?.range ?? {};
  const units = origin.parent.grid?.units;
  const reach = (range.units === "self") ? 0 : lengthIn(Number(range.value) || 0, range.units ?? units, units);
  return origin.parent.tokens.filter(t => t.actor && !t.hidden && !isObjectToken(t) && typed(t) && alive(t)
    && ((t === origin) || ((distanceBetween(origin, t).value <= reach + 1e-6) && ((seesBetween(cast.actor, t.actor) ?? true) === true))));
}

/**
 * Lot 4 (`onSummon`, core/summons/on-summon.mjs): the spell a summon activity belongs to, read as a cast, at the level the creature was
 * summoned at (`flags.dnd5e.summon.level`, set by dnd5e on the summoned actor); null when the activity is not a spell's.
 * @param {Activity} activity  The summon activity (`dnd5e.postSummon`).
 * @param {number|null} level  The summon level read on a summoned actor; the spell's base level when absent.
 */
export function summonCastOf(activity, level=null) {
  const spell = activity?.item ?? null;
  if ( !spell || (spell.type !== "spell") ) return null;
  const base = Number(spell.system?.level) || 0;
  const cast = base ? Math.max(base, Number(level) || base) : 0;
  const method = spell.system?.method ?? spell.system?.preparation?.mode ?? null;
  return {
    isSpell: true, school: spellSchoolOf(spell), level: cast, slot: (cast >= 1) && (!method || SLOT_METHODS.includes(method)),
    castTime: activity.activation?.type ?? null, does: ["summon"], ownTurn: true, spell, activity, actor: spell.actor ?? null
  };
}
