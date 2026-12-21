/**
 * Heroes of Faerun F8, Elminster's Effulgent Spheres, Absorb Energy used BY HAND from the sheet (no damage in flight, no reaction flag),
 * « Arène des sorts »: the data carries one Resistance effect per type, which dnd5e would all place at once.
 *  1. the Core asks which type (five buttons), places THAT effect only, spends one sphere;
 *  2. « do not use »/closing the question: nothing placed, nothing spent.
 * Puts back: slots, lent items, effects.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { setSlots, answerChoice } from "../lib/arcana.mjs";
import { hasHeroes, pause } from "../lib/faerun-f3.mjs";
import { ACT, lendSpheres, spheresLeft, setSpheres, sphereEffects, clearEffects, cast } from "../lib/faerun-f8.mjs";

export default {
  name: "faerun F8 — Effulgent Spheres: Absorb Energy used by hand asks the type and places that effect only",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const caster = await ctx.token("Lanceur");
    await setSlots(ctx, caster, { spell6: 4 });
    const item = await lendSpheres(ctx, caster);
    ctx.restore(() => clearEffects(ctx, caster, item).catch(() => {}));
    await clearEffects(ctx, caster, item);
    await setSpheres(ctx, caster, item, 0);
    await cast(ctx, caster, item, 6);
    const resistances = async () => (await sphereEffects(ctx, caster, item)).filter(n => n !== "Orbiting Spheres");

    // 1. By hand, a type chosen.
    const used = ctx.use({ tokenId: caster.id, itemId: item, activityId: ACT.absorb, targetTokenIds: [caster.id], consume: true }).catch(err => ({ error: err.message }));
    const asked = await answerChoice(ctx, /Absorb|Fire|Feu/i, buttons => buttons.find(b => /Fire|Feu/i.test(b.label ?? ""))?.action ?? null, { ms: 15000 });
    const done = await used;
    if ( done?.usageMessageId ) await ctx.settle(done.usageMessageId, { timeoutMs: 30000 }).catch(err => ctx.log(`settle: ${err.message}`));
    await pause(2500);
    ctx.log(`by hand: question ${JSON.stringify(asked?.buttons ?? null)}, effects ${JSON.stringify(await resistances())}, ${await spheresLeft(ctx, caster, item)} left, result ${JSON.stringify(done?.error ?? done?.used ?? null)}`);
    ctx.expect(!!asked && asked.buttons.filter(l => /Acid|Cold|Fire|Lightning|Thunder|Acide|Froid|Feu|Foudre|Tonnerre/i.test(l)).length === 5, `the type is asked, five buttons (${JSON.stringify(asked?.buttons)})`);
    ctx.expect((await resistances()).length === 1 && /Fire/i.test((await resistances())[0]), `Fire chosen: that Resistance only (${JSON.stringify(await resistances())})`);
    ctx.expect((await spheresLeft(ctx, caster, item)) === 5, `one sphere spent (${await spheresLeft(ctx, caster, item)} left)`);

    // 2. Closing the question.
    await clearEffects(ctx, caster, item, { orbiting: false });
    const again = ctx.use({ tokenId: caster.id, itemId: item, activityId: ACT.absorb, targetTokenIds: [caster.id], consume: true }).catch(err => ({ error: err.message }));
    const closed = await answerChoice(ctx, /Absorb|Fire|Feu/i, () => null, { ms: 15000 });
    const second = await again;
    if ( second?.usageMessageId ) await ctx.settle(second.usageMessageId, { timeoutMs: 30000 }).catch(err => ctx.log(`settle: ${err.message}`));
    await pause(2500);
    ctx.expect(!!closed, "the question opens again");
    ctx.expect(!(await resistances()).length && (await spheresLeft(ctx, caster, item)) === 5, `question closed: nothing placed, nothing spent (${JSON.stringify(await resistances())}, ${await spheresLeft(ctx, caster, item)} left)`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
