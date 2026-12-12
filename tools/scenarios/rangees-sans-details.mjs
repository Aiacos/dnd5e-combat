/**
 * "One row per target" (`chatRows`): the action's card shows the rolls as dice blocks and has no "Details" button; with
 * "One card per action" alone the button is there, since the rolls are one line of text. Spell Arena: Lanceur shoots Fire Bolt
 * at Cible.
 * Both settings are put back at the end.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "rangees-sans-details — one row per target: dice blocks, no Details button",

  scene: "Arène des sorts",

  async run(ctx) {
    const sorc = await ctx.token("Lanceur");
    const zombi = await ctx.token("Cible");
    const bolt = await ctx.ensureItem(sorc, "Compendium.dnd5e.spells24.Item.phbsplFireBolt00", { system: { method: "atwill" } });
    const hp0 = await ctx.hp(zombi);
    ctx.restore(() => ctx.setHp(zombi, hp0));
    for ( const key of ["chatCompact", "chatRows"] ) {
      const now = await ctx.engine("setting", { key, value: key === "chatCompact" });
      ctx.restore(() => ctx.engine("setting", { key, value: now.before }));
    }

    async function shoot() {
      const used = await ctx.use({ tokenId: sorc.id, itemId: bolt, activityType: "attack", targetTokenIds: [zombi.id] });
      await ctx.settle(used.usageMessageId);
      await pause(1500);
      const cards = await ctx.engine("chatCards", { count: 12 });
      const card = cards.find(c => c.id === used.usageMessageId) ?? null;
      const attack = cards.find(c => (c.type === "attack") && (c.origin === used.usageMessageId)) ?? null;
      const blocks = (await ctx.call("run-script", { code: `return document.querySelectorAll(
        '#chat .chat-message[data-message-id="${used.usageMessageId}"] .midi-results .dice-roll').length;` }))?.result ?? null;
      ctx.log(`card: details ${JSON.stringify(card?.details ?? null)}, text lines ${card?.rolls?.length ?? 0}, `
        + `dice blocks ${blocks}, attack roll card hidden ${attack?.hidden}`);
      return { details: card?.details ?? null, lines: card?.rolls ?? [], blocks, hidden: attack?.hidden ?? null };
    }

    // 1. One card per action alone: a line of text per roll, and the button that unfolds the roll cards.
    const text = await shoot();
    ctx.expect(!!text.details, `one card per action: the "Details" button is on the card (${text.details})`);
    ctx.expect(text.lines.length > 0 && text.blocks === 0, `the rolls are lines of text (${text.lines.length}), no dice block`);
    ctx.expect(text.hidden === true, "the attack roll card is folded");

    // 2. One row per target: dice blocks, no button.
    await ctx.engine("setting", { key: "chatRows", value: true });
    await pause(500);
    const rows = await shoot();
    ctx.expect(rows.details === null, `one row per target: no "Details" button (${rows.details})`);
    ctx.expect(rows.blocks > 0, `the rolls are dice blocks (${rows.blocks})`);
    ctx.expect(rows.hidden === true, "the attack roll card stays folded");
  }
};
