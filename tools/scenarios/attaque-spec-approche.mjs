/**
 * Attack spec ATK-01, ATK-20, ATK-163, ATK-164, ATK-169 (§16.29, §18.22, §192, §281): what a click on a creature does before the attack
 * — walk, refuse, or stay. "Arène des refus" (`node tools/arene-refus.mjs`), `refusalMode` "window". The Guerrier des refus (20) and the
 * Mannequin des refus (10) in combat, fixed initiative; each step that spends the Guerrier's Action is played on a fresh turn of his.
 *  1. ATK-01: the greatsword at the Mannequin 3 squares away: the Guerrier walks next to it, then attacks (an attack card).
 *  2. ATK-20: the Mannequin next to him is within reach; raised 20 ft above the same square, it is out of reach (three dimensions):
 *     the click opens the window, the Guerrier does not move.
 *  3. ATK-164: the engine's Unarmed Strike at the Mannequin 3 squares away walks, then strikes; at the Cible lointaine (155 ft, more
 *     than his Speed) it stays: the window says it is out of reach, the Guerrier has not moved.
 *  4. ATK-169: Help on the Mage (an ally) is refused ("not an enemy"); on the Mannequin 3 squares away, the Guerrier walks to it.
 *  5. ATK-163: Grapple / Shove at a Medium Mannequin is allowed; made Huge (two sizes larger), it is refused "too large" (the
 *     window opens on a click); with a world override giving his chain mail `grappleSize.bonus` 1, it is allowed again.
 * Settings, sizes, the override, positions, elevation and the combat are put back.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "attack spec — walk to a melee target, reach in three dimensions, contact gestures and their refusals",
  scene: "Arène des refus",

  async run(ctx) {
    const fighter = await ctx.token("Guerrier des refus");
    const dummy = await ctx.token("Mannequin des refus");
    const mage = await ctx.token("Mage des refus");
    const far = await ctx.token("Cible lointaine des refus");
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const fixed = [["refusalMode", "window"], ["savageAttackerMode", "auto"], ["sneakAttackMode", "auto"], ["heroicInspiration", "off"],
      ["successAtCost", false], ["autoFall", "off"]];
    for ( const [key, value] of fixed ) {
      const before = (await ctx.engine("setting", { key }))?.now;
      ctx.restore(() => ctx.engine("setting", { key, value: before }));
      await ctx.engine("setting", { key, value });
    }
    const grid = await ctx.gridSize();
    const home = { fighter: await ctx.position(fighter), dummy: await ctx.position(dummy) };
    const place = (token, x, y, elevation=0) => ctx.call("move-token", { tokenId: token.id, x, y, elevation });
    ctx.restore(() => place(fighter, home.fighter.x, home.fighter.y).catch(() => {}));
    ctx.restore(() => place(dummy, home.dummy.x, home.dummy.y).catch(() => {}));
    const at = token => ctx.position(token);
    const gap = async () => {
      const a = await at(fighter); const b = await at(dummy);
      return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) / grid;
    };
    /** The Mannequin `cells` squares east of the Guerrier's home, the Guerrier at home. */
    const spread = async (cells, elevation=0) => {
      await place(fighter, home.fighter.x, home.fighter.y);
      await place(dummy, home.fighter.x + (cells * grid), home.fighter.y, elevation);
      await pause(1200);
    };

    const legality = async (name, ms=6000) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 1000 }).catch(() => null);
        const d = (r?.windows ?? []).find(w => (w.title ?? "").endsWith(` — ${name}`) && (w.buttons ?? []).some(b => ["go", "cancel"].includes(b.action)));
        if ( d ) return d;
      }
      return null;
    };
    ctx.restore(async () => { const d = await legality(fighter.name, 300); if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "cancel" }).catch(() => {}); });
    const textOf = d => [d?.title, d?.content, d?.text].filter(Boolean).join(" ");
    /** A click on `target` with the activity `type` of the item `itemId` (the path of the mouse and the menu), not awaited. */
    const click = (itemId, target, type) => script(`const { engage } = await import("/modules/${MODULE_ID}/scripts/runtime/engine/actions.mjs");
      const token = canvas.scene.tokens.get(args.t); const target = canvas.scene.tokens.get(args.target);
      const activity = token.actor.items.get(args.i).system.activities.find(a => a.type === args.type);
      engage(token, target, activity, { fast: true }); return true;`, { t: fighter.id, target: target.id, i: itemId, type });

    await ctx.startCombat([fighter, dummy]);
    const cid = ctx.ownCombat;
    const ids = await script(`return Object.fromEntries(game.combats.get(args.cid).combatants.map(x => [x.tokenId, x.id]));`, { cid });
    for ( const [token, value] of [[fighter, 20], [dummy, 10]] ) await ctx.call("set-initiative", { combatantId: ids[token.id], value, combatId: cid });
    const current = async () => script(`return game.combats.get(args.cid).combatant?.tokenId ?? null;`, { cid });
    /** A fresh turn of the Guerrier (his Action back). */
    const freshTurn = async () => {
      for ( let i = 0; i < 4; i++ ) {
        await ctx.nextTurn(); await pause(1500);
        if ( (await current()) === fighter.id ) return true;
      }
      return false;
    };
    for ( let i = 0; (i < 3) && ((await current()) !== fighter.id); i++ ) { await ctx.nextTurn(); await pause(1500); }
    if ( !ctx.expect((await current()) === fighter.id, "the Guerrier's turn") ) return;

    const greatsword = await ctx.itemId(fighter.id, "greatsword").catch(() => null);
    let unarmed = null, help = null;
    for ( const stop = Date.now() + 6000; !(unarmed && help) && (Date.now() < stop); await pause(400) ) {
      unarmed = await ctx.itemId(fighter.id, "unarmed-strike").catch(() => null);
      help = await ctx.itemId(fighter.id, "dnd5e-combat-help").catch(() => null);
    }
    if ( !ctx.expect(!!greatsword && !!unarmed && !!help, `the Guerrier has a greatsword, the engine's Unarmed Strike and Help (${!!greatsword}, ${!!unarmed}, ${!!help})`) ) return;

    // 1. ATK-01: a melee weapon walks to its target, then attacks.
    await spread(3);
    let since = await ctx.lastMessageId();
    await click(greatsword, dummy, "attack");
    await pause(6000);
    let after = await ctx.messagesSince(since);
    ctx.expect((await gap()) <= 1, `ATK-01: the Guerrier walked next to the Mannequin (${await gap()} square(s) apart)`);
    ctx.expect(after.some(m => ["usage", "attack"].includes(m.type)), `ATK-01: then attacked (${after.map(m => m.type).join(", ") || "no card"})`);

    // 2. ATK-20: reach in three dimensions.
    await freshTurn();
    await spread(1);
    const ground = await ctx.engine("reachCheck", { tokenId: fighter.id, targetId: dummy.id });
    ctx.expect(ground?.status && !ground.status.out && !ground.tooHigh, `ATK-20: next to him on the ground, within reach (${JSON.stringify(ground?.status)})`);
    await spread(1, 20);
    const lifted = await ctx.engine("reachCheck", { tokenId: fighter.id, targetId: dummy.id });
    ctx.expect(!!lifted?.status?.out && lifted.tooHigh === true, `ATK-20: 20 ft above the same square, out of reach (${JSON.stringify(lifted?.status)}, vertical ${lifted?.vertical})`);
    since = await ctx.lastMessageId();
    const before = await at(fighter);
    await click(greatsword, dummy, "attack");
    let d = await legality(fighter.name);
    ctx.expect(!!d, `ATK-20: the click opens the window (${textOf(d).slice(0, 140)})`);
    if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "cancel" });
    await pause(1500);
    const still = await at(fighter);
    ctx.expect((still.x === before.x) && (still.y === before.y) && !(await ctx.messagesSince(since)).some(m => ["usage", "attack"].includes(m.type)), "ATK-20: given up, the Guerrier has not moved, no card");
    await place(dummy, home.fighter.x + grid, home.fighter.y, 0);

    // 3. ATK-164: the Unarmed Strike walks only to a target it reaches this turn.
    await spread(3);
    since = await ctx.lastMessageId();
    await click(unarmed, dummy, "attack");
    await pause(6000);
    after = await ctx.messagesSince(since);
    ctx.expect((await gap()) <= 1 && after.length > 0, `ATK-164: Unarmed Strike 3 squares away: walked and struck (${await gap()} square(s), ${after.length} card(s))`);
    await freshTurn();
    await place(fighter, home.fighter.x, home.fighter.y);
    await pause(800);
    since = await ctx.lastMessageId();
    await click(unarmed, far, "attack");
    d = await legality(fighter.name);
    ctx.expect(!!d && /reach|atteinte/i.test(textOf(d)), `ATK-164: at 155 ft, the window says it is out of reach (${textOf(d).slice(0, 140)})`);
    if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "cancel" });
    await pause(1500);
    const stayed = await at(fighter);
    ctx.expect((stayed.x === home.fighter.x) && (stayed.y === home.fighter.y), `ATK-164: the Guerrier stayed where he was (${stayed.x},${stayed.y})`);

    // 4. ATK-169: Help on an enemy only, and it walks to it.
    since = await ctx.lastMessageId();
    await click(help, mage, "utility");
    d = await legality(fighter.name);
    ctx.expect(!!d && /enemy|ennemi/i.test(textOf(d)), `ATK-169: Help on the Mage (an ally) is refused (${textOf(d).slice(0, 140)})`);
    if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "cancel" });
    await pause(1000);
    await spread(3);
    await click(help, dummy, "utility");
    await pause(6000);
    ctx.expect((await gap()) <= 1, `ATK-169: Help on the Mannequin 3 squares away: the Guerrier walked next to it (${await gap()} square(s))`);

    // 5. ATK-163: Grapple / Shove and size (the Unarmed Strike's save activity).
    await spread(1);
    const refusal = () => script(`const { contactRefusal } = await import("/modules/${MODULE_ID}/scripts/runtime/engine/actions.mjs");
      const token = canvas.scene.tokens.get(args.t); const target = canvas.scene.tokens.get(args.target);
      const activity = token.actor.items.get(args.i).system.activities.find(a => a.type === "save");
      return activity ? (contactRefusal(token, target, activity) ?? "") : null;`, { t: fighter.id, target: dummy.id, i: unarmed });
    const resize = value => script(`await canvas.scene.tokens.get(args.d).actor.update({ "system.traits.size": args.s }); return true;`, { d: dummy.id, s: value });
    const size = await script(`return canvas.scene.tokens.get(args.d).actor.system.traits.size;`, { d: dummy.id });
    ctx.restore(() => resize(size));
    const medium = await refusal();
    ctx.expect(medium === "", `ATK-163: a ${size} Mannequin: Grapple / Shove allowed (${JSON.stringify(medium)})`);
    await resize("huge");
    await pause(800);
    const huge = await refusal();
    ctx.expect(/large|grand/i.test(huge ?? ""), `ATK-163: made Huge (two sizes larger): "too large" (${JSON.stringify(huge)})`);
    await click(unarmed, dummy, "save");
    d = await legality(fighter.name);
    ctx.expect(!!d && /large|grand/i.test(textOf(d)), `ATK-163: the click opens the window with that reason (${textOf(d).slice(0, 140)})`);
    if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "cancel" });
    await pause(1000);
    const armour = await ctx.itemId(fighter.id, "chain-mail").catch(() => null);
    if ( ctx.expect(!!armour, "the Guerrier wears chain mail (identifier chain-mail), to carry grappleSize") ) {
      const { before: was } = await ctx.engine("overrideContent", { identifier: "chain-mail", entry: { grappleSize: { bonus: 1 } } });
      ctx.restore(() => ctx.engine("overrideContent", { identifier: "chain-mail", entry: was }));
      await pause(800);
      const bigger = await refusal();
      ctx.expect(bigger === "", `ATK-163: counted one size larger (grappleSize bonus 1), the Huge Mannequin can be grappled (${JSON.stringify(bigger)})`);
    }
  }
};
