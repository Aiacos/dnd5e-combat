/**
 * Heroes of Faerun F7, brick 1: Spellfire Burst and Honed Spellfire (`spellfire-burst`, premium module `dnd-heroes-faerun` 2.1.1),
 * brick `afterItem.spends` (sorcery points) and the `selfOrCreature` target. "Arène des sorts", a combat with the Lanceur first.
 * The Lanceur stands for the sorcerer (Font of Magic with 10 points, Quickened Spell, Fire Bolt and Spellfire Burst lent, spell
 * slots set, a Sorcerer class of level 13, Charisma 14), the Allié stands 2 squares away, the Cible 4 squares away, the Cible
 * lointaine 30 squares away. Activities are found by id (their names are read from the lent item, so a French world plays
 * the same).
 *  - Regain Spell Slot (Bonus Action, points spent): the question opens, "No" first, the two base versions only (level 13); "No":
 *    nothing given, the use kept;
 *  - Bolstering Flames asks WHO: the Lanceur himself, the Allié, the Cible and the other creatures in range, NOT the Cible
 *    lointaine (60 feet and more); chosen self: 1d4 + Cha temporary Hit Points (exact bounds), the Burst's use spent; chosen the
 *    Allié: they land on the Allié;
 *  - Radiant Fire asks a creature: the Cible and the Allié are offered, never the Lanceur; it rolls 1d4 and the total is what the
 *    Cible loses. Its type is the FIRST of the two (fire): dnd5e rolls a damage activity itself (core/engine/action.mjs, plan
 *    "system") and the Core's damage type window (Core#356) is not asked for it, so "fire or radiant at the player's choice" is not
 *    carried (partial; read on the bench);
 *  - the spell's own target may be named: Quickened Spell then Fire Bolt on the Cible, Radiant Fire offers the Cible;
 *  - once per turn: a second spend in the same turn finds the use spent, nothing is asked; the use comes back with the next turn
 *    and is asked again;
 *  - a spend outside the bearer's own turn (the Allié's turn) asks nothing, the points being really spent;
 *  - Metamagic held for the next spell: the Quickened option alone asks nothing, the points wait on its card; the spell cast right
 *    after it (no wait between the two uses) asks once; a held option does not carry over to another turn; a held option REFUNDED
 *    (dnd5e's refund) leaves nothing behind: the next spell asks nothing;
 *  - opposites: points regained (Regain Sorcery Points) and a spell that spends none (Fire Bolt) ask nothing;
 *  - level 14: only the two Honed versions (1d4 + Cha + sorcerer levels temporary Hit Points; 1d8 damage);
 *  - each "nothing" is read on the engine's own line "after <item>: N offer(s) asked" or on a window that never comes, not on a
 *    delay alone.
 * Not played: a Reaction spend (Bend Luck: the unit tests); Seeking Spell and Transmuted Spell (partial); the point spent by
 * Empowered Spell's reroll (wired, not played); Careful Spell with an area spell; the choice between fire and radiant (not asked,
 * see above); fire resistance.
 * Restores: lent items, Hit Points, temporary Hit Points, positions, slots, Charisma, class level, combat.
 */
import { answerChoice, buttonLike, lend, setSlots } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes, phbSpell, combatWith, unrig } from "../lib/faerun-f3.mjs";
import { flushLog, offersSettled } from "../lib/faerun-f4.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

const CLASSES = "Compendium.dnd-players-handbook.classes.Item.";
const ASK = /Spellfire Burst|Explosion de feu des sorts/i;
const WHO = /on whom|sur qui|one more creature|une créature de plus/i;
const BOLSTER = "oMBPgiikMtgHnqD0", RADIANT = "VDizxcmKZMIp6jYj", HONED_HEAL = "z94nYyaliG8vfojD", HONED_RADIANT = "ouMd9bwtzVGBTTIy";
const FONT_REGAIN_SLOT = "rYDgagyWjp6f3jtO", FONT_REGAIN_POINTS = "qAphJay1yKd7VWxH";
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const exact = name => buttonLike(new RegExp(`^${esc(name)}$`, "i"));
const NO = /^(No|Non)$/i;
const CHA = 14, CHA_MOD = 2;

export default {
  name: "faerun F7 — Spellfire Burst: sorcery points spent (afterItem.spends), self or creature, once per turn, Honed from level 14",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const lead = await ctx.token("Lanceur"); const ally = await ctx.token("Allié"); const foe = await ctx.token("Cible"); const far = await ctx.token("Cible lointaine");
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
    const cha0 = await page(`return canvas.tokens.get(args.t).actor.system._source.abilities.cha.value;`, { t: lead.id });
    ctx.restore(() => page(`await canvas.tokens.get(args.t).actor.update({ "system.abilities.cha.value": args.v }); return true;`, { t: lead.id, v: cha0 }));
    await page(`await canvas.tokens.get(args.t).actor.update({ "system.abilities.cha.value": args.v }); return true;`, { t: lead.id, v: CHA });

    await setSlots(ctx, lead, { spell1: 4, spell2: 2 });
    const font = (await lend(ctx, lead, `${CLASSES}phbscrFontOfMagi`, { system: { uses: { max: "10", spent: 0 } } })).itemId;
    const quick = (await lend(ctx, lead, `${CLASSES}phbmmoQuickenedS`)).itemId;
    const burst = (await lend(ctx, lead, HOF("hofSpfSpellfireB"))).itemId;
    const bolt = (await lend(ctx, lead, await phbSpell(ctx, "fire-bolt"))).itemId;
    const sorc = await page(`const a = canvas.tokens.get(args.t).actor; const [c] = await a.createEmbeddedDocuments("Item", [{ name: "Sorcerer", type: "class", system: { identifier: "sorcerer", levels: 13 } }]); return c.id;`, { t: lead.id });
    ctx.restore(() => page(`await canvas.tokens.get(args.t).actor.items.get(args.c)?.delete(); return true;`, { t: lead.id, c: sorc }));
    const setLevel = n => page(`await canvas.tokens.get(args.t).actor.items.get(args.c).update({ "system.levels": args.n }); return true;`, { t: lead.id, c: sorc, n });
    await pause(1500);
    // The activities' names, read by id from the lent item: the windows are matched on them, whatever the language.
    const names = await page(`const acts = canvas.tokens.get(args.t).actor.items.get(args.b).system.activities; return Object.fromEntries(args.ids.map(id => [id, acts.get(id)?.name ?? null]));`,
      { t: lead.id, b: burst, ids: [BOLSTER, RADIANT, HONED_HEAL, HONED_RADIANT] });
    if ( !ctx.expect(Object.values(names).every(Boolean), `the four activities are found by id (${JSON.stringify(names)})`) ) return;

    const temp = t => page(`return Number(canvas.tokens.get(args.t).actor.system.attributes.hp.temp) || 0;`, { t: t.id });
    const clearTemp = async () => { for ( const t of [lead, ally, foe] ) await page(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.temp": 0 }); return true;`, { t: t.id }); };
    const burstLeft = () => page(`const i = canvas.tokens.get(args.t).actor.items.get(args.i); return i.system.uses.max - i.system.uses.spent;`, { t: lead.id, i: burst });
    const fontSpent = () => page(`return canvas.tokens.get(args.t).actor.items.get(args.f).system.uses.spent;`, { t: lead.id, f: font });
    /** Fresh points and Burst, no waiting card, no held Metamagic option. */
    const refill = () => page(`const a = canvas.tokens.get(args.t).actor; await a.items.get(args.b).update({ "system.uses.spent": 0 }); await a.items.get(args.f).update({ "system.uses.spent": 0 });
      for ( const m of game.messages ) if ( m.getFlag("dnd5e-combat", "spendWait") ) await m.unsetFlag("dnd5e-combat", "spendWait");
      await a.unsetFlag("dnd5e-combat", "metamagic"); return true;`, { t: lead.id, b: burst, f: font });
    const waiting = () => page(`return game.messages.filter(m => m.getFlag("dnd5e-combat", "spendWait")).length;`);
    const setBudget = async patch => {
      const { combatantId, cap, ...turn } = await ctx.engine("budget", { tokenId: lead.id });
      await ctx.call("run-script", { code: `await game.combats.get(args.c).combatants.get(args.cb).setFlag("dnd5e-combat", "turn", { ...args.turn, ...args.patch });`, args: { c: ctx.ownCombat, cb: combatantId, turn, patch } });
    };
    /** What the Cible lost since `hp0`, once the damage is applied (the applying comes after the offer is settled). */
    const lostSince = async hp0 => { for ( let i = 0; i < 20; i++ ) { if ( (await ctx.hp(foe)) < hp0 ) break; await pause(500); } await pause(500); return hp0 - (await ctx.hp(foe)); };
    const none = () => answerChoice(ctx, ASK, () => null, { ms: 4000 });
    const labels = w => [...(w?.options ?? []), ...(w?.buttons ?? [])].filter(Boolean);
    /** The roll an activity made last (the message of that activity with rolls): total, type of the first term. */
    const rollOf = id => page(`const m = game.messages.contents.filter(x => x.getAssociatedActivity?.()?.id === args.id && x.rolls.length).at(-1);
      return m ? { total: m.rolls[0].total, type: m.rolls[0].options?.type ?? null, formula: m.rolls[0].formula } : null;`, { id });

    const fight = await combatWith(ctx, [[lead, 20], [ally, 15], [foe, 5]]);
    if ( !ctx.expect(await fight.turnOf(lead), "combat: the Lanceur's turn") ) return;
    await setLevel(13); await pause(1500);

    /** Regain Spell Slot (a Bonus Action, 2 sorcery points) and the Burst's windows answered by `picks`; rends what was asked. */
    const spend = async (picks, { activityId=FONT_REGAIN_SLOT, itemId=font }={}) => {
      await flushLog(ctx);
      await setBudget({ action: 1, bonus: 1 });
      const used = await ctx.use({ tokenId: lead.id, itemId, activityId, consume: true, usageConfig: { "dnd5e-combat": { confirmed: true } } }).catch(err => ({ error: err.message }));
      const ask = await answerChoice(ctx, ASK, picks.first ?? (() => null), { ms: 9000 });
      const who = (ask && picks.who) ? await answerChoice(ctx, WHO, picks.who, { ms: 9000 }) : null;
      const n = await offersSettled(ctx, /Font of Magic|Regain|Quickened|Fire Bolt|Spell/i, { ms: 30000 });
      await pause(1500);
      return { used, ask, who, n };
    };
    const no = buttonLike(NO);

    // 1. Regain Spell Slot: the question opens, "No" first, the two base versions only; "No": nothing, the use kept.
    await refill(); await clearTemp();
    let r = await spend({ first: no });
    ctx.expect(!!r.ask, `a sorcery-point spend by a Bonus Action opens the Burst's question (${r.ask ? "yes" : "no window"})`);
    ctx.expect(labels(r.ask)[0] && NO.test(labels(r.ask)[0]), `"No" is the first button (${labels(r.ask).join(" | ")})`);
    ctx.expect(labels(r.ask).length === 3 && labels(r.ask).includes(names[BOLSTER]) && labels(r.ask).includes(names[RADIANT]), `level 13: exactly "No" and the two base versions (${labels(r.ask).join(" | ")})`);
    ctx.expect(!labels(r.ask).includes(names[HONED_HEAL]) && !labels(r.ask).includes(names[HONED_RADIANT]), "level 13: the Honed versions are not offered");
    ctx.expect((await temp(lead)) === 0 && (await burstLeft()) === 1, "\"No\": no temporary Hit Points, the Burst's use kept");

    // 2. Bolstering Flames on self: who is offered, the exact bounds, the use spent; a second spend of the same turn asks nothing.
    await refill(); await clearTemp();
    r = await spend({ first: exact(names[BOLSTER]), who: exact(lead.name) });
    const offered = labels(r.who);
    ctx.expect(!!r.who && [lead, ally, foe].every(t => offered.includes(t.name)), `Bolstering Flames offers the Lanceur, the Allié and the Cible (${offered.join(" | ")})`);
    ctx.expect(!offered.includes(far.name), `a creature 150 feet away is not offered (${far.name})`);
    const gained = await temp(lead);
    ctx.expect(gained >= 1 + CHA_MOD && gained <= 4 + CHA_MOD && (await temp(ally)) === 0, `chosen self: 1d4 + Cha (${CHA_MOD}) = ${1 + CHA_MOD} to ${4 + CHA_MOD} on the Lanceur, none on the Allié (${gained})`);
    ctx.expect((await burstLeft()) === 0, "the Burst's use is spent");
    const spentBefore = await fontSpent();
    r = await spend({ first: no });
    ctx.expect((await fontSpent()) > spentBefore, "a second spend in the same turn: points really spent");
    ctx.expect(!r.ask && !(await none()), `once per turn: the use is spent, nothing is asked (${r.ask ? "a window opened" : "no window"})`);

    // 3. Bolstering Flames on the Allié.
    await refill(); await clearTemp();
    r = await spend({ first: exact(names[BOLSTER]), who: exact(ally.name) });
    const onAlly = await temp(ally);
    ctx.expect(onAlly >= 1 + CHA_MOD && onAlly <= 4 + CHA_MOD && (await temp(lead)) === 0, `chosen the Allié: they land on the Allié (${onAlly}), none on the Lanceur`);

    // 4. Radiant Fire: the Cible and the Allié are offered, never the Lanceur; 1d4 rolled and applied (first type: fire, see the header).
    await refill(); await clearTemp();
    const hp0 = await ctx.hp(foe);
    r = await spend({ first: exact(names[RADIANT]), who: exact(foe.name) });
    const names2 = labels(r.who);
    ctx.expect(!!r.who && names2.includes(foe.name) && names2.includes(ally.name) && !names2.includes(lead.name), `Radiant Fire offers the Cible and the Allié, not the Lanceur (${names2.join(" | ")})`);
    const roll = await rollOf(RADIANT);
    const lost = await lostSince(hp0);
    ctx.expect(roll?.formula === "1d4" && roll.total >= 1 && roll.total <= 4 && roll.type === "fire", `Radiant Fire: a 1d4 roll, of its first type (${JSON.stringify(roll)})`);
    ctx.expect(!!roll && lost === roll.total, `the Cible loses what was rolled (${lost} of ${roll?.total})`);
    await ctx.setHp(foe, hp0);

    // 5. Opposites: points regained, a spell that spends none.
    await refill(); await clearTemp();
    await page(`await canvas.tokens.get(args.t).actor.items.get(args.f).update({ "system.uses.spent": 4 }); return true;`, { t: lead.id, f: font });
    r = await spend({ first: no }, { activityId: FONT_REGAIN_POINTS });
    ctx.expect(!r.ask && !(await none()), `points regained (not spent): nothing asked (${r.ask ? "a window opened" : "no window"}, ${r.n} offer(s))`);

    await refill();
    await flushLog(ctx); await setBudget({ action: 1, bonus: 1 });
    await ctx.engine("rigD20", { sequence: [15, 15] });
    await ctx.use({ tokenId: lead.id, itemId: bolt, activityType: "attack", targetTokenIds: [foe.id], consume: false, usageConfig: { "dnd5e-combat": { confirmed: true, autoReact: "none" } } }).catch(() => null);
    const bolted = await offersSettled(ctx, /Fire Bolt/i, { ms: 30000 });
    await unrig(ctx);
    ctx.expect(bolted === 0 && !(await none()), `a spell that spends no point: nothing asked (${bolted} offer(s))`);

    // 6. Quickened Spell then the spell with no wait between the two uses: the question opens once, and the spell's own target may be named.
    await refill(); await clearTemp(); await ctx.setHp(foe, homes.get(foe.id).hp);
    await flushLog(ctx); await setBudget({ action: 1, bonus: 1 });
    await ctx.engine("rigD20", { sequence: [15, 15] });
    await ctx.use({ tokenId: lead.id, itemId: quick, consume: true, usageConfig: { "dnd5e-combat": { confirmed: true } } }).catch(() => null);
    await ctx.use({ tokenId: lead.id, itemId: bolt, activityType: "attack", targetTokenIds: [foe.id], consume: false, usageConfig: { "dnd5e-combat": { confirmed: true, autoReact: "none" } } }).catch(() => null);
    const quickAsk = await answerChoice(ctx, ASK, exact(names[RADIANT]), { ms: 25000 });
    const quickWho = quickAsk ? await answerChoice(ctx, WHO, exact(foe.name), { ms: 9000 }) : null;
    const after = await offersSettled(ctx, /Fire Bolt/i, { ms: 30000 });
    await unrig(ctx);
    ctx.expect(!!quickAsk && after === 1, `Quickened Spell, then the spell at once: the question opens once (${after} offer(s))`);
    ctx.expect(!!quickWho && labels(quickWho).includes(foe.name), `the spell's own target may be named for Radiant Fire (${labels(quickWho).join(" | ")})`);
    ctx.expect((await waiting()) === 0, "the waiting mark is cleared once counted");
    await ctx.setHp(foe, homes.get(foe.id).hp);

    // 7. A held option refunded leaves nothing behind.
    await refill(); await clearTemp();
    await flushLog(ctx); await setBudget({ action: 1, bonus: 1 });
    const held = await ctx.use({ tokenId: lead.id, itemId: quick, consume: true, usageConfig: { "dnd5e-combat": { confirmed: true } } }).catch(() => ({}));
    ctx.expect((await offersSettled(ctx, /Quickened/i, { ms: 30000 })) === 0 && !(await none()), "the Quickened option alone: nothing asked, the points wait");
    ctx.expect((await waiting()) === 1, "the waiting points are marked on the option's card");
    const refunded = await page(`const m = game.messages.get(args.id); if ( !m?.system?.deltas ) return false; await m.getAssociatedActivity().refund(m.system.deltas); await m.update({ "system.deltas": null }); return true;`, { id: held.usageMessageId });
    ctx.expect(refunded === true && (await fontSpent()) === 0, `the option is refunded (dnd5e's own refund): the points come back (${await fontSpent()} spent)`);
    await flushLog(ctx); await setBudget({ action: 1, bonus: 1 });
    await ctx.engine("rigD20", { sequence: [15, 15] });
    await ctx.use({ tokenId: lead.id, itemId: bolt, activityType: "attack", targetTokenIds: [foe.id], consume: false, usageConfig: { "dnd5e-combat": { confirmed: true, autoReact: "none" } } }).catch(() => null);
    const afterRefund = await offersSettled(ctx, /Fire Bolt/i, { ms: 30000 });
    await unrig(ctx);
    ctx.expect(afterRefund === 0 && !(await none()), `the spell cast after the refund: nothing asked, no points were spent (${afterRefund} offer(s))`);
    await ctx.setHp(foe, homes.get(foe.id).hp);

    // 8. Another turn: a spend outside the bearer's own turn, the Burst's use back at its next turn, a held option that does not carry over.
    await refill(); await clearTemp();
    r = await spend({ first: exact(names[BOLSTER]), who: exact(lead.name) });
    ctx.expect((await burstLeft()) === 0, "this turn: the Burst's use is spent");
    await flushLog(ctx); await setBudget({ action: 1, bonus: 1 });
    await ctx.use({ tokenId: lead.id, itemId: quick, consume: true, usageConfig: { "dnd5e-combat": { confirmed: true } } }).catch(() => null);
    await offersSettled(ctx, /Quickened/i, { ms: 30000 });
    ctx.expect((await waiting()) === 1, `this turn: the held Quickened option is marked on its card (${await waiting()} waiting card)`);
    ctx.expect(await fight.turnOf(ally), "combat: the Allié's turn");
    await flushLog(ctx);
    // The use is made available for this check only (else "nothing asked" would be the spent use's doing), then spent again.
    const setBurstSpent = n => page(`await canvas.tokens.get(args.t).actor.items.get(args.b).update({ "system.uses.spent": args.n }); return true;`, { t: lead.id, b: burst, n });
    await setBurstSpent(0);
    const outBefore = await fontSpent();
    await ctx.use({ tokenId: lead.id, itemId: font, activityId: FONT_REGAIN_SLOT, consume: true, usageConfig: { "dnd5e-combat": { confirmed: true } } }).catch(() => null);
    const outside = await offersSettled(ctx, /Font of Magic|Regain/i, { ms: 20000 });
    ctx.expect((await fontSpent()) > outBefore, `outside his own turn the points are really spent (${outBefore} -> ${await fontSpent()})`);
    ctx.expect(!(await none()) && (await burstLeft()) === 1, `a spend outside the bearer's own turn: nothing asked, the use still there (${outside} offer(s))`);
    await setBurstSpent(1);
    ctx.expect(await fight.turnOf(lead), "combat: the Lanceur's next turn");
    ctx.expect((await burstLeft()) === 1, `the Burst's use is back with the next turn (${await burstLeft()} left)`);
    await flushLog(ctx); await setBudget({ action: 1, bonus: 1 });
    await ctx.engine("rigD20", { sequence: [15, 15] });
    await ctx.use({ tokenId: lead.id, itemId: bolt, activityType: "attack", targetTokenIds: [foe.id], consume: false, usageConfig: { "dnd5e-combat": { confirmed: true, autoReact: "none" } } }).catch(() => null);
    const carried = await offersSettled(ctx, /Fire Bolt/i, { ms: 30000 });
    await unrig(ctx);
    ctx.expect(carried === 0 && !(await none()), `a held option does not carry over to another turn: the spell asks nothing (${carried} offer(s))`);
    await ctx.setHp(foe, homes.get(foe.id).hp);
    r = await spend({ first: no });
    ctx.expect(!!r.ask, "next turn, a spend asks again (the use is back)");

    // 9. Honed from level 14: only the two Honed versions; 1d4 + Cha + sorcerer levels; 1d8.
    await setLevel(14); await pause(1500); await refill(); await clearTemp();
    r = await spend({ first: no });
    ctx.expect(labels(r.ask).length === 3 && labels(r.ask).includes(names[HONED_HEAL]) && labels(r.ask).includes(names[HONED_RADIANT]), `level 14: exactly "No" and the two Honed versions (${labels(r.ask).join(" | ")})`);
    await refill(); await clearTemp();
    r = await spend({ first: exact(names[HONED_HEAL]), who: exact(lead.name) });
    const honed = await temp(lead);
    ctx.expect(honed >= 1 + CHA_MOD + 14 && honed <= 4 + CHA_MOD + 14, `Honed Bolstering Flames: 1d4 + Cha + 14 = ${1 + CHA_MOD + 14} to ${4 + CHA_MOD + 14} (${honed})`);
    await refill(); await clearTemp();
    const hp1 = await ctx.hp(foe);
    r = await spend({ first: exact(names[HONED_RADIANT]), who: exact(foe.name) });
    const hr = await rollOf(HONED_RADIANT);
    ctx.expect(hr?.formula === "1d8" && hr.total >= 1 && hr.total <= 8 && (await lostSince(hp1)) === hr.total, `Honed Radiant Fire: a 1d8 roll, applied (${JSON.stringify(hr)}, lost ${hp1 - (await ctx.hp(foe))})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
