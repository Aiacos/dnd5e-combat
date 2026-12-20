/**
 * Heroes of Faerun F8-A, Winter Walker: Hunter's Rime (`hunters-rime`) and Frozen Haunt (`frozen-haunt`), premium module `dnd-heroes-faerun`
 * 2.1.1. « Arène des sorts »: the Lanceur stands for the Ranger (Ranger class level 11, both features and Hunter's Mark lent), the Cible is marked.
 *  - Hunter's Rime: casting Hunter's Mark gives the Ranger 1d10 + 11 Temporary Hit Points with NO question; the marked Cible gets none;
 *    the Cible can't take Disengage while marked (the engine's basic-action check says so), and can once the mark is gone;
 *  - Frozen Haunt: casting Hunter's Mark offers the form; accepted: the form is taken (its effect is on the Lanceur), the use is spent;
 *    the form ends when the Hunter's Mark effect ends; contrary: declining takes no form; nothing is offered without Hunter's Mark.
 * Restores: lent items, class level, temporary Hit Points, effects, combat.
 */
import { answerChoice, buttonLike, lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes, phbSpell, combatWith, unrig } from "../lib/faerun-f3.mjs";
import { flushLog, offersSettled } from "../lib/faerun-f4.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

const HAUNT = /Frozen Haunt|Spectre|Hant glac|Adopt|Adopter/i;
const NO = /^(No|Non)$/i;

export default {
  name: "faerun F8-A — Winter Walker: Hunter's Rime (temporary Hit Points, no Disengage) and Frozen Haunt (form until the spell ends)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const lead = await ctx.token("Lanceur"); const foe = await ctx.token("Cible");
    const page = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    const { before: fixes0 } = await ctx.engine("setting", { key: "dataFixes", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "dataFixes", value: fixes0 }));
    ctx.restore(() => unrig(ctx));
    for ( const t of [lead, foe] ) { const hp = await ctx.hp(t); ctx.restore(() => ctx.setHp(t, hp).catch(() => {})); }
    const clearTemp = () => page(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.temp": 0 }); return true;`, { t: lead.id });
    ctx.restore(clearTemp);
    const rime = (await lend(ctx, lead, HOF("hofWiwHuntersRim"))).itemId;
    const haunt = (await lend(ctx, lead, HOF("hofWiwFrozenHaun"))).itemId;
    const mark = (await lend(ctx, lead, await phbSpell(ctx, "hunters-mark"), { system: { method: "atwill" } })).itemId;
    const cls = await page(`const a = canvas.tokens.get(args.t).actor; const [c] = await a.createEmbeddedDocuments("Item", [{ name: "Ranger", type: "class", system: { identifier: "ranger", levels: 11 } }]); return c.id;`, { t: lead.id });
    ctx.restore(() => page(`await canvas.tokens.get(args.t).actor.items.get(args.c)?.delete(); return true;`, { t: lead.id, c: cls }));
    await pause(1500);
    const fight = await combatWith(ctx, [[lead, 20], [foe, 5]]);
    if ( !ctx.expect(await fight.turnOf(lead), "combat: the Lanceur's turn") ) return;
    const hauntSpent = () => page(`const i = canvas.tokens.get(args.t).actor.items.get(args.i); return i.system.uses.max - i.system.uses.spent;`, { t: lead.id, i: haunt });
    const temp = () => page(`return Number(canvas.tokens.get(args.t).actor.system.attributes.hp.temp) || 0;`, { t: lead.id });
    const formEffects = () => page(`const a = canvas.tokens.get(args.t).actor; return { di: [...a.system.traits.di.value], ci: [...a.system.traits.ci.value], applied: a.appliedEffects.map(e => e.name), item: a.items.get(args.i).effects.map(e => e.name + "/" + e.type) };`, { t: lead.id, i: haunt });
    const formOn = async () => (await formEffects()).di.includes("cold");
    const markEffects = () => page(`return canvas.tokens.get(args.t).actor.effects.filter(e => /Hunter/i.test(e.name)).length;`, { t: lead.id });
    const endMark = async () => page(`const a = canvas.tokens.get(args.t).actor; for ( const e of a.effects.filter(e => /Hunter/i.test(e.name)) ) await e.delete(); return true;`, { t: lead.id });
    const budget = () => page(`const c = game.combats.contents.at(-1); const cb = c.combatants.find(x => x.tokenId === args.t); await cb.setFlag("dnd5e-combat", "turn", { ...(cb.getFlag("dnd5e-combat", "turn") ?? {}), action: 1, bonus: 1 }); return true;`, { t: lead.id });

    const cast = async answer => {
      await flushLog(ctx); await budget();
      await ctx.use({ tokenId: lead.id, itemId: mark, targetTokenIds: [foe.id], consume: true }).catch(err => ({ error: err.message }));
      const ask = await answerChoice(ctx, HAUNT, answer, { ms: 12000 });
      await offersSettled(ctx, /Hunter/i, { ms: 25000 });
      await pause(1500);
      return ask;
    };

    // 1. Hunter's Rime: temporary Hit Points with no Rime question of its own; Frozen Haunt asks, declined: nothing.
    await clearTemp();
    let ask = await cast(buttonLike(NO));
    const t1 = await temp();
    ctx.expect(t1 >= 12 && t1 <= 21, `Hunter's Rime: 1d10 + 11 Temporary Hit Points (${t1})`);
    ctx.expect(!!ask, `Frozen Haunt is offered after Hunter's Mark (${ask ? ask.buttons.join(" | ") : "no window"})`);
    ctx.expect(!(await formOn()) && (await hauntSpent()) === 1, `declined: no form, the use kept (${JSON.stringify(await formEffects())})`);
    // The marked Cible, on its own turn, can't take Disengage; once the mark is gone it can.
    ctx.expect(await fight.turnOf(foe), "combat: the Cible's turn");
    const disengage = () => page(`return await game.modules.get("dnd5e-combat").api.basics.take(canvas.tokens.get(args.t).actor, "disengage");`, { t: foe.id });
    ctx.expect((await disengage()) === false, "marked: the Cible can't take Disengage");
    await endMark();
    ctx.expect((await disengage()) === true, "mark gone: the Cible takes Disengage");
    ctx.expect(await fight.turnOf(lead), "combat: back to the Lanceur's turn");
    await pause(1000);

    // 2. Frozen Haunt accepted: the form is on, the use spent, and it ends with the spell.
    await clearTemp();
    ask = await cast(b => b.find(x => !NO.test(x.label ?? ""))?.action ?? null);
    ctx.expect(!!ask, `the question opens again (${ask ? "yes" : "no"})`);
    ctx.expect(await formOn(), "accepted: the Frozen Haunt form is on the Lanceur");
    ctx.expect((await hauntSpent()) === 0, "the use is spent");
    ctx.expect((await markEffects()) >= 1, "Hunter's Mark is running");
    await endMark();
    await pause(3000);
    ctx.expect(!(await formOn()), `the form ends with Hunter's Mark (${JSON.stringify(await formEffects())})`);

    // 3. Contrary: nothing offered without Hunter's Mark.
    await flushLog(ctx);
    const none = await answerChoice(ctx, HAUNT, () => null, { ms: 3000 });
    ctx.expect(!none, "no Hunter's Mark: no Frozen Haunt offer");
  }
};
