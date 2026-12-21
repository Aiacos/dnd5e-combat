/**
 * Heroes of Faerun F8 lot C: Boon of Bountiful Health and Boon of the Furious Storm (premium module `dnd-heroes-faerun` 2.1.1), « Arène des sorts ».
 * The Lanceur carries the boons in turn (Hit Point maximum 100), the Allié never does.
 *  - Augmented Health: 6 Temporary Hit Points received from an application: 11 on the sheet; 3 received with 7 already there: 8; the Allié
 *    without the boon receives 6; a Temporary Hit Points total typed on the sheet by the GM is not raised;
 *  - Superior Recuperation: a Hit Die spent to regain Hit Points is rolled at its maximum (the roll's formula has no die left and the total is
 *    the die's faces plus the Constitution modifier); the Allié's roll still has its die;
 *  - Eye of the Storm: Immune to Lightning and Thunder while Bloodied (50 %, then 0 Hit Points: 12 of lightning taken as 0); healed to 80: the
 *    Resistance alone (12 -> 6); full Hit Points, thunder: 6;
 *  - Storm's Fury: Shatter (thunder, a save) by the bearer: the target rolls two d20 keeping the lowest; Fireball (fire) by the same bearer: one d20.
 * Restores: lent items, Hit Points, Temporary Hit Points, Hit Dice, dice, statuses.
 */
import { lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes, phbSpell, unrig } from "../lib/faerun-f3.mjs";
import { effectWhileSettled } from "../lib/faerun-f7.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

export default {
  name: "faerun F8 C — Boon of Bountiful Health (+5 temporary HP, maximum Hit Dice) and Boon of the Furious Storm (Immunity while Bloodied, Disadvantage to the saves)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const lead = await ctx.token("Lanceur");
    const ally = await ctx.token("Allié");
    const foe = await ctx.token("Cible");
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 30000, args, code }))?.result;
    ctx.restore(() => unrig(ctx));
    for ( const t of [lead, ally] ) {
      const h = await script(`const a = canvas.tokens.get(args.t).actor; const h = a.system.attributes.hp; return { value: h.value, max: h.max, temp: h.temp ?? 0, hd: a.system.attributes.hd.spent, classes: a.itemTypes.class.map(c => [c.id, c.system.hd.spent]) };`, { t: t.id });
      ctx.restore(() => script(`const a = canvas.tokens.get(args.t).actor; await a.update({ "system.attributes.hp.max": args.h.max, "system.attributes.hp.value": args.h.value, "system.attributes.hp.temp": args.h.temp });
        for ( const [id, spent] of args.h.classes ) await a.items.get(id)?.update({ "system.hd.spent": spent }); return true;`, { t: t.id, h }));
    }
    const setHp = async (value, temp=0, t=lead) => {
      await script(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.max": 100, "system.attributes.hp.value": args.v, "system.attributes.hp.temp": args.temp }); return true;`, { t: t.id, v: value, temp });
      return effectWhileSettled(ctx, t.id);
    };
    const temp = t => script(`return canvas.tokens.get(args.t).actor.system.attributes.hp.temp ?? 0;`, { t: t.id });
    const gain = async (t, amount) => { await script(`await canvas.tokens.get(args.t).actor.applyDamage([{ value: args.n, type: "temphp" }]); return true;`, { t: t.id, n: amount }); await pause(500); return temp(t); };

    // ---- Boon of Bountiful Health ---------------------------------------------------------------------------------------------------
    await setHp(100, 0, ally); await setHp(100, 0, lead);
    ctx.expect((await gain(ally, 6)) === 6, "without the boon: 6 Temporary Hit Points received are 6");
    const bounty = (await lend(ctx, lead, HOF("hofBoonofBountif"))).itemId;
    await pause(800);
    ctx.expect((await gain(lead, 6)) === 11, `6 received: 11 on the sheet (${await temp(lead)})`);
    await setHp(100, 7);
    ctx.expect((await gain(lead, 3)) === 8, `3 received with 7 already there: 8 (${await temp(lead)})`);
    await setHp(100, 0);
    await script(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.temp": 4 }); return true;`, { t: lead.id });
    ctx.expect((await temp(lead)) === 4, "Temporary Hit Points typed on the sheet by hand are not raised");

    // Superior Recuperation: the roll configuration of a Hit Die spent to regain Hit Points goes through dnd5e's own hook.
    const spend = t => script(`const a = canvas.tokens.get(args.t).actor;
      const config = { subject: a, rolls: [{ parts: ["max(1, 1d8 + @abilities.con.mod)"], data: {} }] };
      Hooks.call("dnd5e.preRollHitDieV2", config);
      return config.rolls[0].parts[0];`, { t: t.id });
    const mine = await spend(lead);
    ctx.log(`Hit Die formula with the boon: ${mine}`);
    ctx.expect(!/d\d/.test(mine), `the Hit Die is rolled at its maximum: no die left in « ${mine} »`);
    const theirs = await spend(ally);
    ctx.expect(/d\d/.test(theirs), `the Allié without the boon still rolls its die (« ${theirs} »)`);
    await script(`await canvas.tokens.get(args.t).actor.items.get(args.i)?.delete(); return true;`, { t: lead.id, i: bounty });

    // ---- Boon of the Furious Storm: Eye of the Storm ---------------------------------------------------------------------------------
    await setHp(100);
    const storm = (await lend(ctx, lead, HOF("hofBoonoftheFuri"))).itemId;
    ctx.expect(await effectWhileSettled(ctx, lead.id), "the engine has finished with the Lanceur after the boon is lent");
    // The feat's Trait advancement (resistance to lightning and thunder) is not run by a lend: set it as taking the feat would.
    const dr = await script(`return [...canvas.tokens.get(args.t).actor._source.system.traits.dr.value];`, { t: lead.id });
    ctx.restore(() => script(`await canvas.tokens.get(args.t).actor.update({ "system.traits.dr.value": args.v }); return true;`, { t: lead.id, v: dr }));
    await script(`await canvas.tokens.get(args.t).actor.update({ "system.traits.dr.value": [...new Set([...args.v, "lightning", "thunder"])] }); return true;`, { t: lead.id, v: dr });
    const blow = type => script(`const a = canvas.tokens.get(args.t).actor; const [d] = a.calculateDamage([{ value: 12, type: args.type }]); return d.value;`, { t: lead.id, type });
    ctx.expect((await blow("thunder")) === 6, `full Hit Points: 12 of thunder taken as 6 (Resistance alone)`);
    await setHp(50);
    ctx.expect((await blow("lightning")) === 0, "50 % of the Hit Points: Immune to lightning");
    ctx.expect((await blow("thunder")) === 0, "50 % of the Hit Points: Immune to thunder");
    await setHp(0);
    ctx.expect((await blow("lightning")) === 0, "0 Hit Points: still Immune (0 counts as Bloodied)");
    await setHp(80);
    ctx.expect((await blow("lightning")) === 6, "healed to 80: 12 of lightning taken as 6");
    ctx.expect((await blow("fire")) === 12, "fire is not resisted at all");

    // ---- Storm's Fury ---------------------------------------------------------------------------------------------------------------
    await setHp(100);
    const shatter = (await lend(ctx, lead, await phbSpell(ctx, "shatter"))).itemId;
    const fireball = (await lend(ctx, lead, await phbSpell(ctx, "fireball"))).itemId;
    const saveOn = async itemId => {
      const b = await ctx.box(foe);
      await ctx.engine("rigD20", { sequence: [15, 15, 15, 15] });
      const r = await ctx.use({ tokenId: lead.id, itemId, consume: false, targetTokenIds: [foe.id],
        area: { shape: "rectangle", x: b.x, y: b.y, width: b.width, height: b.height } }).catch(err => ({ error: err.message }));
      const res = r?.usageMessageId ? await ctx.settle(r.usageMessageId, { timeoutMs: 45000 }).catch(() => null) : null;
      if ( r?.regionId ) await ctx.call("delete-scene-object", { type: "Region", objectId: r.regionId }).catch(() => {});
      await unrig(ctx);
      await pause(1200);
      const line = (res?.targets ?? []).find(x => x.name === foe.name) ?? null;
      const roll = line?.save?.messageId ? await script(`const r = game.messages.get(args.m)?.rolls?.[0]; return r ? { formula: r.formula, mode: r.options?.advantageMode ?? null } : null;`, { m: line.save.messageId }) : null;
      return { error: r?.error ?? null, roll };
    };
    const thunder = await saveOn(shatter);
    ctx.log(`Shatter save: ${JSON.stringify(thunder)}`);
    ctx.expect(!!thunder.roll && ((thunder.roll.mode === -1) || /kl/.test(thunder.roll.formula)), `a thunder spell of the bearer: the target has Disadvantage (${thunder.roll?.formula})`);
    const fire = await saveOn(fireball);
    ctx.log(`Fireball save: ${JSON.stringify(fire)}`);
    ctx.expect(!!fire.roll && (fire.roll.mode !== -1) && !/kl/.test(fire.roll.formula), `a fire spell of the same bearer: one d20 (${fire.roll?.formula})`);
    await script(`await canvas.tokens.get(args.t).actor.items.get(args.i)?.delete(); return true;`, { t: lead.id, i: storm });
  }
};
