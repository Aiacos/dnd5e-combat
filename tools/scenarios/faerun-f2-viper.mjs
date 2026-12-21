/**
 * Heroes of Faerun F2, Syluné's Viper (`sylunes-viper`), « Arène des sorts »: the caster casts it on himself at a raised slot, then bites.
 *  1. the Bite is REFUSED before the spell is cast (no effect on the caster) — nothing is rolled, the target loses nothing;
 *  2. cast at slot 5: 25 Temporary Hit Points (15 at slot 3: asserted by the second cast), its effect on the caster;
 *  3. the Bite hits: 3d6 at the cast level (slot 5), the Venom (Incapacitated and Poisoned) on the target;
 *  4. the Temporary Hit Points are lost: the spell's effect on the caster ends; the Venom on the target stays;
 *  5. the contrary: cast at slot 3, the Bite does 1d6 and the effect holds while the Temporary Hit Points are not all gone;
 *  6. the Climb Speed equals the Speed while the spell lasts;
 *  7. the TARGET's own Temporary Hit Points dropping to 0 ends neither the caster's spell nor the Venom it bears (the `tempHpGone` list);
 *  8. a target immune to Poisoned takes no Venom (so is not Incapacitated by it either);
 *  9. in combat, the Venom is gone at the start of the caster's next turn.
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
    const statusesOf = t => script(`return [...canvas.tokens.get(args.id).actor.statuses];`, { id: t.id });
    const climbOf = t => script(`const m = canvas.tokens.get(args.id).actor.system.attributes.movement; return { climb: m.climb, walk: m.walk };`, { id: t.id });
    const setTempOf = (t, v) => script(`await canvas.tokens.get(args.id).actor.update({ "system.attributes.hp.temp": args.v }); return true;`, { id: t.id, v });
    const immune = (t, on) => script(`const a = canvas.tokens.get(args.id).actor; const list = new Set(a.system.traits.ci.value); if ( args.on ) list.add("poisoned"); else list.delete("poisoned"); await a.update({ "system.traits.ci.value": [...list] }); return [...a.system.traits.ci.value];`, { id: t.id, on });
    ctx.restore(() => immune(target, false).catch(() => {}));
    ctx.restore(() => setTempOf(target, 0).catch(() => {}));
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
      // The Bite is rolled with Disadvantage (2d20): rigD20 forces one die per draw, so BOTH dice are forced. Forcing one left the other to
      // chance, and the Bite missed whenever it came up low (no Bite, no Venom). The rigs that used to precede each bite() only worked
      // for the later bites by stacking on this one.
      await ctx.engine("rigD20", { face: 19, count: 2 });
      const since = await ctx.lastMessageId();
      const u = await ctx.use({ tokenId: caster.id, itemId: viper, activityId: BITE, consume: false, targetTokenIds: [target.id] }).catch(err => ({ error: err.message }));
      if ( u?.usageMessageId ) { await ctx.engine("rollCard", { messageId: u.usageMessageId }).catch(() => null); await ctx.settle(u.usageMessageId, { timeoutMs: 30000 }).catch(err => ctx.log(`bite settle: ${err.message}`)); }
      await pause(2000);
      const msgs = await ctx.messagesSince(since);
      ctx.log(`bite messages: ${msgs.map(m => m.type).join(",")}`);
      const hit = msgs.find(m => m.type === "attack");
      ctx.log(`bite attack: ${hit?.rolls?.[0]?.formula} = ${hit?.rolls?.[0]?.total}`);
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
    const climb = await climbOf(caster);
    ctx.expect(climb.climb === climb.walk && climb.walk > 0, `the Climb Speed equals the Speed while the spell lasts (${JSON.stringify(climb)})`);
    // 3. The Bite at the cast level.
    b = await bite();
    ctx.expect(b.dice === 3 && b.lost > 0, `the Bite at the cast level (slot 5): 3d6 (${b.formula}, ${b.lost} lost)`);
    const venom = (await ctx.effectsFrom(target, "sylunes-viper")).flatMap(e => e.statuses);
    ctx.expect(venom.includes("incapacitated") && venom.includes("poisoned"), `the Venom: Incapacitated and Poisoned (${venom.join(", ")})`);
    // 3b. The target's own Temporary Hit Points run out: neither the caster's spell nor its Venom ends.
    await setTempOf(target, 6);
    await pause(1500);
    await setTempOf(target, 0);
    await pause(3000);
    ctx.expect((await ctx.effectsFrom(caster, "sylunes-viper")).length > 0, "the target's Temporary Hit Points gone: the caster's spell holds");
    ctx.expect((await statusesOf(target)).includes("poisoned"), `the target's Temporary Hit Points gone: the Venom it bears stays (${(await statusesOf(target)).join(",")})`);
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
    b = await bite();
    ctx.expect(b.dice === 1, `the Bite at slot 3: 1d6 (${b.formula})`);
    // 8. A target immune to Poisoned: no Venom at all, so not Incapacitated by it.
    await ctx.removeEffectsFrom(target, "sylunes-viper");
    await immune(target, true);
    await bite();
    const ims = await statusesOf(target);
    ctx.expect(!ims.includes("poisoned") && !ims.includes("incapacitated"), `immune to Poisoned: no Venom, no Incapacitated (${ims.join(",") || "none"})`);
    await immune(target, false);
    // 9. In combat: the Venom is gone at the start of the caster's next turn.
    await ctx.removeEffectsFrom(target, "sylunes-viper");
    await ctx.startCombat([caster, target]);
    await pause(1500);
    const live = await ctx.combat(); const cb = live.combat ?? live.combats?.[0] ?? live;
    for ( const [t, n] of [[caster, 20], [target, 10]] ) {
      await ctx.call("set-initiative", { combatantId: cb.combatants.find(x => x.tokenId === t.id).id, value: n, combatId: ctx.ownCombat });
    }
    const current = async () => { const st = await ctx.combat(); const c = st.combat ?? st.combats?.[0] ?? st; return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    for ( let i = 0; (i < 4) && ((await current()) !== caster.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    ctx.expect((await current()) === caster.id, "combat: the caster's turn");
    await bite();
    ctx.expect((await statusesOf(target)).includes("poisoned"), "in combat: the Bite poisons the target");
    await ctx.nextTurn(); await pause(2000);
    ctx.expect((await statusesOf(target)).includes("poisoned"), "the target's turn: still Poisoned");
    await ctx.nextTurn(); await pause(2500);
    const after = await statusesOf(target);
    ctx.expect((await current()) === caster.id && !after.includes("poisoned") && !after.includes("incapacitated"), `the caster's next turn starts: the Venom is gone (${after.join(",") || "none"})`);
    await ctx.endCombat();
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
