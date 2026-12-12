/**
 * Turn spec TRN-52 (§416): the range of an attack is checked again after the attack roll window, where the attack mode is known; a range
 * already forced at the use does not ask a second time. "Arène des refus" (`node tools/arene-refus.mjs`), `refusalMode` "window",
 * dnd5e's usage window off (`autoUsage`). dnd5e itself rolls one attack right after each use (`AttackActivity`
 * `_triggerSubsequentActions`); the scenario then rolls its own attacks from the usage card, with the mode it wants.
 * Every javelin hit asks the attacker whether to use the Slow mastery (§655), and that question holds the range window behind it
 * (§422): the scenario answers it "don't slow" whenever it opens, so the range window comes next.
 *  1. The Guerrier des refus's javelin (thrown 30/120 ft, reach 5 ft) at the Mannequin moved 20 ft away: the use passes (thrown is
 *     possible). Melee mode chosen in the roll window (simulated by `modeChosen`: the engine preselects "thrown" before that window
 *     when every target is beyond reach, and keeps a mode already chosen): the window opens after it (out of reach); given up, no attack.
 *  2. Opposite: rolled with dnd5e's default mode, the engine preselects "thrown": no window, the attack goes.
 *  3. At the Cible lointaine (155 ft): the use asks, "Use anyway"; the attack rolled after it does not ask again and its card is marked.
 * Settings (refusals, dnd5e's usage window, and the questions that could open in front of the range window), the Mannequin's place and the
 * javelin's quantity are put back.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "range at the attack roll — checked again with the attack mode, not asked twice once forced",
  scene: "Arène des refus",

  async run(ctx) {
    const fighter = await ctx.token("Guerrier des refus");
    const dummy = await ctx.token("Mannequin des refus");
    const far = await ctx.token("Cible lointaine des refus");
    const javelin = await ctx.itemId(fighter.id, "javelin").catch(() => null);
    if ( !ctx.expect(!!javelin, "the Guerrier des refus has a javelin") ) return;
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    // Questions that would open in front of the range window (§422: a question waits behind the one already open) are fixed: Savage
    // Attacker, Sneak Attack, Heroic Inspiration and Success at a Cost never ask during the scenario.
    const fixed = [["refusalMode", "window"], ["autoUsage", false], ["savageAttackerMode", "auto"], ["sneakAttackMode", "auto"],
      ["heroicInspiration", "off"], ["successAtCost", false]];
    for ( const [key, value] of fixed ) {
      const before = (await ctx.engine("setting", { key }))?.now;
      ctx.restore(() => ctx.engine("setting", { key, value: before }));
      await ctx.engine("setting", { key, value });
    }
    const quantity = await script(`return canvas.tokens.get(args.t).actor.items.get(args.i).system.quantity;`, { t: fighter.id, i: javelin });
    ctx.restore(() => script(`await canvas.tokens.get(args.t).actor.items.get(args.i).update({ "system.quantity": args.q }); return true;`,
      { t: fighter.id, i: javelin, q: quantity }));
    const grid = await ctx.gridSize();
    const home = await ctx.position(dummy);
    const at = await ctx.position(fighter);
    ctx.restore(() => ctx.call("move-token", { tokenId: dummy.id, x: home.x, y: home.y, elevation: home.elevation }).catch(() => {}));
    await ctx.call("move-token", { tokenId: dummy.id, x: at.x + 4 * grid, y: at.y, elevation: at.elevation });
    await pause(1500);

    // The Slow mastery question (§655): the fighter's window with exactly two choices, "slow" (pick0) and "don't slow" (pick1).
    const slowQuestion = w => (w.title ?? "").endsWith(` — ${fighter.name}`) && ((w.buttons ?? []).map(b => b.action).join() === "pick0,pick1");
    const legality = async ms => {
      for ( let stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 1000 }).catch(() => null);
        const windows = r?.windows ?? [];
        const d = windows.find(w => (w.title ?? "").endsWith(` — ${fighter.name}`) && (w.buttons ?? []).some(b => ["go", "cancel"].includes(b.action)));
        if ( d ) return d;
        // A hit's Slow question holds the range window behind it: answered, the wait starts again for the window queued after it.
        const slowed = windows.find(slowQuestion);
        if ( slowed ) { await ctx.call("answer-dialog", { id: slowed.id, button: "pick1" }); stop = Date.now() + ms; }
      }
      return null;
    };
    ctx.restore(async () => { const d = await legality(300); if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "cancel" }).catch(() => {}); });
    /** Uses the javelin at `target` as a click on the sheet (nothing confirmed); answers a legality window with `answer`. */
    const useAt = async (target, answer) => {
      const since = await ctx.lastMessageId();
      await script(`canvas.tokens.get(args.target).setTarget(true, { releaseOthers: true });
        canvas.tokens.get(args.t).actor.items.get(args.i).system.activities.find(a => a.type === "attack").use(); return true;`,
        { t: fighter.id, i: javelin, target: target.id });
      const d = await legality(4000);
      if ( d ) await ctx.call("answer-dialog", { id: d.id, button: answer });
      await pause(2500);
      return { asked: !!d, card: (await ctx.messagesSince(since)).find(m => m.type === "usage") ?? null };
    };
    /**
     * Rolls the attack from the usage card at `target` with this attack mode (`chosen`: as picked in the roll window); a legality
     * window is answered "cancel". The target is designated again: the engine releases targets once an attack is resolved.
     */
    const rollAs = async (card, target, mode, { chosen=false }={}) => {
      const since = await ctx.lastMessageId();
      await script(`canvas.tokens.get(args.target).setTarget(true, { releaseOthers: true });
        const activity = canvas.tokens.get(args.t).actor.items.get(args.i).system.activities.find(a => a.type === "attack");
        activity.rollAttack({ attackMode: args.mode, ...(args.chosen ? { [args.module]: { modeChosen: true } } : {}) }, { configure: false },
          { data: { system: { origin: args.origin } } }); return true;`,
        { t: fighter.id, i: javelin, mode, chosen, module: MODULE_ID, origin: card.id, target: target.id });
      const d = await legality(4000);
      if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "cancel" });
      await pause(2000);
      return { asked: !!d, attack: (await ctx.messagesSince(since)).find(m => m.type === "attack") ?? null };
    };

    // 1 and 2. The Mannequin at 20 ft.
    let u = await useAt(dummy, "cancel");
    if ( ctx.expect(!u.asked && !!u.card, `20 ft: the use passes without a window (window ${u.asked}, card ${!!u.card})`) ) {
      let r = await rollAs(u.card, dummy, "oneHanded", { chosen: true });
      ctx.expect(r.asked && !r.attack, `melee mode chosen: the window opens after the roll window; given up, no attack (window ${r.asked}, attack ${!!r.attack})`);
      // A thrown javelin is spent by dnd5e: the quantity tells which mode the attack went with.
      const count = () => script(`return canvas.tokens.get(args.t).actor.items.get(args.i)?.system.quantity ?? 0;`, { t: fighter.id, i: javelin });
      const held = await count();
      r = await rollAs(u.card, dummy, "oneHanded");
      const left = await count();
      ctx.expect(!r.asked && !!r.attack && (left === held - 1),
        `opposite, default mode: the engine preselects thrown, no window, the attack goes (window ${r.asked}, attack ${!!r.attack}, javelins ${held} → ${left})`);
    }

    // 3. Forced at the use.
    u = await useAt(far, "go");
    if ( ctx.expect(u.asked && !!u.card, `155 ft: the use asks, forced, the card goes (window ${u.asked}, card ${!!u.card})`) ) {
      const r = await rollAs(u.card, far, "thrown");
      ctx.expect(!r.asked && !!r.attack, `the attack after it does not ask again (window ${r.asked}, attack ${!!r.attack})`);
      ctx.expect(!!r.attack?.flags?.[MODULE_ID]?.overridden?.length, "its attack card is marked forced");
    }
  }
};
