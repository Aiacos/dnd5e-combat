/**
 * Heroes of Faerun F4, step 2: Moon's Inspiration, Inspired Eclipse (`moons-inspiration`, premium module `dnd-heroes-faerun` 2.1.1), brick
 * `afterItem`. « Arène de test »: the Clerc stands in for the bard (Bardic Inspiration and Moon's Inspiration lent), the Paladin is inspired.
 * Terms: right after the Bonus Action that gives a Bardic Inspiration die, the bard may become Invisible and teleport up to 30 feet; the
 * Invisibility ends at the start of his next turn, or when he makes an attack roll, deals damage or casts a spell.
 *  - the die given (Bonus Action): the Eclipse question opens, "No" first; "No": nothing; yes: the bard alone is Invisible (not the Paladin);
 *  - the Eclipse names a 30-foot teleport the Core validates: a spot 20 feet away accepted, 60 feet refused;
 *  - opposites: another item used (Second Wind) opens nothing; another activity of Bardic Inspiration (Regain Inspiration) opens nothing; in a
 *    combat the cost really paid is read from the spending recorded on the card: a die paid by an Action opens nothing; the die given through the
 *    test-aid window (the Core's §113) is charged a Bonus Action by the Core and so IS offered; out of combat the declared Bonus Action counts;
 *  - each « nothing » is read on the engine's own line « after <item>: N offer(s) asked », not on a delay;
 *  - the Invisibility ends at the start of the bard's next turn; a spell cast ends it at once; a move does not.
 * Not played: the aim of the teleport itself (a click on the canvas), Lunar Vitality, Shadow of the New Moon.
 * Restores: lent items, effects, positions, Hit Points, combat.
 */
import { answerChoice, buttonLike, lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes, combatWith, phbSpell } from "../lib/faerun-f3.mjs";
import { flushLog, offersSettled, whyNot } from "../lib/faerun-f4.mjs";

const MODULE_ID = "dnd5e-combat";
const CLASSES = "Compendium.dnd-players-handbook.classes.Item.";

export default {
  name: "faerun F4 — Moon's Inspiration: Inspired Eclipse after a Bardic Inspiration die (afterItem)",

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const { tokens } = await ctx.scene();
    if ( ["Clerc", "Paladin"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Clerc, Paladin required: not applicable"); return; }
    const bard = await ctx.token("Clerc"); const pal = await ctx.token("Paladin");
    const grid = await ctx.gridSize();
    const page = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    for ( const t of [bard, pal] ) {
      const h = { ...(await ctx.position(t)), hp: await ctx.hp(t) };
      ctx.restore(async () => { await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {}); await ctx.setHp(t, h.hp).catch(() => {}); });
    }
    const { before: fixes0 } = await ctx.engine("setting", { key: "dataFixes", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "dataFixes", value: fixes0 }));
    const origin = await ctx.position(bard);
    const clean = async () => { for ( const t of [bard, pal] ) { await ctx.removeStatusEffects(t, "invisible").catch(() => {}); await ctx.removeEffectsNamed(t, /Invisible|Inspired/i).catch(() => {}); } };
    ctx.restore(clean);

    const inspiration = (await lend(ctx, bard, `${CLASSES}phbbrdBardicInsp`, { system: { uses: { max: "4", spent: 0 } } })).itemId;
    const moons = (await lend(ctx, bard, HOF("hofComMoonsInspi"))).itemId;
    await pause(1500);
    const invisible = t => page(`return canvas.tokens.get(args.t).actor.statuses.has("invisible");`, { t: t.id });
    const say = async (activityId, pick, { ms=12000, usageConfig=undefined }={}) => {
      const used = await ctx.use({ tokenId: bard.id, itemId: inspiration, activityId, targetTokenIds: [pal.id], consume: false, ...(usageConfig ? { usageConfig } : {}) }).catch(err => ({ error: err.message }));
      const asked = await answerChoice(ctx, /Moon's Inspiration|Inspiration lunaire/i, pick, { ms });
      await pause(2500);
      return { used, asked };
    };

    // The Inspire activity out of combat (the Bonus Action is read from the activity), then in combat on the bard's turn.
    let r = await say("dnd5eactivity000", buttonLike(/^(No|Non)$/i));
    ctx.expect(!!r.used?.usageMessageId, `the die is given (${r.used?.error ?? "card made"})`);
    ctx.expect(!!r.asked, "right after the die, the Eclipse question opens");
    ctx.log(`question: ${JSON.stringify({ text: r.asked?.text?.slice(0, 220), buttons: r.asked?.buttons })}`);
    ctx.expect(!(await invisible(bard)) && !(await invisible(pal)), "\"No\": nobody is Invisible");

    await clean();
    r = await say("dnd5eactivity000", buttonLike(/Yes|Oui/i));
    ctx.expect(!!r.asked, "Eclipse asked again");
    ctx.expect(await invisible(bard), "yes: the bard is Invisible");
    ctx.expect(!(await invisible(pal)), "the Paladin who got the die is not Invisible (the Eclipse names the bard alone)");

    // Opposite: another item used (Second Wind, a Bonus Action too) opens nothing. (The other activity of Bardic Inspiration is a pure-test case.)
    await clean();
    await lend(ctx, bard, `${CLASSES}phbftrSecondWind`);
    await flushLog(ctx);
    await ctx.use({ tokenId: bard.id, identifier: "second-wind", consume: false }).catch(err => ctx.log(`second wind: ${err.message}`));
    let settled = await offersSettled(ctx, /Second Wind|Second souffle/i);
    const other = await answerChoice(ctx, /Moon's Inspiration|Inspiration lunaire/i, null, { ms: 1500 });
    ctx.expect(settled === 0 && !other && !(await invisible(bard)), `another item (Second Wind): no Eclipse question (${settled} offer asked)`);

    // Another activity of Bardic Inspiration (Regain Inspiration, usable once some uses are spent): the rule names the « Inspire » activity only.
    // It may not be usable in this setup (its level): then the `used` filter is covered by the pure tests only, and the log says why.
    const activities = await page(`const i = canvas.tokens.get(args.t).actor.items.get(args.i); return i.system.activities.contents.map(a => ({ id: a.id, name: a.name, type: a.type, level: a.visibility?.level ?? null, can: a.canUse ?? null }));`, { t: bard.id, i: inspiration });
    ctx.log(`activities of Bardic Inspiration: ${JSON.stringify(activities)}`);
    const regain = (activities ?? []).find(x => /Regain|Récupérer/i.test(x.name ?? ""))?.id ?? null;
    if ( regain ) {
      await page(`await canvas.tokens.get(args.t).actor.items.get(args.i).update({ "system.uses.spent": 2 }); return true;`, { t: bard.id, i: inspiration });
      await flushLog(ctx);
      const used = await ctx.use({ tokenId: bard.id, itemId: inspiration, activityId: regain, consume: false }).catch(err => ({ error: err.message }));
      ctx.log(`regain: ${JSON.stringify(used)}`);
      if ( used?.usageMessageId ) {
        settled = await offersSettled(ctx, /Bardic Inspiration|Inspiration bardique/i, { ms: 15000 });
        const asked = await answerChoice(ctx, /Moon's Inspiration|Inspiration lunaire/i, null, { ms: 1500 });
        ctx.expect(settled === 0 && !asked, `Regain Inspiration (another activity of the item): no Eclipse question (${settled} offer asked)`);
      }
      else ctx.log("NOT PLAYED: Regain Inspiration cannot be used here (its level); the `used` filter is covered by the pure tests only");
      await page(`await canvas.tokens.get(args.t).actor.items.get(args.i).update({ "system.uses.spent": 0 }); return true;`, { t: bard.id, i: inspiration });
    }
    else ctx.log("NOT PLAYED: Regain Inspiration is not among the activities of Bardic Inspiration here (the `used` filter is covered by the pure tests only)");

    // The 30-foot teleport the Core validates.
    const near = { x: origin.x + (4 * grid), y: origin.y + (2 * grid) };
    const far = { x: origin.x + (12 * grid), y: origin.y + (2 * grid) };
    const ok = await ctx.engine("teleport", { tokenId: bard.id, itemId: moons, x: near.x, y: near.y }).catch(err => ({ error: err.message }));
    ctx.log(`teleport 20 ft: ${JSON.stringify(ok)}`);
    ctx.expect(ok?.accepted === true, `a spot about 20 feet away is accepted (${JSON.stringify(ok?.error ?? ok?.accepted)})`);
    const refused = await ctx.engine("teleport", { tokenId: bard.id, itemId: moons, x: far.x, y: far.y }).catch(err => ({ error: err.message }));
    ctx.expect(refused?.accepted === false, `a spot 60 feet away is refused (${JSON.stringify(refused?.error ?? refused?.accepted)})`);
    await ctx.call("move-token", { tokenId: bard.id, x: origin.x, y: origin.y, elevation: origin.elevation });

    // The Invisibility, in combat on the bard's own turn: a move does not end it, a spell does, the start of his next turn does.
    await clean();
    const fight = await combatWith(ctx, [[bard, 20], [pal, 10]]);
    ctx.expect(await fight.turnOf(bard), "combat: the bard's turn");
    // The cost really paid, read on the card: the die paid by an Action (the cost forced at the use) is not « given by a Bonus Action ».
    await flushLog(ctx);
    const paidByAction = await ctx.use({ tokenId: bard.id, itemId: inspiration, activityId: "dnd5eactivity000", targetTokenIds: [pal.id], consume: false,
      usageConfig: { [MODULE_ID]: { cost: "action" } } }).catch(err => ({ error: err.message }));
    settled = await offersSettled(ctx, /Bardic Inspiration|Inspiration bardique/i, { ms: 20000 });
    const askedAction = await answerChoice(ctx, /Moon's Inspiration|Inspiration lunaire/i, null, { ms: 1500 });
    ctx.log(`paid by an Action: ${JSON.stringify({ used: paidByAction?.usageMessageId ?? paidByAction?.error, settled, why: await whyNot(ctx) })}`);
    ctx.expect(!!paidByAction?.usageMessageId && settled === 0 && !askedAction && !(await invisible(bard)), `a die paid by an Action: no Eclipse question (${settled} offer asked)`);
    r = await say("dnd5eactivity000", buttonLike(/Yes|Oui/i));
    ctx.expect(await invisible(bard), "in combat: Invisible after the Eclipse");
    await ctx.call("move-token", { tokenId: bard.id, x: origin.x + grid, y: origin.y, elevation: origin.elevation });
    await pause(1500);
    ctx.expect(await invisible(bard), "a move does not end the Invisibility");
    ctx.expect(await fight.turnOf(pal), "the Paladin's turn");
    await pause(1500);
    ctx.expect(await invisible(bard), "still Invisible on the Paladin's turn");
    ctx.expect(await fight.turnOf(bard), "the bard's next turn");
    await pause(2000);
    ctx.expect(!(await invisible(bard)), "at the start of the bard's next turn the Invisibility is gone");

    // The bard's second turn, a fresh Bonus Action: Invisible again, then a spell ends it at once.
    r = await say("dnd5eactivity000", buttonLike(/Yes|Oui/i));
    ctx.expect(await invisible(bard), "second turn: Invisible once more, for the spell test");
    const guidance = await phbSpell(ctx, "guidance");
    if ( ctx.expect(!!guidance, "Guidance found in the Player's Handbook") ) {
      const spell = (await lend(ctx, bard, guidance)).itemId;
      await ctx.use({ tokenId: bard.id, itemId: spell, targetTokenIds: [pal.id], consume: false }).catch(err => ctx.log(`guidance: ${err.message}`));
      await pause(3000);
      ctx.expect(!(await invisible(bard)), "casting a spell ends the Invisibility at once");
    }

    // The die given through the test-aid window (the Core's §113: the bard uses his Bardic Inspiration on another creature's check): the Core charges
    // it a Bonus Action too, so by the sheet's reading (the use paid by a Bonus Action) the Eclipse is offered. Played on the bard's third turn.
    await clean();
    ctx.expect(await fight.turnOf(pal), "the Paladin's turn (before the test aid)");
    ctx.expect(await fight.turnOf(bard), "the bard's third turn");
    await flushLog(ctx);
    const aid = ctx.engine("skillAid", { tokenId: pal.id, helperTokenId: bard.id, kind: "inspiration", skill: "ath" }).catch(err => ({ error: err.message }));
    const askedAid = await answerChoice(ctx, /Moon's Inspiration|Inspiration lunaire/i, buttonLike(/^(No|Non)$/i), { ms: 14000 });
    ctx.log(`test aid: ${JSON.stringify({ aid: await aid, asked: !!askedAid })}`);
    settled = await offersSettled(ctx, /Bardic Inspiration|Inspiration bardique/i, { ms: 25000 });
    ctx.expect(settled === 1 && !!askedAid, `a die given through the test-aid window is paid by a Bonus Action by the Core: the Eclipse is offered (${settled} offer asked)`);
  }
};
