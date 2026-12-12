/**
 * The world's "without DAS" list (owner's request, 2026-12-05): dnd5e identifiers whose items never go through DAS — every use is
 * dnd5e's alone (runtime/table/vanilla.mjs marks it at `dnd5e.preUseActivity`, as the "Use without DAS" entry of §395 does), and the
 * engine reads no rule for them (adapter/content/content.mjs `contentOf` returns nothing). Managed through `api.vanilla`
 * (`list`, `listed`, `add`, `remove`).
 * Played on the default arena, Alara's Sacred Flame on the Zombi, and an invented feature lent to Alara ("Ember Ward", an aura
 * registered by this scenario — nothing from a book):
 *  1. `add("sacred-flame")`: listed, said by `api.content.of` and by the verdict, one chat line for the whole table.
 *  2. A plain use (as the sheet does): the card carries the "without DAS" mark, the engine opens no resolution, asks no save,
 *     touches no hit point.
 *  3. `remove("sacred-flame")`: the same use is the engine's again (resolution opened, save rolled).
 *  4. Passive rule: Ember Ward's aura copy sits on Alara; listed, the copy falls and `contentOf` reads nothing; taken off, it is back.
 *  5. An engine action cannot be listed (`refused`, reason `reserved`); a player cannot change the list (GM only — not played: the
 *     bench has no player client).
 * Everything is put back: the list, the feature, the registered table, the Zombi's hit points.
 */
const MODULE_ID = "dnd5e-combat";
const SOURCE = "scenario-sans-das-liste";
const WARD = "test-ember-ward";
const sleep = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "items without DAS — the world's list: used by dnd5e alone, no passive rule, back when taken off",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Alara", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Alara or Zombi missing: not applicable"); return; }
    const alara = await ctx.token("Alara");
    const zombi = await ctx.token("Zombi");
    const hp = await ctx.hp(zombi);
    ctx.restore(() => ctx.setHp(zombi, hp));
    const script = (code, args={}, waitMs=20000) => ctx.call("run-script", { waitMs, args: { alara: alara.id, zombi: zombi.id, ...args }, code })
      .then(r => r.result ?? {});

    const before = (await script(`return { list: game.modules.get("${MODULE_ID}").api.vanilla.list() };`)).list ?? [];
    ctx.restore(() => ctx.engine("setting", { key: "withoutDas", value: before }));
    await ctx.engine("setting", { key: "withoutDas", value: before.filter(id => ![WARD, "sacred-flame"].includes(id)) });

    // 1. Listing Sacred Flame.
    const listed = await script(`
      const api = game.modules.get("${MODULE_ID}").api;
      const item = canvas.tokens.get(args.alara).actor.items.find(i => api.content.identifierOf(i).id === "sacred-flame");
      if ( !item ) return { missing: true };
      const messages = game.messages.contents.length;
      const result = await api.vanilla.add(item);
      await new Promise(r => setTimeout(r, 800));
      const line = game.messages.contents.slice(messages).find(m => m.flags?.["${MODULE_ID}"]?.withoutDasList);
      return { added: result.added, list: api.vanilla.list(), byItem: api.vanilla.listed(item), byId: api.vanilla.listed("sacred-flame"),
        content: api.content.of(item), verdict: api.content.verdict(item).withoutDas, line: line?.content ?? null,
        whisper: line?.whisper?.length ?? 0 };`);
    if ( !ctx.expect(!listed.missing, "Alara has Sacred Flame") ) return;
    ctx.expect(JSON.stringify(listed.added) === '["sacred-flame"]' && listed.list.includes("sacred-flame"), `add: "sacred-flame" joins the list (${JSON.stringify(listed.list)})`);
    ctx.expect(listed.byItem && listed.byId, "listed, asked by item and by identifier");
    ctx.expect((listed.content?.entry === null) && (listed.content?.withoutDas === true), "contentOf: nothing read, `withoutDas`");
    ctx.expect(listed.verdict === true, "the verdict says the item is listed");
    ctx.expect(!!listed.line && /Sacred Flame|Flamme sacrée/i.test(listed.line) && (listed.whisper === 0), `one chat line for the whole table, naming the item (${listed.line})`);

    // 2. A plain use: dnd5e alone.
    const plainUse = () => script(`
      const api = game.modules.get("${MODULE_ID}").api;
      const actor = canvas.tokens.get(args.alara).actor;
      const item = actor.items.find(i => api.content.identifierOf(i).id === "sacred-flame");
      const activity = item.system.activities.find(a => a.type === "save") ?? item.system.activities.contents[0];
      canvas.tokens.get(args.zombi).setTarget(true, { releaseOthers: true });
      const messages = game.messages.contents.length;
      await activity.use({}, { configure: false }, {});
      await new Promise(r => setTimeout(r, 4000));
      const since = game.messages.contents.slice(messages);
      const usage = since.find(m => m.type === "usage") ?? since[0] ?? null;
      game.user.targets.forEach(t => t.setTarget(false, { releaseOthers: false }));
      return { cards: since.map(m => m.type), mark: usage?.flags?.["${MODULE_ID}"]?.vanilla === true,
        resolution: !!usage?.flags?.["${MODULE_ID}"]?.resolution, is: usage ? api.vanilla.is(usage) : null, usageId: usage?.id ?? null };`, {}, 30000);
    await ctx.setHp(zombi, hp);
    const alone = await plainUse();
    ctx.expect(alone.mark === true && alone.is === true, `listed: the use card carries the "without DAS" mark (${JSON.stringify(alone.cards)})`);
    ctx.expect(alone.resolution === false, "listed: the engine opens no resolution");
    ctx.expect(!alone.cards.includes("save"), `listed: no save asked by the engine (${JSON.stringify(alone.cards)})`);
    ctx.expect((await ctx.hp(zombi)) === hp, "listed: the Zombi's hit points untouched");

    // 3. Taken off the list: the engine's again.
    const off = await script(`
      const api = game.modules.get("${MODULE_ID}").api;
      const item = canvas.tokens.get(args.alara).actor.items.find(i => api.content.identifierOf(i).id === "sacred-flame");
      const result = await api.vanilla.remove("sacred-flame");
      return { removed: result.removed, list: api.vanilla.list(), listed: api.vanilla.listed(item), verdict: api.content.verdict(item).withoutDas };`);
    ctx.expect(JSON.stringify(off.removed) === '["sacred-flame"]' && !off.listed && (off.verdict === false), `remove: off the list (${JSON.stringify(off.list)})`);
    // The item was used without DAS a moment ago on this client (marked for two minutes, §395): an ordinary use clears that mark.
    const since = await ctx.lastMessageId();
    const used = await ctx.use({ tokenId: alara.id, identifier: "sacred-flame", activityType: "save", targetTokenIds: [zombi.id] });
    await ctx.settle(used.usageMessageId).catch(() => null);
    const after = await ctx.messagesSince(since);
    const usage = after.find(m => m.id === used.usageMessageId) ?? after.find(m => m.type === "usage");
    ctx.expect(!!usage?.flags?.[MODULE_ID]?.resolution && !usage?.flags?.[MODULE_ID]?.vanilla, "off the list: the engine resolves the use again");
    ctx.expect(after.some(m => m.type === "save"), "off the list: the Zombi's save is rolled");
    await ctx.setHp(zombi, hp);

    // 4. Passive rule: an invented aura.
    ctx.restore(() => script(`
      game.modules.get("${MODULE_ID}").api.content.unregister("${SOURCE}");
      const actor = canvas.tokens.get(args.alara).actor;
      const ids = actor.items.filter(i => i.system?.identifier === "${WARD}").map(i => i.id);
      if ( ids.length ) await actor.deleteEmbeddedDocuments("Item", ids);
      return true;`).catch(() => {}));
    const ward = await script(`
      const api = game.modules.get("${MODULE_ID}").api;
      const result = api.content.register("${SOURCE}", { "${WARD}": { aura: { includeSelf: true, affects: "ally", radius: 10, units: "ft",
        changes: [{ key: "system.attributes.init.bonus", value: "1", type: "add" }] } } });
      const actor = canvas.tokens.get(args.alara).actor;
      const [item] = await actor.createEmbeddedDocuments("Item", [{ name: "Ember Ward (test)", type: "feat", img: "icons/svg/aura.svg",
        system: { identifier: "${WARD}", description: { value: "<p>A warm glow steadies those who stand close.</p>" } } }]);
      return { accepted: result.accepted, rejected: result.rejected, itemId: item.id };`);
    if ( !ctx.expect((ward.accepted ?? []).includes(WARD), `the invented aura is registered (${JSON.stringify(ward.rejected ?? {})})`) ) return;
    const copy = async () => (await ctx.effects(alara)).some(e => e.flags?.[MODULE_ID]?.aura?.key === WARD);
    const until = async wanted => { for ( let i = 0; i < 16; i++ ) { if ( (await copy()) === wanted ) return true; await sleep(500); } return false; };
    ctx.expect(await until(true), "Ember Ward: its aura copy sits on Alara");

    const cut = await script(`
      const api = game.modules.get("${MODULE_ID}").api;
      const item = canvas.tokens.get(args.alara).actor.items.get(args.itemId);
      const result = await api.vanilla.add("${WARD}", { announce: false });
      return { added: result.added, content: api.content.of(item), verdict: api.content.verdict(item) };`, { itemId: ward.itemId });
    ctx.expect((cut.content?.entry === null) && cut.content?.withoutDas, "listed: contentOf reads nothing of the aura");
    ctx.expect(cut.verdict?.withoutDas && (cut.verdict?.status === "rules"), "listed: the verdict still shows the rule, and says it is not read");
    ctx.expect(await until(false), "listed: the aura copy falls from Alara");

    await script(`return game.modules.get("${MODULE_ID}").api.vanilla.remove("${WARD}", { announce: false });`);
    ctx.expect(await until(true), "taken off the list: the aura copy is back on Alara");

    // 5. What cannot be listed.
    const refused = await script(`
      const api = game.modules.get("${MODULE_ID}").api;
      const result = await api.vanilla.add(["${MODULE_ID}-dash", "Not An Identifier"], { announce: false });
      return { refused: result.refused, list: api.vanilla.list() };`);
    ctx.expect((refused.refused ?? []).some(r => r.reason === "reserved") && (refused.refused ?? []).some(r => r.reason === "invalid")
      && !refused.list.includes(`${MODULE_ID}-dash`), `an engine action and a wrong identifier are refused (${JSON.stringify(refused.refused)})`);
  }
};
