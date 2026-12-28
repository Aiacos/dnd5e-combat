/**
 * Beguiling Magic (College of Glamour 3, `afterCast` with `slot: "spent"` and `restore`), GM side, « Arène de test »; reported on Discord on
 * 2026-12-26 (Core 0.308.0): nothing was offered after Bane. The Barde with the installed features casts, its windows answered at the GM:
 *  1. Bane with a slot: the offer names the creatures within 60 ft (not the Zombi at 65 ft), « Nobody » first; the Bandit chosen fails its
 *     save: the condition chosen (Frightened) and not the other, for 1 minute; the use is spent, no Bardic Inspiration is;
 *  2. in combat, the save again at the end of the Bandit's turns: failed, the condition stays; made, it ends;
 *  3. an Illusion spell, a creature unseen (not listed), « Nobody »: nothing is spent; the save made: no condition, the use spent;
 *  4. no use left, one Bardic Inspiration left: the window says what it costs; refused, nothing is spent; accepted, the Inspiration is spent
 *     and the save asked; no Inspiration left either: nothing is offered;
 *  5. nothing after a cantrip of the right school, a spell of another school, Bane cast without spending a slot;
 *  6. Bane readied: offered when it is readied (its slot is spent then).
 * Puts back: subclass, lent items, slots, uses, places, effects, combat.
 */
import { answerChoice, buttonLike, openDialogs } from "../lib/arcana.mjs";
import { pause, combatWith } from "../lib/faerun-f3.mjs";
import { glamourBard, OFFER, NOBODY } from "../lib/beguiling-magic.mjs";

export default {
  name: "Beguiling Magic — offered after an Enchantment or Illusion spell cast with a slot (choice, repeated save, use restored by an Inspiration)",

  async run(ctx) {
    const s = await glamourBard(ctx);
    if ( !s ) return;
    const { bard, bandit, fighter, zombi, spells } = s;

    /** The feature's offer after `cast()`, answered by `pick` with the dice of the save forced to `face`; then the condition window, if any. */
    const offered = async (cast, { pick=null, face=1, condition=/Fear/i, ms=12000 }={}) => {
      const known = await openDialogs(ctx);
      const start = Date.now() - 500;
      const running = cast();
      const offer = await answerChoice(ctx, OFFER, pick ? buttonLike(pick) : null, { ms, known,
        before: async () => { await s.settled(spells.bane, { after: start, ms: 6000 }); await pause(500); await ctx.engine("rigD20", { face, count: 1 }); } });   // the spell's own saves first
      const choice = (offer && pick && (pick !== NOBODY)) ? await answerChoice(ctx, /Beguil/i, buttonLike(condition), { ms: 9000, known }) : null;
      const used = await running;
      if ( used?.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      const beguile = choice ? await s.settled(s.magic, { after: start }) : null;
      if ( beguile ) ctx.log(`the save: ${JSON.stringify(beguile.targets?.map(t => ({ name: t.name, save: t.save })))}, ${beguile.step}`);
      await pause(2500);
      return { offer, choice, save: beguile?.plan?.save ?? null, start };
    };
    const cast = (id, { consume=true, targets=[bandit] }={}) => () => ctx.use({ tokenId: bard.id, itemId: spells[id], consume, targetTokenIds: targets.map(t => t.id),
      usageConfig: (id === "vicious-mockery") ? {} : { spell: { slot: "spell1" } } });
    const statuses = async t => (await s.conditions(t)).flatMap(c => c.statuses);

    // 1. Bane with a slot, the Bandit fails.
    await s.reset();
    let before = await s.spent();
    let r = await offered(cast("bane"), { pick: /^Bandit$/ });
    ctx.log(`1: ${JSON.stringify(r)}`);
    const names = (r.offer?.options?.length ? r.offer.options : r.offer?.buttons) ?? [];
    ctx.expect(!!r.offer, "1. after Bane cast with a slot, Beguiling Magic is offered");
    ctx.expect(NOBODY.test(names[0] ?? "") || names.some(n => NOBODY.test(n)), `1. « Nobody » can be answered (${names.join(", ")})`);
    ctx.expect(names.includes("Bandit") && names.includes("Guerrier") && !names.includes("Zombi"), "1. the creatures within 60 ft are listed, the one at 65 ft is not");
    ctx.expect((await ctx.engine("sees", { observerId: bard.id, targetId: zombi.id })).sees === true, "1. the one at 65 ft is seen: the distance alone leaves it out");
    const dc = await s.spellDc();
    ctx.expect((r.save?.ability === "wis") && (r.save?.dc === dc), `1. a Wisdom save against the bard's spell save DC (${JSON.stringify(r.save)}, ${dc})`);
    ctx.expect(!!r.choice, `1. Charmed or Frightened is asked (${r.choice?.buttons?.join(", ")})`);
    const set = await s.conditions(bandit);
    ctx.expect((set.length === 1) && set[0].statuses.includes("frightened"), `1. failed save: the chosen condition alone (${JSON.stringify(set)})`);
    ctx.expect((set[0]?.seconds === 60) || ((set[0]?.value === 1) && /minute/.test(set[0]?.units ?? "")), "1. for 1 minute");
    let after = await s.spent();
    ctx.expect((after.magic === 1) && (after.inspiration === before.inspiration) && (after.slots === before.slots - 1), `1. the use spent, no Inspiration, one slot (${JSON.stringify(before)} → ${JSON.stringify(after)})`);

    // 2. The repeated save.
    if ( set.length ) {
      const fight = await combatWith(ctx, [[bandit, 20], [bard, 10]]);
      for ( const [face, stays] of [[1, true], [20, false]] ) {
        if ( !ctx.expect(await fight.turnOf(bandit), "2. the Bandit's turn") ) break;
        const start = Date.now() - 500;
        await ctx.engine("rigD20", { face, count: 1 });
        await ctx.nextTurn();
        await pause(6000);
        ctx.expect((await s.d20s(bandit, start)) >= 1, "2. the save is rolled");
        ctx.expect((await statuses(bandit)).includes("frightened") === stays, `2. end of the Bandit's turn, a ${face} on the save: the condition ${stays ? "stays" : "ends"}`);
      }
      await ctx.endCombat();
      ctx.ownCombat = null;
    }

    // 3. Refused, then a save made.
    // An Illusion spell this time, the Guerrier Invisible: not listed.
    await s.reset();
    await ctx.call("set-status", { tokenId: fighter.id, statusId: "invisible", active: true });
    ctx.restore(() => ctx.call("set-status", { tokenId: fighter.id, statusId: "invisible", active: false }).catch(() => {}));
    await pause(1500);
    r = await offered(cast("disguise-self", { targets: [] }), { pick: NOBODY });
    await ctx.call("set-status", { tokenId: fighter.id, statusId: "invisible", active: false });
    ctx.expect(!!r.offer, "3. offered after an Illusion spell");
    ctx.expect(r.offer?.options?.includes("Bandit") && !r.offer.options.includes("Guerrier"), "3. a creature the bard does not see is not listed");
    ctx.expect(!!r.offer && ((await s.spent()).magic === 0) && !(await statuses(bandit)).length, "3. « Nobody »: no use spent, no condition");
    await s.reset();
    r = await offered(cast("bane"), { pick: /^Bandit$/, face: 20 });
    ctx.log(`3, save made: ${JSON.stringify(r)}`);
    ctx.expect(!!r.offer && ((await s.spent()).magic === 1) && !(await statuses(bandit)).length, "3. the save made: no condition, the use spent");

    // 4. The use restored by a Bardic Inspiration.
    await s.reset({ used: 1, left: 1 });
    before = await s.spent();
    r = await offered(cast("bane"), { pick: NOBODY });
    ctx.log(`4: ${JSON.stringify(r)}`);
    ctx.expect(!!r.offer && /Bardic Inspiration|Inspiration bardique/.test(r.offer.text) && /no use left/i.test(r.offer.text), "4. no use left, one Inspiration: the window says so and what it costs");
    after = await s.spent();
    ctx.expect((after.magic === 1) && (after.inspiration === before.inspiration), "4. refused: no Inspiration spent");
    await s.reset({ used: 1, left: 1 });
    r = await offered(cast("bane"), { pick: /^Bandit$/, condition: /Charm/i });
    after = await s.spent();
    ctx.expect((after.magic === 1) && (after.inspiration === before.inspiration + 1), `4. accepted: one Inspiration spent, the restored use spent (${JSON.stringify(before)} → ${JSON.stringify(after)})`);
    const charmed = await statuses(bandit);
    ctx.expect((charmed.length === 1) && charmed.includes("charmed"), `4. the other condition chosen: Charmed alone (${charmed.join(", ")})`);
    await s.reset({ used: 1, left: 0 });
    r = await offered(cast("bane"), { ms: 7000 });
    ctx.expect(!r.offer, "4. no use and no Inspiration left: nothing is offered");

    // 5. What does not count.
    for ( const [label, how, id] of [["a cantrip of Enchantment", cast("vicious-mockery"), "vicious-mockery"], ["a spell of another school with a slot", cast("healing-word", { targets: [fighter] }), "healing-word"],
      ["Bane cast without spending a slot", cast("bane", { consume: false }), "bane"]] ) {
      await s.reset();
      r = await offered(how, { ms: 7000 });
      ctx.expect(!r.offer && (await s.carded(spells[id], r.start)), `5. ${label}: cast, and nothing is offered`);
    }

    // 6. Readied: the slot is spent when the spell is readied. The use is restored on the way: that takes no action.
    await s.reset({ used: 1, left: 1 });
    const fight = await combatWith(ctx, [[bard, 20], [zombi, 10]]);
    if ( ctx.expect(await fight.turnOf(bard), "6. the Barde's turn") ) {
      before = await s.spent();
      r = await offered(() => ctx.engine("ready", { tokenId: bard.id, name: "Bane", trigger: "attacks" }), { pick: /^Bandit$/ });
      after = await s.spent();
      ctx.log(`6: ${JSON.stringify({ r, before, after })}`);
      const left = await ctx.engine("budget", { tokenId: bard.id });
      ctx.expect((after.inspiration === before.inspiration + 1) && ((left?.bonus ?? 1) === 1) && ((left?.reaction ?? 1) === 1), `6. the use restored by an Inspiration takes neither Bonus Action nor Reaction (${JSON.stringify({ bonus: left?.bonus, reaction: left?.reaction })})`);
      ctx.expect(after.slots === before.slots - 1, "6. Bane readied: its slot is spent");
      ctx.expect(!!r.offer && (after.magic === 1) && (await statuses(bandit)).includes("frightened"), "6. offered when Bane is readied, and it works");
    }
  }
};
