/**
 * Reactions spec REA-33 (§133, §179): a hostile creature that just took the Disengage action opens a reaction window. « Arène des
 * refus » (`node tools/arene-refus.mjs`), in combat: the Mannequin des refus (30), the Mage des refus (20), the Guerrier des refus (10).
 * A test feat lent to the Guerrier with Sentinel's line, set in the world overlay:
 *   { on: "enemyDisengages", if: { "source.nearSelf": { distance: 5, units: "ft" } }, do: [{ type: "use", target: "source", weapon: true }] }
 * The Disengage action is taken through the public API (`api.basics.take`), as a neighbour module does.
 *  1. Opposite: the Mannequin, three squares away, disengages — no window (the declaration's distance).
 *  2. Opposite: the Mage, an ally beside the Guerrier, disengages — no window (not hostile).
 *  3. Round 2, the Mannequin beside the Guerrier disengages — the Guerrier's window opens (« … disengages next to you »; declined).
 * Puts back positions, the test feat, the overlay and the combat.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const FEAT = "essai-reaction-desengage-das";
const RULE = { triggers: [{ on: "enemyDisengages", if: { "source.nearSelf": { distance: 5, units: "ft" } },
  do: [{ type: "use", target: "source", weapon: true }] }] };

export default {
  name: "reactions REA-33 — a hostile creature disengaging next to you opens a reaction window (Sentinel's line)",
  scene: "Arène des refus",

  async run(ctx) {
    const fighter = await ctx.token("Guerrier des refus");
    const mage = await ctx.token("Mage des refus");
    const dummy = await ctx.token("Mannequin des refus");
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 8000, args, code }))?.result;
    const grid = await ctx.gridSize();
    const where = async t => (await ctx.call("get-scene-object", { type: "Token", objectId: t.id })).data;
    const home = { fighter: await where(fighter), mage: await where(mage), dummy: await where(dummy) };
    const place = (t, x, y) => script(`await canvas.scene.tokens.get(args.id).move([{ x: args.x, y: args.y, action: "blink" }], { "${MODULE_ID}": { cleared: true } }); return true;`, { id: t.id, x, y });
    for ( const [t, key] of [[fighter, "fighter"], [mage, "mage"], [dummy, "dummy"]] ) {
      ctx.restore(() => place(t, home[key].x, home[key].y).catch(() => {}));
    }
    const reactionPrompts = (await ctx.engine("setting", { key: "reactionPrompts" }))?.now;
    ctx.restore(() => ctx.engine("setting", { key: "reactionPrompts", value: reactionPrompts }).catch(() => {}));
    await ctx.engine("setting", { key: "reactionPrompts", value: "ask" });

    const itemData = { name: "Test: sentinel's line", type: "feat", img: "icons/svg/eye.svg", system: { identifier: FEAT } };
    await ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData, match: { path: "system.identifier", value: FEAT } });
    const lent = await ctx.itemId(fighter.id, FEAT);
    ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: fighter.actorId, itemId: lent }).catch(() => {}));
    const { before } = await ctx.engine("overrideContent", { identifier: FEAT, entry: RULE });
    ctx.restore(() => ctx.engine("overrideContent", { identifier: FEAT, entry: before }).catch(() => {}));

    // The Mage just north of the Guerrier (ally beside it), the Mannequin three squares east.
    const f = home.fighter;
    await place(mage, f.x, f.y - grid);
    await place(dummy, f.x + 3 * grid, f.y);
    await pause(800);

    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    await ctx.startCombat([dummy, mage, fighter]);
    const combat = await state();
    for ( const [t, n] of [[dummy, 30], [mage, 20], [fighter, 10]] ) {
      await ctx.call("set-initiative", { combatantId: combat.combatants.find(x => x.tokenId === t.id).id, value: n, combatId: ctx.ownCombat });
    }
    for ( let i = 0; (i < 4) && ((await current()) !== dummy.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    if ( !ctx.expect((await current()) === dummy.id, "combat: the Mannequin's turn") ) return;

    const windowOf = async ms => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 800 }).catch(() => null);
        const d = (r?.windows ?? []).find(w => (w.title ?? "").endsWith(` — ${fighter.name}`) && (w.buttons ?? []).some(b => b.action === "none"));
        if ( d ) return d;
      }
      return null;
    };
    ctx.restore(async () => { const d = await windowOf(300); if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "none" }).catch(() => {}); });
    /** `who` takes the Disengage action (public API, at the GM); rends `{ taken, window }` — the Guerrier's window, declined. */
    const disengage = async who => {
      const taken = await script(`const api = game.modules.get("${MODULE_ID}").api;
        return await api.basics.take(canvas.tokens.get(args.id).actor, "disengage");`, { id: who.id });
      const d = await windowOf(6000);
      if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "none" }).catch(() => {});
      return { taken, window: d };
    };

    // 1. Far away: no window.
    let r = await disengage(dummy);
    ctx.expect(r.taken === true, `the Mannequin, three squares away, takes the Disengage action (${r.taken})`);
    ctx.expect(!r.window, `REA-33 opposite: disengaging three squares away opens no window${r.window ? ` (« ${r.window.title} »)` : ""}`);

    // 2. An ally beside the Guerrier: no window.
    await ctx.nextTurn();
    await pause(1500);
    if ( !ctx.expect((await current()) === mage.id, "the Mage's turn") ) return;
    r = await disengage(mage);
    ctx.expect(r.taken === true, `the Mage, beside the Guerrier, takes the Disengage action (${r.taken})`);
    ctx.expect(!r.window, `REA-33 opposite: an ally disengaging beside it opens no window${r.window ? ` (« ${r.window.title} »)` : ""}`);

    // 3. Round 2: the Mannequin beside the Guerrier disengages — the window opens.
    for ( let i = 0; (i < 3) && ((await current()) !== dummy.id); i++ ) { await ctx.nextTurn(); await pause(1500); }
    if ( !ctx.expect((await current()) === dummy.id, "round 2: the Mannequin's turn") ) return;
    await place(dummy, f.x + grid, f.y);
    await pause(800);
    r = await disengage(dummy);
    ctx.expect(r.taken === true, `the Mannequin, beside the Guerrier, takes the Disengage action (${r.taken})`);
    ctx.expect(!!r.window, `REA-33: a hostile creature disengaging beside it opens the Guerrier's reaction window${r.window ? ` (${(r.window.text ?? "").replace(/\s+/g, " ").slice(0, 120)})` : ""}`);
    ctx.expect(/disengage/i.test(r.window?.text ?? ""), "the window names the Disengage action");

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
