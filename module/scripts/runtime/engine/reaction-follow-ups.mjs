/**
 * What a Reaction's answer sets in motion after the window, besides the use itself (called by runtime/engine/reactions.mjs):
 * Masterful Shots (`withdraw`, `strike`, Arcana family 4), Inspiring Strike (`inspire`, Faerun F8 B1) and Mythal Ward (`mythalTable`, F8).
 */
import { MODULE_ID } from "../../constants.mjs";
import { log, notice } from "../shared.mjs";
import { targetDescriptorsOf } from "../../adapter/areas/pick-targets.mjs";
import { withdrawFrom, weaponAttacks, reachCells, gapCells } from "./actions.mjs";
import { inspireAlly } from "./inspire-ally.mjs";
import { playMythalTable } from "../items/mythal-table.mjs";

/**
 * @param {object} answer  The reactor's answer (`withdraw`, `strike`, `inspire` set by its chosen option).
 * @param {TokenDocument} reactor
 * @param {TokenDocument} attacker  The window's source creature.
 * @param {{carrier?: string}} [context]  The window's own facts; `carrier`: the message of the resolution that opened it.
 */
export async function followUpsOf(answer, reactor, attacker, context={}) {
  if ( answer?.withdraw ) await withdrawAfterReaction(reactor, attacker, answer.withdraw, answer.name);
  if ( answer?.strike ) await strikeSource(reactor, attacker, answer.strike, answer.name);
  if ( answer?.inspire ) await inspireAlly(reactor, answer.inspire, answer.name);
  if ( answer?.used && context?.carrier ) {
    // A failure of the table must not reject the window and leave the spell attack's resolution stuck: reported, the hit goes on.
    await playMythalTable(answer, reactor, attacker, context.carrier).catch(err => {
      log("Mythal Ward: the table failed", err?.message);
      notice(reactor, { key: "Mythal.Echec", data: { item: answer.name ?? "" } }, "refused", { all: true, gmOnly: true });
    });
  }
}

/**
 * Arcana family 4 (`withdraw`, Masterful Shots): after the reaction, the reactor moves away from the attacker, up to its share of the
 * Speed, without provoking Opportunity Attacks (runtime/engine/actions.mjs, `withdrawFrom`: as far as the path reaches; where exactly stays the
 * player's to adjust). Seen by every client.
 */
async function withdrawAfterReaction(reactor, attacker, fraction, name) {
  if ( !reactor || !attacker ) return;
  const out = await withdrawFrom(reactor, attacker, fraction);
  log(`${reactor.name}: ${name}, ${out.moved ? `moves away from ${attacker.name} (${out.from} → ${out.to} squares)` : `does not move (${out.reason ?? "no farther square"})`}`);
  if ( out.moved ) notice(reactor, { key: "Repli.Retour", data: { item: name ?? "" } }, "gain", { all: true, action: "withdraw", outcome: "success" });
}

/**
 * Arcana family 4 (`strike`, Masterful Shots): « a ranged attack roll against the attacker as part of this Reaction if the attacker is
 * within the weapon's range » — the first held weapon of that kind (`weaponAttacks`), free (the Reaction is paid), its long range
 * included, used by the active GM for the reactor. No such weapon, or the attacker out of range: nothing, said to everyone.
 */
async function strikeSource(reactor, attacker, kind, name) {
  if ( !reactor?.actor || !attacker?.actor || ((attacker.actor.system.attributes?.hp?.value ?? 0) <= 0) ) return;
  const weapon = weaponAttacks(reactor.actor).sort((a, b) => a.sort - b.sort).find(w => (kind === "ranged") ? !w.melee : w.melee);
  const reach = weapon ? reachCells(weapon.activity) : null;
  if ( !weapon || !reach || (gapCells(reactor, attacker) > reach.long) ) {
    log(`${reactor.name}: ${name}, ${weapon ? `${attacker.name} is out of range of ${weapon.activity.item?.name}` : `no ${kind} weapon held`} — no attack`);
    notice(reactor, { key: weapon ? "Repli.HorsPortee" : "Repli.SansArme", data: { item: name ?? "", name: attacker.name } }, "refused", { all: true });
    return;
  }
  log(`${reactor.name}: ${name}, ${weapon.activity.item?.name} attack against ${attacker.name}`);
  const activity = weapon.activity;
  const results = await activity.use({ [MODULE_ID]: { confirmed: true }, subsequentActions: false, create: { measuredTemplate: false } },
    { configure: false }, { data: { flags: { [MODULE_ID]: { cost: "free", reactionStrike: name ?? true } } } });
  if ( results ) await activity.rollAttack({}, { configure: false }, { data: { system: { origin: results.message?.id, targets: targetDescriptorsOf([attacker]) } } });
}
