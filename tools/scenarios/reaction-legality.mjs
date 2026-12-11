/**
 * Reactions spec REA-04 and REA-05 (§408, §418): the legality window and the Reaction, « Arène des refus » (`node tools/arene-refus.mjs`),
 * in combat, the Guerrier des refus first, the Mage des refus second. The Mage (pre-generated Wizard, a player character) acts outside
 * its turn, without `confirmed`: the legality window opens at the GM (the one who acts here).
 *  REA-05 — 1. Ray of Frost (an action) outside its turn, Reaction available: the window offers « Use my Reaction » (default);
 *              chosen, the usage card costs the Reaction and the Reaction is spent.
 *           2. The same, Reaction spent: the window has no « Use my Reaction » (answered « Cancel »: nothing is cast).
 *  REA-04 — 3. A test feat whose activity costs a Reaction, Reaction spent: the window gives the reason « You already used your
 *              Reaction »; « Use anyway » forces it: the usage card carries that reason as overridden.
 *           4. Its own turn (the Reaction is back): the same feat is used with no window, nothing overridden.
 *  REA-05 — 5. Ray of Frost on its own turn: no legality window.
 * Sets `refusalMode` (window) and `forcedAlerts` for the run; puts back settings, the test feat, Hit Points and the combat.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const FEAT = "essai-reaction-legalite-das";
const ACTIVITY = "essaiReactLegal1";

export default {
  name: "reactions REA-04, REA-05 — legality window: « Use my Reaction » outside its turn, no Reaction left is refused and forceable",
  scene: "Arène des refus",

  async run(ctx) {
    const mage = await ctx.token("Mage des refus");
    const fighter = await ctx.token("Guerrier des refus");
    const dummy = await ctx.token("Mannequin des refus");
    const ray = await ctx.itemId(mage.id, "ray-of-frost");
    if ( !ctx.expect(!!ray, "the Mage knows Ray of Frost") ) return;
    const hp = await ctx.hp(dummy);
    ctx.restore(() => ctx.setHp(dummy, hp));

    for ( const [key, value] of [["refusalMode", "level"], ["forcedAlerts", true]] ) {
      const { before } = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: before }).catch(() => {}));
    }

    // A test feat: one utility activity that costs a Reaction, targeting the user (nothing to aim).
    const itemData = { name: "Test: reaction", type: "feat", img: "icons/svg/lightning.svg",
      system: { identifier: FEAT, activities: { [ACTIVITY]: { _id: ACTIVITY, type: "utility", name: "React",
        activation: { type: "reaction", value: 1 }, range: { units: "self" } } } } };
    await ctx.call("upsert-actor-item", { actorId: mage.actorId, itemData, match: { path: "system.identifier", value: FEAT } });
    const feat = await ctx.itemId(mage.id, FEAT);
    ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: mage.actorId, itemId: feat }).catch(() => {}));

    // Combat: the Guerrier at 20, the Mage at 10; on the Guerrier's turn.
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    await ctx.startCombat([fighter, mage]);
    const combat = await state();
    for ( const [t, n] of [[fighter, 20], [mage, 10]] ) {
      await ctx.call("set-initiative", { combatantId: combat.combatants.find(x => x.tokenId === t.id).id, value: n, combatId: ctx.ownCombat });
    }
    for ( let i = 0; (i < 3) && ((await current()) !== fighter.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    if ( !ctx.expect((await current()) === fighter.id, "combat: the Guerrier's turn") ) return;

    const reaction = async () => (await ctx.engine("budget", { tokenId: mage.id }).catch(() => null))?.reaction;
    /** The legality window of the Mage (« <item> — Mage des refus »), within `ms`. */
    const legality = async (ms=8000) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 1000 }).catch(() => null);
        const d = (r?.windows ?? []).find(w => / — Mage des refus$/.test(w.title ?? "") && (w.buttons ?? []).some(b => b.action === "cancel"));
        if ( d ) return d;
      }
      return null;
    };
    ctx.restore(async () => {
      const d = await legality(500);
      if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "cancel" }).catch(() => {});
    });
    const use = (itemId, type, targets=[]) => ctx.call("use-activity", { tokenId: mage.id, itemId, activityType: type, configure: false,
      targetTokenIds: targets, usageConfig: { [MODULE_ID]: { autoReact: "none" } } });
    const usages = messages => messages.filter(m => (m.type === "usage") && (m.alias === mage.name));
    const actions = d => (d?.buttons ?? []).map(b => b.action);

    // 1. REA-05: outside its turn, Reaction available — « Use my Reaction ».
    if ( !ctx.expect((await reaction()) >= 1, `the Mage has its Reaction (${await reaction()})`) ) return;
    let since = await ctx.lastMessageId();
    use(ray, "attack", [dummy.id]).catch(() => {});
    let d = await legality();
    if ( !ctx.expect(!!d, "REA-05: Ray of Frost outside its turn opens the legality window") ) return;
    ctx.expect(actions(d).includes("reaction"), `REA-05: the window offers « Use my Reaction » (${actions(d).join(", ")})`);
    await ctx.call("answer-dialog", { id: d.id, button: "reaction" });
    await pause(3000);
    let card = usages(await ctx.messagesSince(since)).find(m => m.flags?.[MODULE_ID]?.cost === "reaction");
    ctx.expect(!!card, "REA-05: chosen, the usage card is paid with the Reaction");
    ctx.expect((await reaction()) === 0, `REA-05: the Mage's Reaction is spent (${await reaction()})`);

    // 2. REA-05, opposite: no Reaction left — no « Use my Reaction ».
    since = await ctx.lastMessageId();
    use(ray, "attack", [dummy.id]).catch(() => {});
    d = await legality();
    if ( ctx.expect(!!d, "Reaction spent: Ray of Frost outside its turn still opens the window") ) {
      ctx.expect(!actions(d).includes("reaction"), `REA-05 opposite: no « Use my Reaction » without a Reaction (${actions(d).join(", ")})`);
      await ctx.call("answer-dialog", { id: d.id, button: "cancel" });
      await pause(1500);
      ctx.expect(!usages(await ctx.messagesSince(since)).length, "cancelled: nothing is cast");
    }

    // 3. REA-04: an activity that costs a Reaction, none left — refused with its reason, forceable.
    since = await ctx.lastMessageId();
    use(feat, "utility").catch(() => {});
    d = await legality();
    if ( ctx.expect(!!d, "REA-04: the Reaction activity with no Reaction left opens the legality window") ) {
      ctx.expect(/already used your Reaction/i.test(d.text ?? ""), `REA-04: the window gives the reason (${(d.text ?? "").replace(/\s+/g, " ").slice(0, 200)})`);
      ctx.expect(actions(d).includes("go"), `REA-04: the refusal can be forced (${actions(d).join(", ")})`);
      await ctx.call("answer-dialog", { id: d.id, button: "go" });
      await pause(3000);
      card = usages(await ctx.messagesSince(since)).find(m => m.flags?.[MODULE_ID]?.overridden?.length);
      const reasons = card?.flags?.[MODULE_ID]?.overridden ?? [];
      ctx.expect(reasons.some(r => /already used your Reaction/i.test(r)), `REA-04: forced, the card carries the reason as overridden (${reasons.join(" | ")})`);
    }

    // 4. REA-04, opposite: on its own turn the Reaction is back — no window, nothing overridden.
    await ctx.nextTurn();
    await pause(2000);
    if ( !ctx.expect((await current()) === mage.id, "the Mage's turn") ) return;
    ctx.expect((await reaction()) >= 1, `its Reaction is back at the start of its turn (${await reaction()})`);
    since = await ctx.lastMessageId();
    use(feat, "utility").catch(() => {});
    d = await legality(4000);
    if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "cancel" }).catch(() => {});
    ctx.expect(!d, `REA-04 opposite: with its Reaction, no legality window${d ? ` (« ${d.title} »: ${(d.text ?? "").slice(0, 120)})` : ""}`);
    await pause(1500);
    card = usages(await ctx.messagesSince(since))[0];
    ctx.expect(!!card && !(card.flags?.[MODULE_ID]?.overridden ?? []).length, "REA-04 opposite: used, nothing overridden");

    // 5. REA-05, opposite: Ray of Frost on its own turn — no legality window.
    use(ray, "attack", [dummy.id]).catch(() => {});
    d = await legality(4000);
    if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "cancel" }).catch(() => {});
    ctx.expect(!d, `REA-05 opposite: on its own turn, no legality window${d ? ` (« ${d.title} »)` : ""}`);
    await pause(3000);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
