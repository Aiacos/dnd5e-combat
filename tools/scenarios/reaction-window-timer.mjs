/**
 * Reactions spec REA-18 (§290, §421, §422): the reaction window has a timer, and the GM can answer it from the GM queue. « Arène des
 * refus » (`node tools/arene-refus.mjs`), in combat: the Guerrier des refus (20), the Mannequin des refus (10, a GM creature). A test
 * feat lent to the Mannequin, its rule set in the world overlay: { on: "enemyTurnEnd", do: [{ type: "use", target: "source" }] } —
 * each time the Guerrier ends its turn, the Mannequin's reaction window opens at the GM.
 *  1. Windows with a delay (3 s): the window has its line in the GM queue (« mine », with its seconds); left unanswered, it closes on
 *     its own, nobody reacts, the Mannequin keeps its Reaction.
 *  2. Opposite, windows without a delay: the window is still open after twice that time; answered from the GM queue (its line's
 *     « use » button), it closes and the reaction is played — the Mannequin's usage card, the Reaction it had before its own turn (issue #531).
 * Puts back both window settings, the test feat, the overlay, Hit Points and the combat.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const FEAT = "essai-reaction-minuteur-das";
const ACTIVITY = "essaiReactTimer1";
const RULE = { triggers: [{ on: "enemyTurnEnd", do: [{ type: "use", target: "source" }] }] };
const DELAY = 3;

export default {
  name: "reactions REA-18 — the reaction window has a timer; the GM answers it from the GM queue",
  scene: "Arène des refus",

  async run(ctx) {
    const fighter = await ctx.token("Guerrier des refus");
    const dummy = await ctx.token("Mannequin des refus");
    const hp = { fighter: await ctx.hp(fighter), dummy: await ctx.hp(dummy) };
    ctx.restore(async () => { await ctx.setHp(fighter, hp.fighter); await ctx.setHp(dummy, hp.dummy); });

    const settings = {};
    for ( const key of ["combatWindowSeconds", "combatWindowUnlimited", "reactionPrompts"] ) settings[key] = (await ctx.engine("setting", { key }))?.now;
    ctx.restore(async () => { for ( const [key, value] of Object.entries(settings) ) await ctx.engine("setting", { key, value }).catch(() => {}); });
    await ctx.engine("setting", { key: "reactionPrompts", value: "ask" });
    await ctx.engine("setting", { key: "combatWindowSeconds", value: DELAY });
    await ctx.engine("setting", { key: "combatWindowUnlimited", value: false });

    const itemData = { name: "Test: timed reaction", type: "feat", img: "icons/svg/clockwork.svg",
      system: { identifier: FEAT, activities: { [ACTIVITY]: { _id: ACTIVITY, type: "utility", name: "React",
        activation: { type: "reaction", value: 1 }, target: { affects: { type: "creature", count: "1" } } } } } };
    await ctx.call("upsert-actor-item", { actorId: dummy.actorId, itemData, match: { path: "system.identifier", value: FEAT } });
    const lent = await ctx.itemId(dummy.id, FEAT);
    ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: dummy.actorId, itemId: lent }).catch(() => {}));
    const { before } = await ctx.engine("overrideContent", { identifier: FEAT, entry: RULE });
    ctx.restore(() => ctx.engine("overrideContent", { identifier: FEAT, entry: before }).catch(() => {}));

    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    await ctx.startCombat([fighter, dummy]);
    const combat = await state();
    for ( const [t, n] of [[fighter, 20], [dummy, 10]] ) {
      await ctx.call("set-initiative", { combatantId: combat.combatants.find(x => x.tokenId === t.id).id, value: n, combatId: ctx.ownCombat });
    }
    for ( let i = 0; (i < 3) && ((await current()) !== fighter.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    if ( !ctx.expect((await current()) === fighter.id, "combat: the Guerrier's turn") ) return;

    const reaction = async () => (await ctx.engine("budget", { tokenId: dummy.id }).catch(() => null))?.reaction;
    const isReactionWindow = w => (w.title ?? "").endsWith(` — ${dummy.name}`) && (w.buttons ?? []).some(b => b.action === "none");
    const openWindow = async (ms=10000) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 800 }).catch(() => null);
        const d = (r?.windows ?? []).find(isReactionWindow);
        if ( d ) return d;
      }
      return null;
    };
    const stillOpen = async id => ((await ctx.call("list-dialogs", { dialogsOnly: true }).catch(() => null))?.windows ?? []).some(w => w.id === id);
    ctx.restore(async () => { const d = await openWindow(300); if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "none" }).catch(() => {}); });
    /** The Mannequin's line in the GM queue (« mine »), the one with this window's buttons. */
    const queueLine = async () => (await ctx.call("run-script", { code: `
      const q = game.modules.get("${MODULE_ID}").api.mcp.gmQueue();
      const line = (q.mine ?? []).find(l => (l.prompt?.buttons ?? []).some(b => b.action === "none"));
      return line ? { id: line.id, seconds: line.seconds ?? null, kind: line.kind ?? null, buttons: line.prompt.buttons.map(b => b.action) } : null;` }))?.result ?? null;
    const dummyUsages = messages => messages.filter(m => (m.type === "usage") && (m.alias === dummy.name));
    const toFighter = async () => { await pause(1500); await ctx.nextTurn(); await pause(1500); };

    // 1. With a delay: the window closes on its own, nobody reacts.
    let since = await ctx.lastMessageId();
    const r0 = await reaction();
    await ctx.nextTurn();
    let d = await openWindow();
    if ( !ctx.expect(!!d, "the Guerrier ends its turn: the Mannequin's reaction window opens at the GM") ) return;
    const line = await queueLine();
    ctx.expect(!!line, `the window has its line in the GM queue (${JSON.stringify(line)})`);
    ctx.expect(line?.seconds === DELAY, `the line carries the window's delay (${line?.seconds} s, expected ${DELAY})`);
    let closedAfter = null;
    for ( const start = Date.now(); Date.now() - start < (DELAY + 6) * 1000; await pause(500) ) {
      if ( !(await stillOpen(d.id)) ) { closedAfter = Date.now() - start; break; }
    }
    ctx.expect(closedAfter !== null, `left unanswered, the window closes on its own (${closedAfter === null ? "still open" : `${Math.round(closedAfter / 100) / 10} s after it was seen`})`);
    await pause(1500);
    ctx.expect(!dummyUsages(await ctx.messagesSince(since)).length, "timed out: nobody reacts (no usage card)");
    ctx.expect((await reaction()) === r0, `timed out: the Mannequin keeps its Reaction (${r0} → ${await reaction()})`);

    // Back to the Guerrier's turn (round 2).
    await toFighter();
    if ( !ctx.expect((await current()) === fighter.id, "round 2: the Guerrier's turn") ) return;

    // 2. Without a delay: no timer; the GM answers from the queue.
    await ctx.engine("setting", { key: "combatWindowUnlimited", value: true });
    since = await ctx.lastMessageId();
    await ctx.nextTurn();
    d = await openWindow();
    if ( !ctx.expect(!!d, "round 2, windows without a delay: the Mannequin's reaction window opens") ) return;
    await pause((DELAY * 2 + 1) * 1000);
    ctx.expect(await stillOpen(d.id), `without a delay: still open after ${DELAY * 2 + 1} s (no timer)`);
    const line2 = await queueLine();
    if ( ctx.expect(!!line2 && line2.buttons.includes("use0"), `its line in the GM queue offers the reaction (${JSON.stringify(line2)})`) ) {
      const answered = (await ctx.engine("gmQueueAnswer", { id: line2.id, action: "use0" }).catch(err => ({ error: err.message })));
      ctx.expect(answered === true || answered?.result === true || answered === undefined || !answered?.error, `answered from the GM queue (${JSON.stringify(answered)})`);
      let closed = false;
      for ( let i = 0; (i < 10) && !closed; i++ ) { await pause(500); closed = !(await stillOpen(d.id)); }
      ctx.expect(closed, "answered from the queue: the window closes");
      await pause(2500);
      ctx.expect(dummyUsages(await ctx.messagesSince(since)).length === 1, "the reaction chosen in the queue is played (the Mannequin's usage card)");
      // Issue #531: the Mannequin acts next. The Reaction it took is the one it had before its turn (issue-531-enemy-turn-end-reaction).
      ctx.expect((await reaction()) === 1, `taken before its own turn: the new one keeps its Reaction (${await reaction()})`);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
