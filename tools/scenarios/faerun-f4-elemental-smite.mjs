/**
 * Heroes of Faerun F4, step 2: Elemental Smite (`elemental-smite`, premium module `dnd-heroes-faerun` 2.1.1), brick `afterItem` read after the
 * Core's own Divine Smite. « Arène de test »: the Paladin (level 8) strikes the Bandit (300 Hit Points); Elemental Smite and Channel Divinity lent.
 * Terms: right after Divine Smite, the paladin may spend a Channel Divinity use on one of four effects (a question, "No" first).
 *  - exploration of the question: its options are the four activities (Dao's Crush, Djinni's Escape, Efreeti's Fury, Marid's Surge);
 *  - "No": nothing spent, nothing happens;
 *  - Dao's Crush: the Bandit carries the Grappled and Restrained effect, one Channel Divinity use spent;
 *  - Djinni's Escape: the Paladin carries the semi-incorporeal effect (placed by the GM: a teleport leaves its effect to the card): a slashing hit is
 *    halved, it is still there on the Bandit's turn and on the Paladin's next turn, and gone at the end of that turn (the teleport's aim is not played);
 *  - Efreeti's Fury: 2d4 fire on the Bandit and on the one more creature chosen (the Mage, within 30 feet); the Core rolls a heal or damage for each
 *    creature, so there are two rolls where the sheet's reading was one (PARTIEL on that term; the card check below passes under both readings);
 *    a second creature beyond 30 feet (the Clerc at 40 feet) is not in the list and not hit;
 *  - Marid's Surge: the list of creatures within 10 feet (none preticked, the Bandit is not in it), a Strength save for the Bandit and the one ticked
 *    (the Mage), none for the Clerc at 5 feet who is not ticked;
 *  - opposites: a Thunderous Smite instead of Divine Smite offers nothing; a hit with no smite offers nothing; no Channel Divinity use left offers
 *    nothing (each read on the engine's own line « after <item>: N offer(s) asked » or after the same wait as a positive case);
 *  - a Divine Smite cast from the sheet (a usage card, no weapon hit) offers the question too, exactly once; the Core's own smite offers it once.
 * Restores: lent items, uses, positions, Hit Points, effects, combat.
 */
import { answerChoice, buttonLike, lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes, unrig } from "../lib/faerun-f3.mjs";
import { flushLog, offersSettled, settledLines } from "../lib/faerun-f4.mjs";

const MODULE_ID = "dnd5e-combat";
const SPELLS = "dnd-players-handbook.spells";
const ASK = /Elemental Smite|Châtiment élémentaire/i;

export default {
  name: "faerun F4 — Elemental Smite: four Channel Divinity options right after Divine Smite (afterItem)",

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const { tokens } = await ctx.scene();
    if ( ["Paladin", "Bandit", "Mage", "Clerc"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Paladin, Bandit, Mage, Clerc required: not applicable"); return; }
    const pal = await ctx.token("Paladin"); const bandit = await ctx.token("Bandit"); const mage = await ctx.token("Mage"); const cleric = await ctx.token("Clerc");
    const grid = await ctx.gridSize();
    const page = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    const all = [pal, bandit, mage, cleric];
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
    for ( const t of all ) ctx.restore(async () => { const h = homes.get(t.id); await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {}); if ( t.id !== bandit.id ) await ctx.setHp(t, h.hp).catch(() => {}); });
    ctx.restore(() => unrig(ctx));
    const g = homes.get(pal.id);
    const place = async (t, dx, dy) => { await ctx.call("move-token", { tokenId: t.id, x: g.x + (dx * grid), y: g.y + (dy * grid), elevation: 0 }); await pause(600); };

    // The Bandit's Hit Points (restored after), a Paladin with Channel Divinity and Elemental Smite.
    const { data: bdata } = await ctx.call("get-scene-object", { type: "Token", objectId: bandit.id });
    const max0 = bdata.delta?.system?.attributes?.hp?.max ?? null;
    ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id,
      data: max0 === null ? { "delta.system.attributes.hp.-=max": null } : { "delta.system.attributes.hp.max": max0 } }).catch(() => {}));
    const tough = () => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id, data: { "delta.system.attributes.hp.max": 300, "delta.system.attributes.hp.value": 300 } });
    const { before: fixes0 } = await ctx.engine("setting", { key: "dataFixes", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "dataFixes", value: fixes0 }));

    const channelId = await page(`const a = canvas.tokens.get(args.t).actor; return a.items.find(i => i.system.identifier === "channel-divinity-paladin")?.id ?? null;`, { t: pal.id });
    let channel = channelId;
    if ( !channel ) {
      const uuid = await page(`const pack = game.packs.get("dnd-players-handbook.classes"); const index = await pack.getIndex({ fields: ["system.identifier"] }); return index.find(e => e.system?.identifier === "channel-divinity-paladin")?.uuid ?? null;`);
      if ( !ctx.expect(!!uuid, "Channel Divinity (Paladin) found in the Player's Handbook") ) return;
      channel = (await lend(ctx, pal, uuid)).itemId;
    }
    const channelUses = () => page(`const i = canvas.tokens.get(args.t).actor.items.get(args.i); return { spent: i.system.uses.spent, max: i.system.uses.max, value: i.system.uses.value };`, { t: pal.id, i: channel });
    const setChannelSpent = n => page(`await canvas.tokens.get(args.t).actor.items.get(args.i).update({ "system.uses.spent": args.n }); return true;`, { t: pal.id, i: channel, n });
    const before0 = await channelUses();
    ctx.restore(() => setChannelSpent(before0.spent));
    await lend(ctx, pal, HOF("hofOngElementalS"));
    await lend(ctx, pal, `Compendium.${SPELLS}.Item.phbsplThunderous`, { system: { prepared: 1 } });
    await pause(1500);

    const divine = await ctx.itemId(pal.id, "divine-smite");
    const sword = await ctx.itemId(pal.id, "longsword");
    const setDivineSpent = n => ctx.call("upsert-actor-item", { actorId: pal.actorId, itemData: { "system.uses.spent": n }, match: { path: "_id", value: divine } });
    ctx.restore(() => setDivineSpent(0));
    const combat = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const c = await combat(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const fight = async () => {
      await ctx.startCombat([pal, bandit]);
      const c = await combat();
      for ( const [t, v] of [[pal, 20], [bandit, 10]] ) await ctx.call("set-initiative", { combatantId: c.combatants.find(x => x.tokenId === t.id).id, value: v, combatId: ctx.ownCombat });
      for ( let i = 0; (i < 3) && ((await current()) !== pal.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
      return (await current()) === pal.id;
    };
    const endFight = async () => { if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; } };
    const effectsOn = (t, re) => page(`return canvas.tokens.get(args.t).actor.effects.filter(e => !e.disabled && new RegExp(args.re, "i").test(e.name)).map(e => e.name);`, { t: t.id, re: re.source });
    const clean = async () => { for ( const t of [bandit, mage, cleric, pal] ) { await ctx.removeEffectsNamed(t, /Crushed|Semi-Incorporeal|Djinni|Incorporeal/i).catch(() => {}); await ctx.removeStatusEffects(t, "prone").catch(() => {}); } };
    ctx.restore(clean);

    /**
     * The Paladin strikes the Bandit until it hits, answering the Core's smite question with `button`; then the Elemental Smite question is answered by
     * `pick` (a function of the buttons, or null to close it). Returns { hit, asked } (asked: the window seen, or null).
     */
    const strike = async (button, pick, { ms=14000 }={}) => {
      for ( let n = 0; n < 10; n++ ) {
        const since = await ctx.lastMessageId();
        await flushLog(ctx);
        const u = await ctx.use({ tokenId: pal.id, itemId: sword, activityType: "attack", targetTokenIds: [bandit.id], usageConfig: { [MODULE_ID]: {} } });
        const smiteAsk = await answerChoice(ctx, /Châtiment|Smite/i, buttonLike(button), { ms: 9000 });
        const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
        if ( r?.targets?.find(t => t.name === bandit.name)?.hit !== true ) { await pause(1000); continue; }
        const asked = await answerChoice(ctx, ASK, pick, { ms });
        await pause(2500);
        return { hit: true, since, smiteAsk, asked };
      }
      return { hit: false, asked: null };
    };
    /** The names of the creatures targeted by the usage card of `activityId` made since `since`. */
    const targetsOf = (since, activityId) => page("const all = game.messages.contents; const from = all.findIndex(m => m.id === args.since); const card = all.slice(from + 1).find(m => (m.type === 'usage') && (m.getAssociatedActivity?.()?.id === args.a)); return card ? (card.system.targets ?? []).map(t => t.name) : null;", { since, a: activityId }).then(list => list ?? []);
    const fresh = async () => { await endFight(); await clean(); await tough(); await place(bandit, 1, 0); await place(mage, 2, 1); await place(cleric, 0, 1); await setChannelSpent(0); await setDivineSpent(0); };

    // 1. The question: its four options, then "No".
    await fresh();
    if ( !ctx.expect(await fight(), "combat: the Paladin's turn") ) return;
    let s = await strike(/divin|Divine/i, buttonLike(/^(No|Non)$/i));
    if ( ctx.expect(s.hit, "the longsword hits the Bandit" ) ) {
      ctx.expect(!!s.asked, "right after Divine Smite, the Elemental Smite question opens");
      ctx.log(`question: ${JSON.stringify({ text: s.asked?.text?.slice(0, 200), buttons: s.asked?.buttons })}`);
      const labels = (s.asked?.buttons ?? []).join(" | ");
      ctx.expect(/Dao/i.test(labels) && /Djinn/i.test(labels) && /Efre/i.test(labels) && /Marid/i.test(labels), `the four activities are the options (${labels})`);
      ctx.expect((await channelUses()).spent === before0.spent, "\"No\": no Channel Divinity use spent");
      // The Core's smite makes no usage card of its own: the question is asked once, not once by the card and once by the smite.
      const smiteLines = await offersSettled(ctx, /Divine Smite|Châtiment divin/i, { ms: 20000 });
      const again = await answerChoice(ctx, ASK, () => null, { ms: 3000 });
      ctx.expect(smiteLines === 1 && !again && ((await settledLines(ctx, /Divine Smite|Châtiment divin/i)).length === 1),
        `the Core's Divine Smite asks the question exactly once (${JSON.stringify(await settledLines(ctx, /Divine Smite|Châtiment divin/i))}, a second window: ${!!again})`);
    }

    // 2. Dao's Crush on the Bandit.
    await fresh();
    if ( !ctx.expect(await fight(), "combat: the Paladin's turn (Dao)") ) return;
    s = await strike(/divin|Divine/i, buttonLike(/Dao/i));
    if ( ctx.expect(s.hit && !!s.asked, "Dao: the question opened after a hit") ) {
      const effects = await effectsOn(bandit, /Crushed/);
      ctx.expect(effects.length === 1, `Dao's Crush: the Bandit carries the Crushed effect (${JSON.stringify(effects)})`);
      ctx.expect((await channelUses()).spent === before0.spent + 1, `Dao: one Channel Divinity use spent (${JSON.stringify(await channelUses())})`);
    }

    // 3. Efreeti's Fury: the Bandit and one more creature (the Mage).
    await fresh();
    await place(cleric, 8, 0);   // 40 feet: beyond the Fury's 30 feet
    await ctx.setHp(mage, 60);
    if ( !ctx.expect(await fight(), "combat: the Paladin's turn (Efreet)") ) return;
    const mageBefore = await ctx.hp(mage);
    const clericBefore = await ctx.hp(cleric);
    const banditBefore = await ctx.hp(bandit);
    s = await strike(/divin|Divine/i, buttonLike(/Efre/i));
    if ( ctx.expect(s.hit && !!s.asked, "Efreet: the question opened after a hit") ) {
      const more = await answerChoice(ctx, /Efreet|Efreeti|one more creature/i, buttonLike(/Mage/i), { ms: 8000 });
      ctx.log(`second creature question: ${JSON.stringify({ text: more?.text?.slice(0, 160), buttons: more?.buttons })}`);
      ctx.expect(!!more && more.options.includes("Mage") && !more.options.includes("Bandit"), `the creature question lists the Mage, not the Bandit (${JSON.stringify(more?.options)})`);
      ctx.expect(!!more && !more.options.includes("Clerc"), `a creature beyond 30 feet (the Clerc at 40 feet) is not in the list (${JSON.stringify(more?.options)})`);
      await pause(4000);
      ctx.expect((await channelUses()).spent === before0.spent + 1, `Efreet: one Channel Divinity use spent (${JSON.stringify(await channelUses())})`);
      const lostMage = mageBefore - (await ctx.hp(mage));
      ctx.log(`mage lost ${lostMage}; bandit before ${banditBefore}`);
      ctx.expect(lostMage >= 2 && lostMage <= 8, `the Mage takes 2d4 fire (lost ${lostMage})`);
      const names = await targetsOf(s.since, "6WxqQ31Gb4q53zhZ");
      ctx.expect(names.includes("Bandit") && names.includes("Mage") && names.length === 2, `Efreeti's Fury card names the Bandit and the Mage only (${JSON.stringify(names)}); the roll per creature is the Core's way, not asserted`);
      ctx.expect((await ctx.hp(cleric)) === clericBefore, `the Clerc beyond the Fury's range is not hit (${clericBefore} -> ${await ctx.hp(cleric)})`);
    }

    // 4. Marid's Surge: the list (the Bandit is not in it, none preticked), the Mage ticked, the Clerc left alone.
    await fresh();
    if ( !ctx.expect(await fight(), "combat: the Paladin's turn (Marid)") ) return;
    s = await strike(/divin|Divine/i, buttonLike(/Marid/i));
    if ( ctx.expect(s.hit && !!s.asked, "Marid: the question opened after a hit") ) {
      const asked = await answerChoice(ctx, /creatures it reaches|Marid/i, (buttons, d) => {
        const names = String(d.content ?? d.text ?? "").replace(/\s+/g, " ");
        const rows = (d.fields ?? []).filter(f => /^pick\d+$/.test(f.name ?? ""));
        const order = [...names.matchAll(/(\S+(?: \S+)*?) (?:enemy|ally or neutral)(?= |$)/g)].map(m => m[1].replace(/^.*(?:ticked|reaches)\.\s*/, "").trim());
        const mageRow = order.indexOf("Mage");
        ctx.log(`marid list: ${JSON.stringify(order)} fields ${rows.length}`);
        ctx.expect(order.includes("Mage") && order.includes("Clerc") && !order.includes("Bandit"), `the list has the Mage and the Clerc within 10 feet, not the smite's target (${JSON.stringify(order)})`);
        return mageRow >= 0 ? { fields: { [`pick${mageRow}`]: true }, button: "ok" } : null;
      }, { ms: 10000 });
      ctx.expect(!!asked, "Marid: the list of creatures opens");
      await pause(6000);
      const names = await targetsOf(s.since, "fxMpNYe6o3Uro14z");
      ctx.expect(names.includes("Bandit") && names.includes("Mage") && !names.includes("Clerc") && names.length === 2, `Marid's Surge card: the Bandit and the Mage ticked, not the Clerc (${JSON.stringify(names)})`);
      ctx.expect((await channelUses()).spent === before0.spent + 1, `Marid: one Channel Divinity use spent (${JSON.stringify(await channelUses())})`);
    }

    // 4 bis. Marid's Surge, the saves forced: failed, the Bandit is pushed 15 feet away and Prone; passed, it stays where it is.
    const marid = async face => {
      await fresh();
      if ( !ctx.expect(await fight(), `combat: the Paladin's turn (Marid, saves forced to ${face})`) ) return null;
      const s2 = await strike(/divin|Divine/i, buttonLike(/Marid/i));
      if ( !s2.hit ) return null;
      await answerChoice(ctx, /creatures it reaches|Marid/i, () => ({ button: "ok" }), { ms: 10000, before: () => ctx.engine("rigD20", { sequence: [face, face, face, face] }) });
      await pause(7000);
      await unrig(ctx);
      return page("const t = canvas.tokens.get(args.b); const p = canvas.tokens.get(args.p); return { prone: t.actor.statuses.has('prone'), feet: canvas.grid.measurePath([p.center, t.center]).distance };", { b: bandit.id, p: pal.id });
    };
    let m = await marid(1);
    ctx.log(`Marid failed save: ${JSON.stringify(m)}`);
    ctx.expect(m?.prone === true && m.feet >= 19, `failed save: the Bandit is Prone and pushed 15 feet away (${JSON.stringify(m)})`);
    m = await marid(20);
    ctx.log(`Marid passed save: ${JSON.stringify(m)}`);
    ctx.expect(m?.prone === false && m.feet <= 6, `passed save: the Bandit stays Standing next to the Paladin (${JSON.stringify(m)})`);

    // 4 ter. Djinni's Escape: the effect is placed on the Paladin (a teleport leaves its effect to the card): resistance to slashing, until the end of his next turn.
    await fresh();
    const slash = async amount => {
      await page("await canvas.tokens.get(args.t).actor.update({ 'system.attributes.hp.temp': 0 }); return true;", { t: pal.id });
      const before = await ctx.hp(pal);
      await page("await canvas.tokens.get(args.t).actor.applyDamage([{ value: args.n, type: 'slashing' }]); return true;", { t: pal.id, n: amount });
      await pause(800);
      const lost = before - (await ctx.hp(pal));
      await ctx.setHp(pal, before);
      return lost;
    };
    const baseLoss = await slash(20);
    ctx.expect(baseLoss === 20, `before the Djinn's Escape, a slashing hit of 20 costs 20 (${baseLoss})`);
    const carries = async () => (await page("return canvas.tokens.get(args.t).actor.effects.filter(e => !e.disabled && /Djinni|Escape|Incorporeal/i.test(e.name)).map(e => e.name);", { t: pal.id }));
    if ( !ctx.expect(await fight(), "combat: the Paladin's turn (Djinn)") ) return;
    s = await strike(/divin|Divine/i, buttonLike(/Djinn/i));
    if ( ctx.expect(s.hit && !!s.asked, "Djinn: the question opened after a hit") ) {
      await pause(4000);
      const carried = await carries();
      ctx.log(`Djinn effects on the Paladin: ${JSON.stringify(carried)}`);
      ctx.expect((await channelUses()).spent === before0.spent + 1, `Djinn: one Channel Divinity use spent (${JSON.stringify(await channelUses())})`);
      ctx.expect(carried.length === 1, `Djinni's Escape: the Paladin carries its effect (${JSON.stringify(carried)})`);
      const halved = await slash(20);
      ctx.expect(halved === 10, `a slashing hit of 20 is halved by the effect (${halved})`);
      const next = () => ctx.call("next-turn", { combatId: ctx.ownCombat }).then(() => pause(2500));
      await next();
      ctx.expect((await current()) === bandit.id && (await carries()).length === 1, "on the Bandit's turn the effect is still there");
      await next();
      ctx.expect((await current()) === pal.id && (await carries()).length === 1, "on the Paladin's next turn the effect is still there");
      await next();
      ctx.expect((await current()) === bandit.id && (await carries()).length === 0, "at the end of the Paladin's next turn the effect is gone");
      const back = await slash(20);
      ctx.expect(back === 20, `without the effect, a slashing hit of 20 costs 20 again (${back})`);
    }

    // 4 quater. A Divine Smite cast from the sheet (a usage card, no weapon hit): the same question, asked exactly once.
    await fresh();
    if ( !ctx.expect(await fight(), "combat: the Paladin's turn (smite by hand)") ) return;
    await flushLog(ctx);
    const byHand = await ctx.use({ tokenId: pal.id, itemId: divine, targetTokenIds: [bandit.id], consume: false }).catch(err => ({ error: err.message }));
    ctx.log(`Divine Smite by hand: ${JSON.stringify({ card: byHand?.usageMessageId ?? null, error: byHand?.error ?? null })}`);
    if ( ctx.expect(!!byHand?.usageMessageId, `Divine Smite is cast from the sheet (${byHand?.error ?? "card made"})`) ) {
      const asked = await answerChoice(ctx, ASK, buttonLike(/^(No|Non)$/i), { ms: 14000 });
      ctx.expect(!!asked, "a Divine Smite cast by hand: the Elemental Smite question opens");
      const again = await answerChoice(ctx, ASK, () => null, { ms: 5000 });
      const lines = await settledLines(ctx, /Divine Smite|Châtiment divin/i);
      ctx.expect(!again && lines.length === 1 && lines[0] === 1, `the offer fires exactly once for the card (${JSON.stringify(lines)} line(s), a second window: ${!!again})`);
    }

    // 5. Opposites: Thunderous Smite instead of Divine Smite, a hit with no smite, no Channel Divinity use left.
    await fresh();
    await ctx.call("update-actor", { actorId: pal.actorId, actorData: { "system.spells.spell2.value": 2 } }).catch(() => {});
    if ( !ctx.expect(await fight(), "combat: the Paladin's turn (opposites)") ) return;
    s = await strike(/tonnerre|Thunderous/i, null, { ms: 14000 });
    let weapon = await offersSettled(ctx, /Longsword|Épée longue/i, { ms: 20000 });
    ctx.expect(s.hit && !s.asked && (weapon === 0), `Thunderous Smite instead of Divine Smite: no Elemental Smite question (the weapon's card asked ${weapon} offer, waited as long as a question would take)`);
    await fresh();
    if ( !ctx.expect(await fight(), "combat: the Paladin's turn (no smite)") ) return;
    s = await strike(/^(No|Non|Pas)/i, null, { ms: 14000 });
    weapon = await offersSettled(ctx, /Longsword|Épée longue/i, { ms: 20000 });
    ctx.expect(s.hit && !s.asked && (weapon === 0), `a hit with no smite: no Elemental Smite question (the weapon's card asked ${weapon} offer)`);
    await fresh();
    await setChannelSpent(before0.max ?? 2);
    if ( !ctx.expect(await fight(), "combat: the Paladin's turn (no Channel Divinity)") ) return;
    s = await strike(/divin|Divine/i, null, { ms: 14000 });
    const none = await offersSettled(ctx, /Divine Smite|Châtiment divin/i, { ms: 20000 });
    ctx.expect(s.hit && !s.asked && (none !== null), `no Channel Divinity use left: the smite's offer is settled (${none} asked) and no question opens (${JSON.stringify(await channelUses())})`);
    await endFight();
  }
};
