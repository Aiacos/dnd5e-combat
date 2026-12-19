/**
 * Heroes of Faerun F8, Simbul's Synostodweomer (`simbuls-synostodweomer`), the cast, « Arène des sorts »:
 *  1. cast by the Lanceur (spellcasting modifier +5) on the Héros beside him (modifier -1): the effect is on the Héros, not on the Lanceur,
 *     it lasts one hour, the level 7 slot is spent, the caster does not concentrate, and the Lanceur's modifier (+5, not the Héros's) is
 *     written on the effect (Q8 = B);
 *  2. the touch: measured as 5 feet; a creature out of reach (the far one, or the Héros before he steps up) is out of range.
 * Puts back: slots, lent items, effects, hit points, the Héros's place.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { setSlots } from "../lib/arcana.mjs";
import { hasHeroes } from "../lib/faerun-f3.mjs";
import { lendSimbul, moveBeside, synostodweomerOf, clearSimbul, castSimbul } from "../lib/faerun-f8-simbul.mjs";
import { slotsLeft, concentrationId } from "../lib/faerun-f8-star.mjs";

export default {
  name: "faerun F8 — Simbul's Synostodweomer: the effect is placed on the touched creature, one hour, with the caster's modifier",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const caster = await ctx.token("Lanceur");
    const hero = await ctx.token("Héros");
    const far = await ctx.token("Cible lointaine");
    await setSlots(ctx, caster, { spell7: 3 });
    const item = await lendSimbul(ctx, caster);
    ctx.restore(async () => { await clearSimbul(ctx, hero).catch(() => {}); await clearSimbul(ctx, caster).catch(() => {}); await clearSimbul(ctx, far).catch(() => {}); });

    // 2 first: the Héros is still out of reach.
    const reach = await ctx.engine("range", { tokenId: caster.id, itemId: item });
    ctx.expect(reach?.value === 5, `the touch is measured as 5 feet (${JSON.stringify(reach)})`);
    const out = p => (p ?? []).some(x => x.issue === "outOfRange");
    const farProblems = await ctx.engine("rangeCheck", { tokenId: caster.id, itemId: item, targetIds: [far.id] });
    ctx.expect(out(farProblems), `a creature out of reach of the touch is out of range (${JSON.stringify(farProblems)})`);
    const heroFar = await ctx.engine("rangeCheck", { tokenId: caster.id, itemId: item, targetIds: [hero.id] });
    ctx.expect(out(heroFar), `the Héros, five squares away, is out of range too (${JSON.stringify(heroFar)})`);

    // 1. The touch.
    await moveBeside(ctx, hero, caster);
    const near = await ctx.engine("rangeCheck", { tokenId: caster.id, itemId: item, targetIds: [hero.id] });
    ctx.expect(!out(near), `beside the Lanceur, the Héros is within the touch (${JSON.stringify(near)})`);
    const used = await castSimbul(ctx, caster, item, hero);
    ctx.expect(!used?.error, `the spell was cast (${used?.error ?? "ok"})`);
    const onHero = await synostodweomerOf(ctx, hero);
    const onCaster = await synostodweomerOf(ctx, caster);
    ctx.log(`effect on the Héros ${JSON.stringify(onHero)}, on the Lanceur ${JSON.stringify(onCaster)}`);
    ctx.expect(!!onHero && !onCaster, "the effect is on the creature touched, not on the caster");
    ctx.expect(onHero?.seconds === 3600, `it lasts one hour (${onHero?.seconds} s)`);
    ctx.expect(onHero?.mod === 5, `the caster's modifier (+5), not the bearer's (-1), is written on the effect (${onHero?.mod})`);
    ctx.expect((await slotsLeft(ctx, caster, 7)) === 2, `the level 7 slot is spent (${await slotsLeft(ctx, caster, 7)} left of 3)`);
    ctx.expect(!(await concentrationId(ctx, caster, item)), "the caster does not concentrate on it");
  }
};
