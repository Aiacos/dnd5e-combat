/**
 * §489: the forced reroll of an attack roll — `reroll` step of a "hit" reaction (a monster's Parry: "the attacker rerolls its
 * attack roll and must use the new result").
 *
 * The roll of the attack message is rerolled as is: `Roll#reroll` (core, client/dice/roll.mjs:475) evaluates a clone, same
 * formula, same Advantage, same bonuses (the cloned D20Roll keeps `options.configured`, dnd5e dice/d20-roll.mjs:24). It goes
 * on its own card, in the attacker's name, Dice So Nice awaited; then the core judges this hit again against the target alone
 * (core/engine/action.mjs, `reactionResolved`, `roll`).
 * What had been added to the first roll afterwards (Bardic Inspiration, Heroic Inspiration) does not follow: it is a new roll.
 *
 * Feedback to the whole table: text above the reactor and sound ("parry succeeded" if the hit now misses, else "the hit goes
 * through").
 */

import { MODULE_ID } from "../../constants.mjs";
import { d20Mode } from "../../adapter/engine/messages.mjs";
import { tokenOf } from "../../adapter/engine/facts.mjs";
import { esc, loc, log, notice, waitForDice } from "../shared.mjs";

/** The rerolled roll, in the core's shape (core/attack/attack.mjs, `AttackRoll`), plus the old total (`from`). */
function rollFacts(roll, from) {
  return { total: roll.total, isCritical: roll.isCritical === true, isFumble: roll.isFumble === true,
    ...(Number.isFinite(roll.d20?.total) ? { natural: roll.d20.total } : {}), ...(d20Mode(roll) ? { mode: d20Mode(roll) } : {}), from };
}

/**
 * Rerolls the attack roll of the resolution, for the target `target` that reacted.
 * @param {object} resolution        The resolution waiting for a reaction (its `attack.messageId`).
 * @param {object} target            The target of the resolution (`ac`, `cover`, `name`).
 * @param {Actor} reactor            The one who forces the reroll.
 * @param {string} name              The name of the reaction ("Parry").
 * @param {number} ac                The target's AC for this new judgement (cover included).
 * @param {{keep?: "lower"|null}} [options]  Arcana lot 9 (Defensive Divination): `keep: "lower"` — the lower of the two rolls
 *                                   stands (the reactor's choice); when the first roll is the lower one, it stands and null is
 *                                   returned.
 * @returns {Promise<object|null>}   The new roll (`AttackRoll` + `from`), or null if the original roll cannot be found (or is
 *                                   kept).
 */
export async function forceReroll(resolution, target, reactor, name, ac, { keep=null }={}) {
  const message = game.messages.get(resolution?.attack?.messageId ?? "");
  const roll = message?.rolls?.[0];
  if ( !roll?.reroll ) {
    console.warn(`${MODULE_ID} | ${name}: the attack roll to reroll was not found, nothing rerolled`);
    return null;
  }
  const from = resolution.attack.roll?.total ?? roll.total;
  const again = await roll.reroll();
  const facts = rollFacts(again, from);
  const attacker = message.speaker?.alias ?? message.getAssociatedActor?.()?.name ?? "";
  const kept = (keep === "lower") && (facts.total >= from);
  const lands = kept ? (resolution.attack.roll?.isCritical === true) || (Number.isFinite(ac) && (from >= ac))
    : !facts.isFumble && (facts.isCritical || (Number.isFinite(ac) && (facts.total >= ac)));
  const card = await again.toMessage({ speaker: message.speaker,
    flavor: esc(loc("RelanceForcee.Carte", { name: reactor.name, item: name, attacker, before: from, after: facts.total })),
    flags: { [MODULE_ID]: { forcedReroll: { reactor: reactor.uuid, item: name, target: target?.token ?? null, from, total: facts.total,
      fumble: facts.isFumble } } } });
  if ( card ) await waitForDice(card);
  const token = tokenOf(reactor);
  if ( token ) notice(token, { key: lands ? "RelanceForcee.AvisTouche" : "RelanceForcee.AvisPare", data: { item: name, before: from, after: facts.total } },
    "strike", { all: true, action: "reroll", outcome: lands ? "failure" : "success" });
  log(`${reactor.name}: ${name}, ${attacker} rerolls the attack ${from} → ${facts.total}${facts.isFumble ? " (natural 1)" : ""}${kept ? ", the first roll stands (lower)" : ""}`);
  return kept ? null : facts;
}
