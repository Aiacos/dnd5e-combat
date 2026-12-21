/**
 * Heroes of Faerun F8, Simbul's Synostodweomer, which casts count, « Arène des sorts ». Each negative case asserts the cast really happened (a
 * usage card, and the slots as the case needs them) before saying no window came:
 *  1. a cantrip: no slot, no window;
 *  2. a levelled spell known at will (innate, no slot): no window;
 *  3. a leveled spell cast with nothing consumed (what a ritual or a free cast does: Longstrider here): no slot spent, no window;
 *  4. the Lanceur, who does NOT bear the effect, casts with a slot: no window;
 *  5. the effect taken off the Héros: a cast with a slot offers nothing;
 *  6. the positive control: the bearer casts with a slot, the window opens, and one Hit Die is spent and rolled (the cases above are not
 *     blind: the same setup does offer when the rule applies).
 * Puts back: slots, lent items, effects, hit points, Hit Dice, the Héros's place.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { setSlots } from "../lib/arcana.mjs";
import { hasHeroes } from "../lib/faerun-f3.mjs";
import { bearWithSimbul, lendPhb, state, clearSimbul, castSimbul, castAndAnswer, shapeOf, adds } from "../lib/faerun-f8-simbul.mjs";
import { slotsLeft } from "../lib/faerun-f8-star.mjs";

export default {
  name: "faerun F8 — Simbul's Synostodweomer: only a cast with a spell slot, by the bearer, offers the Hit Dice",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const caster = await ctx.token("Lanceur");
    const hero = await ctx.token("Héros");
    const hp0 = await ctx.hp(hero);
    ctx.restore(() => ctx.setHp(hero, hp0));
    await setSlots(ctx, hero, { spell1: 9, spell3: 9 });
    const simbul = await bearWithSimbul(ctx, caster, hero, { levels: 6 });
    await setSlots(ctx, caster, { spell1: 9, spell3: 9, spell7: 3 });
    const cantrip = await lendPhb(ctx, hero, "prestidigitation");
    const innate = await lendPhb(ctx, hero, "longstrider", "innate");
    const strider = await lendPhb(ctx, hero, "longstrider");
    const casterStrider = await lendPhb(ctx, caster, "longstrider");
    const none = async (label, r, extra=true) => ctx.expect(!r.error && r.types.includes("usage") && r.windows.length === 0 && !r.heal.length && extra, `${label}: the spell was cast, no window (${r.error ?? r.types.join(",")}, ${r.windows.length} window)`);

    await ctx.setHp(hero, 100);
    let r = await castAndAnswer(ctx, hero, { itemId: cantrip, targets: [], ms: 14000 });
    await none("a cantrip", r);

    const slots1 = await slotsLeft(ctx, hero, 1);
    r = await castAndAnswer(ctx, hero, { itemId: innate, targets: [hero], ms: 14000 });
    await none("a spell known at will (innate)", r, (await slotsLeft(ctx, hero, 1)) === slots1);

    const slots1b = await slotsLeft(ctx, hero, 1);
    r = await castAndAnswer(ctx, hero, { itemId: strider, targets: [hero], ms: 14000, consume: false });
    const slots1c = await slotsLeft(ctx, hero, 1);
    ctx.log(`ritual: slots ${slots1b} → ${slots1c}, windows ${r.windows.length}, log ${JSON.stringify(r.log)}`);
    await none("a spell cast without consuming its slot (what a ritual, or a free cast, does)", r, slots1c === slots1b);

    r = await castAndAnswer(ctx, caster, { itemId: casterStrider, slot: 3, targets: [caster], ms: 14000 });
    await none("the Lanceur, who bears no effect, casts with a slot 3", r, (await slotsLeft(ctx, caster, 3)) === 8);

    const dropped = await clearSimbul(ctx, hero);
    r = await castAndAnswer(ctx, hero, { itemId: strider, slot: 3, targets: [hero], ms: 14000 });
    await none(`the effect taken off the Héros (${dropped} removed), a cast with a slot 3`, r, (await slotsLeft(ctx, hero, 3)) === 8);

    // Positive control: the same cast, the effect back.
    await setSlots(ctx, caster, { spell7: 3 });
    await castSimbul(ctx, caster, simbul, hero);
    const before = await state(ctx, hero);
    r = await castAndAnswer(ctx, hero, { itemId: strider, slot: 3, answers: { d12: 1 }, targets: [hero] });
    const after = await state(ctx, hero);
    ctx.expect(r.windows.length === 1 && JSON.stringify(shapeOf(r.heal[0])) === JSON.stringify({ d12: 1 }) && adds(r.heal[0], 5) && before.bySize.d12 - after.bySize.d12 === 1,
      `control: with the effect, the same cast offers the window and spends one die (${r.windows.length} window, ${JSON.stringify(r.heal)}, ${before.bySize.d12} → ${after.bySize.d12})`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
