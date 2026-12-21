/**
 * Heroes of Faerun F7, brick 2: the maximum of the damage dice (step `maximize`, asked BEFORE the roll, once the roll's parts are final).
 * Arène de test (Guerrier, Zombi); premium module `dnd-heroes-faerun` 2.1.1.
 *  - Boon of Exquisite Radiance (`boon-of-exquisite-radiance`), Guiding Bolt (4d6 radiant): « yes » -> every die at its maximum (24 exactly), the
 *    use spent, one question; the same use spent: no question and the dice are not maximised; « no »: no maximum, the use kept; a Critical Hit
 *    (8d6): 48 exactly; a spell with no radiant die (Fire Bolt): no question.
 *  - Boon of Poison Mastery (`boon-of-poison-mastery`), a Greatsword coated with Standard Poison (1d4 poison next to 2d6 slashing): « yes » -> only
 *    the poison die at its maximum (4), the slashing roll is left alone; the use spent (once per turn): the second coated hit asks nothing; « no »:
 *    normal dice; an uncoated hit (no poison die): no question.
 * Every outcome is read on the damage message's rolls (`options["dnd5e-combat"].maximized`, each die's result). The d20 are forced (`rigD20`);
 * absence checks wait for the damage message of the hit itself, never for a delay. Restores: lent items, the coating, Hit Points, settings.
 */
import { lend } from "../lib/arcana.mjs";
import { HOF, hasHeroes, phbSpell, watchWindows, unrig, pause } from "../lib/faerun-f3.mjs";

const MODULE_ID = "dnd5e-combat";
const EXQ = "4npDTQpGxwCS7znc";
const PSN = "oEiAtymK7ck3rx3b";
const POISON = "Compendium.dnd-players-handbook.equipment.Item.phbagPoisonBasic";

export default {
  name: "faerun F7 — maximum of the damage dice: Boon of Exquisite Radiance (whole roll), Boon of Poison Mastery (poison dice only)",

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const { tokens } = await ctx.scene();
    if ( !["Guerrier", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Guerrier or Zombi absent: not applicable"); return; }
    const [fighter, zombi] = await Promise.all(["Guerrier", "Zombi"].map(n => ctx.token(n)));
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 20000, args, code }))?.result;
    const g = await ctx.gridSize();
    const at = await ctx.position(fighter);
    await ctx.stage({ tokens: { Zombi: [at.x + g, at.y] } });
    const hpF = await ctx.hp(fighter), hpZ = await ctx.hp(zombi);
    ctx.restore(async () => { await ctx.setHp(fighter, hpF); await ctx.setHp(zombi, hpZ); await unrig(ctx); });
    const atCost = await ctx.engine("setting", { key: "successAtCost" });
    ctx.restore(() => ctx.engine("setting", { key: "successAtCost", value: atCost.before }));
    await ctx.engine("setting", { key: "successAtCost", value: false });

    const exq = (await lend(ctx, fighter, HOF("hofBoonofExquisi"))).itemId;
    const psn = (await lend(ctx, fighter, HOF("hofBoonofPoisonM"))).itemId;
    const bolt = (await lend(ctx, fighter, await phbSpell(ctx, "guiding-bolt"))).itemId;
    const fire = (await lend(ctx, fighter, await phbSpell(ctx, "fire-bolt"))).itemId;
    const poison = (await lend(ctx, fighter, POISON)).itemId;
    const sword = await ctx.itemId(fighter.id, "greatsword");
    ctx.restore(() => script(`const i = canvas.tokens.get(args.t).actor.items.get(args.i); await i?.unsetFlag(args.m, "coating"); return true;`, { t: fighter.id, i: sword, m: MODULE_ID }));

    /** The uses an offer reads: the activity's own when it has some, else its item's. */
    const left = (itemId, activityId) => script(`const it = canvas.tokens.get(args.t).actor.items.get(args.i); const a = it.system.activities.get(args.a);
      const own = a.uses; return (own && (own.max !== "") && (own.max != null)) ? Number(own.value) : Number(it.system.uses.value);`, { t: fighter.id, i: itemId, a: activityId });
    const reset = (itemId, activityId) => script(`const it = canvas.tokens.get(args.t).actor.items.get(args.i); await it.system.activities.get(args.a).update({ "uses.spent": 0 });
      if ( it.system.uses?.max ) await it.update({ "system.uses.spent": 0 }); return true;`, { t: fighter.id, i: itemId, a: activityId });
    const rig = (face, count) => ctx.engine("rigD20", { face, count });
    const coat = async () => {
      const used = await ctx.use({ tokenId: fighter.id, itemId: poison, activityId: "dasCoatWeapon000", consume: false, targetTokenIds: [],
        usageConfig: { [MODULE_ID]: { confirmed: true, autoReact: "none", coatItem: sword } } }).catch(err => ({ error: err.message }));
      if ( used.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      await pause(800);
      return script(`return canvas.tokens.get(args.t).actor.items.get(args.i).getFlag(args.m, "coating") ?? null;`, { t: fighter.id, i: sword, m: MODULE_ID });
    };
    /**
     * One attack at the Zombi until it hits (the d20 forced to `face`, two draws in case of advantage). `answer`: the label looked for in the
     * question, or null to leave it. Rends the windows about the maximum, and the damage rolls, as the messages show them.
     */
    const strike = async (itemId, { face=15, answer=null, sequence=null }={}) => {
      for ( let i = 0; i < 8; i++ ) {
        await ctx.setHp(zombi, hpZ);
        if ( sequence ) await ctx.engine("rigD20", { sequence }); else await rig(face, 2);
        const watch = watchWindows(ctx, (w, buttons) => /maximum/i.test(`${w.title} ${w.text}`) && answer ? (buttons.find(b => answer.test(b.label ?? ""))?.action ?? null) : null);
        const used = await ctx.use({ tokenId: fighter.id, itemId, activityType: "attack", consume: false, targetTokenIds: [zombi.id],
          usageConfig: { [MODULE_ID]: { confirmed: true, autoReact: "none" } } }).catch(err => ({ error: err.message }));
        const r = used.usageMessageId ? await ctx.settle(used.usageMessageId, { timeoutMs: 40000 }).catch(() => null) : null;
        const hit = r?.targets?.[0]?.hit === true;
        let rolls = [];
        for ( let k = 0; hit && (k < 20) && !rolls.length; k++ ) {
          const damage = (await ctx.messagesSince(used.usageMessageId)).filter(m => m.type === "damage");
          for ( const m of damage ) {
            rolls.push(...((await script(`return (game.messages.get(args.id)?.rolls ?? []).map(r => ({ type: r.options?.type ?? null, total: r.total, formula: r.formula,
              maximized: r.options?.[args.m]?.maximized ?? null, maxTotal: Roll.create(r.formula).evaluateSync({ maximize: true }).total, dice: r.dice.map(d => ({ faces: d.faces, number: d.number, results: d.results.map(x => x.result) })) }));`, { id: m.id, m: MODULE_ID })) ?? []));
          }
          if ( !rolls.length ) await pause(500);
        }
        const windows = (await watch.stop()).filter(w => /maximum/i.test(`${w.title} ${w.text}`));
        await unrig(ctx);
        if ( hit ) return { windows, rolls };
      }
      return { windows: [], rolls: [], missed: true };
    };
    const allMax = roll => roll.dice.every(d => d.results.every(x => x === d.faces));
    const radiant = s => s.rolls.find(r => r.type === "radiant");

    // The engine reads both boons as declarations (identified from their source) and builds the dialog class for their holder.
    const probe = await script(`
      const actor = canvas.tokens.get(args.t).actor;
      const { declarationsOf } = await import("/modules/dnd5e-combat/scripts/adapter/engine/triggers.mjs");
      const { maximizeDialogConfig } = await import("/modules/dnd5e-combat/scripts/adapter/damage/maximize.mjs");
      return { declarations: declarationsOf(actor).filter(d => d.do.some(s => s.type === "maximize")).map(d => d.identifier),
        config: !!maximizeDialogConfig(null, actor) };`, { t: fighter.id });
    ctx.log(`probe: ${JSON.stringify(probe)}`);
    ctx.expect(probe?.declarations?.length === 2 && probe.config === true, `the engine sees both maximize declarations (${JSON.stringify(probe)})`);

    // ---- Boon of Exquisite Radiance ----
    let s = await strike(bolt, { answer: /maximum/i });
    ctx.expect(!s.missed && s.windows.length === 1, `Exquisite Radiance: Guiding Bolt asks once (${s.windows.length} question(s))`);
    ctx.expect(/radiant/i.test(s.windows[0]?.text ?? "") === false && /maximum/i.test(s.windows[0]?.text ?? ""), "the question names the maximum (whole roll)");
    ctx.expect(radiant(s)?.total === 24 && allMax(radiant(s)), `« yes »: 4d6 radiant = exactly 24 (${radiant(s)?.total}, ${radiant(s)?.formula})`);
    ctx.expect(radiant(s)?.maximized === "Boon of Exquisite Radiance", `the roll says it was maximised by the boon (${radiant(s)?.maximized})`);
    ctx.expect((await left(exq, EXQ)) === 0, `the use is spent (${await left(exq, EXQ)} left)`);

    s = await strike(bolt, { answer: /maximum/i });
    ctx.expect(!s.missed && s.windows.length === 0, `the use spent: a second Guiding Bolt asks nothing (${s.windows.length} question(s))`);
    ctx.expect(!!radiant(s) && !radiant(s).maximized, "the second roll is not maximised");

    await reset(exq, EXQ);
    s = await strike(bolt, { answer: /roll normally|normal/i });
    ctx.expect(!s.missed && s.windows.length === 1, `« no »: the question is asked (${s.windows.length})`);
    ctx.expect(!!radiant(s) && !radiant(s).maximized, "« no »: the dice are rolled, not maximised");
    ctx.expect((await left(exq, EXQ)) === 1, `« no »: the use is kept (${await left(exq, EXQ)} left)`);

    s = await strike(bolt, { face: 20, answer: /maximum/i });
    ctx.expect(!s.missed && radiant(s)?.dice?.[0]?.number === 8, `Critical Hit: the dice are doubled (${radiant(s)?.formula})`);
    ctx.expect(radiant(s)?.total === 48 && allMax(radiant(s)), `Critical Hit, « yes »: all 8d6 at their maximum = 48 (${radiant(s)?.total})`);

    await reset(exq, EXQ);
    s = await strike(fire, { answer: /maximum/i });
    ctx.expect(!s.missed && s.rolls.length > 0 && s.windows.length === 0, `Fire Bolt (no radiant die): damage rolled, no question (${s.rolls.length} roll(s), ${s.windows.length} question(s))`);
    ctx.expect((await left(exq, EXQ)) === 1, "Fire Bolt: the use is kept");

    // ---- Boon of Poison Mastery ----
    await reset(psn, PSN);
    ctx.expect(!!(await coat()), "the Greatsword is coated with Standard Poison");
    s = await strike(sword, { answer: /maximum/i });
    const poisonRoll = s.rolls.find(r => r.type === "poison");
    const slash = s.rolls.find(r => r.type === "slashing");
    ctx.expect(!s.missed && s.windows.length === 1 && /poison/i.test(s.windows[0]?.text ?? ""), `Poison Mastery: one question, naming poison (${s.windows.map(w => w.text).join(" | ")})`);
    ctx.expect(poisonRoll?.total === 4 && allMax(poisonRoll), `« yes »: the 1d4 poison die is at 4 (${poisonRoll?.total})`);
    ctx.expect(!!slash && !slash.maximized, "the slashing roll is not maximised (only the poison dice)");
    ctx.expect((await left(psn, PSN)) === 0, `the use is spent (${await left(psn, PSN)} left)`);

    ctx.expect(!!(await coat()), "coated again");
    s = await strike(sword, { answer: /maximum/i });
    ctx.expect(!s.missed && !!s.rolls.find(r => r.type === "poison") && s.windows.length === 0, `once per turn: the second coated hit asks nothing (${s.windows.length})`);
    ctx.expect(!s.rolls.find(r => r.type === "poison")?.maximized, "the second poison die is not maximised");

    await reset(psn, PSN);
    ctx.expect(!!(await coat()), "coated for the « no » case");
    s = await strike(sword, { answer: /roll normally|normal/i });
    ctx.expect(!s.missed && s.windows.length === 1 && !!s.rolls.find(r => r.type === "poison") && !s.rolls.find(r => r.type === "poison").maximized, "« no »: asked, poison die rolled normally");
    ctx.expect((await left(psn, PSN)) === 1, "« no »: the use is kept");

    s = await strike(sword, { answer: /maximum/i });
    ctx.expect(!s.missed && s.rolls.length > 0 && !s.rolls.find(r => r.type === "poison") && s.windows.length === 0, `no poison die (uncoated Greatsword): damage rolled, no question (${s.windows.length})`);

    // ---- Dice carried by a flavour inside another part (an Active Effect on the weapon damage bonus) ----
    const effectOn = value => script(`const a = canvas.tokens.get(args.t).actor;
      const [e] = await a.createEmbeddedDocuments("ActiveEffect", [{ name: "F7 test bonus", changes: [{ key: "system.bonuses.mwak.damage", mode: 2, value: args.value }] }]);
      return e.id;`, { t: fighter.id, value });
    const effectOff = id => script(`await canvas.tokens.get(args.t).actor.effects.get(args.id)?.delete(); return true;`, { t: fighter.id, id });
    const lowDice = [15, 15, 1, 1, 1, 1, 1, 1, 1, 1];   // the attack, then every damage die that is rolled shows its lowest face
    // Exquisite Radiance, Divine Favor style: 1d4[radiant] in a slashing part. The question comes, every die of the roll goes to its maximum.
    await reset(exq, EXQ);
    let fx = await effectOn("2d8 + 1d4[radiant]");
    s = await strike(sword, { answer: /maximum/i, sequence: lowDice });
    await effectOff(fx);
    let main = s.rolls.find(r => r.type === "slashing");
    ctx.expect(!s.missed && /\[radiant\]/i.test(main?.formula ?? ""), `the weapon roll carries the flavoured die (${main?.formula})`);
    ctx.expect(s.windows.length === 1 && /maximum/i.test(s.windows[0]?.text ?? ""), `a radiant die inside a slashing part: the Exquisite question is asked (${s.windows.length})`);
    const plain8 = main?.dice?.find(d => d.faces === 8 && d.number === 2);
    ctx.expect(!!main && !!plain8 && main.dice.some(d => d.faces === 4) && allMax(main), `every die of the roll, the plain 2d8 and the radiant d4 included, is at its maximum (${JSON.stringify(main?.dice?.map(d => d.results))})`);
    ctx.expect(main?.total === main?.maxTotal, `the total is the exact maximum (${main?.total} of ${main?.maxTotal})`);
    ctx.expect((await left(exq, EXQ)) === 0, "its use is spent");

    // Poison Mastery with 2d6[poison] in a slashing part: only those dice, the sword's are rolled normally.
    await reset(psn, PSN);
    fx = await effectOn("2d8 + 2d10[poison]");
    s = await strike(sword, { answer: /maximum/i, sequence: lowDice });
    await effectOff(fx);
    main = s.rolls.find(r => r.type === "slashing");
    const flavoured = main?.dice?.find(d => d.faces === 10);
    ctx.expect(!s.missed && s.windows.length === 1 && /poison/i.test(s.windows[0]?.text ?? ""), `a poison die inside a slashing part: the Poison Mastery question is asked (${s.windows.length})`);
    ctx.expect(flavoured?.number === 2 && flavoured.results.every(x => x === 10), `the 2d10[poison] dice are at 10 (${JSON.stringify(flavoured?.results)})`);
    const plain = main?.dice?.find(d => d.faces === 8 && d.number === 2);
    ctx.expect(!!plain && plain.results.every(x => x < 8), `the plain 2d8 dice are rolled, not maximised (${JSON.stringify(plain?.results)})`);
    ctx.expect((await left(psn, PSN)) === 0, "its use is spent");

    // Both boons on one roll: radiant and poison flavoured dice. Exquisite first (yes) takes every die; Poison Mastery has nothing left and is not offered.
    await reset(exq, EXQ); await reset(psn, PSN);
    fx = await effectOn("2d8 + 1d4[radiant] + 1d4[poison]");
    s = await strike(sword, { answer: /maximum/i, sequence: lowDice });
    await effectOff(fx);
    ctx.expect(!s.missed && s.windows.length === 1, `two boons, one roll: a single question (${s.windows.length}), the dice left to Poison Mastery are none`);
    ctx.expect((await left(exq, EXQ)) === 0 && (await left(psn, PSN)) === 1, `Exquisite spent, Poison Mastery kept (${await left(exq, EXQ)}, ${await left(psn, PSN)})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
