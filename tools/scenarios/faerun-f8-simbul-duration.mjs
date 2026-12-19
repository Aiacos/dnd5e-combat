/**
 * Heroes of Faerun F8, Simbul's Synostodweomer, the duration, « Arène des sorts »: the effect lasts one hour, no concentration.
 *  1. 59 minutes after the cast, a spell with a slot still opens the Hit Dice window;
 *  2. 61 minutes after, the effect is over: a spell with a slot opens nothing.
 * Puts back: the world clock, slots, lent items, effects, hit points, Hit Dice, the Héros's place.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { setSlots } from "../lib/arcana.mjs";
import { hasHeroes } from "../lib/faerun-f3.mjs";
import { script } from "../lib/faerun-f8.mjs";
import { bearWithSimbul, lendPhb, state, synostodweomerOf, castAndAnswer, shapeOf, adds } from "../lib/faerun-f8-simbul.mjs";

export default {
  name: "faerun F8 — Simbul's Synostodweomer: the Hit Dice are offered for an hour, not after",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const caster = await ctx.token("Lanceur");
    const hero = await ctx.token("Héros");
    const hp0 = await ctx.hp(hero);
    ctx.restore(() => ctx.setHp(hero, hp0));
    await setSlots(ctx, hero, { spell3: 9 });
    await bearWithSimbul(ctx, caster, hero, { levels: 8 });
    const spell = await lendPhb(ctx, hero, "longstrider");
    let advanced = 0;
    const advance = async seconds => { await script(ctx, `await game.time.advance(args.s); return game.time.worldTime;`, { s: seconds }); advanced += seconds; };
    ctx.restore(() => script(ctx, `await game.time.advance(-args.s); return true;`, { s: advanced }).catch(() => {}));

    await advance(59 * 60);
    ctx.expect(!!(await synostodweomerOf(ctx, hero)), "59 minutes later the effect is still there");
    await ctx.setHp(hero, 100);
    let before = await state(ctx, hero);
    let r = await castAndAnswer(ctx, hero, { itemId: spell, slot: 3, answers: { d12: 1 }, targets: [hero] });
    let after = await state(ctx, hero);
    ctx.expect(r.windows.length === 1 && adds(r.heal[0], 5) && JSON.stringify(shapeOf(r.heal[0])) === JSON.stringify({ d12: 1 }) && before.bySize.d12 - after.bySize.d12 === 1,
      `at 59 minutes a cast with a slot opens the window and spends the die (${r.windows.length} window, ${JSON.stringify(r.heal)})`);

    await advance(2 * 60);
    ctx.log(`effect at 61 minutes: ${JSON.stringify(await synostodweomerOf(ctx, hero))}`);
    before = await state(ctx, hero);
    r = await castAndAnswer(ctx, hero, { itemId: spell, slot: 3, answers: { d12: 1 }, targets: [hero], ms: 16000 });
    after = await state(ctx, hero);
    ctx.expect(!r.error && r.types.includes("usage") && r.windows.length === 0 && !r.heal.length && before.bySize.d12 === after.bySize.d12,
      `at 61 minutes the spell is cast and nothing is offered (${r.error ?? r.types.join(",")}, ${r.windows.length} window)`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
