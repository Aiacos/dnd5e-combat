/**
 * Turn spec TRN-77 (§65): a feature that offers a choice of base actions asks which one before anything else. A Goblin Warrior (Monster
 * Manual 2024, else the SRD) is placed for the scenario; its Nimble Escape (content `basicActions: { choose: ["disengage", "hide"] }`).
 *  1. On its turn, Nimble Escape: the engine's window asks Disengage or Hide; Disengage chosen → disengaged, the Bonus Action spent.
 *  2. Opposite, its next turn: the window is closed without a choice → nothing is used (Bonus Action free, not disengaged, no card).
 * Cunning Action, which has one activity per base action in the Player's Handbook data, asks nothing: scenario `roublard`.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "base action to choose — Nimble Escape asks Disengage or Hide first",

  async run(ctx) {
    const zombi = await ctx.token("Zombi");
    const { "Gobelin du choix": goblin } = await ctx.cast({ "Gobelin du choix": "mmGoblinWarrior0" }, { near: "Zombi", disposition: -1 });
    if ( !ctx.expect(!!goblin, "a Goblin Warrior is placed") ) return;
    const escape = await ctx.itemId(goblin.id, "nimble-escape").catch(() => null);
    if ( !ctx.expect(!!escape, "the Goblin Warrior has Nimble Escape") ) return;

    await ctx.startCombat([goblin, zombi]);
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 15000 }))?.result;
    const cid = ctx.ownCombat;
    const ids = await script(`return Object.fromEntries(game.combats.get(args.cid).combatants.map(x => [x.tokenId, x.id]));`, { cid });
    for ( const [token, value] of [[goblin, 20], [zombi, 10]] ) await ctx.call("set-initiative", { combatantId: ids[token.id], value, combatId: cid });
    const current = () => script(`return game.combats.get(args.cid).combatant?.tokenId ?? null;`, { cid });
    const turnOf = async () => {
      for ( let i = 0; (i < 3) && ((await current()) !== goblin.id); i++ ) { await ctx.nextTurn(); await pause(2000); }
      return (await current()) === goblin.id;
    };
    const budget = () => ctx.engine("budget", { tokenId: goblin.id });
    /** The engine's choice window: a dialog whose buttons are the two base actions. */
    const choiceWindow = async () => {
      for ( const stop = Date.now() + 8000; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 1000 }).catch(() => null);
        const d = (r?.windows ?? []).find(w => ["disengage", "hide"].every(a => (w.buttons ?? []).some(b => b.action === a)));
        if ( d ) return d;
      }
      return null;
    };
    const use = () => ctx.use({ tokenId: goblin.id, itemId: escape, activityType: "utility" }).catch(() => null);

    // 1. Disengage chosen.
    if ( !ctx.expect(await turnOf(), "the Goblin's turn") ) return;
    let since = await ctx.lastMessageId();
    await use();
    let d = await choiceWindow();
    if ( ctx.expect(!!d, `the window asks which base action (${(d?.buttons ?? []).map(b => b.action).join(", ") || "no window"})`) ) {
      await ctx.call("answer-dialog", { id: d.id, button: "disengage" });
      await pause(3000);
      const b = await budget();
      ctx.expect(b?.disengaged === true && b?.bonus === 0 && b?.action === 1, `Disengage: disengaged ${b?.disengaged}, Bonus Action ${b?.bonus}, Action ${b?.action}`);
      ctx.expect((await ctx.messagesSince(since)).some(m => m.type === "usage"), "the use goes after the choice");
    }

    // 2. Opposite: closed without a choice.
    await ctx.nextTurn(); await pause(2000);
    if ( !ctx.expect(await turnOf(), "the Goblin's next turn") ) return;
    since = await ctx.lastMessageId();
    await use();
    d = await choiceWindow();
    if ( ctx.expect(!!d, "the window asks again") ) {
      await ctx.call("answer-dialog", { id: d.id, close: true }).catch(() => script(`for ( const app of foundry.applications.instances.values() )
        if ( app.id === args.id || app.element?.id === args.id ) await app.close(); return true;`, { id: d.id }));
      await pause(2500);
      const b = await budget();
      ctx.expect(b?.bonus === 1 && !b?.disengaged, `closed without a choice: nothing used (Bonus Action ${b?.bonus}, disengaged ${!!b?.disengaged})`);
      ctx.expect(!(await ctx.messagesSince(since)).some(m => m.type === "usage"), "no card");
    }
  }
};
