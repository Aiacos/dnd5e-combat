/**
 * Kyllian's Discord report « Description shown instead of Chat Description » (2026-12-09): using a weapon posts the item's full
 * description in the chat, where he wants only the Chat Description. dnd5e 6.1.2 builds the usage card itself
 * (`ItemDataModel#getCardData`: the activity's own description, else `description.chat`, else `description.value`) — DAS only adds
 * its banners. Repro with the Paladin's longsword against the Bandit:
 *  1. Chat Description empty: the usage card shows the full description (dnd5e's fallback — the case of the screenshot);
 *  2. Chat Description filled: the card shows it, and not the full description.
 * Restores both descriptions, HP, positions.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const FULL = "FULL-DESCRIPTION-MARK";
const CHAT = "CHAT-DESCRIPTION-MARK";

export default {
  name: "kyllian-description-tchat — the usage card shows the Chat Description when filled, the full one otherwise (dnd5e)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const need = ["Paladin", "Bandit"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} needed: not applicable`); return; }
    const pal = await ctx.token("Paladin");
    const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const home = { pal: await ctx.position(pal), bandit: await ctx.position(bandit), hp: await ctx.hp(bandit) };
    ctx.restore(async () => {
      await ctx.call("move-token", { tokenId: bandit.id, x: home.bandit.x, y: home.bandit.y, elevation: home.bandit.elevation ?? 0 }).catch(() => {});
      await ctx.setHp(bandit, home.hp).catch(() => {});
    });
    const ours = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before })); return r; };
    await ours("theaterOfMind", false);
    const conceal = (await ctx.call("run-script", { code: `return game.settings.get("dnd5e", "concealItemDescriptions");` }))?.result;
    ctx.log(`dnd5e « Conceal item descriptions » in this world: ${conceal}`);

    const sword = await ctx.itemId(pal.id, "longsword");
    const item = ((await ctx.call("get-actor", { actorId: pal.actorId })).items ?? []).find(i => i._id === sword);
    const desc0 = item?.system?.description ?? {};
    const activityDescs = Object.values(item?.system?.activities ?? {}).map(a => a.description?.value ?? "").filter(Boolean);
    ctx.log(`longsword activities with their own description: ${activityDescs.length}`);
    const write = (value, chat) => ctx.call("upsert-actor-item", { actorId: pal.actorId,
      itemData: { "system.description.value": value, "system.description.chat": chat }, match: { path: "_id", value: sword } });
    ctx.restore(() => write(desc0.value ?? "", desc0.chat ?? "").catch(() => {}));
    await ctx.call("move-token", { tokenId: bandit.id, x: home.pal.x + grid, y: home.pal.y, elevation: home.pal.elevation ?? 0 });
    await pause(700);

    /** Uses the longsword on the Bandit: the usage card's stored description and its rendered HTML. */
    const card = async () => {
      await ctx.setHp(bandit, 300).catch(() => {});
      const u = await ctx.use({ tokenId: pal.id, itemId: sword, activityType: "attack", targetTokenIds: [bandit.id] });
      await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(1000);
      return (await ctx.call("run-script", { code: `const m = game.messages.get(${JSON.stringify(u.usageMessageId)});
        if ( !m ) return null;
        const html = await m.renderHTML();
        return { type: m.type, stored: String(m.system?.description ?? ""), content: String(m.content ?? ""), html: html?.outerHTML ?? "" };` }))?.result ?? null;
    };

    await write(`<p>${FULL}</p>`, "");
    const a = await card();
    if ( ctx.expect(!!a, "Chat Description empty: a usage card") ) {
      ctx.expect(a.html.includes(FULL), "Chat Description empty: the card shows the full description (dnd5e's fallback)");
    }

    await write(`<p>${FULL}</p>`, `<p>${CHAT}</p>`);
    const b = await card();
    if ( ctx.expect(!!b, "Chat Description filled: a usage card") ) {
      ctx.expect(b.html.includes(CHAT), "Chat Description filled: the card shows the Chat Description");
      ctx.expect(!b.html.includes(FULL), "Chat Description filled: the full description is not in the card");
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
