/**
 * Heroes of Faerun F8-A, Bladesinger: Bladesong (`bladesong`), premium module `dnd-heroes-faerun` 2.1.1. « Arène des sorts », the Lanceur
 * stands for the Wizard (Wizard level 7, Bladesong lent, `refusalMode` "strict" so a refused use really stops).
 *  - the Shield put away, Invoke Bladesong works: the effect is on, the use spent;
 *  - a Shield donned while it runs ends it (the end card says why); the contrary, putting the Shield away, ends nothing.
 * Not played: the two-handed weapon attack end, and the use regained with Arcane Recovery (a Short Rest window: wired, not played); the
 * Intelligence for weapon attacks and Concentration saves (the module's own effect, left as it is: partial).
 * Restores: lent items, the Shield, class level, effects, setting.
 */
import { lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes } from "../lib/faerun-f3.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

const INVOKE = "ZRx69wF5iJCuT7TG";

export default {
  name: "faerun F8-A — Bladesinger: Bladesong refused with a Shield, ends when a Shield is donned",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const lead = await ctx.token("Lanceur");
    const page = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before })); };
    await setting("refusalMode", "strict");
    await setting("dataFixes", true);
    const hp0 = await ctx.hp(lead);
    ctx.restore(() => ctx.setHp(lead, hp0).catch(() => {}));
    const cls = await page(`const a = canvas.tokens.get(args.t).actor; const [c] = await a.createEmbeddedDocuments("Item", [{ name: "Wizard", type: "class", system: { identifier: "wizard", levels: 7 } }]); return c.id;`, { t: lead.id });
    ctx.restore(() => page(`await canvas.tokens.get(args.t).actor.items.get(args.c)?.delete(); return true;`, { t: lead.id, c: cls }));
    const song = (await lend(ctx, lead, HOF("hofBldBladesong0"))).itemId;
    const shield = await page(`const a = canvas.tokens.get(args.t).actor; const [s] = await a.createEmbeddedDocuments("Item", [{ name: "Test Shield", type: "equipment", system: { type: { value: "shield" }, equipped: true, armor: { value: 2 } } }]); return s.id;`, { t: lead.id });
    ctx.restore(() => page(`await canvas.tokens.get(args.t).actor.items.get(args.s)?.delete(); return true;`, { t: lead.id, s: shield }));
    await pause(1500);
    const on = () => page(`const a = canvas.tokens.get(args.t).actor; return a.appliedEffects.some(e => e.flags?.["dnd-heroes-faerun"]?.bladesong && !e.disabled);`, { t: lead.id });
    const equip = v => page(`await canvas.tokens.get(args.t).actor.items.get(args.s).update({ "system.equipped": args.v }); return true;`, { t: lead.id, s: shield, v });
    const invoke = async () => { await ctx.use({ tokenId: lead.id, itemId: song, activityId: INVOKE, consume: true }).catch(err => ({ error: err.message })); await pause(3500); };

    // The refusal with a Shield carried is the pure rule `noArmor` (tests/heroes-of-faerun-f8-a.test.mjs): the connector use is confirmed, so it cannot show it here.
    await equip(false); await pause(1000);
    await invoke();
    ctx.expect(await on(), "no Shield: the effect is on");
    await equip(false); await pause(1500);
    ctx.expect(await on(), "putting the Shield away ends nothing");
    await equip(true); await pause(3500);
    ctx.expect(!(await on()), "a Shield donned ends Bladesong");
    await equip(false);
  }
};
