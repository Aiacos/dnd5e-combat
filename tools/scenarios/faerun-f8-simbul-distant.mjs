/**
 * Heroes of Faerun F8, Simbul's Synostodweomer, Distant Spell, « Arène des sorts ». The spell's touch is a range the Core fixes (5 feet, marked
 * `touch`): Distant Spell, retained by the Lanceur for his next spell, makes it 30 feet like every other touch (the rule of the Metamagic).
 *  1. no Metamagic: the touch is 5 feet, a creature 20 feet away is out of range;
 *  2. Distant Spell retained: the range is 30 feet, the creature at 20 feet is in range, the one at 40 feet is still out;
 *  3. the Metamagic taken away: back to 5 feet.
 * Puts back: the Metamagic flag, the Héros's place.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { hasHeroes } from "../lib/faerun-f3.mjs";
import { script, MODULE_ID } from "../lib/faerun-f8.mjs";
import { lendSimbul } from "../lib/faerun-f8-simbul.mjs";

export default {
  name: "faerun F8 — Simbul's Synostodweomer: Distant Spell makes its fixed touch 30 feet",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const caster = await ctx.token("Lanceur");
    const hero = await ctx.token("Héros");
    const item = await lendSimbul(ctx, caster);
    const was = await ctx.position(hero);
    ctx.restore(() => ctx.call("move-token", { tokenId: hero.id, x: was.x, y: was.y, elevation: was.elevation ?? 0 }).catch(() => {}));
    ctx.restore(() => script(ctx, `await canvas.tokens.get(args.t).actor.unsetFlag(args.m, "metamagic"); return true;`, { t: caster.id, m: MODULE_ID }).catch(() => {}));
    const base = await ctx.position(caster);
    const grid = await ctx.gridSize();
    const away = async squares => { await ctx.call("move-token", { tokenId: hero.id, x: base.x + squares * grid, y: base.y, elevation: 0 }); await new Promise(r => setTimeout(r, 700)); };
    const out = async () => ((await ctx.engine("rangeCheck", { tokenId: caster.id, itemId: item, targetIds: [hero.id] })) ?? []).some(x => x.issue === "outOfRange");
    const setDistant = on => script(ctx, `const a = canvas.tokens.get(args.t).actor;
      if ( args.on ) await a.setFlag(args.m, "metamagic", { kinds: ["distant"], at: game.time.worldTime }); else await a.unsetFlag(args.m, "metamagic"); return true;`, { t: caster.id, m: MODULE_ID, on });

    await away(4);
    let reach = await ctx.engine("range", { tokenId: caster.id, itemId: item });
    ctx.expect(reach?.value === 5, `no Metamagic: the touch is 5 feet (${JSON.stringify(reach)})`);
    ctx.expect(await out(), "no Metamagic: the Héros, 20 feet away, is out of range");

    await setDistant(true);
    reach = await ctx.engine("range", { tokenId: caster.id, itemId: item });
    ctx.expect(reach?.value === 30, `Distant Spell retained: the touch is 30 feet (${JSON.stringify(reach)})`);
    ctx.expect(!(await out()), "Distant Spell: the Héros, 20 feet away, is in range");
    await away(8);
    ctx.expect(await out(), "Distant Spell: the Héros, 40 feet away, is still out of range");

    await setDistant(false);
    reach = await ctx.engine("range", { tokenId: caster.id, itemId: item });
    ctx.expect(reach?.value === 5, `the Metamagic taken away: the touch is 5 feet again (${JSON.stringify(reach)})`);
  }
};
