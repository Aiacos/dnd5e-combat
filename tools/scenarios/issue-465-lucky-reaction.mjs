/**
 * Core#465: Lucky, "Disadvantage" (imposed on an attacker for a Luck Point) spent the Reaction. The declaration says `free: true`, but
 * the use sent with the window's answer reads `free` on the `use` step only (adapter/engine/reactions.mjs, `reactionOptionsOf`).
 * « Arène des refus », in combat, the Mage's turn; the Guerrier is lent the Handbook's Lucky feat, then the Ring of Feather Falling
 * (the other item declared the same way). The Mage casts Ray of Frost at the Guerrier.
 *  1. Reaction available, Luck Point spent: Disadvantage on the attack, one point less, the card is free, the Reaction stays.
 *  2. Reaction already taken: still offered, a second point goes, the attack has Disadvantage.
 *  3. Opposite: the window declined — no point spent, no Disadvantage, the Reaction stays.
 *  4. Ring of Feather Falling: a 30-foot fall hurts when the ring is declined; used, no damage, the card is free, the Reaction stays.
 * Curving Shot (free of the Reaction, paid with a Bonus Action) is the guard on the other side: scenario `arcana-c6-tirs`.
 * Puts back Hit Points, the lent items and the combat. Plays nothing without the Player's Handbook.
 */
import { lend } from "../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const LUCKY = "Compendium.dnd-players-handbook.feats.Item.phbftLucky000000";
const RING = "Compendium.dnd-dungeon-masters-guide.equipment.Item.dmgRingOfFeather";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "issue-465 — Lucky: imposing Disadvantage costs a Luck Point, not the Reaction",
  scene: "Arène des refus",

  async run(ctx) {
    const packs = JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => null)) ?? "");
    if ( !packs.includes("dnd-players-handbook.feats") ) { ctx.log("Player's Handbook absent: not applicable"); return; }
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

    const lucky = (await lend(ctx, fighter, LUCKY)).itemId;
    const points = async () => (await ctx.call("run-script", { code: `return canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.system.uses.value ?? null;`,
      args: { t: fighter.id, i: lucky } }))?.result;

    // The Mannequin stands next to the Mage: a hostile that can act would give the ranged attack Disadvantage by itself.
    const dummy = await ctx.token("Mannequin des refus");
    await ctx.call("set-status", { tokenId: dummy.id, statusId: "incapacitated", active: true });
    ctx.restore(() => ctx.call("set-status", { tokenId: dummy.id, statusId: "incapacitated", active: false }).catch(() => {}));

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
    const costOf = messages => messages.filter(m => (m.type === "usage") && (m.alias === fighter.name)).map(m => m.flags?.[MODULE_ID]?.cost ?? null);

    /** Ray of Frost at the Guerrier, the window before the roll answered `button`. */
    const attack = async button => {
      const since = await ctx.lastMessageId();
      // Not awaited: the window opens before the roll, the use only ends after the answer.
      const used = ctx.use({ tokenId: mage.id, itemId: ray, activityType: "attack", targetTokenIds: [fighter.id],
        usageConfig: { [MODULE_ID]: { confirmed: true, cost: "free", autoReact: false } } }).catch(err => ({ error: String(err) }));
      const d = await windowOf(12000);
      if ( d ) await ctx.call("answer-dialog", { id: d.id, button });
      await used;
      await pause(4000);
      const messages = await ctx.messagesSince(since);
      const roll = (await ctx.call("run-script", { code: `const m = game.messages.contents.findLast(m => (m.type === "attack") || (m.flags?.dnd5e?.roll?.type === "attack"));
        return m ? { id: m.id, formula: m.rolls[0]?.formula } : null;` }))?.result;
      return { window: d, costs: costOf(messages), formula: messages.some(m => (m._id ?? m.id) === roll?.id) ? roll.formula : null };
    };

    // 1. Reaction available.
    const p0 = await points();
    if ( !ctx.expect((p0 >= 2) && ((await reaction()) === 1), `the Guerrier has Luck Points and its Reaction (${p0}, ${await reaction()})`) ) return;
    let r = await attack("use0");
    ctx.log(JSON.stringify({ window: r.window?.title ?? null, costs: r.costs, formula: r.formula }));
    ctx.expect(!!r.window, "attacked: Lucky is offered before the roll");
    ctx.expect(/2d20dis/.test(r.formula ?? ""), `Luck Point spent: the attack has Disadvantage (${r.formula})`);
    ctx.expect((await points()) === (p0 - 1), `one Luck Point spent (${p0} → ${await points()})`);
    ctx.expect(r.costs[0] === "free", `the usage card is free (${r.costs.join(", ") || "no card"})`);
    ctx.expect((await reaction()) === 1, `Core#465: the Reaction stays (1 → ${await reaction()})`);

    // 2. Reaction already taken (spent by the engine's budget flag, so the step does not depend on step 1).
    await ctx.call("run-script", { code: `const c = game.combat.combatants.find(c => c.tokenId === args.t);
      await c.setFlag("${MODULE_ID}", "turn", { ...c.getFlag("${MODULE_ID}", "turn"), reaction: 0 });`, args: { t: fighter.id } });
    const p1 = await points();
    r = await attack("use0");
    ctx.expect(!!r.window && /2d20dis/.test(r.formula ?? "") && ((await points()) === (p1 - 1)),
      `Reaction taken: still offered and played (${r.window ? "window" : "no window"}, ${r.formula}, points ${p1} → ${await points()})`);

    // 3. Opposite: declined.
    await ctx.call("run-script", { code: `const a = canvas.tokens.get(args.t).actor; await a.items.get(args.i).update({ "system.uses.spent": 0 });
      const c = game.combat.combatants.find(c => c.tokenId === args.t);
      await c.setFlag("${MODULE_ID}", "turn", { ...c.getFlag("${MODULE_ID}", "turn"), reaction: 1 });`, args: { t: fighter.id, i: lucky } });
    const p2 = await points();
    r = await attack("none");
    ctx.expect(!!r.window && !/2d20/.test(r.formula ?? "2d20") && ((await points()) === p2) && ((await reaction()) === 1),
      `declined: no Disadvantage, nothing spent (${r.formula}, points ${p2} → ${await points()}, Reaction ${await reaction()})`);

    // 4. The Ring of Feather Falling, declared the same way.
    if ( packs.includes("dnd-dungeon-masters-guide.equipment") ) {
      await lend(ctx, fighter, RING, { ready: true });
      await pause(1000);
      /** A 30-foot fall, the ring's window answered `button`. */
      const fall = async button => {
        const since = await ctx.lastMessageId();
        const before = await ctx.hp(fighter);
        await ctx.call("run-script", { code: `await globalThis.dnd5e.rules.postFallDamage([canvas.tokens.get(args.t).document], 30);`, args: { t: fighter.id } });
        const d = await windowOf(12000);
        if ( d ) await ctx.call("answer-dialog", { id: d.id, button });
        await pause(5000);
        return { d, before: JSON.stringify(before), after: JSON.stringify(await ctx.hp(fighter)), costs: costOf(await ctx.messagesSince(since)) };
      };
      // Control: declined, the same fall hurts (so « no damage » below is the ring's doing), and the Reaction stays.
      const hurt = await fall("none");
      ctx.expect(!!hurt.d && (hurt.before !== hurt.after) && ((await reaction()) === 1), `fall, the ring declined: damage taken (${hurt.before} → ${hurt.after}, Reaction ${await reaction()})`);
      const saved = await fall("use0");
      ctx.expect(/Feather/i.test(JSON.stringify(saved.d?.buttons ?? [])), `fall: the ring is offered (${JSON.stringify(saved.d?.buttons ?? null)})`);
      ctx.expect(saved.before === saved.after, `fall: no damage (${saved.before} → ${saved.after})`);
      ctx.expect((saved.costs[0] === "free") && ((await reaction()) === 1), `ring: free, the Reaction stays (card ${saved.costs.join(", ") || "none"}, Reaction ${await reaction()})`);
    }
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
