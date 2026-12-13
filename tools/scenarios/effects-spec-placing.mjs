/**
 * Effects spec (prive/specs/EFFECTS.md) — how an effect is placed and what it carries, in the Arène de test, out of combat.
 *  1. EFF-21 (journal §16.47): the Clerc casts Invisibility on itself — the item's own use does not end its effect. Then a test mace
 *     whose item says `breaksOn: ["attack"]` (world overlay) puts its own effect on the Clerc; the Clerc attacks the Zombi with that
 *     mace: the attack roll ends the mace's effect, and the engine's log says so.
 *  2. EFF-36 (§333): effects carrying the Exhaustion condition are created on the Guerrier — a bare one raises the level by one and is
 *     removed whole; one with other changes stays, without the condition; at level 6 the level stays 6.
 *  3. EFF-60 (§5.3, §16): the Clerc casts Aid on the Guerrier — the placed effect carries the use card (`system.origin.message`), the
 *     Clerc's activity and item, and the cast level; Enhance Ability adds the link to the Clerc's concentration.
 *  4. EFF-70 (§16.9): the Magicien casts Armor of Agathys twice (level 1, then 2) — one mark only, a new one, at the new level, from the
 *     second card.
 * Put back: the effects placed, the Exhaustion level, Hit Points, the overlay, the items lent.
 */
const MODULE_ID = "dnd5e-combat";
const PHB = "Compendium.dnd-players-handbook.";
const SRD = "Compendium.dnd5e.spells24.Item.";
const TEST_ID = "essai-rompt-das";
const TAG = "das-spec-placing";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "effects spec — the item's own use keeps its effect, its attack ends it; Exhaustion effects; a placed effect's origin; a mark replaced",

  async run(ctx) {
    const packs = await ctx.call("list-compendiums", {}).catch(() => null);
    if ( !JSON.stringify(packs ?? "").includes("dnd-players-handbook.spells") ) { ctx.log("Player's Handbook absent: not applicable"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Clerc", "Guerrier", "Zombi", "Magicien"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Clerc, Guerrier, Zombi, Magicien required: not applicable"); return; }
    const clerc = await ctx.token("Clerc");
    const guerrier = await ctx.token("Guerrier");
    const zombi = await ctx.token("Zombi");
    const mage = await ctx.token("Magicien");
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args }))?.result;
    for ( const t of [clerc, guerrier, zombi, mage] ) {
      const hp = await ctx.hp(t);
      ctx.restore(() => ctx.setHp(t, hp));
    }
    const settle = async used => { if ( used?.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 30000 }).catch(() => null); await pause(1500); };
    // The engine's log lines that appeared since `before` (the connector's buffer is not cleared by reading it).
    const newLog = async before => (await ctx.engineLog()).filter(l => !before.has(l)).join("\n");
    const raw = async (token, id) => (await ctx.effects(token)).find(e => (e._id ?? e.id) === id) ?? null;

    // 1. EFF-21.
    ctx.restore(() => ctx.removeEffectsFrom(clerc, "invisibility"));
    ctx.restore(() => ctx.removeStatusEffects(clerc, "concentrating"));
    const invis = await ctx.ensureItem(clerc, `${PHB}spells.Item.phbsplInvisibili`, { system: { method: "atwill" } });
    let seen = new Set(await ctx.engineLog());
    await settle(await ctx.use({ tokenId: clerc.id, itemId: invis, consume: false, targetTokenIds: [clerc.id] }));
    const veiled = await ctx.effectsFrom(clerc, "invisibility");
    ctx.expect(veiled.length > 0, `Invisibility cast by the Clerc on itself: its effect is there after the cast — the item's own use does not end it (${veiled.map(e => e.effect).join(", ") || "none"})`);
    const log1 = await newLog(seen);
    ctx.expect(!/ ends \(/.test(log1), `no « ends » line in the engine's log after the Clerc's own cast (${log1.split("\n").filter(l => / ends \(/.test(l)).join(" | ")})`);
    await ctx.removeEffectsFrom(clerc, "invisibility");
    await ctx.removeStatusEffects(clerc, "concentrating");

    const mace = await ctx.ensureItem(clerc, `${PHB}equipment.Item.phbwepMace000000`, { system: { identifier: TEST_ID, equipped: true, proficient: 1 } });
    const effectId = await script(`
      const item = canvas.tokens.get(args.t)?.actor?.items.get(args.i);
      const [e] = await item.createEmbeddedDocuments("ActiveEffect", [{ name: "Test: breaks", img: "icons/svg/aura.svg", transfer: false,
        changes: [{ key: "system.attributes.ac.bonus", mode: 2, value: "1" }], flags: { world: { [args.tag]: true } } }]);
      return e.id;`, { t: clerc.id, i: mace, tag: TAG });
    const { before } = await ctx.engine("overrideContent", { identifier: TEST_ID, entry: { breaksOn: ["attack"] } });
    ctx.restore(() => ctx.engine("overrideContent", { identifier: TEST_ID, entry: before }).catch(() => {}));
    ctx.restore(() => ctx.removeEffectsNamed(clerc, /^Test: breaks$/));
    const placed = await ctx.engine("placeItemEffect", { tokenId: clerc.id, casterId: clerc.id, itemId: mace, effectId });
    await pause(800);
    if ( ctx.expect(!!(await raw(clerc, placed.effectId)), "the test mace's effect is on the Clerc") ) {
      const grid = await ctx.gridSize();
      const z = await ctx.position(zombi);
      const home = await ctx.position(clerc);
      ctx.restore(() => ctx.call("move-token", { tokenId: clerc.id, x: home.x, y: home.y }));
      await ctx.call("move-token", { tokenId: clerc.id, x: z.x + grid, y: z.y, elevation: 0 });
      await pause(800);
      seen = new Set(await ctx.engineLog());
      const attack = await ctx.use({ tokenId: clerc.id, itemId: mace, activityType: "attack", targetTokenIds: [zombi.id] });
      await settle(attack);
      ctx.expect(!(await raw(clerc, placed.effectId)), "an attack roll with that same mace ends the mace's own effect");
      const log2 = await newLog(seen);
      ctx.expect(/: Test: breaks ends \(attack\)/.test(log2), `the engine's log: « <Clerc>: Test: breaks ends (attack) » (${log2.split("\n").filter(l => /ends \(/.test(l)).join(" | ") || "no line"})`);
    }

    // 2. EFF-36.
    const level = async () => (await ctx.engine("stats", { tokenId: guerrier.id }))?.exhaustion ?? null;
    const setLevel = value => script(`await canvas.tokens.get(args.t)?.actor?.update({ "system.attributes.exhaustion": args.v }); return true;`, { t: guerrier.id, v: value });
    const level0 = await level();
    ctx.restore(async () => { await setLevel(level0 ?? 0); await ctx.removeEffectsNamed(guerrier, /^Test: exh/); });
    const create = data => script(`
      const [e] = await canvas.tokens.get(args.t).actor.createEmbeddedDocuments("ActiveEffect", [args.d]); return e.id;`, { t: guerrier.id, d: { img: "icons/svg/downgrade.svg", ...data } });
    await setLevel(0);
    await pause(500);
    const a = await create({ name: "Test: exh A", statuses: ["exhaustion"] });
    await pause(2000);
    ctx.expect((await level()) === 1, `a bare effect carrying Exhaustion: level 0 → 1 (${await level()})`);
    ctx.expect(!(await raw(guerrier, a)), "the bare effect is then removed whole");
    const b = await create({ name: "Test: exh B", statuses: ["exhaustion"], changes: [{ key: "system.attributes.ac.bonus", mode: 2, value: "1" }] });
    await pause(2000);
    const kept = await raw(guerrier, b);
    ctx.expect((await level()) === 2, `an effect carrying Exhaustion and a change: level 1 → 2 (${await level()})`);
    ctx.expect(!!kept && !(kept.statuses ?? []).includes("exhaustion") && ((kept.system?.changes ?? kept.changes ?? []).length === 1),
      `that effect stays, without the condition, its change kept (${JSON.stringify(kept ? { statuses: kept.statuses, changes: (kept.system?.changes ?? kept.changes ?? []).length } : null)})`);
    await setLevel(6);
    await pause(500);
    const c = await create({ name: "Test: exh C", statuses: ["exhaustion"] });
    await pause(2000);
    ctx.expect((await level()) === 6, `at level 6, one more Exhaustion effect: the level stays 6 (${await level()})`);
    ctx.expect(!(await raw(guerrier, c)), "and that effect is removed");
    await setLevel(level0 ?? 0);

    // 3. EFF-60.
    ctx.restore(() => ctx.removeEffectsFrom(guerrier, "aid", "enhance-ability"));
    ctx.restore(() => ctx.removeStatusEffects(clerc, "concentrating"));
    await ctx.ensureItem(clerc, `${SRD}phbsplAid0000000`, { system: { method: "atwill" } });
    await ctx.ensureItem(clerc, `${SRD}phbsplEnhanceAbi`, { system: { method: "atwill" } });
    const aidItem = await ctx.itemId(clerc.id, "aid");
    const aidUse = await ctx.use({ tokenId: clerc.id, identifier: "aid", consume: false, targetTokenIds: [guerrier.id], usageConfig: { spell: { slot: "spell3" } } });
    await pause(1200);
    await ctx.engine("rollCard", { messageId: aidUse.usageMessageId }).catch(() => null);
    await settle(aidUse);
    const [aid] = await ctx.effectsFrom(guerrier, "aid");
    const aidRaw = aid ? await raw(guerrier, aid.id) : null;
    const o = aidRaw?.system?.origin ?? {};
    if ( ctx.expect(!!aidRaw, "Aid: its effect is placed on the Guerrier") ) {
      ctx.expect(String(o.message ?? "").endsWith(`ChatMessage.${aidUse.usageMessageId}`), `the effect carries the use card (${o.message} / ${aidUse.usageMessageId})`);
      ctx.expect(String(o.activity ?? "").includes(`Item.${aidItem}.Activity.`), `the effect carries the Clerc's activity, of the Aid item on its sheet (${o.activity})`);
      ctx.expect(aid.identifier === "aid", `the item read from the origin is Aid (${aid.identifier})`);
      ctx.expect(aidRaw.flags?.dnd5e?.spellLevel === 3, `the cast level comes with it (${aidRaw.flags?.dnd5e?.spellLevel})`);
    }
    const enhUse = await ctx.use({ tokenId: clerc.id, identifier: "enhance-ability", consume: false, targetTokenIds: [guerrier.id],
      usageConfig: { [MODULE_ID]: { choice: "EGnngHgGBzTyThW6" } } });
    await settle(enhUse);
    const [enh] = await ctx.effectsFrom(guerrier, "enhance-ability");
    const enhRaw = enh ? await raw(guerrier, enh.id) : null;
    const conc = (await ctx.effects(clerc)).find(e => (e.statuses ?? []).includes("concentrating"));
    if ( ctx.expect(!!enhRaw && !!conc, "Enhance Ability: its effect on the Guerrier, the Clerc concentrating") ) {
      const link = enhRaw.flags?.dnd5e?.dependentOn ?? "";
      ctx.expect(link.endsWith(`ActiveEffect.${conc._id ?? conc.id}`), `the effect is linked to the Clerc's concentration (${link})`);
      ctx.expect(String(enhRaw.system?.origin?.message ?? "").endsWith(`ChatMessage.${enhUse.usageMessageId}`), "and carries its own use card");
    }

    // 4. EFF-70.
    ctx.restore(() => ctx.removeEffectsNamed(mage, /Agathys/i));
    await ctx.ensureItem(mage, `${PHB}spells.Item.phbsplArmorofAga`);
    const traces = async () => (await ctx.effects(mage)).filter(e => e.flags?.[MODULE_ID]?.trace);
    const agathys = async slot => {
      const used = await ctx.use({ tokenId: mage.id, identifier: "armor-of-agathys", activityType: "heal", consume: false, targetTokenIds: [mage.id], usageConfig: { spell: { slot } } });
      await pause(2000);
      return used;
    };
    await agathys("spell1");
    const t1 = await traces();
    if ( !ctx.expect(t1.length === 1, `Armor of Agathys: one mark on the Magicien (${t1.length})`) ) return;
    const second = await agathys("spell2");
    const t2 = await traces();
    ctx.expect(t2.length === 1, `cast again: still one mark (${t2.map(e => e.name).join(", ")})`);
    ctx.expect(!!t2[0] && ((t2[0]._id ?? t2[0].id) !== (t1[0]._id ?? t1[0].id)), "the mark is a new one: the first was replaced");
    ctx.expect(t2[0]?.flags?.dnd5e?.spellLevel === 2, `the new mark is at the new level (${t2[0]?.flags?.dnd5e?.spellLevel})`);
    ctx.expect(String(t2[0]?.system?.origin?.message ?? "").endsWith(`ChatMessage.${second.usageMessageId}`), "the new mark comes from the second card");
  }
};
