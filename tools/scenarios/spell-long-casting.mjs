/**
 * Spells spec SPL-62 (owner decision 2026-12-11, accepted limit L1): a spell whose casting takes one minute or longer is cast at once,
 * and in combat it is still refused to an Incapacitated caster. « Arène des refus », GM side, a combat of the Mage des refus and the
 * Mannequin des refus, the Mage first.
 *  1. On its turn, the Mage casts Alarm (one minute, lent at will): the card comes at once and the turn's Action stays free.
 *  2. Opposite: Ray of Frost (one Action) spends the Action.
 *  3. Incapacitated, Alarm gets the "Incapacitated" reason; opposite, without the condition the reason is gone.
 * The Mage's condition and the lent spell are put back by the runner.
 */
const PHB = "Compendium.dnd-players-handbook.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const INCAPACITATED = /Incapacitated|Neutralisé/i;

export default {
  name: "spells spec — a one-minute spell is cast at once in combat, Action free; refused to an Incapacitated caster",
  scene: "Arène des refus",

  async run(ctx) {
    const mage = await ctx.token("Mage des refus");
    const dummy = await ctx.token("Mannequin des refus");
    const alarm = await ctx.ensureItem(mage, `${PHB}spells.Item.phbsplAlarm00000`, { system: { method: "atwill" } });
    const ray = await ctx.itemId(mage.id, "ray-of-frost");
    const hp0 = await ctx.hp(dummy);
    ctx.restore(() => ctx.setHp(dummy, hp0));
    ctx.restore(() => ctx.call("set-status", { tokenId: mage.id, statusId: "incapacitated", active: false }).catch(() => {}));

    await ctx.startCombat([mage, dummy]);
    const cid = ctx.ownCombat;
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 15000 }))?.result;
    const ids = await script(`return Object.fromEntries(game.combats.get(args.cid).combatants.map(x => [x.tokenId, x.id]));`, { cid });
    for ( const [token, value] of [[mage, 20], [dummy, 5]] ) await ctx.call("set-initiative", { combatantId: ids[token.id], value, combatId: cid });
    const current = () => script(`return game.combats.get(args.cid).combatant?.tokenId ?? null;`, { cid });
    for ( let i = 0; (i < 3) && ((await current()) !== mage.id); i++ ) { await ctx.nextTurn(); await pause(2000); }
    if ( !ctx.expect((await current()) === mage.id, "the Mage's turn") ) return;
    const budget = () => ctx.engine("budget", { tokenId: mage.id });

    // 1. Alarm, one minute: at once, Action free.
    const start = await budget();
    ctx.expect(start?.action === 1, `the turn starts with its Action (${JSON.stringify(start)})`);
    const since = await ctx.lastMessageId();
    const used = await ctx.use({ tokenId: mage.id, itemId: alarm, activityType: "utility", consume: false });
    await pause(2500);
    ctx.expect(!!used?.usageMessageId && (await ctx.messagesSince(since)).some(m => m.id === used.usageMessageId),
      `Alarm: the card comes at once (${used?.usageMessageId ?? "no card"})`);
    const afterAlarm = await budget();
    ctx.expect(afterAlarm?.action === 1 && afterAlarm?.bonus === start?.bonus, `Alarm: the Action stays free (${JSON.stringify(afterAlarm)})`);

    // 2. Opposite: Ray of Frost spends the Action.
    await ctx.setHp(dummy, 999);
    await ctx.use({ tokenId: mage.id, itemId: ray, activityType: "attack", targetTokenIds: [dummy.id], consume: false });
    await pause(3000);
    const afterRay = await budget();
    ctx.expect(afterRay?.action === 0, `Ray of Frost: the Action is spent (${JSON.stringify(afterRay)})`);

    // 3. Incapacitated: Alarm is refused; opposite, without the condition the reason is gone.
    const issues = () => ctx.engine("issues", { tokenId: mage.id, itemId: alarm });
    await ctx.call("set-status", { tokenId: mage.id, statusId: "incapacitated", active: true });
    await pause(800);
    const refused = await issues();
    ctx.expect(refused.some(l => INCAPACITATED.test(l)), `Incapacitated, Alarm: refused (${refused.join(" | ").slice(0, 200)})`);
    await ctx.call("set-status", { tokenId: mage.id, statusId: "incapacitated", active: false });
    await pause(800);
    const free = await issues();
    ctx.expect(!free.some(l => INCAPACITATED.test(l)), `condition removed: no Incapacitated reason (${free.join(" | ").slice(0, 200)})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
