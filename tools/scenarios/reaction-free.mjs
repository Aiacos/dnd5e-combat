/**
 * Reactions spec REA-03 (§129, §489): a reaction declared « free » is offered even when the Reaction is already taken, and does not
 * spend it. « Arène des refus » (`node tools/arene-refus.mjs`), in combat: the Mage des refus (20), the Guerrier des refus (10). A test
 * feat lent to the Guerrier, its rule set in the world overlay:
 *   free:  { on: "isMissed", free: true, do: [{ type: "use", activity, free: true }] }
 *   paid:  the same without `free` (the opposite).
 * The Mage casts Ray of Frost at the Guerrier, its d20 rigged to 1 (a miss).
 *  1. Free, Reaction available: the « missed » window opens; taken, the usage card is free and the Guerrier keeps its Reaction.
 *  2. Free, Reaction spent (the feat used once as a paid reaction): the window still opens.
 *  3. Paid, Reaction spent: no window (opposite).
 * Puts back Hit Points, the test feat, the overlay and the combat.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const FEAT = "essai-reaction-libre-das";
const ACTIVITY = "essaiReactLibre1";
const FREE = { triggers: [{ on: "isMissed", free: true, do: [{ type: "use", activity: ACTIVITY, free: true }] }] };
const PAID = { triggers: [{ on: "isMissed", do: [{ type: "use", activity: ACTIVITY }] }] };

export default {
  name: "reactions REA-03 — a « free » reaction is offered without the Reaction and does not spend it",
  scene: "Arène des refus",

  async run(ctx) {
    const mage = await ctx.token("Mage des refus");
    const fighter = await ctx.token("Guerrier des refus");
    const ray = await ctx.itemId(mage.id, "ray-of-frost");
    if ( !ctx.expect(!!ray, "the Mage knows Ray of Frost") ) return;
    const hp = await ctx.hp(fighter);
    ctx.restore(() => ctx.setHp(fighter, hp));
    const settings = {};
    for ( const key of ["reactionPrompts", "refusalMode"] ) settings[key] = (await ctx.engine("setting", { key }))?.now;
    ctx.restore(async () => { for ( const [key, value] of Object.entries(settings) ) await ctx.engine("setting", { key, value }).catch(() => {}); });
    await ctx.engine("setting", { key: "reactionPrompts", value: "ask" });
    await ctx.engine("setting", { key: "refusalMode", value: "off" });

    const itemData = { name: "Test: free reaction", type: "feat", img: "icons/svg/wing.svg",
      system: { identifier: FEAT, activities: { [ACTIVITY]: { _id: ACTIVITY, type: "utility", name: "React",
        activation: { type: "reaction", value: 1 }, range: { units: "self" } } } } };
    await ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData, match: { path: "system.identifier", value: FEAT } });
    const lent = await ctx.itemId(fighter.id, FEAT);
    ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: fighter.actorId, itemId: lent }).catch(() => {}));
    const { before } = await ctx.engine("overrideContent", { identifier: FEAT, entry: FREE });
    ctx.restore(() => ctx.engine("overrideContent", { identifier: FEAT, entry: before }).catch(() => {}));

    // Combat: the Mage at 20 (its turn), the Guerrier at 10.
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    await ctx.startCombat([mage, fighter]);
    const combat = await state();
    for ( const [t, n] of [[mage, 20], [fighter, 10]] ) {
      await ctx.call("set-initiative", { combatantId: combat.combatants.find(x => x.tokenId === t.id).id, value: n, combatId: ctx.ownCombat });
    }
    for ( let i = 0; (i < 3) && ((await current()) !== mage.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    if ( !ctx.expect((await current()) === mage.id, "combat: the Mage's turn") ) return;

    const reaction = async () => (await ctx.engine("budget", { tokenId: fighter.id }).catch(() => null))?.reaction;
    const windowOf = async ms => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 800 }).catch(() => null);
        const d = (r?.windows ?? []).find(w => (w.title ?? "").endsWith(` — ${fighter.name}`) && (w.buttons ?? []).some(b => b.action === "none"));
        if ( d ) return d;
      }
      return null;
    };
    ctx.restore(async () => { const d = await windowOf(300); if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "none" }).catch(() => {}); });
    const fighterUsages = messages => messages.filter(m => (m.type === "usage") && (m.alias === fighter.name));

    /** Ray of Frost misses the Guerrier; its window answered `answer` (or none seen). Rends `{ missed, window, cards }`. */
    const miss = async answer => {
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { face: 1, count: 1 });
      const u = await ctx.use({ tokenId: mage.id, itemId: ray, activityType: "attack", targetTokenIds: [fighter.id],
        usageConfig: { [MODULE_ID]: { confirmed: true, cost: "free", autoReact: false } } });
      const res = u?.usageMessageId ? await ctx.settle(u.usageMessageId, { timeoutMs: 30000 }).catch(() => null) : null;
      const d = await windowOf(6000);
      if ( d ) await ctx.call("answer-dialog", { id: d.id, button: answer });
      await pause(2500);
      return { missed: res?.targets?.find?.(t => t.name === fighter.name)?.hit === false, window: d, cards: fighterUsages(await ctx.messagesSince(since)) };
    };

    // 1. Free, Reaction available: offered, taken, the Reaction stays.
    const r0 = await reaction();
    if ( !ctx.expect(r0 >= 1, `the Guerrier has its Reaction (${r0})`) ) return;
    let r = await miss("use0");
    ctx.expect(r.missed, "rigged 1: Ray of Frost misses the Guerrier");
    ctx.expect(!!r.window, "free reaction, Reaction available: the « missed » window opens");
    ctx.expect(r.cards.length === 1 && r.cards[0].flags?.[MODULE_ID]?.cost === "free",
      `taken: the usage card is free (${r.cards.map(c => c.flags?.[MODULE_ID]?.cost).join(", ") || "no card"})`);
    ctx.expect((await reaction()) === r0, `REA-03: the free reaction does not spend the Reaction (${r0} → ${await reaction()})`);

    // Spend the Guerrier's Reaction: its feat used once as a paid reaction, outside its turn.
    await ctx.use({ tokenId: fighter.id, itemId: lent, activityType: "utility", usageConfig: { [MODULE_ID]: { confirmed: true } } });
    await pause(2000);
    if ( !ctx.expect((await reaction()) === 0, `the Guerrier's Reaction is spent (${await reaction()})`) ) return;

    // 2. Free, Reaction spent: still offered.
    r = await miss("none");
    ctx.expect(r.missed, "rigged 1: Ray of Frost misses again");
    ctx.expect(!!r.window, "REA-03: free reaction, Reaction already taken: the « missed » window still opens");

    // 3. Opposite: the same reaction, paid — not offered without the Reaction.
    await ctx.engine("overrideContent", { identifier: FEAT, entry: PAID });
    await pause(500);
    r = await miss("none");
    ctx.expect(r.missed, "rigged 1: Ray of Frost misses a third time");
    ctx.expect(!r.window, `REA-03 opposite: a paid reaction with the Reaction taken is not offered${r.window ? ` (« ${r.window.title} »)` : ""}`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
