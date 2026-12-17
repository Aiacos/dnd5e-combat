/**
 * Heroes of Faerun F2: save-and-effect terms of three of the eight spells, with their opposites, in the « Arène des sorts ».
 *  - Wardaway: a failed save places the movement effect and damages; a successful save places nothing; an Undead and a Construct
 *    succeed without a roll (no effect, no damage).
 *  - Doomtide: a failed save places the save-penalty effect; a successful save takes half and places none.
 *  - Syluné's Viper: the Bite cannot be used before the spell has been cast (refused), while the spell's effect is on the caster.
 * The save die is forced (`rigD20`). Lent items are removed at the end.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { lend } from "../lib/arcana.mjs";

const HOF = id => `Compendium.dnd-heroes-faerun.items.Item.${id}`;
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "faerun F2 — Wardaway, Doomtide and Syluné's Viper: effects on a failed save, none on a success",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.items");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun absent: not applicable"); return; }
    const caster = await ctx.token("Lanceur");
    const target = await ctx.token("Cible");
    const undead = await ctx.token("Mort-vivant");
    const construct = await ctx.token("Créature artificielle");
    for ( const t of [target, undead, construct] ) { const v = await ctx.hp(t); ctx.restore(() => ctx.setHp(t, v)); }
    ctx.restore(() => ctx.removeEffectsFrom(target, "wardaway", "doomtide"));
    const ward = (await lend(ctx, caster, HOF("hofWardaway00000"))).itemId;
    const doom = (await lend(ctx, caster, HOF("hofDoomtide00000"))).itemId;
    const viper = (await lend(ctx, caster, HOF("hofSylunesViper0"))).itemId;
    const grid = await ctx.gridSize();
    const centre = async t => { const p = await ctx.position(t); return { x: p.x + grid / 2, y: p.y + grid / 2 }; };
    const named = (r, name) => r?.targets?.find(x => x.name === name);

    const cast = async (itemId, token, face) => {
      await ctx.engine("rigD20", { face, count: 6 });
      const at = await centre(token);
      const u = await ctx.use({ tokenId: caster.id, itemId, activityType: "save", consume: false, area: { shape: "circle", ...at, radius: grid / 2 } });
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(1500);
      return r;
    };
    const effectsOf = async (t, id) => (await ctx.effectsFrom(t, id)).length;

    // Wardaway: failed save
    let r = await cast(ward, target, 1);
    ctx.expect(!!named(r, "Cible")?.save && !named(r, "Cible").save.success, "Wardaway: the Cible fails its save");
    ctx.expect((await effectsOf(target, "wardaway")) > 0, "Wardaway: a failed save places the movement effect");
    await ctx.removeEffectsFrom(target, "wardaway");
    // Wardaway: successful save (opposite)
    r = await cast(ward, target, 20);
    ctx.expect(!!named(r, "Cible")?.save?.success, "Wardaway: the Cible succeeds its save");
    ctx.expect((await effectsOf(target, "wardaway")) === 0, "Wardaway: a successful save places no effect");
    // Wardaway: Undead and Construct succeed without a roll even on a rolled 1
    for ( const [tok, name] of [[undead, "Mort-vivant"], [construct, "Créature artificielle"]] ) {
      r = await cast(ward, tok, 1);
      const t = named(r, name);
      ctx.expect(!t || t.save?.success === true || (t.damage?.applied ?? 0) === 0, `Wardaway: ${name} is not affected (${JSON.stringify(t?.save ?? null)})`);
      ctx.expect((await effectsOf(tok, "wardaway")) === 0, `Wardaway: no effect on ${name}`);
    }

    // Doomtide: failed save then success
    r = await cast(doom, target, 1);
    ctx.expect(!!named(r, "Cible")?.save && !named(r, "Cible").save.success, "Doomtide: the Cible fails its save");
    ctx.expect((await effectsOf(target, "doomtide")) > 0, "Doomtide: a failed save places the penalty effect");
    await ctx.removeEffectsFrom(target, "doomtide");
    r = await cast(doom, target, 20);
    ctx.expect(!!named(r, "Cible")?.save?.success, "Doomtide: the Cible succeeds its save");
    ctx.expect((await effectsOf(target, "doomtide")) === 0, "Doomtide: a successful save places no effect");
    await ctx.call("remove-embedded-effect", { uuid: `Actor.${caster.actorId}`, effectId: "x" }).catch(() => {});

    // Syluné's Viper: the Bite refused before the spell is cast
    const hp = await ctx.hp(target);
    let refused = false;
    try {
      const u = await ctx.use({ tokenId: caster.id, itemId: viper, activityType: "attack", consume: false, targetTokenIds: [target.id] });
      refused = !u?.used && !u?.usageMessageId;
      ctx.log(`Bite before the cast: ${JSON.stringify(u).slice(0, 200)}`);
    } catch ( err ) { refused = true; ctx.log(`Bite refused: ${err.message}`); }
    ctx.expect(refused && ((await ctx.hp(target)) === hp), "Syluné's Viper: the Bite is refused before the spell is cast");

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
