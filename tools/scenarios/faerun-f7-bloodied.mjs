/**
 * Heroes of Faerun F7, brick 3: Boon of Desperate Resilience (`boon-of-desperate-resilience`) and the `effectWhile` condition `bloodied`
 * (premium module `dnd-heroes-faerun` 2.1.1), « Arène des sorts ». The Lanceur carries the boon (Hit Point maximum 100).
 *  - the carried effect is off before anything, and the boon's activity no longer links a copy of it (data fix, read on the created item);
 *  - Bloodied = half the Hit Points or fewer, 0 included: 100, 60 and 51 Hit Points: off; exactly 50: on; 1 and 0: on; healed back to 80: off;
 *  - what the effect does is read on the damage dnd5e computes (`calculateDamage`): Bloodied halves a slashing blow (10 -> 5) and leaves
 *    force alone (10 -> 10); above half the slashing blow is taken whole;
 *  - the blow that makes him Bloodied is taken whole (60 - 10 = 50), the next one is halved;
 *  - each state is read after the engine's own synchronisation has finished (queue signal, `effectWhileSettled`), never after a delay;
 *  - a second creature without the boon: its Hit Points move and nothing is written on it;
 *  - Spellfire Burst's value fixes (same lot): read on an item created from the compendium.
 * Restores: lent items, Hit Points.
 */
import { lend } from "../lib/arcana.mjs";
import { HOF, hasHeroes } from "../lib/faerun-f3.mjs";
import { effectWhileSettled } from "../lib/faerun-f7.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

const EFFECT = "1wwg8ROyk0yY7iRA";

export default {
  name: "faerun F7 — Boon of Desperate Resilience: Resistance while Bloodied (effectWhile bloodied), Spellfire Burst data fixes",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const lead = await ctx.token("Lanceur");
    const ally = await ctx.token("Allié");
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 20000, args, code }))?.result;
    for ( const t of [lead, ally] ) {
      const h = await script(`const h = canvas.tokens.get(args.t).actor.system.attributes.hp; return { value: h.value, max: h.max };`, { t: t.id });
      ctx.restore(() => script(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.max": args.max, "system.attributes.hp.value": args.value }); return true;`, { t: t.id, ...h }));
    }
    const setHp = async (value, t=lead) => {
      await script(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.max": 100, "system.attributes.hp.value": args.v }); return true;`, { t: t.id, v: value });
      return effectWhileSettled(ctx, t.id);
    };
    await setHp(100);

    const boon = (await lend(ctx, lead, HOF("hofBoonofDespera"))).itemId;
    ctx.expect(await effectWhileSettled(ctx, lead.id), "the engine has finished with the Lanceur after the boon is lent");
    const effectOff = () => script(`const e = canvas.tokens.get(args.t).actor.items.get(args.i).effects.get(args.e); return e ? e.disabled : null;`, { t: lead.id, i: boon, e: EFFECT });
    /** What dnd5e would apply for a blow of 10 of this type, read on the actor (nothing is applied). */
    const blow = type => script(`const a = canvas.tokens.get(args.t).actor; const [d] = a.calculateDamage([{ value: 10, type: args.type }]); return d.value;`, { t: lead.id, type });
    const applied = async type => { await script(`await canvas.tokens.get(args.t).actor.applyDamage([{ value: 10, type: args.type }]); return true;`, { t: lead.id, type }); return effectWhileSettled(ctx, lead.id); };
    const hpNow = () => script(`return canvas.tokens.get(args.t).actor.system.attributes.hp.value;`, { t: lead.id });

    // The data fix: the activity of the boon places no copy of the carried effect.
    const links = await script(`return canvas.tokens.get(args.t).actor.items.get(args.i).system.activities.get("l6QLAFvmupF6wqSw")?.effects?.length ?? null;`, { t: lead.id, i: boon });
    ctx.expect(links === 0, `the boon's activity keeps no link to the carried effect (data fix; ${links} link(s))`);

    // Before anything: off, nothing is resisted.
    ctx.expect((await effectOff()) === true, "full Hit Points: the carried effect is off");
    ctx.expect((await blow("slashing")) === 10, "full Hit Points: a slashing blow of 10 is taken whole");

    // Above half.
    await setHp(60);
    ctx.expect((await effectOff()) === true && (await blow("slashing")) === 10, "60 of 100: off, a blow of 10 is taken whole");
    await setHp(51);
    ctx.expect((await effectOff()) === true && (await blow("slashing")) === 10, "51 of 100 (just above half): off, a blow of 10 is taken whole");

    // Exactly half.
    await setHp(50);
    ctx.expect((await effectOff()) === false, "50 of 100 (exactly half): the effect is on");
    ctx.expect((await blow("slashing")) === 5, "Bloodied: a slashing blow of 10 is halved");
    ctx.expect((await blow("force")) === 10, "Bloodied: a force blow of 10 is not resisted");
    ctx.expect((await blow("fire")) === 5, "Bloodied: a fire blow of 10 is halved too (every type but force)");

    // One and zero Hit Points.
    await setHp(1);
    ctx.expect((await effectOff()) === false, "1 Hit Point: on");
    await setHp(0);
    ctx.expect((await effectOff()) === false && (await blow("slashing")) === 5, "0 Hit Points: on, the blow is halved (0 counts as Bloodied)");

    // Healed back above half: gone.
    await setHp(80);
    ctx.expect((await effectOff()) === true && (await blow("slashing")) === 10, "healed back to 80: off, a blow of 10 is taken whole");

    // The blow that makes him Bloodied is taken whole, the next one is halved.
    await setHp(60);
    await applied("slashing");
    ctx.expect((await hpNow()) === 50, `60 - a blow of 10: taken whole (${await hpNow()})`);
    ctx.expect((await effectOff()) === false, "...and now the effect is on");
    await applied("slashing");
    ctx.expect((await hpNow()) === 45, `the next blow of 10 is halved: 50 - 5 (${await hpNow()})`);

    // Two blows in a row, the second applied before the engine could light the effect: logged, not a rule of the text.
    await setHp(60);
    const quick = await script(`const a = canvas.tokens.get(args.t).actor;
      await a.applyDamage([{ value: 20, type: "slashing" }]);
      const mid = a.system.attributes.hp.value;
      await a.applyDamage([{ value: 20, type: "slashing" }]);
      return { mid, end: a.system.attributes.hp.value };`, { t: lead.id });
    await effectWhileSettled(ctx, lead.id);
    ctx.log(`two blows applied back to back from 60: after the first ${quick.mid}, after the second ${quick.end} (the second ${quick.mid - quick.end} of 20)`);
    ctx.expect(quick.mid === 40, `the first blow (60 - 20) is taken whole (${quick.mid})`);
    ctx.expect((await effectOff()) === false, "after both blows the effect is on");

    // The filter of the re-sync: a creature WITH the boon gets writes when its Hit Points cross half (positive control: the probe sees them),
    // the same creature WITHOUT it gets none.
    const hpMoveWrites = (to, from) => script(`const a = canvas.tokens.get(args.t).actor;
      await a.update({ "system.attributes.hp.max": 100, "system.attributes.hp.value": args.from });
      const { enqueue } = await import("/modules/dnd5e-combat/scripts/runtime/queue.mjs");
      await enqueue("effectWhile:" + a.uuid, async () => true);
      let writes = 0; const h = doc => { if ( (doc.parent === a) || (doc.parent?.parent === a) ) writes++; };
      const ids = ["updateItem", "updateActiveEffect"].map(n => [n, Hooks.on(n, h)]);
      await a.update({ "system.attributes.hp.value": args.to });
      await enqueue("effectWhile:" + a.uuid, async () => true);
      for ( const [n, id] of ids ) Hooks.off(n, id);
      return writes;`, { t: ally.id, to, from });
    const allyBoon = (await lend(ctx, ally, HOF("hofBoonofDespera"))).itemId;
    const withBoon = await hpMoveWrites(40, 100);
    ctx.expect(withBoon > 0, `positive control: a creature WITH the boon gets writes when its Hit Points cross half (${withBoon})`);
    await script(`await canvas.tokens.get(args.t).actor.items.get(args.i)?.delete(); return true;`, { t: ally.id, i: allyBoon });
    const written = await hpMoveWrites(40, 100);
    ctx.expect(written === 0, `the same creature without the boon: no item or effect written when its Hit Points change (${written})`);

    // Spellfire Burst's data fixes (value only), read on an item created from the compendium.
    const burst = (await lend(ctx, lead, HOF("hofSpfSpellfireB"))).itemId;
    ctx.expect(await effectWhileSettled(ctx, lead.id), "the engine has finished with the Lanceur after Spellfire Burst is lent");
    let data = null;
    for ( let i = 0; i < 20; i++ ) {
      data = await script(`const acts = canvas.tokens.get(args.t).actor.items.get(args.i).system.activities;
        const read = id => ({ min: acts.get(id).visibility.level.min, max: acts.get(id).visibility.level.max, count: acts.get(id).target.affects.count });
        return { honed: read("ouMd9bwtzVGBTTIy"), base: read("VDizxcmKZMIp6jYj"), healBase: read("oMBPgiikMtgHnqD0") };`, { t: lead.id, i: burst });
      if ( Number(data.honed.count) === 1 ) break;
      await new Promise(r => setTimeout(r, 500));
    }
    ctx.expect(data.honed.min === 14 && (data.honed.max ?? null) === null, `Honed Radiant Burst is visible from level 14, no upper bound (${JSON.stringify(data.honed)})`);
    ctx.expect(Number(data.honed.count) === 1 && Number(data.base.count) === 1, `both Radiant Burst activities name one creature (${data.honed.count}, ${data.base.count})`);
    ctx.expect(data.base.min === null && data.base.max === 13, `the base Radiant Burst keeps levels 1 to 13 (${JSON.stringify(data.base)})`);
    ctx.expect((data.healBase.max ?? null) === 13, `the base heal is untouched (${JSON.stringify(data.healBase)})`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
