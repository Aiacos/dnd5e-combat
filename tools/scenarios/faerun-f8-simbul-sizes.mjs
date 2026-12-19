/**
 * Heroes of Faerun F8, Simbul's Synostodweomer, Hit Dice of several sizes (Q7 = A), « Arène des sorts ». The Héros has six d12 and four d6
 * Hit Dice (the Barbarian and a second class); he casts Longstrider with a slot:
 *  1. slot 6: one window per size, the largest first, then the second; « 4 d12 » leaves two for the d6 window (none or 1 to 2): « 2 d6 »; the roll
 *     is 4 d12 + 2 d6 + 5 (the Lanceur's stored modifier), the dice spent are 4 d12 and 2 d6, the others stay;
 *  2. slot 3, « 3 d12 »: the slot is used up, no window for the d6;
 *  3. slot 4, « No d12 » then « 3 d6 »: only the d6 are spent and rolled, the d12 untouched;
 *  4. no d6 left: one window only.
 * Puts back: slots, lent items, effects, hit points, Hit Dice and the second class, the Héros's place.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { setSlots } from "../lib/arcana.mjs";
import { hasHeroes } from "../lib/faerun-f3.mjs";
import { bearWithSimbul, lendPhb, setDiceLeft, state, castAndAnswer, shapeOf, adds } from "../lib/faerun-f8-simbul.mjs";

const labels = w => JSON.stringify(w?.options ?? []);

export default {
  name: "faerun F8 — Simbul's Synostodweomer: dice of several sizes are asked size by size, within the slot's level",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const caster = await ctx.token("Lanceur");
    const hero = await ctx.token("Héros");
    const hp0 = await ctx.hp(hero);
    ctx.restore(() => ctx.setHp(hero, hp0));
    await setSlots(ctx, hero, { spell3: 9, spell4: 9, spell6: 9 });
    await bearWithSimbul(ctx, caster, hero, { levels: 6, second: { levels: 4, die: "d6" } });
    const spell = await lendPhb(ctx, hero, "longstrider");
    const cast = async (slot, answers, extra={}) => {
      await ctx.setHp(hero, 100);
      const before = await state(ctx, hero);
      const r = await castAndAnswer(ctx, hero, { itemId: spell, slot, answers, targets: [hero], ...extra });
      return { r, before, after: await state(ctx, hero) };
    };

    let { r, before, after } = await cast(6, { d12: 4, d6: 2 });
    ctx.log(`slot 6: ${JSON.stringify({ windows: r.windows.map(w => [w.die, w.options]), heal: r.heal, before, after, log: r.log })}`);
    ctx.expect(!r.error && r.types.includes("usage"), `the spell was cast (${r.error ?? "ok"})`);
    ctx.expect(r.windows.length === 2 && r.windows[0].die === "d12" && r.windows[1].die === "d6", `two windows, the largest size first (${r.windows.map(w => w.die)})`);
    ctx.expect(r.windows[0]?.options.length === 7 && /^No d12/.test(r.windows[0].options[0]) && /^6 d12/.test(r.windows[0].options[6]), `the d12 window offers none, then 1 to 6 (${labels(r.windows[0])})`);
    ctx.expect(r.windows[1]?.options.length === 3 && /^2 d6/.test(r.windows[1].options[2]), `after 4 d12 the d6 window offers none, 1 or 2 (${labels(r.windows[1])})`);
    ctx.expect(JSON.stringify(shapeOf(r.heal[0])) === JSON.stringify({ d12: 4, d6: 2 }) && adds(r.heal[0], 5), `the roll is 4 d12 + 2 d6 + 5 (${JSON.stringify(r.heal)})`);
    ctx.expect(after.hp - before.hp === r.heal[0]?.total, `the Héros regained exactly the total (${before.hp} → ${after.hp})`);
    ctx.expect(before.bySize.d12 - after.bySize.d12 === 4 && before.bySize.d6 - after.bySize.d6 === 2, `4 d12 and 2 d6 are spent (${JSON.stringify(before.bySize)} → ${JSON.stringify(after.bySize)})`);

    await setDiceLeft(ctx, hero, [6, 4]);
    ({ r, before, after } = await cast(3, { d12: 3 }, { quietMs: 14000 }));
    ctx.expect(r.windows.length === 1 && r.windows[0].die === "d12", `slot 3, « 3 d12 »: the slot is used up, no window for the d6 (${r.windows.map(w => w.die)})`);
    ctx.expect(JSON.stringify(shapeOf(r.heal[0])) === JSON.stringify({ d12: 3 }) && adds(r.heal[0], 5) && before.bySize.d6 === after.bySize.d6, `3 d12 + 5 healed, the d6 untouched (${JSON.stringify(r.heal)})`);

    await setDiceLeft(ctx, hero, [6, 4]);
    ({ r, before, after } = await cast(4, { d12: 0, d6: 3 }));
    ctx.expect(r.windows.length === 2 && r.windows[1].options.length === 5, `slot 4: « No d12 » then the d6 window offers none, then 1 to 4 (${r.windows.map(w => w.options.length)})`);
    ctx.expect(JSON.stringify(shapeOf(r.heal[0])) === JSON.stringify({ d6: 3 }) && adds(r.heal[0], 5), `only the d6 are rolled: 3 d6 + 5 (${JSON.stringify(r.heal)})`);
    ctx.expect(before.bySize.d12 === after.bySize.d12 && before.bySize.d6 - after.bySize.d6 === 3, `only the d6 are spent (${JSON.stringify(before.bySize)} → ${JSON.stringify(after.bySize)})`);

    await setDiceLeft(ctx, hero, [6, 0]);
    ({ r } = await cast(3, { d12: 1 }, { quietMs: 14000 }));
    ctx.expect(r.windows.length === 1 && r.windows[0].die === "d12", `no d6 left: one window only (${r.windows.map(w => w.die)})`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
