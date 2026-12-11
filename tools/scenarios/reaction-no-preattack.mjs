/**
 * Reactions spec REA-16 (§34): an attack that is itself played as a reaction (an Opportunity Attack) opens no « before the attack »
 * window. « Arène des refus » (`node tools/arene-refus.mjs`), in combat: the Guerrier des refus (greatsword; its player is not
 * connected, so its windows open at the GM) beside the Mannequin des refus. A test feat lent to the Mannequin, its rule set in the world
 * overlay: { on: "isAttacked", do: [{ type: "use", activity }, { type: "disadvantage" }] } — like Shadowy Dodge.
 *  1. The Mannequin leaves the Guerrier's reach: the Guerrier's Opportunity Attack window opens, its greatsword is chosen — the
 *     attack is rolled, and the Mannequin gets no « before the attack » window (no window, no usage card, no Disadvantage).
 *  2. Opposite: back side by side, the Guerrier attacks the Mannequin on its turn — the Mannequin's « before the attack » window opens
 *     (declined).
 * `refusalMode` is off for the run (the Mannequin moves outside its turn without a legality window). Puts back positions, Hit Points,
 * settings, the test feat, the overlay and the combat.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const FEAT = "essai-reaction-avant-attaque-das";
const ACTIVITY = "essaiReactAvant1";
const RULE = { triggers: [{ on: "isAttacked", do: [{ type: "use", activity: ACTIVITY }, { type: "disadvantage" }] }] };

export default {
  name: "reactions REA-16 — an Opportunity Attack opens no « before the attack » window",
  scene: "Arène des refus",

  async run(ctx) {
    const fighter = await ctx.token("Guerrier des refus");
    const dummy = await ctx.token("Mannequin des refus");
    const sword = await ctx.itemId(fighter.id, "greatsword");
    if ( !ctx.expect(!!sword, "the Guerrier has its greatsword") ) return;
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 8000, args, code }))?.result;
    const grid = await ctx.gridSize();
    const where = async t => (await ctx.call("get-scene-object", { type: "Token", objectId: t.id })).data;
    const home = { fighter: await where(fighter), dummy: await where(dummy) };
    const place = (t, x, y) => script(`await canvas.scene.tokens.get(args.id).move([{ x: args.x, y: args.y, action: "blink" }], { "${MODULE_ID}": { cleared: true } }); return true;`, { id: t.id, x, y });
    ctx.restore(() => place(fighter, home.fighter.x, home.fighter.y).catch(() => {}));
    ctx.restore(() => place(dummy, home.dummy.x, home.dummy.y).catch(() => {}));
    const hp = await ctx.hp(dummy);
    ctx.restore(() => ctx.setHp(dummy, hp));

    const settings = {};
    for ( const key of ["reactionPrompts", "refusalMode"] ) settings[key] = (await ctx.engine("setting", { key }))?.now;
    ctx.restore(async () => { for ( const [key, value] of Object.entries(settings) ) await ctx.engine("setting", { key, value }).catch(() => {}); });
    await ctx.engine("setting", { key: "reactionPrompts", value: "ask" });
    await ctx.engine("setting", { key: "refusalMode", value: "off" });

    const itemData = { name: "Test: dodge before the attack", type: "feat", img: "icons/svg/shield.svg",
      system: { identifier: FEAT, activities: { [ACTIVITY]: { _id: ACTIVITY, type: "utility", name: "Dodge",
        activation: { type: "reaction", value: 1 }, range: { units: "self" } } } } };
    await ctx.call("upsert-actor-item", { actorId: dummy.actorId, itemData, match: { path: "system.identifier", value: FEAT } });
    const lent = await ctx.itemId(dummy.id, FEAT);
    ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: dummy.actorId, itemId: lent }).catch(() => {}));
    const { before } = await ctx.engine("overrideContent", { identifier: FEAT, entry: RULE });
    ctx.restore(() => ctx.engine("overrideContent", { identifier: FEAT, entry: before }).catch(() => {}));

    // Side by side, the Mannequin east of the Guerrier; in combat, the Guerrier's turn.
    const side = { x: home.fighter.x + grid, y: home.fighter.y };
    await place(dummy, side.x, side.y);
    await pause(800);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    await ctx.startCombat([fighter, dummy]);
    const combat = await state();
    for ( const [t, n] of [[fighter, 20], [dummy, 10]] ) {
      await ctx.call("set-initiative", { combatantId: combat.combatants.find(x => x.tokenId === t.id).id, value: n, combatId: ctx.ownCombat });
    }
    for ( let i = 0; (i < 3) && ((await current()) !== fighter.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    if ( !ctx.expect((await current()) === fighter.id, "combat: the Guerrier's turn") ) return;

    /** The reaction window of `name` (« … — name », a « Do not react » button), within `ms`. */
    const windowOf = async (name, ms) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 800 }).catch(() => null);
        const d = (r?.windows ?? []).find(w => (w.title ?? "").endsWith(` — ${name}`) && (w.buttons ?? []).some(b => b.action === "none"));
        if ( d ) return d;
      }
      return null;
    };
    ctx.restore(async () => { for ( const t of [fighter, dummy] ) { const d = await windowOf(t.name, 300); if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "none" }).catch(() => {}); } });
    const dummyUsages = messages => messages.filter(m => (m.type === "usage") && (m.alias === dummy.name));
    const attackOf = messages => messages.find(m => (m.type === "attack") && (m.alias === fighter.name));

    // 1. The Opportunity Attack: no « before the attack » window for the Mannequin.
    let since = await ctx.lastMessageId();
    const move = ctx.engine("move", { tokenId: dummy.id, point: { x: side.x + 3 * grid + grid / 2, y: side.y + grid / 2 }, stopAfterMs: 15000 },
      { timeoutMs: 30000 }).catch(() => null);
    const oa = await windowOf(fighter.name, 10000);
    if ( !ctx.expect(!!oa && (oa.buttons ?? []).some(b => b.action === "use0"), `the Mannequin leaves the reach: the Guerrier's Opportunity Attack window (${oa?.title ?? "none"})`) ) { await move; return; }
    await ctx.call("answer-dialog", { id: oa.id, button: "use0" });
    const pre = await windowOf(dummy.name, 8000);
    if ( pre ) await ctx.call("answer-dialog", { id: pre.id, button: "none" }).catch(() => {});
    await move;
    let attack = null;
    for ( const stop = Date.now() + 15000; !attack && (Date.now() < stop); await pause(800) ) attack = attackOf(await ctx.messagesSince(since));
    await pause(1500);
    ctx.expect(!!attack, `the Opportunity Attack is rolled (${attack?.rolls?.[0]?.formula ?? "no attack roll"})`);
    ctx.expect(!pre, `REA-16: no « before the attack » window for the Mannequin${pre ? ` (« ${pre.title} »: ${(pre.text ?? "").slice(0, 120)})` : ""}`);
    ctx.expect(!dummyUsages(await ctx.messagesSince(since)).length, "REA-16: the Mannequin does not react (no usage card)");
    const formula = attack?.rolls?.[0]?.formula ?? "";
    ctx.expect(!/kl|dis/.test(formula), `REA-16: the Opportunity Attack has no Disadvantage from it (${formula})`);

    // 2. Opposite: an ordinary attack on the Guerrier's turn opens the Mannequin's window.
    await place(fighter, home.fighter.x, home.fighter.y);
    await place(dummy, side.x, side.y);
    await pause(1000);
    since = await ctx.lastMessageId();
    ctx.use({ tokenId: fighter.id, itemId: sword, activityType: "attack", targetTokenIds: [dummy.id], usageConfig: { [MODULE_ID]: { autoReact: false } } }).catch(() => {});
    const own = await windowOf(dummy.name, 15000);
    if ( own ) await ctx.call("answer-dialog", { id: own.id, button: "none" }).catch(() => {});
    ctx.expect(!!own, `REA-16 opposite: an ordinary attack opens the Mannequin's « before the attack » window${own ? ` (« ${own.title} »)` : ""}`);
    await pause(4000);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
