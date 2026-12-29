/**
 * Issue #461: a smite spell chosen on a hit is a spell being cast, so a hostile creature that sees the caster may answer with Counterspell.
 * The Paladin (world `dnd-6`) strikes the Bandit, lent Counterspell at will; Armor Class 1 (a hit) or 60 (a miss), the save DC 60 (failed)
 * or 0 (made). One combat per case, so that every Bonus Action and Reaction is whole.
 *  0. Control: Divine Smite used from the sheet offers Counterspell: range, sight, Reaction, hostility are right;
 *  1. offered on the hit, declined: the smite goes, slot and Bonus Action spent;
 *  2. taken after 6 seconds, save failed: no smite dice, the weapon's damage alone is applied, slot kept, Bonus
 *     Action and the Bandit's Reaction spent: the attack waited and was resolved;
 *  3. taken, save made: the smite goes, slot spent;
 *  4. free Divine Smite countered: its use is kept (owner's decision, 2026-12-22);
 *  5. Thunderous Smite countered: no Strength save, not Prone; 6. Ensnaring Strike countered: no save, no concentration;
 *  7. Lightning Arrow countered on a hit (the javelin's own damage, no burst), 8. on a miss (nothing at all);
 *  9. nobody answers: the window closes by itself and the smite goes; 10. a Blinded Bandit does not see the cast: no window.
 * `autoReact: false`: the runner declines reactions by default ("none"), here the windows must open.
 */
import { setSlots } from "../lib/arcana.mjs";
import { script, MODULE_ID, pause, keep, setActor, setCounterDc, lendCounterspell, lendPhb, freshFight, readState, answerWindows, knownWindows,
  cardsSince } from "../lib/smite-counter.mjs";

export default {
  name: "issue 461 — a smite spell chosen on a hit can be answered with Counterspell",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( ["Paladin", "Bandit"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Paladin, Bandit required: not applicable"); return; }
    const packs = await ctx.call("list-compendiums", {}).catch(() => null);
    if ( !JSON.stringify(packs ?? "").includes("dnd-players-handbook.spells") ) { ctx.log("Player's Handbook absent: not applicable"); return; }
    const pal = await ctx.token("Paladin");
    const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const home = await keep(ctx, pal);
    await keep(ctx, bandit);
    const divine = await ctx.itemId(pal.id, "divine-smite");
    const sword = await ctx.itemId(pal.id, "longsword");
    const javelin = await ctx.itemId(pal.id, "javelin");
    const spent0 = (await readState(ctx, pal, bandit, divine)).spent;
    const setSpent = spent => script(ctx, `await canvas.tokens.get(args.t).actor.items.get(args.i).update({ "system.uses.spent": args.n }); return true;`,
      { t: pal.id, i: divine, n: spent });
    ctx.restore(() => setSpent(spent0));
    const quantity = await script(ctx, `return canvas.tokens.get(args.t).actor.items.get(args.i).system.quantity;`, { t: pal.id, i: javelin });
    const setJavelins = n => script(ctx, `await canvas.tokens.get(args.t).actor.items.get(args.i).update({ "system.quantity": args.n }); return true;`,
      { t: pal.id, i: javelin, n });
    ctx.restore(() => setJavelins(quantity));
    for ( const status of ["prone", "restrained"] ) ctx.restore(() => ctx.removeStatusEffects(bandit, status));
    ctx.restore(() => ctx.call("set-status", { tokenId: bandit.id, statusId: "blinded", active: false }).catch(() => {}));
    ctx.restore(() => ctx.removeEffectsNamed(pal, /Concentrat/i));
    const counterspell = await lendCounterspell(ctx, bandit);
    for ( const spell of ["thunderous-smite", "ensnaring-strike", "lightning-arrow"] ) await lendPhb(ctx, pal, spell);

    const budget = token => ctx.engine("budget", { tokenId: token.id });

    /**
     * One attack until the smite window comes: `pick` in it, `counter` ("take", "decline" or null: no answer) in Counterspell's. Returns the
     * state before and after, the windows, the cards, the budgets and the resolution. A natural 20 hits Armor Class 60 and a natural 1 misses
     * Armor Class 1, and Lightning Arrow is offered either way: an attack whose outcome is not the one asked for is made again.
     */
    const strike = async ({ pick, slot="spell1", free=false, counter="take", dc=60, delay=0, hit=true, ranged=false }) => {
      await setCounterDc(ctx, bandit, counterspell, dc);
      await ctx.call("move-token", { tokenId: bandit.id, x: home.x + (ranged ? 4 : 1) * grid, y: home.y });
      for ( let n = 0; n < 6; n++ ) {
        await setActor(ctx, bandit, { "system.attributes.hp.max": 300, "system.attributes.hp.value": 300,
          "system.attributes.ac.calc": "flat", "system.attributes.ac.flat": hit ? 1 : 60 });
        await setSlots(ctx, pal, { spell1: 0, spell2: 0, ...(free ? {} : { [slot]: 3 }) });
        await setSpent(free ? 0 : 1);
        if ( ranged ) await setJavelins(10);
        await freshFight(ctx, [pal, bandit]);
        const before = await readState(ctx, pal, bandit, divine);
        const since = await ctx.lastMessageId();
        const known = await knownWindows(ctx);
        const started = Date.now();
        const using = ctx.use({ tokenId: pal.id, itemId: ranged ? javelin : sword, activityType: "attack", targetTokenIds: [bandit.id],
          usageConfig: { [MODULE_ID]: { autoReact: false, ...(ranged ? { attackMode: "thrown" } : {}) } } });
        const windows = await answerWindows(ctx, d => {
          const buttons = d.buttons ?? [];
          if ( d.counter ) return (counter === "take") ? buttons.find(b => b.action === "use0") : (counter === "decline") ? buttons.find(b => b.action === "none") : null;
          return buttons.find(b => pick.test(b.label ?? "")) ?? buttons.find(b => b.action === "none") ?? null;
        }, { known, delay, quietMs: counter ? 9000 : 18000 });
        const used = await using;
        const resolution = await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(err => ({ error: err.message }));
        await pause(2500);
        const cards = await cardsSince(ctx, since);
        const picked = windows.some(w => !w.counter && pick.test(w.pressed ?? ""));
        if ( !picked ) { ctx.log(`no smite window (${resolution.step ?? resolution.error}): once more`); continue; }
        const struck = resolution.targets?.find(t => t.name === bandit.name)?.hit;
        if ( (typeof struck === "boolean") && (struck !== hit) ) { ctx.log(`the attack ${struck ? "hit" : "missed"}, a ${hit ? "hit" : "miss"} was asked for: once more`); continue; }
        const r = { before, after: await readState(ctx, pal, bandit, divine), windows, cards, resolution, bonus: (await budget(pal))?.bonus,
          reaction: (await budget(bandit))?.reaction, offered: windows.some(w => w.counter) };
        ctx.log(`${Math.round((Date.now() - started) / 1000)} s; windows ${windows.map(w => `${w.title} [${w.pressed ?? "no answer"}]`).join(" | ")}; gate ${JSON.stringify(cards.gate?.dissipated ?? null)}; `
          + `damage ${JSON.stringify(cards.damage.map(d => d.formulas))}; HP ${before.hp} → ${r.after.hp}; bonus ${r.bonus}, reaction ${r.reaction}`);
        return r;
      }
      return null;
    };
    const part = async (name, options, check) => {
      const r = await strike(options);
      if ( !ctx.expect(!!r, `${name}: the smite was chosen on the outcome asked for (6 attacks at most)`) ) return;
      ctx.expect(!r.resolution.error, `${name}: the attack is resolved, nothing left hanging (${r.resolution.error ?? r.resolution.step})`);
      check(r, (ok, text) => ctx.expect(ok, `${name}: ${text}`));
    };
    const smiteOf = r => r.cards.damage.find(d => d.smite)?.smite ?? null;
    /** What every countered smite has in common. */
    const lost = (r, ok, slot="spell1") => {
      ok(r.offered && (r.cards.gate?.dissipated === true), `Counterspell offered and taken, the spell dissipated (${JSON.stringify(r.cards.gate)})`);
      ok(!smiteOf(r), "no smite on the damage roll");
      ok(r.after.spells[slot] === r.before.spells[slot], `slot kept (${r.before.spells[slot]} → ${r.after.spells[slot]})`);
      ok(r.bonus === 0, `Bonus Action lost (${r.bonus})`);
    };

    // 0. Control.
    await setCounterDc(ctx, bandit, counterspell, 60);
    await setSlots(ctx, pal, { spell1: 3 });
    await freshFight(ctx, [pal, bandit]);
    const known = await knownWindows(ctx);
    const using = ctx.use({ tokenId: pal.id, itemId: divine, targetTokenIds: [bandit.id], usageConfig: { [MODULE_ID]: { confirmed: true, autoReact: false } } });
    const control = await answerWindows(ctx, d => (d.buttons ?? []).find(b => b.action === "none"), { known });
    await using;
    ctx.expect(control.some(w => w.counter), `0. control, Divine Smite used from the sheet: Counterspell offered (${control.map(w => w.title).join(" | ") || "none"})`);

    const DIVINE = /(Divine Smite|Châtiment divin).*(level|niveau) 1/i;
    await part("1. declined", { pick: DIVINE, counter: "decline" }, (r, ok) => {
      ok(r.offered, "Counterspell offered on the hit");
      ok((smiteOf(r)?.formula === "2d8") && (r.after.spells.spell1 === 2) && (r.bonus === 0), `the smite goes: ${smiteOf(r)?.formula}, slot ${r.before.spells.spell1} → ${r.after.spells.spell1}, bonus ${r.bonus}`);
    });
    await part("2. countered after 6 s", { pick: DIVINE, delay: 6000 }, (r, ok) => {
      lost(r, ok);
      ok((r.cards.damage.length === 1) && (r.after.hp < r.before.hp), `the weapon's own damage is applied (HP ${r.before.hp} → ${r.after.hp})`);
      ok(r.reaction === 0, `the Bandit's Reaction is spent (${r.reaction})`);
    });
    await part("3. save made", { pick: DIVINE, dc: 0 }, (r, ok) => {
      ok(r.cards.gate?.dissipated === false, `the spell withstands (${JSON.stringify(r.cards.gate)})`);
      ok((smiteOf(r)?.formula === "2d8") && (r.after.spells.spell1 === 2), `the smite goes: ${smiteOf(r)?.formula}, slot ${r.before.spells.spell1} → ${r.after.spells.spell1}`);
    });
    await part("4. free use countered", { pick: /(Divine Smite|Châtiment divin).*(free|gratuit)/i, free: true }, (r, ok) => {
      lost(r, ok);
      ok(r.after.spent === 0, `the free use is kept (spent ${r.after.spent})`);
    });
    await part("5. Thunderous Smite countered", { pick: /(Thunderous Smite|tonnerre).*(level|niveau) 1/i }, (r, ok) => {
      lost(r, ok);
      ok(!r.cards.smiteSave && !r.after.statuses.includes("prone"), "no Strength save, not Prone");
    });
    await part("6. Ensnaring Strike countered", { pick: /(Ensnaring Strike|piégeuse).*(level|niveau) 1/i }, (r, ok) => {
      lost(r, ok);
      ok(!r.cards.smiteSave && !r.after.concentrating && !r.after.statuses.includes("restrained"), "no save, no concentration, not Restrained");
    });
    const ARROW = /(Lightning Arrow|foudre).*(level|niveau) 3/i;
    await part("7. Lightning Arrow countered on a hit", { pick: ARROW, slot: "spell3", ranged: true }, (r, ok) => {
      lost(r, ok, "spell3");
      ok((r.cards.damage.length === 1) && (r.after.hp < r.before.hp), `the javelin's own damage, no burst (${JSON.stringify(r.cards.damage.map(d => d.formulas))})`);
    });
    await part("8. Lightning Arrow countered on a miss", { pick: ARROW, slot: "spell3", ranged: true, hit: false }, (r, ok) => {
      lost(r, ok, "spell3");
      ok(!r.cards.damage.length && (r.after.hp === r.before.hp), `no damage at all (HP ${r.before.hp} → ${r.after.hp})`);
    });
    await part("9. nobody answers", { pick: DIVINE, counter: null }, (r, ok) => {
      ok(r.offered && !r.cards.gate, "Counterspell offered, not taken");
      ok((smiteOf(r)?.formula === "2d8") && (r.after.spells.spell1 === 2), `the smite goes: ${smiteOf(r)?.formula}, slot ${r.before.spells.spell1} → ${r.after.spells.spell1}`);
    });
    await ctx.call("set-status", { tokenId: bandit.id, statusId: "blinded", active: true });
    await part("10. a Blinded Bandit", { pick: DIVINE }, (r, ok) => {
      ok(!r.offered, "does not see the cast: Counterspell not offered");
      ok(smiteOf(r)?.formula === "2d8", `the smite goes (${smiteOf(r)?.formula})`);
    });
  }
};
