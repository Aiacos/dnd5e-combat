/**
 * Heroes of Faerun F8, Elminster's Effulgent Spheres (`effulgent-spheres`), the cast, « Arène des sorts »:
 *  1. the DEFECT, before the fix: with the Cast activity's consumption as the module writes it (`uses.value - level`, a negative amount
 *     that sets the spheres to the spell's level) and no sphere left, the Core refuses the cast for want of uses;
 *  2. with the fix (the value the data fix writes): no refusal; cast at level 6: six spheres on the sheet, the spell's effect on the caster;
 *  3. cast at level 7: seven spheres; recast at level 6 with two spheres left: six, not eight;
 *  4. the spell's effect gone (its hour is over) with spheres left: Energy Blast is refused (it needs the spell on the caster).
 * Puts back: slots, lent items, effects.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { setSlots } from "../lib/arcana.mjs";
import { hasHeroes } from "../lib/faerun-f3.mjs";
import { ACT, REASON, gives, script, lendSpheres, spheresLeft, setSpheres, sphereEffects, clearEffects, cast } from "../lib/faerun-f8.mjs";

const ORIGINAL = "@item.uses.value - @item.level";

export default {
  name: "faerun F8 — Effulgent Spheres: the cast sets the spheres to the spell's level, the Core no longer refuses it at 0 spheres",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const caster = await ctx.token("Lanceur");
    const target = await ctx.token("Cible");
    await setSlots(ctx, caster, { spell6: 3, spell7: 3, spell8: 3 });
    const item = await lendSpheres(ctx, caster);
    ctx.restore(() => clearEffects(ctx, caster, item).catch(() => {}));
    const issues = activityId => ctx.engine("issues", { tokenId: caster.id, itemId: item, activityId, targetTokenIds: [target.id] }).then(r => r ?? []);
    const consumption = () => script(ctx, `return canvas.tokens.get(args.t).actor.items.get(args.i).system.activities.get(args.a).consumption.targets[0].value;`,
      { t: caster.id, i: item, a: ACT.cast });
    const writeConsumption = value => script(ctx, `const it = canvas.tokens.get(args.t).actor.items.get(args.i);
      const targets = it.system.activities.get(args.a).toObject().consumption.targets; targets[0].value = args.value;
      await it.update({ ["system.activities." + args.a + ".consumption.targets"]: targets }); return true;`, { t: caster.id, i: item, a: ACT.cast, value });

    // 1. The defect, as the module ships it.
    ctx.expect((await spheresLeft(ctx, caster, item)) === 0, "the lent spell starts with no sphere (the data: 9 spent of 9)");
    ctx.expect((await consumption()) !== ORIGINAL, `the Core's data fix is in place on the lent spell (${await consumption()})`);
    await writeConsumption(ORIGINAL);
    const refused = await issues(ACT.cast);
    ctx.log(`with the original formula, 0 spheres: ${JSON.stringify(refused)}`);
    ctx.expect(gives(refused, REASON.noUses), `the original formula at 0 spheres: the Core refuses the cast for want of uses, the defect the fix removes (${JSON.stringify(refused)})`);

    // 2. With the fix.
    await writeConsumption("-(@item.level - @item.uses.value)");
    ctx.expect((await issues(ACT.cast)).length === 0, `with the fixed formula the cast is not refused (${JSON.stringify(await issues(ACT.cast))})`);
    await cast(ctx, caster, item, 6);
    ctx.expect((await spheresLeft(ctx, caster, item)) === 6, `cast at level 6: six spheres (${await spheresLeft(ctx, caster, item)})`);
    ctx.expect((await sphereEffects(ctx, caster, item)).includes("Orbiting Spheres"), `the spell's effect is on the caster (${JSON.stringify(await sphereEffects(ctx, caster, item))})`);

    // 3. Level 7, then a recast with spheres left.
    await clearEffects(ctx, caster, item);
    await setSpheres(ctx, caster, item, 0);
    await cast(ctx, caster, item, 7);
    ctx.expect((await spheresLeft(ctx, caster, item)) === 7, `cast at level 7: seven spheres (${await spheresLeft(ctx, caster, item)})`);
    await setSpheres(ctx, caster, item, 2);
    await cast(ctx, caster, item, 6);
    ctx.expect((await spheresLeft(ctx, caster, item)) === 6, `recast at level 6 with two spheres left: six, not eight (${await spheresLeft(ctx, caster, item)})`);

    // 4. The spell's effect gone, spheres left.
    await clearEffects(ctx, caster, item);
    await setSpheres(ctx, caster, item, 3);
    const alone = await issues(ACT.blast);
    ctx.log(`spell effect gone, 3 spheres, Energy Blast: ${JSON.stringify(alone)}`);
    ctx.expect(gives(alone, REASON.needsEffect), `the spell gone with three spheres left: Energy Blast is refused because it needs the spell's effect (${JSON.stringify(alone)})`);
    await cast(ctx, caster, item, 6);
    ctx.expect(!(await issues(ACT.blast)).length, `with the effect back, Energy Blast is allowed (${JSON.stringify(await issues(ACT.blast))})`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
