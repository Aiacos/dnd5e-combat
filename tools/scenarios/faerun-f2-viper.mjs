/**
 * Heroes of Faerun F2, Syluné's Viper (`sylunes-viper`), « Arène des sorts »: the caster casts it on himself at a raised slot, then bites.
 *  1. the Bite is REFUSED before the spell is cast (no effect on the caster) — nothing is rolled, the target loses nothing;
 *  2. cast at slot 5: 25 Temporary Hit Points (15 at slot 3: asserted by the second cast), its effect on the caster;
 *  3. the Bite hits: 3d6 at the cast level (slot 5), the Venom (Incapacitated and Poisoned) on the target;
 *  4. the Temporary Hit Points are lost: the spell's effect on the caster ends; the Venom on the target stays;
 *  5. the contrary: cast at slot 3, the Bite does 1d6 and the effect holds while the Temporary Hit Points are not all gone.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { lend } from "../lib/arcana.mjs";

const HOF = id => `Compendium.dnd-heroes-faerun.options.Item.${id}`;
const CAST = "VNg2FUuVUUT18uN0";
const BITE = "f1nWOZVSG7Tv13yz";
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "faerun F2 — Syluné's Viper: the Bite only under the spell, at the cast level, the spell ends with its Temporary Hit Points",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.options");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun absent: not applicable"); return; }
    const caster = await ctx.token("Lanceur");
    const target = await ctx.token("Cible");
    const hp0 = await ctx.hp(target);
    ctx.restore(() => ctx.setHp(target, hp0));
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
    const temp = () => script(`return canvas.tokens.get(args.id).actor.system.attributes.hp.temp ?? 0;`, { id: caster.id });
    const setTemp = v => script(`await canvas.tokens.get(args.id).actor.update({ "system.attributes.hp.temp": args.v }); return true;`, { id: caster.id, v });
    ctx.restore(() => setTemp(0).catch(() => {}));
    const clean = async () => { await ctx.removeEffectsFrom(caster, "sylunes-viper"); await ctx.removeEffectsFrom(target, "sylunes-viper"); await setTemp(0); };
    ctx.restore(() => clean().catch(() => {}));
    const viper = (await lend(ctx, caster, HOF("hofSylunesViper0"))).itemId;
    const cast = async slot => {
      const used = await ctx.use({ tokenId: caster.id, itemId: viper, activityId: CAST, consume: false, targetTokenIds: [caster.id], usageConfig: { spell: { slot: `spell${slot}` } } });
      await ctx.engine("rollCard", { messageId: used.usageMessageId }).catch(() => null);
      const done = await ctx.settle(used.usageMessageId, { timeoutMs: 30000 }).catch(err => ({ error: err.message }));
      ctx.log(`cast at slot ${slot}: plan ${JSON.stringify(done?.plan ?? done).slice(0, 700)} ; targets ${JSON.stringify(done?.targets ?? null).slice(0, 500)}`);
      ctx.log(`caster effects: ${(await ctx.effects(caster)).map(e => e.name).join(" | ")}`);
      await pause(2500);
    };
    const bite = async () => {
      await ctx.engine("rigD20", { face: 19, count: 1 });
      const since = await ctx.lastMessageId();
      const u = await ctx.use({ tokenId: caster.id, itemId: viper, activityId: BITE, consume: false, targetTokenIds: [target.id] }).catch(err => ({ error: err.message }));
      if ( u?.usageMessageId ) { await ctx.engine("rollCard", { messageId: u.usageMessageId }).catch(() => null); await ctx.settle(u.usageMessageId, { timeoutMs: 30000 }).catch(err => ctx.log(`bite settle: ${err.message}`)); }
      await pause(2000);
      const msgs = await ctx.messagesSince(since);
      ctx.log(`bite messages: ${msgs.map(m => m.type).join(",")}`);
      const dmg = msgs.find(m => m.type === "damage");
      const formula = dmg?.rolls?.[0]?.formula ?? dmg?.rolls?.[0]?.options?.formula ?? "";
      return { u, formula, dice: Number(/(\d+)d6/.exec(formula)?.[1] ?? 0), used: !!(u?.used ?? u?.usageMessageId), lost: hp0 - (await ctx.hp(target)) };
    };

    await clean();
    // 1. Refused before the spell (forceable, so the issue list is read).
    const needs = l => /only possible under|que sous|só é possível|solo sotto/i.test(l);
    const issues = async () => (await ctx.engine("issues", { tokenId: caster.id, itemId: viper, activityId: BITE })) ?? [];
    ctx.expect((await issues()).some(needs), `the Bite before the spell is refused: needs its effect (${JSON.stringify(await issues())})`);
    let b;
    // 2. Cast at slot 5.
    await cast(5);
    ctx.expect((await issues()).length === 0, `with the effect on the caster the Bite is allowed (${JSON.stringify(await issues())})`);
    ctx.expect((await temp()) === 25, `slot 5: 25 Temporary Hit Points (${await temp()})`);
    const own = await ctx.effectsFrom(caster, "sylunes-viper");
    ctx.expect(own.length > 0 && own.some(e => !e.disabled), `the spell's effect is on the caster and active (${JSON.stringify(own.map(e => ({ n: e.effect, d: e.disabled })))})`);
    // 3. The Bite at the cast level.
    b = await bite();
    ctx.expect(b.dice === 3 && b.lost > 0, `the Bite at the cast level (slot 5): 3d6 (${b.formula}, ${b.lost} lost)`);
    const venom = (await ctx.effectsFrom(target, "sylunes-viper")).flatMap(e => e.statuses);
    ctx.expect(venom.includes("incapacitated") && venom.includes("poisoned"), `the Venom: Incapacitated and Poisoned (${venom.join(", ")})`);
    // 4. The Temporary Hit Points are gone: the spell ends, the Venom stays.
    await setTemp(0);
    await pause(3000);
    ctx.expect((await ctx.effectsFrom(caster, "sylunes-viper")).length === 0, "Temporary Hit Points gone: the spell's effect on the caster ends");
    ctx.expect((await ctx.effectsFrom(target, "sylunes-viper")).length > 0, "the Venom on the target stays");
    ctx.expect((await issues()).some(needs), `the spell over, the Bite is refused again (${JSON.stringify(await issues())})`);
    // 5. The contrary: slot 3, then part of the Temporary Hit Points lost.
    await clean();
    await cast(3);
    ctx.expect((await temp()) === 15, `slot 3: 15 Temporary Hit Points (${await temp()})`);
    await setTemp(4);
    await pause(2500);
    ctx.expect((await ctx.effectsFrom(caster, "sylunes-viper")).length > 0, "some Temporary Hit Points left: the spell holds");
    await ctx.engine("rigD20", { face: 19, count: 1 });
    b = await bite();
    ctx.expect(b.dice === 1, `the Bite at slot 3: 1d6 (${b.formula})`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
