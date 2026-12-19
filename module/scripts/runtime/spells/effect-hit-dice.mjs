/**
 * Hit Dice spent after a spell, for the bearer of an effect (Heroes of Faerun lot F8, `afterCast` with `via: "effect"`; Simbul's Synostodweomer).
 * On the active GM, at the usage card of a spell: when the creature that cast it carries such an effect and really spent a spell slot, its
 * owner's player is asked — size by size, largest first, "none" first — how many unspent Hit Dice to spend, at most the slot's level in all. The dice
 * are spent and the creature regains their roll plus the modifier written on the effect at the cast (adapter/spells/effect-hit-dice.mjs).
 * A spell used again with no slot (a recast, a repeated save, a reflected replay) spends none and offers nothing. What the player answers is
 * checked here against what was offered: an answer that names no offered count is "none".
 */

import { MODULE_ID } from "../../constants.mjs";
import { isReplayUsage } from "../../core/effects/endings.mjs";
import { dieSizes, countsFor, bestCarried } from "../../core/spells/effect-hit-dice.mjs";
import { askChoice } from "../../adapter/engine/choices.mjs";
import { slotSpentBy, carriedRules, unspentBySize, spendAndHeal, writeModOn } from "../../adapter/spells/effect-hit-dice.mjs";
import { route } from "../router.mjs";
import { log, loc, waitForDice, logQuiet } from "../shared.mjs";

/** How many dice of one size: the window lists "none" then 1 to `limit`; the GM reads its own list, never the number a client names. */
async function askCount(actor, effect, cast, size, level, remaining) {
  const counts = countsFor(size.available, remaining);
  const options = [{ id: "0", label: loc("AfterCast.HitDice.None", { die: size.die }) }, ...counts.map(n => ({ id: String(n), label: loc("AfterCast.HitDice.Count", { n, die: size.die }) }))];
  const answer = await askChoice(actor, {
    actor: actor.uuid, item: effect.name,
    prompt: loc("AfterCast.HitDice.Question", { item: effect.name, spell: cast.spell.name, die: size.die, available: size.available, max: counts.length, level }),
    options, tiles: true   // one button per count, in order: a dropdown would sort "No" last
  });
  const picked = options.find(o => o.id === answer?.id);
  return picked ? Number(picked.id) : 0;
}

/**
 * Offers the Hit Dice to the creature that cast a spell with a slot, when it bears the effect.
 * @param {object} cast     `castOf(message)` (adapter/spells/after-cast.mjs).
 * @param {ChatMessage} message
 */
export async function offerEffectHitDice(cast, message) {
  if ( isReplayUsage(message.flags?.[MODULE_ID]) ) return;
  const actor = cast.actor;
  const carried = carriedRules(actor).filter(c => !c.rule.minLevel || (cast.level >= c.rule.minLevel));
  if ( !carried.length ) return;
  const level = slotSpentBy(message, actor);
  if ( !level ) return log(`${actor.name}: no Hit Dice offered after ${cast.spell.name} (no spell slot spent)`);
  const { effect, mod } = bestCarried(carried);
  const sizes = dieSizes(unspentBySize(actor));
  if ( !sizes.length ) return log(`${actor.name}: no Hit Dice offered after ${cast.spell.name} (none left)`);
  const counts = {};
  let remaining = level;
  for ( const size of sizes ) {
    if ( remaining <= 0 ) break;
    const n = await askCount(actor, effect, cast, size, level, remaining);
    if ( n > 0 ) { counts[size.die] = n; remaining -= n; }
  }
  if ( !Object.keys(counts).length ) return log(`${actor.name}: ${effect.name}: no Hit Dice spent after ${cast.spell.name}`);
  const done = await spendAndHeal(actor, counts, mod, effect.name);
  if ( !done ) return log(`${actor.name}: ${effect.name}: no Hit Die could be spent`);
  await waitForDice(done.message);
  const hp = actor.system.attributes.hp;
  const before = hp.value;
  await actor.applyDamage([{ value: done.roll.total, type: "healing" }]);
  log(`${actor.name}: ${effect.name}: ${Object.entries(done.spent).map(([d, n]) => `${n}${d}`).join(" + ")} spent after ${cast.spell.name}, healed ${done.roll.total} (${before} → ${actor.system.attributes.hp.value} HP)`);
}

export function registerEffectHitDice() {
  // The caster's modifier is written on the effect when it is placed: an hour later the caster may be gone.
  route("createActiveEffect", effect => (effect.parent?.documentName === "Actor")
    ? writeModOn(effect).catch(err => { logQuiet(err); log(`${effect.name}: the caster's modifier was not written (${err.message})`); }) : undefined,
  { executor: true, label: "effect that gives Hit Dice after a spell: the caster's modifier not kept" });
}
