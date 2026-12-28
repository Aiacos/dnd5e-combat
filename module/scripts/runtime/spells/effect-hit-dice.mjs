/**
 * Hit Dice spent after a spell, for the bearer of an effect (Heroes of Faerun lot F8, `afterCast` with `via: "effect"`; Simbul's Synostodweomer).
 * On the active GM, whenever a creature that bears such an effect spends a spell slot to cast a spell: its owner's player is asked — size by
 * size, largest first, "none" first — how many unspent Hit Dice to spend, at most the slot's level in all. The dice are spent and the creature
 * regains their roll plus the modifier written on the effect at the cast (adapter/spells/effect-hit-dice.mjs).
 * The slot is seen in three places, each once: the usage card of a spell (dnd5e's own record of what it consumed), a smite the Core casts itself
 * (no usage card: runtime/characters/smite.mjs calls `offerAfterSlot`), and a spell readied (the slot is spent when it is readied, no card: the
 * budget write is seen below). A spell used again with no slot (a recast, a repeated save, a reflected replay, the release of a readied spell)
 * spends none and offers nothing. One offer at a time for a creature, so a second cast never offers dice the first has spent. What the player
 * answers is checked against what was offered: an answer that names no offered count is "none", and a window the player closes is "none"
 * (the GM does not answer in his place).
 */

import { MODULE_ID } from "../../constants.mjs";
import { isReplayUsage } from "../../core/effects/endings.mjs";
import { dieSizes, countsFor, bestCarried, slotLevelOfKey } from "../../core/spells/effect-hit-dice.mjs";
import { askChoice } from "../../adapter/engine/choices.mjs";
import { slotSpentBy, carriedRules, unspentBySize, spendAndHeal, writeModOn } from "../../adapter/spells/effect-hit-dice.mjs";
import { readBudget } from "../../adapter/turn/turn.mjs";
import { enqueue } from "../queue.mjs";
import { route } from "../router.mjs";
import { log, loc, waitForDice, logQuiet } from "../shared.mjs";

/** Told of each slot the Core spends itself to cast a spell, with no usage card (runtime/spells/after-cast.mjs): (actor, spell, level, activity). */
let onSlotWithoutCard = null;

/** How many dice of one size: the window lists "none" then 1 to `limit`; the GM reads its own list, never the number a client names. */
async function askCount(actor, effect, spell, size, level, remaining) {
  const counts = countsFor(size.available, remaining);
  const options = [{ id: "0", label: loc("AfterCast.HitDice.None", { die: size.die }) }, ...counts.map(n => ({ id: String(n), label: loc("AfterCast.HitDice.Count", { n, die: size.die }) }))];
  const answer = await askChoice(actor, {
    actor: actor.uuid, item: effect.name,
    prompt: loc("AfterCast.HitDice.Question", { item: effect.name, spell: spell.name, die: size.die, available: size.available, max: counts.length, level }),
    options, tiles: true,   // one button per count, in order: a dropdown would sort "No" last
    noGm: true              // a window the player closes is "none": the GM is asked only when nobody owns the creature who is connected
  });
  const picked = options.find(o => o.id === answer?.id);
  return picked ? Number(picked.id) : 0;
}

async function offer(actor, spell, level, castLevel) {
  const carried = carriedRules(actor).filter(c => !c.rule.minLevel || (castLevel >= c.rule.minLevel));
  if ( !carried.length ) return;
  if ( !level ) return log(`${actor.name}: no Hit Dice offered after ${spell.name} (no spell slot spent)`);
  const { effect, mod } = bestCarried(carried);
  const sizes = dieSizes(unspentBySize(actor));
  if ( !sizes.length ) return log(`${actor.name}: no Hit Dice offered after ${spell.name} (none left)`);
  const counts = {};
  let remaining = level;
  for ( const size of sizes ) {
    if ( remaining <= 0 ) break;
    const n = await askCount(actor, effect, spell, size, level, remaining);
    if ( n > 0 ) { counts[size.die] = n; remaining -= n; }
  }
  if ( !Object.keys(counts).length ) return log(`${actor.name}: ${effect.name}: no Hit Dice spent after ${spell.name}`);
  const done = await spendAndHeal(actor, counts, mod, effect.name);
  if ( !done ) return log(`${actor.name}: ${effect.name}: no Hit Die could be spent`);
  if ( done.message ) await waitForDice(done.message);
  const before = actor.system.attributes.hp.value;
  await actor.applyDamage([{ value: done.roll.total, type: "healing" }]);
  log(`${actor.name}: ${effect.name}: ${Object.entries(done.spent).map(([d, n]) => `${n}${d}`).join(" + ")} spent after ${spell.name}, healed ${done.roll.total} (${before} → ${actor.system.attributes.hp.value} HP)`);
}

/**
 * Offers the Hit Dice to a creature that has just spent a spell slot of `level` to cast `spell`, when it bears the effect. Serialized for the
 * creature: the dice are read when its turn in the line comes, after the previous offer has spent its dice.
 * @param {Actor} actor
 * @param {Item} spell
 * @param {number|null} level  The slot's level; null: no slot spent.
 * @param {number} [castLevel]  The level the spell was cast at (for a rule's `minLevel`); the slot's by default.
 */
export function offerAfterSlot(actor, spell, level, castLevel=level) {
  return enqueue(`hit-dice:${actor.uuid}`, () => offer(actor, spell, level, castLevel));
}

/** The usage card of a spell: the slot it spent (none for a replay, a cantrip, a free or consume-nothing cast). */
export async function offerEffectHitDice(cast, message) {
  if ( isReplayUsage(message.flags?.[MODULE_ID]) ) return;
  return offerAfterSlot(cast.actor, cast.spell, slotSpentBy(message, cast.actor), cast.level);
}

/** The Core's smite (no usage card), on the active GM: the slot it spent. Free uses and features that are not spells offer nothing. */
export function offerAfterSmite(actor, item, level) {
  if ( !actor || (item?.type !== "spell") || !(level >= 1) ) return Promise.resolve();
  onSlotWithoutCard?.(actor, item, level, null);
  return offerAfterSlot(actor, item, level).catch(err => { logQuiet(err); log(`Hit Dice after ${item.name}: ${err.message}`); });
}

/**
 * A spell readied: its slot is spent then (the plan is written to the combatant's budget with the effect that holds the spell). The offer comes
 * when that plan appears; its release later has no slot and offers nothing.
 */
async function onReadied(combatant, changes) {
  if ( !changes?.flags?.[MODULE_ID]?.turn?.readied?.held ) return;
  const actor = combatant.actor;
  const plan = readBudget(combatant)?.readied;
  const level = slotLevelOfKey(plan?.slot, actor?.system?.spells?.pact?.level);
  if ( !actor || !plan?.held || !level ) return;
  const activity = await fromUuid(plan.activity);
  const spell = activity?.item;
  if ( spell?.type !== "spell" ) return;
  onSlotWithoutCard?.(actor, spell, level, activity);
  await offerAfterSlot(actor, spell, level);
}

/** @param {Function} [withoutCard]  Told of the slots the Core spends itself (`onSlotWithoutCard`). */
export function registerEffectHitDice(withoutCard=null) {
  onSlotWithoutCard = withoutCard;
  // The caster's modifier is written on the effect when it is placed: an hour later the caster may be gone.
  route("createActiveEffect", effect => (effect.parent?.documentName === "Actor")
    ? writeModOn(effect).catch(err => { logQuiet(err); log(`${effect.name}: the caster's modifier was not written (${err.message})`); }) : undefined,
  { executor: true, label: "effect that gives Hit Dice after a spell: the caster's modifier not kept" });
  route("updateCombatant", onReadied, { executor: true, label: "Hit Dice not offered after a readied spell" });
}
