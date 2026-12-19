/**
 * Heroes of Faerun F8, Simbul's Synostodweomer, the healing, « Arène des sorts ». The Lanceur (modifier +5) casts it on the Héros (modifier -1,
 * eight d12 Hit Dice), then loses the spell and his Intelligence: the +5 comes from the effect (Q8 = B). The Héros then casts Longstrider:
 *  1. slot 5, answered « 5 d12 »: five dice of the roll plus 5, exactly that healed, exactly five Hit Dice spent, the window offers 1 to 5 only;
 *  2. slot 3, « 2 d12 »: only the two chosen are spent, one of the three allowed stays;
 *  3. « No » and a closed window: nothing healed, nothing spent;
 *  4. two Hit Dice left, slot 5 (Q6 = A): the window offers 1 or 2, two are spent; none left: no window, the cast happened;
 *  5. full hit points: the window is offered, the hit points stay at the maximum, the dice chosen are spent;
 *  6. a creature without classes (the Lanceur, one pool of Hit Dice) touches himself: his pool is offered and spent, with his own modifier.
 * Puts back: slots, lent items, effects, hit points, Hit Dice, the Lanceur's Intelligence.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { setSlots } from "../lib/arcana.mjs";
import { hasHeroes } from "../lib/faerun-f3.mjs";
import { script } from "../lib/faerun-f8.mjs";
import { lendSimbul, lendPhb, moveBeside, giveHitDice, setDiceLeft, state, synostodweomerOf, clearSimbul, castSimbul, castAndAnswer, adds } from "../lib/faerun-f8-simbul.mjs";

export default {
  name: "faerun F8 — Simbul's Synostodweomer: the Hit Dice chosen are spent and healed with the caster's stored modifier",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const caster = await ctx.token("Lanceur");
    const hero = await ctx.token("Héros");
    const hp0 = await ctx.hp(hero);
    ctx.restore(() => ctx.setHp(hero, hp0));
    await setSlots(ctx, caster, { spell7: 3 });
    await setSlots(ctx, hero, { spell3: 9, spell5: 9, spell6: 9 });
    await giveHitDice(ctx, hero, { levels: 8 });
    const simbul = await lendSimbul(ctx, caster);
    ctx.restore(() => clearSimbul(ctx, hero).catch(() => {}));
    const life = await lendPhb(ctx, hero, "longstrider");
    await moveBeside(ctx, hero, caster);
    await castSimbul(ctx, caster, simbul, hero);
    const effect = await synostodweomerOf(ctx, hero);
    if ( !ctx.expect(effect?.mod === 5, `the effect is on the Héros with the caster's modifier (${JSON.stringify(effect)})`) ) return;
    // The caster is gone: his spell and his Intelligence no longer exist for the effect.
    const int0 = await script(ctx, `return canvas.tokens.get(args.t).actor.system._source.abilities.int.value;`, { t: caster.id });
    ctx.restore(() => script(ctx, `await canvas.tokens.get(args.t).actor.update({ "system.abilities.int.value": args.v }); return true;`, { t: caster.id, v: int0 }).catch(() => {}));
    await script(ctx, `const a = canvas.tokens.get(args.t).actor; await a.items.get(args.i)?.delete(); await a.update({ "system.abilities.int.value": 3 }); return true;`, { t: caster.id, i: simbul });

    /** The dice of a heal card are the dice chosen, and the total is those dice plus the stored +5. */
    const healedBy = (r, die, n) => {
      const h = r.heal[0];
      const sum = (h?.dice ?? []).flatMap(d => d.results).reduce((a, b) => a + b, 0);
      return !!h && (h.dice.length === 1) && (h.dice[0].faces === Number(die.slice(1))) && (h.dice[0].results.length === n) && (h.flat === 5) && (h.total === sum + 5);
    };

    // 1. Five dice at slot 5.
    await ctx.setHp(hero, 100);
    let before = await state(ctx, hero);
    let r = await castAndAnswer(ctx, hero, { itemId: life, slot: 5, answers: { d12: 5 }, targets: [hero] });
    let after = await state(ctx, hero);
    ctx.log(`engine: ${JSON.stringify(r.log)}`);
    ctx.log(`slot 5, 5 d12: ${JSON.stringify({ windows: r.windows.map(w => w.options), heal: r.heal, before, after })}`);
    ctx.expect(!r.error && r.types.includes("usage"), `Longstrider was cast (${r.error ?? r.types.join(",")})`);
    ctx.expect(r.windows.length === 1 && JSON.stringify(r.windows[0].options) === JSON.stringify(["No d12", "1 d12", "2 d12", "3 d12", "4 d12", "5 d12"]),
      `one window offers none or 1 to 5 d12, the slot's level (${JSON.stringify(r.windows.map(w => w.options))})`);
    ctx.expect(healedBy(r, "d12", 5), `the roll is 5 d12 plus the stored +5, its total their sum plus 5 (${JSON.stringify(r.heal)})`);
    ctx.expect(after.hp - before.hp === r.heal[0]?.total, `the Héros regained exactly that (${before.hp} → ${after.hp}, total ${r.heal[0]?.total})`);
    ctx.expect(before.bySize.d12 - after.bySize.d12 === 5, `exactly five Hit Dice are spent (${before.bySize.d12} → ${after.bySize.d12})`);

    // 2. Only the chosen dice.
    await ctx.setHp(hero, 100);
    before = await state(ctx, hero);
    r = await castAndAnswer(ctx, hero, { itemId: life, slot: 3, answers: { d12: 2 }, targets: [hero] });
    after = await state(ctx, hero);
    ctx.expect(r.windows.length === 1 && r.windows[0].options.length === 4, `slot 3: the window offers none, 1, 2 or 3 (${JSON.stringify(r.windows.map(w => w.options))})`);
    ctx.expect(healedBy(r, "d12", 2) && (after.hp - before.hp === r.heal[0]?.total), `two chosen: 2 d12 + 5 healed (${JSON.stringify(r.heal)}, ${before.hp} → ${after.hp})`);
    ctx.expect(before.bySize.d12 - after.bySize.d12 === 2, `only the two chosen are spent, not the three allowed (${before.bySize.d12} → ${after.bySize.d12})`);

    // 3. « No » and a closed window.
    for ( const [label, answer] of [["« No »", 0], ["a closed window", null]] ) {
      await ctx.setHp(hero, 100);
      before = await state(ctx, hero);
      r = await castAndAnswer(ctx, hero, { itemId: life, slot: 3, answers: { d12: answer }, targets: [hero] });
      after = await state(ctx, hero);
      ctx.expect(!r.error && r.types.includes("usage") && r.windows.length === 1, `${label}: the spell was cast and the window came (${r.error ?? r.windows.length})`);
      ctx.expect(!r.heal.length && after.hp === before.hp && after.bySize.d12 === before.bySize.d12, `${label}: nothing healed, no Hit Die spent (${before.hp} → ${after.hp}, ${before.bySize.d12} → ${after.bySize.d12})`);
    }

    // 4. Fewer Hit Dice than the slot's level (Q6 = A), then none.
    await setDiceLeft(ctx, hero, [2]);
    await ctx.setHp(hero, 100);
    before = await state(ctx, hero);
    r = await castAndAnswer(ctx, hero, { itemId: life, slot: 5, answers: { d12: 2 }, targets: [hero] });
    after = await state(ctx, hero);
    ctx.expect(r.windows.length === 1 && r.windows[0].options.length === 3, `two dice left, slot 5: the window offers none, 1 or 2 (${JSON.stringify(r.windows.map(w => w.options))})`);
    ctx.expect(healedBy(r, "d12", 2) && before.bySize.d12 === 2 && !after.bySize.d12, `the two left are spent (${before.bySize.d12} → ${after.bySize.d12 ?? 0}) and heal 2 d12 + 5`);
    r = await castAndAnswer(ctx, hero, { itemId: life, slot: 5, answers: {}, targets: [hero], ms: 16000 });
    ctx.expect(!r.error && r.types.includes("usage") && r.windows.length === 0 && !r.heal.length, `no Hit Die left: the spell is cast, no window (${r.error ?? r.windows.length})`);

    // 5. Full hit points.
    await setDiceLeft(ctx, hero, [8]);
    const max = (await state(ctx, hero)).max;
    await ctx.setHp(hero, max);
    before = await state(ctx, hero);
    r = await castAndAnswer(ctx, hero, { itemId: life, slot: 3, answers: { d12: 3 }, targets: [hero] });
    after = await state(ctx, hero);
    ctx.expect(r.windows.length === 1 && !r.error, `at full hit points the window is still offered (${r.windows.length})`);
    ctx.expect(after.hp === max && before.bySize.d12 - after.bySize.d12 === 3, `the hit points stay at the maximum and the three chosen dice are spent (${after.hp}/${max}, ${before.bySize.d12} → ${after.bySize.d12})`);
    // 6. A creature without classes (a Lanceur of the arena, thirty-one Hit Dice in one pool) bears the spell too: his own, with his own modifier.
    await setSlots(ctx, caster, { spell3: 9, spell7: 3 });
    await script(ctx, `await canvas.tokens.get(args.t).actor.update({ "system.abilities.int.value": args.v }); return true;`, { t: caster.id, v: int0 });
    const own = await lendPhb(ctx, caster, "longstrider");
    const ownSimbul = await lendSimbul(ctx, caster);
    await clearSimbul(ctx, hero);
    await castSimbul(ctx, caster, ownSimbul, caster);
    const mine = await synostodweomerOf(ctx, caster);
    ctx.restore(() => clearSimbul(ctx, caster).catch(() => {}));
    ctx.expect(mine?.mod === 5, `the Lanceur touched himself: the effect is on him with his own modifier (${JSON.stringify(mine)})`);
    await ctx.setHp(caster, 100);
    before = await state(ctx, caster);
    r = await castAndAnswer(ctx, caster, { itemId: own, slot: 3, answers: { "*": 2 }, targets: [caster] });
    after = await state(ctx, caster);
    ctx.log(`NPC: ${JSON.stringify({ windows: r.windows.map(w => w.options), heal: r.heal, before, after })}`);
    ctx.expect(r.windows.length === 1 && r.heal[0]?.dice?.length === 1 && r.heal[0].dice[0].results.length === 2 && adds(r.heal[0], 5), `a creature with no class is offered his pool: two dice + 5 (${JSON.stringify(r.heal)})`);
    ctx.expect(before.pool - after.pool === 2 && after.hp - before.hp === r.heal[0]?.total, `two dice of the pool are spent and the total regained (${before.pool} → ${after.pool}, hp ${before.hp} → ${after.hp})`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
