/**
 * Core §663 (issue #320, PR #328 by Aiacos, on §409 and §642): a free hand for the Somatic component when the spell's Material
 * component is a weapon, and when a feature makes a held weapon a Spellcasting Focus. « Arène des refus », the Mage (PHB level 1
 * wizard, a player character), both hands full (a weapon and a Shield). The free-hand refusal is read from `api.ui.cell(activity)`.
 *  1. True Strike (S, M: a weapon the caster is proficient with): a proficient dagger in hand passes; a longsword without proficiency
 *     does not.
 *  2. Steel Wind Strike (S, M: a Melee weapon): a dagger passes, a longbow does not.
 *  3. Conjure Barrage and Conjure Volley (V, S, M: a Melee or Ranged weapon): a longbow and a dagger pass; two shields (no weapon) do
 *     not.
 *  4. Sleep (V, S, M) cast as a Wizard spell, no feature: refused (the weapon is not its Material component).
 *  5. Training in War and Song (Heroes of Faerûn, played only when the module is active): Sleep as a Wizard spell passes with a
 *     proficient longsword or greatsword (Heavy, Two-Handed: only the proficiency the feature grants excludes them); not with a
 *     longbow (Ranged), not with a longsword without proficiency, not when Sleep is a Bard spell.
 *  6. Martial Training (College of Valor): Sleep as a Bard spell passes with a dagger (Simple), a longbow (Martial) and a longsword
 *     without proficiency (none asked); not with an improvised weapon. §665 (literal reading, user's decision 2026-12-09): "spells
 *     from your Bard spell list" — Sleep cast as a Wizard spell passes too (it is on the Bard list); Mage Armor (a Wizard spell, not
 *     on the Bard list) does not.
 *  7. The refusal stays forceable: Sleep (a Wizard spell, no feature) with a longsword and a shield opens the legality window, which
 *     offers to cast anyway (answered « Do not »: nothing is cast).
 */
const MODULE_ID = "dnd5e-combat";
const PHB = "Compendium.dnd-players-handbook.";
const SPELLS = { trueStrike: `${PHB}spells.Item.phbsplTrueStrike`, steelWind: `${PHB}spells.Item.phbsplSteelWindS`,
  barrage: `${PHB}spells.Item.phbsplConjureBar`, volley: `${PHB}spells.Item.phbsplConjureVol`, sleep: `${PHB}spells.Item.phbsplSleep00000`,
  mageArmor: `${PHB}spells.Item.phbsplMageArmor0` };
const MARTIAL_TRAINING = `${PHB}classes.Item.phbbrdMartialTra`;
const WAR_AND_SONG = "Compendium.dnd-heroes-faerun.options.Item.hofBldTrainingin";
const FREE_HAND = /free hand|main libre/i;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "A weapon as the spell's Material component, a weapon a feature makes a Spellcasting Focus: the free hand of the Somatic component (Core §663, #320)",
  scene: "Arène des refus",

  async run(ctx) {
    const mage = await ctx.token("Mage des refus");
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `const A = ${JSON.stringify(args)};\n${code}` }))?.result;
    const actorJs = `const actor = canvas.tokens.get(${JSON.stringify(mage.id)})?.actor;`;
    const before = await ctx.engine("setting", { key: "somaticHands" }).catch(() => null);
    if ( before ) ctx.restore(() => ctx.engine("setting", { key: "somaticHands", value: before.before }));
    await ctx.engine("setting", { key: "somaticHands", value: "pc" });

    // The bench objects (proficiency written on each weapon, so the Mage's own training does not decide), and the spells, lent.
    const setup = await script(`${actorJs}
      const kinds = i => ((i.type === "weapon") && (i.system.type?.value !== "natural")) || ((i.type === "equipment") && (i.system.type?.value === "shield"));
      const held = actor.items.filter(i => kinds(i) && i.system.equipped).map(i => i.id);
      const before = actor.items.map(i => i.id);
      const w = (name, value, baseItem, proficient, properties=[]) => ({ name, type: "weapon",
        system: { type: { value, baseItem }, proficient, properties, equipped: false } });
      const docs = [w("Bench dagger (§663)", "simpleM", "dagger", 1, ["fin", "lgt", "thr"]),
        w("Bench longsword (§663)", "martialM", "longsword", 1, ["ver"]),
        w("Bench longsword, no proficiency (§663)", "martialM", "longsword", 0, ["ver"]),
        w("Bench longbow (§663)", "martialR", "longbow", 1, ["amm", "hvy", "two"]),
        w("Bench greatsword (§663)", "martialM", "greatsword", 1, ["hvy", "two"]),
        w("Bench chair leg (§663)", "improv", "", 1),
        { name: "Bench shield (§663)", type: "equipment", system: { type: { value: "shield", baseItem: "shield" }, armor: { value: 2 }, equipped: false } },
        { name: "Bench second shield (§663)", type: "equipment", system: { type: { value: "shield", baseItem: "shield" }, armor: { value: 2 }, equipped: false } }];
      for ( const [key, uuid] of Object.entries(A.spells) ) {
        const data = (await fromUuid(uuid))?.toObject();
        if ( !data ) return { missing: uuid };
        delete data._id; data.system.prepared = 1; data.system.method = "spell"; data.system.sourceItem = "class:wizard";
        data.flags = { ...(data.flags ?? {}), "${MODULE_ID}": { bench663: key } };
        docs.push(data);
      }
      const made = await actor.createEmbeddedDocuments("Item", docs);
      const id = name => made.find(i => i.name === name)?.id ?? null;
      const spell = key => made.find(i => i.getFlag("${MODULE_ID}", "bench663") === key)?.id ?? null;
      return { held, before, dagger: id("Bench dagger (§663)"), longsword: id("Bench longsword (§663)"),
        unproficient: id("Bench longsword, no proficiency (§663)"), longbow: id("Bench longbow (§663)"), greatsword: id("Bench greatsword (§663)"), improvised: id("Bench chair leg (§663)"),
        shield: id("Bench shield (§663)"), shield2: id("Bench second shield (§663)"), trueStrike: spell("trueStrike"), steelWind: spell("steelWind"), barrage: spell("barrage"), volley: spell("volley"), sleep: spell("sleep"), mageArmor: spell("mageArmor"),
        hof: !!game.modules.get("dnd-heroes-faerun")?.active };`, { spells: SPELLS });
    if ( setup?.missing ) { ctx.expect(false, `the spell ${setup.missing} is installed`); return; }
    if ( !ctx.expect(!!(setup?.dagger && setup?.shield && setup?.sleep), "the bench objects and spells are on the sheet") ) return;
    ctx.restore(() => script(`${actorJs}
      const gone = actor.items.filter(i => !A.before.includes(i.id)).map(i => i.id);
      if ( gone.length ) await actor.deleteEmbeddedDocuments("Item", gone);
      const back = A.held.filter(id => actor.items.get(id)).map(_id => ({ _id, "system.equipped": true }));
      if ( back.length ) await actor.updateEmbeddedDocuments("Item", back);`, setup));

    /** `weapon` and the bench shield alone in hand. */
    const inHand = weapon => script(`${actorJs}
      const kinds = i => ((i.type === "weapon") && (i.system.type?.value !== "natural")) || ((i.type === "equipment") && (i.system.type?.value === "shield"));
      const want = [A.weapon, A.shield];
      const updates = actor.items.filter(kinds).filter(i => !!i.system.equipped !== want.includes(i.id))
        .map(i => ({ _id: i.id, "system.equipped": want.includes(i.id) }));
      if ( updates.length ) await actor.updateEmbeddedDocuments("Item", updates);`, { weapon, shield: setup.shield });
    const filedAs = cls => script(`${actorJs} await actor.items.get(A.sleep).update({ "system.sourceItem": "class:" + A.cls });`, { sleep: setup.sleep, cls });
    /** The free-hand lines of the spell's first activity, or null when the spell is missing. */
    const freeHandLines = spellId => script(`${actorJs}
      const activity = actor.items.get(A.spellId)?.system.activities.contents[0];
      if ( !activity ) return null;
      const re = new RegExp(A.re, "i");
      return (game.modules.get("${MODULE_ID}").api.ui.cell(activity).issues ?? []).filter(l => re.test(l));`,
      { spellId, re: FREE_HAND.source });
    const check = async (label, weapon, spellId, refused) => {
      await inHand(weapon);
      await pause(400);
      const lines = await freeHandLines(spellId);
      if ( !ctx.expect(Array.isArray(lines), `${label}: the spell's refusals are read`) ) return;
      ctx.expect(refused ? (lines.length > 0) : !lines.length,
        `${label}: ${refused ? "refused, no free hand" : "a free hand"} (${lines.join(" | ") || "no free-hand line"})`);
    };

    // 1. True Strike.
    await check("True Strike, proficient dagger + shield", setup.dagger, setup.trueStrike, false);
    await check("True Strike, longsword without proficiency + shield", setup.unproficient, setup.trueStrike, true);
    // 2. Steel Wind Strike.
    await check("Steel Wind Strike, dagger + shield", setup.dagger, setup.steelWind, false);
    await check("Steel Wind Strike, longbow (Ranged) + shield", setup.longbow, setup.steelWind, true);
    // 3. Conjure Barrage.
    await check("Conjure Barrage, longbow + shield", setup.longbow, setup.barrage, false);
    await check("Conjure Barrage, dagger (Melee) + shield", setup.dagger, setup.barrage, false);
    await check("Conjure Barrage, two shields (no weapon)", setup.shield2, setup.barrage, true);
    await check("Conjure Volley, longbow + shield", setup.longbow, setup.volley, false);
    await check("Conjure Volley, two shields (no weapon)", setup.shield2, setup.volley, true);
    // 4. Sleep, no feature.
    await check("Sleep (Wizard), no feature, longsword + shield", setup.longsword, setup.sleep, true);

    const lend = uuid => script(`${actorJs}
      const data = (await fromUuid(A.uuid))?.toObject();
      if ( !data ) return null;
      delete data._id;
      return (await actor.createEmbeddedDocuments("Item", [data]))[0]?.id ?? null;`, { uuid });
    const takeBack = id => script(`${actorJs} await actor.items.get(A.id)?.delete();`, { id });

    // 5. Training in War and Song (Bladesinger).
    if ( !setup.hof ) ctx.log("Heroes of Faerûn not active: Training in War and Song not applicable");
    else {
      const feat = await lend(WAR_AND_SONG);
      if ( ctx.expect(!!feat, "Training in War and Song is lent") ) {
        const read = await script(`${actorJs} const c = game.modules.get("${MODULE_ID}").api.content.of(actor.items.get(A.feat)); return (c?.entry ?? c)?.weaponFocus ?? null;`, { feat });
        ctx.expect(!!read, `the engine reads weaponFocus on the installed item (${JSON.stringify(read)})`);
        await filedAs("wizard");
        await check("Training in War and Song, Sleep (Wizard), proficient longsword + shield", setup.longsword, setup.sleep, false);
        await check("Training in War and Song, Sleep (Wizard), proficient greatsword (Heavy, Two-Handed) + shield", setup.greatsword, setup.sleep, false);
        await check("Training in War and Song, Sleep (Wizard), longbow (Ranged) + shield", setup.longbow, setup.sleep, true);
        await check("Training in War and Song, Sleep (Wizard), longsword without proficiency + shield", setup.unproficient, setup.sleep, true);
        await filedAs("bard");
        await check("Training in War and Song, Sleep (Bard), proficient longsword + shield", setup.longsword, setup.sleep, true);
        await takeBack(feat);
      }
    }

    // 6. Martial Training (College of Valor).
    const valor = await lend(MARTIAL_TRAINING);
    if ( ctx.expect(!!valor, "Martial Training is lent") ) {
      await filedAs("bard");
      await check("Martial Training, Sleep (Bard), dagger (Simple) + shield", setup.dagger, setup.sleep, false);
      await check("Martial Training, Sleep (Bard), longsword without proficiency (no proficiency asked) + shield", setup.unproficient, setup.sleep, false);
      await check("Martial Training, Sleep (Bard), longbow (Martial) + shield", setup.longbow, setup.sleep, false);
      await check("Martial Training, Sleep (Bard), improvised weapon + shield", setup.improvised, setup.sleep, true);
      // §665: the spell list, not the class the spell is cast as.
      const lists = await script(`${actorJs} const r = dnd5e.registry.spellLists; const ids = r?.ready ? r.forType("class", "bard")?.identifiers : null;
        const of = id => actor.items.get(id)?.system.identifier; return { ready: !!ids, sleep: ids?.has(of(A.sleep)) ?? null, mageArmor: ids?.has(of(A.mageArmor)) ?? null };`,
        { sleep: setup.sleep, mageArmor: setup.mageArmor });
      ctx.expect(lists?.ready && (lists.sleep === true) && (lists.mageArmor === false),
        `dnd5e's Bard spell list holds Sleep, not Mage Armor (${JSON.stringify(lists)})`);
      await filedAs("wizard");
      await check("Martial Training, Sleep (Wizard, on the Bard list), dagger + shield", setup.dagger, setup.sleep, false);
      await check("Martial Training, Mage Armor (Wizard, not on the Bard list), dagger + shield", setup.dagger, setup.mageArmor, true);
      await check("Martial Training, Sleep (Wizard), improvised weapon + shield", setup.improvised, setup.sleep, true);
      await takeBack(valor);
    }

    // 7. Forceable: the legality window offers to cast anyway.
    await filedAs("wizard");
    await inHand(setup.longsword);
    const legality = async (ms=8000) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 1000 }).catch(() => null);
        const d = (r?.windows ?? []).find(w => (w.title ?? "").endsWith(` — ${mage.name}`));
        if ( d ) return d;
      }
      return null;
    };
    ctx.restore(async () => {
      const d = await legality(300);
      if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "cancel" }).catch(() => {});
    });
    const since = await ctx.lastMessageId();
    const first = await script(`${actorJs} const a = actor.items.get(A.id)?.system.activities.contents[0]; return a ? { id: a.id, type: a.type } : null;`, { id: setup.sleep });
    const used = await ctx.call("use-activity", { tokenId: mage.id, itemId: setup.sleep, activityType: first?.type, activityId: first?.id,
      configure: false, usageConfig: { [MODULE_ID]: { autoReact: "none" } } }).catch(err => ({ error: String(err?.message ?? err) }));
    if ( used?.error ) ctx.log(`use-activity: ${used.error}`);
    const d = await legality();
    if ( !d ) {
      const r = await ctx.call("list-dialogs", { waitMs: 500 }).catch(() => null);
      ctx.log(`windows open: ${JSON.stringify((r?.windows ?? []).map(w => w.title))}`);
    }
    const said = [d?.title, d?.content, d?.text, ...(d?.lines ?? [])].filter(Boolean).join(" ");
    const buttons = (d?.buttons ?? []).map(b => b?.action ?? b?.id ?? b?.label ?? b);
    ctx.expect(!!d && FREE_HAND.test(said), `Sleep (Wizard), longsword + shield: the legality window says « no free hand » (${said.slice(0, 200)})`);
    ctx.expect(!!d && (!buttons.length || buttons.includes("go")), `it offers to cast anyway (${JSON.stringify(buttons)})`);
    if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "cancel" });
    await pause(1500);
    const usages = (await ctx.messagesSince(since)).filter(m => m.type === "usage");
    ctx.expect(!usages.length, `« Do not »: nothing is cast (${usages.length} usage card(s))`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
