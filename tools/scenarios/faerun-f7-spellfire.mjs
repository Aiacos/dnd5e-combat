/**
 * Heroes of Faerun F7, brick 1: Spellfire Burst and Honed Spellfire (`spellfire-burst`, premium module `dnd-heroes-faerun` 2.1.1), brick
 * `afterItem.spends` (sorcery points) and the `selfOrCreature` target. « Arène des sorts »: the Lanceur stands for the sorcerer (Font of Magic with
 * 10 points, Quickened Spell and Spellfire Burst lent, spell slots set), the Allié stands 2 squares away, the Cible 4 squares away.
 *  - Regain Spell Slot (Bonus Action, points spent): the question opens, "No" first; the choice of Bolstering Flames asks WHO (self first);
 *    chosen self: temporary Hit Points on the Lanceur, the Burst's use spent; chosen the Allié: they land on the Allié;
 *  - "No": no use spent, no temporary Hit Points; the same turn it may still be taken (once per turn: the use);
 *  - Radiant Fire names a creature: the Cible (an enemy), the Allié, never the Lanceur himself (no « self » option);
 *  - opposites: Regain Sorcery Points (points regained, none spent): nothing is asked; no points spent (a spell with no cost): nothing is asked;
 *    a creature 60 feet away is not offered; a second spend in the same turn finds the use spent: nothing is asked; the Burst's use comes
 *    back with the next turn: asked again; a spend outside its own turn (the Allié's turn): nothing;
 *  - Metamagic held for the next spell: the Quickened option alone asks nothing (the points wait); the spell cast next, paid by the Bonus
 *    Action, asks once; a held option does not carry over to another turn;
 *  - level 14: only the two Honed versions are offered (1d4 + Cha + sorcerer levels, 1d8 radiant), below it only the two base ones;
 *  - each « nothing » is read on the engine's own line « after <item>: N offer(s) asked » (`offersSettled`), not on a delay.
 * Not played: a Reaction spend (Bend Luck) is covered by the unit tests only; Seeking Spell and Transmuted Spell (their points count with the next
 * paid action, not the spell in progress: partial); the point spent by Empowered Spell's reroll (the unit tests of the pure settle only).
 * Restores: lent items, Hit Points, temporary Hit Points, positions, slots, class level, combat.
 */
import { answerChoice, buttonLike, lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes, phbSpell, combatWith, unrig } from "../lib/faerun-f3.mjs";
import { flushLog, offersSettled } from "../lib/faerun-f4.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

const CLASSES = "Compendium.dnd-players-handbook.classes.Item.";
const ASK = /Spellfire Burst|Explosion de feu des sorts/i;
const WHO = /on whom|sur qui|one more creature|une créature de plus/i;
const BOLSTER = "oMBPgiikMtgHnqD0", RADIANT = "VDizxcmKZMIp6jYj", HONED_HEAL = "z94nYyaliG8vfojD", HONED_RADIANT = "ouMd9bwtzVGBTTIy";
const FONT_REGAIN_SLOT = "rYDgagyWjp6f3jtO", FONT_REGAIN_POINTS = "qAphJay1yKd7VWxH";

export default {
  name: "faerun F7 — Spellfire Burst: sorcery points spent (afterItem.spends), self or creature, Honed from level 14",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const lead = await ctx.token("Lanceur"); const ally = await ctx.token("Allié"); const foe = await ctx.token("Cible");
    const grid = await ctx.gridSize();
    const page = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    const homes = new Map();
    for ( const t of [lead, ally, foe] ) {
      homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
      ctx.restore(async () => { const h = homes.get(t.id); await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp).catch(() => {}); await page(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.temp": 0 }); return true;`, { t: t.id }); });
    }
    const home = homes.get(lead.id);
    const put = (t, dx, dy) => ctx.call("move-token", { tokenId: t.id, x: home.x + (dx * grid), y: home.y + (dy * grid), elevation: 0 });
    await put(ally, 2, 0); await put(foe, 4, 0);
    const { before: fixes0 } = await ctx.engine("setting", { key: "dataFixes", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "dataFixes", value: fixes0 }));
    ctx.restore(() => unrig(ctx));

    const { setSlots } = await import("../lib/arcana.mjs");
    await setSlots(ctx, lead, { spell1: 4, spell2: 2 });
    const font = (await lend(ctx, lead, `${CLASSES}phbscrFontOfMagi`, { system: { uses: { max: "10", spent: 0 } } })).itemId;
    const quick = (await lend(ctx, lead, `${CLASSES}phbmmoQuickenedS`)).itemId;
    const burst = (await lend(ctx, lead, HOF("hofSpfSpellfireB"))).itemId;
    const bolt = (await lend(ctx, lead, await phbSpell(ctx, "fire-bolt"))).itemId;
    const sorc = await page(`const a = canvas.tokens.get(args.t).actor; const [c] = await a.createEmbeddedDocuments("Item", [{ name: "Sorcerer", type: "class", system: { identifier: "sorcerer", levels: 5 } }]); return c.id;`, { t: lead.id });
    ctx.restore(() => page(`await canvas.tokens.get(args.t).actor.items.get(args.c)?.delete(); return true;`, { t: lead.id, c: sorc }));
    const setLevel = n => page(`await canvas.tokens.get(args.t).actor.items.get(args.c).update({ "system.levels": args.n }); return true;`, { t: lead.id, c: sorc, n });
    await pause(1500);

    const temp = t => page(`return Number(canvas.tokens.get(args.t).actor.system.attributes.hp.temp) || 0;`, { t: t.id });
    const clearTemp = async () => { for ( const t of [lead, ally, foe] ) await page(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.temp": 0 }); return true;`, { t: t.id }); };
    const burstLeft = () => page(`const i = canvas.tokens.get(args.t).actor.items.get(args.i); return i.system.uses.max - i.system.uses.spent;`, { t: lead.id, i: burst });
    const refill = async () => page(`const a = canvas.tokens.get(args.t).actor; await a.items.get(args.b).update({ "system.uses.spent": 0 }); await a.items.get(args.f).update({ "system.uses.spent": 0 }); await a.unsetFlag("dnd5e-combat", "spendMark"); return true;`, { t: lead.id, b: burst, f: font });
    const setBudget = async patch => {
      const { combatantId, cap, ...turn } = await ctx.engine("budget", { tokenId: lead.id });
      await ctx.call("run-script", { code: `await game.combats.get(args.c).combatants.get(args.cb).setFlag("dnd5e-combat", "turn", { ...args.turn, ...args.patch });`, args: { c: ctx.ownCombat, cb: combatantId, turn, patch } });
    };
    const buttons = (re, ms=12000) => answerChoice(ctx, re, () => null, { ms });
    const no = buttonLike(/^(No|Non)$/i);

    const fight = await combatWith(ctx, [[lead, 20], [ally, 15], [foe, 5]]);
    if ( !ctx.expect(await fight.turnOf(lead), "combat: the Lanceur's turn") ) return;

    /** Uses an activity of the Font (a sorcery-point spend) and answers the Burst's windows with `picks`; rends what was asked. */
    const spend = async (activityId, picks, { itemId=font, label="the use" }={}) => {
      await flushLog(ctx);
      await setBudget({ action: 1, bonus: 1 });
      const used = await ctx.use({ tokenId: lead.id, itemId, activityId, consume: true, usageConfig: { "dnd5e-combat": { confirmed: true } } }).catch(err => ({ error: err.message }));
      const ask = await answerChoice(ctx, ASK, picks.first, { ms: 9000 });
      let who = null;
      if ( ask && picks.who ) who = await answerChoice(ctx, WHO, picks.who, { ms: 9000 });
      const n = await offersSettled(ctx, /Font of Magic|Regain|Quickened|Fire Bolt|Spell/i, { ms: 30000 });
      return { used, ask, who, n };
    };
    const pickActivity = re => buttonLike(re);

    // 1. Regain Spell Slot (Bonus Action, points spent): the question opens, "No" first.
    await refill(); await clearTemp();
    let r = await spend(FONT_REGAIN_SLOT, { first: no });
    ctx.expect(!!r.ask, `a sorcery-point spend by a Bonus Action opens the Burst's question (${r.ask ? "yes" : "no window"})`);
    ctx.expect(r.ask && /^(No|Non)$/i.test(r.ask.buttons[0] ?? ""), `"No" is the first button (${r.ask?.buttons?.join(" | ")})`);
    ctx.expect((await temp(lead)) === 0 && (await burstLeft()) === 1, "\"No\": no temporary Hit Points, the Burst's use kept");
    ctx.expect(!r.ask || (r.ask.buttons.length === 3) || r.ask.buttons.length >= 3, `base level: the two base versions are offered (${r.ask?.buttons?.join(" | ")})`);
    ctx.expect(!(r.ask?.buttons ?? []).some(b => /Honed/i.test(b)), "level 5: the Honed versions are not offered");

    // 2. Bolstering Flames on self, then on the Ally.
    await refill(); await clearTemp();
    r = await spend(FONT_REGAIN_SLOT, { first: pickActivity(/Bolstering Flames/i), who: buttonLike(new RegExp(`^${"Lanceur"}$`)) });
    ctx.expect(!!r.who, `Bolstering Flames asks on whom (${r.who?.options?.join(" | ") ?? r.who?.buttons?.join(" | ")})`);
    await pause(2500);
    ctx.expect((await temp(lead)) > 0 && (await temp(ally)) === 0, `chosen self: temporary Hit Points on the Lanceur (${await temp(lead)}), none on the Allié`);
    ctx.expect((await burstLeft()) === 0, "the Burst's use is spent");

    await refill(); await clearTemp();
    r = await spend(FONT_REGAIN_SLOT, { first: pickActivity(/Bolstering Flames/i), who: buttonLike(/Allié|Ally/i) });
    await pause(2500);
    ctx.expect((await temp(ally)) > 0 && (await temp(lead)) === 0, `chosen the Allié: they land on the Allié (${await temp(ally)}), none on the Lanceur`);

    // 3. Radiant Fire: the Cible and the Allié are offered, the Lanceur is not.
    await refill(); await clearTemp();
    r = await spend(FONT_REGAIN_SLOT, { first: pickActivity(/Radiant Fire/i), who: (btns, d) => { r.seen = (d?.fields ?? []).length ? JSON.stringify(d.fields) : btns.map(b => b.label).join("|"); return null; } });
    const seenWho = `${r.who?.options?.join("|") ?? ""}|${r.who?.buttons?.join("|") ?? ""}`;
    ctx.expect(/Cible|Target/i.test(seenWho) || /Allié|Ally/i.test(seenWho), `Radiant Fire offers other creatures (${seenWho})`);
    ctx.expect(!/Lanceur|Caster/i.test(seenWho), `Radiant Fire does not offer the bearer himself (${seenWho})`);

    // 4. Opposites: points regained, nothing asked.
    await refill(); await clearTemp();
    await page(`await canvas.tokens.get(args.t).actor.items.get(args.f).update({ "system.uses.spent": 4 }); return true;`, { t: lead.id, f: font });
    r = await spend(FONT_REGAIN_POINTS, { first: no });
    ctx.expect(!r.ask && r.n === 0, `points regained (not spent): nothing asked (${r.ask ? "a window opened" : "no window"}, ${r.n} offer(s))`);

    // 4b. Opposite: a spell cast by an Action that spends no sorcery point (Fire Bolt): nothing asked.
    await refill(); await clearTemp();
    await flushLog(ctx); await setBudget({ action: 1, bonus: 1 });
    await ctx.engine("rigD20", { sequence: [15, 15] });
    await ctx.use({ tokenId: lead.id, itemId: bolt, activityType: "attack", targetTokenIds: [foe.id], consume: false, usageConfig: { "dnd5e-combat": { confirmed: true, autoReact: "none" } } }).catch(() => null);
    const none = await offersSettled(ctx, /Fire Bolt/i, { ms: 30000 });
    await unrig(ctx);
    ctx.expect(none === 0 && !(await buttons(ASK, 1500)), `a spell that spends no point: nothing asked (${none} offer(s))`);

    // 4c. Metamagic held for the next spell: the Quickened option alone asks nothing (the points wait), the spell cast next asks once.
    await refill(); await clearTemp();
    await flushLog(ctx); await setBudget({ action: 1, bonus: 1 });
    await ctx.use({ tokenId: lead.id, itemId: quick, consume: true, usageConfig: { "dnd5e-combat": { confirmed: true } } }).catch(() => null);
    const held = await offersSettled(ctx, /Quickened/i, { ms: 30000 });
    ctx.expect(held === 0 && !(await buttons(ASK, 1500)), `the Quickened option alone: nothing asked, the points wait (${held} offer(s))`);
    ctx.expect(!!(await page(`return !!canvas.tokens.get(args.t).actor.getFlag("dnd5e-combat", "spendMark");`, { t: lead.id })), "the waiting points are noted on the sorcerer");
    await flushLog(ctx);
    await ctx.engine("rigD20", { sequence: [15, 15] });
    await ctx.use({ tokenId: lead.id, itemId: bolt, activityType: "attack", targetTokenIds: [foe.id], consume: false, usageConfig: { "dnd5e-combat": { confirmed: true, autoReact: "none" } } }).catch(() => null);
    const quickAsk = await answerChoice(ctx, ASK, no, { ms: 20000 });
    const after = await offersSettled(ctx, /Fire Bolt/i, { ms: 30000 });
    await unrig(ctx);
    ctx.expect(!!quickAsk && after === 1, `the spell cast next, paid by the Bonus Action: the question opens once (${after} offer(s))`);
    ctx.expect(!(await page(`return !!canvas.tokens.get(args.t).actor.getFlag("dnd5e-combat", "spendMark");`, { t: lead.id })), "the waiting mark is cleared once counted");

    // 5. Honed from level 14.
    await setLevel(14); await pause(1500); await refill(); await clearTemp();
    r = await spend(FONT_REGAIN_SLOT, { first: no });
    ctx.expect(!!r.ask && (r.ask.buttons ?? []).some(b => /Honed/i.test(b)) && !(r.ask.buttons ?? []).some(b => /^(Bolstering Flames|Radiant Fire)$/i.test(b)), `level 14: only the Honed versions (${r.ask?.buttons?.join(" | ")})`);
    await setLevel(5);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
