/**
 * Issue #464, follow-up of #372 (§727) — the second attack with a Soulknife's Psychic Blade. The Player's Handbook item (`psychic-blade`)
 * carries two attacks: the Action one (1d6) and « Bonus Attack » (Bonus Action, 1d4). A click on an enemy and the token's menu always took
 * the first one: the second attack of the turn warned that the action was spent and rolled 1d6. « claude player » plays the Wizard, who
 * holds a lent blade next to the Zombi (300 HP), with real pointer events on the board and real clicks in the menu:
 *  1. turn 1, by click: Action and 1d6, then Bonus Action and 1d4 with no do-it-anyway window; both spent, a third click: the Action
 *     attack again, and its window (given up);
 *  2. outside the Wizard's turn, though the blade struck: the Action attack, on the click and in the menu;
 *  3. turn 2, by the menu: Action and 1d6, then Bonus Action and 1d4, the entry says which; the GM's menu says the same;
 *  4. turn 3, thrown from 20 ft by the menu: Action and 1d6, then Bonus Action and 1d4, the blade never spent;
 *  5. turn 4, the Bonus Action already spent: after the Action attack, the Action attack and its window;
 *  6. turn 5, a Mace (one activity): its second attack is refused as before; the action spent with the Mace opens nothing on the blade;
 *  7. turn 6, a second click 1200 ms after the first: the Bonus Attack; next turns, a double click 90, 250 and 450 ms apart (#418): one attack, the Bonus Action kept; then, on the Zombi's turn with
 *     that Bonus Action unspent, the Action attack is offered again;
 *  8. out of combat: two clicks, the Action attack twice, no window.
 * Put back: the player's click setting (before their client closes), the Wizard's weapons in hand, the lent weapons, both places, the Zombi's hit points, the combat.
 */
const MODULE_ID = "dnd5e-combat";
const FIND = `
  for ( const pack of game.packs.filter(p => (p.metadata.packageName === "dnd-players-handbook") && (p.documentName === "Item")) ) {
    const entry = (await pack.getIndex({ fields: ["system.identifier"] })).find(e => e.system?.identifier === "psychic-blade");
    if ( !entry ) continue;
    const doc = await pack.getDocument(entry._id);
    return { uuid: doc.uuid, activities: doc.system.activities.filter(a => a.type === "attack").map(a => ({ id: a.id, name: a.name, cost: a.activation?.type })) };
  }
  return null;`;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** The Wizard in hand; what a click on the Zombi would use, and the menu's entries on it (opened by the public function, then closed). */
const PEEK = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const token = canvas.tokens.get(args.mage), foe = canvas.tokens.get(args.foe);
  token.control({ releaseOthers: true });
  const { basicAttack } = await import("/modules/${MODULE_ID}/scripts/runtime/engine/actions.mjs");
  const click = basicAttack(token.actor)?.activity;
  game.modules.get("${MODULE_ID}").api.ui.showTokenMenu(foe);
  await wait(300);
  const menu = [...document.querySelectorAll(".dnd5e-combat-menu > button")].map(b => b.textContent.trim());
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await wait(150);
  return { click: click ? { item: click.item.id, activity: click.id } : null, menu };`;

/** One attack on the player's page: a left click on the Zombi, or the menu entry that starts with \`args.entry\`. The next d20s are 15. */
const STRIKE = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const token = canvas.tokens.get(args.mage), foe = canvas.tokens.get(args.foe);
  token.control({ releaseOthers: true });
  await wait(200);
  const original = CONFIG.Dice.randomUniform;
  let left = 2;
  const rigged = () => { if ( --left <= 0 ) CONFIG.Dice.randomUniform = original; return 1 - (14.5 / 20); };
  const last = game.messages.contents.at(-1)?.id ?? null;
  const view = canvas.app.view;
  if ( args.entry ) {
    game.modules.get("${MODULE_ID}").api.ui.showTokenMenu(foe);
    await wait(300);
    const button = [...document.querySelectorAll(".dnd5e-combat-menu > button")].find(b => b.textContent.trim().startsWith(args.entry));
    if ( !button ) return { error: "no entry", menu: [...document.querySelectorAll(".dnd5e-combat-menu > button")].map(b => b.textContent.trim()) };
    CONFIG.Dice.randomUniform = rigged;
    const label = button.textContent.trim();
    button.click();
    return { last, label };
  }
  const at = canvas.clientCoordinatesFromCanvas(foe.center);
  const base = { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, pointerId: 1, pointerType: "mouse", isPrimary: true };
  view.dispatchEvent(new PointerEvent("pointermove", { ...base, clientX: 5, clientY: 5, button: -1, buttons: 0 }));
  await wait(100);
  view.dispatchEvent(new PointerEvent("pointermove", { ...base, button: -1, buttons: 0 }));
  await wait(300);
  const hover = canvas.tokens.hover?.id ?? null;
  CONFIG.Dice.randomUniform = rigged;
  view.dispatchEvent(new PointerEvent("pointerdown", { ...base, button: 0, buttons: 1 }));
  await wait(60);
  const up = new PointerEvent("pointerup", { ...base, button: 0, buttons: 0 });
  view.dispatchEvent(up);
  let gap = null;
  if ( args.twice ) {
    await wait(args.twice);
    view.dispatchEvent(new PointerEvent("pointerdown", { ...base, button: 0, buttons: 1 }));
    await wait(40);
    const second = new PointerEvent("pointerup", { ...base, button: 0, buttons: 0 });
    gap = Math.round(second.timeStamp - up.timeStamp);
    view.dispatchEvent(second);
  }
  return { last, hover, gap };`;

/** What came of it: the usage, its attack and damage; dnd5e's roll windows are answered « normal », the do-it-anyway window given up. */
const LOOK = `
  let refused = null;
  for ( const app of document.querySelectorAll(".application") ) {
    if ( app.classList.contains("roll-configuration") ) { app.querySelector('button[data-action="normal"]')?.click(); continue; }
    if ( !app.querySelector('button[data-action="go"]') ) continue;
    refused = app.textContent.replace(/\\s+/g, " ").trim();
    (app.querySelector('[data-action="close"]') ?? app.querySelector('button:not([data-action="go"])'))?.click();
  }
  const all = game.messages.contents;
  const msgs = all.slice(args.last ? all.findIndex(m => m.id === args.last) + 1 : 0);
  const usage = msgs.find(m => (m.type === "usage") && (m.speaker?.token === args.mage));
  const of = type => usage ? msgs.find(m => (m.type === type) && (m._source.system?.origin === usage.id)) : null;
  const attack = of("attack"), damage = of("damage");
  return { refused, usage: usage?.id ?? null, activity: usage?.getAssociatedActivity?.()?.id ?? null, author: usage?.author?.name ?? null,
    mode: attack?.system?.mode ?? null, damage: damage ? damage.rolls.map(r => r.formula).join(" + ") : null };`;

export default {
  name: "issue #464 — Psychic Blade: the turn's second attack is the Bonus Attack (Bonus Action, 1d4), by click and by the menu",
  players: true,

  /** The player's own click setting (kept by their browser) goes back here: their client is closed before the `ctx.restore` calls. */
  async run(ctx) {
    const key = `${MODULE_ID}.clickToAttack`;
    const stored = await ctx.asPlayer(`return localStorage.getItem(args.key);`, { key });
    try {
      await ctx.asPlayer(`await game.settings.set("${MODULE_ID}", "clickToAttack", "always"); return true;`, {});
      await this.play(ctx);
    } finally {
      await ctx.asPlayer(`if ( args.stored === null ) localStorage.removeItem(args.key); else localStorage.setItem(args.key, args.stored); return true;`, { key, stored });
    }
  },

  async play(ctx) {
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result ?? null;
    const found = await gm(FIND);
    if ( !found ) { ctx.log("Player's Handbook absent: not applicable"); return; }
    const main = found.activities.find(a => a.cost === "action"), bonus = found.activities.find(a => a.cost === "bonus");
    if ( !ctx.expect(!!main && !!bonus, `the blade has an Action attack and a Bonus Action attack (${JSON.stringify(found.activities)})`) ) return;

    const mage = await ctx.token("Magicien"), foe = await ctx.token("Zombi");
    const size = await ctx.gridSize();
    for ( const t of [mage, foe] ) {
      const p = await ctx.position(t);
      ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: p.x, y: p.y, elevation: p.elevation ?? 0 }).catch(() => {}));
    }
    const place = async squares => { await ctx.call("move-token", { tokenId: mage.id, x: foe.x + (squares * size), y: foe.y, elevation: 0 }); await pause(700); };
    const hp0 = await ctx.hp(foe);
    const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: foe.id });
    const max0 = data.delta?.system?.attributes?.hp?.max ?? null;
    ctx.restore(() => ctx.setHp(foe, hp0));
    ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: foe.id,
      data: max0 === null ? { "delta.system.attributes.hp.-=max": null } : { "delta.system.attributes.hp.max": max0 } }).catch(() => {}));
    await ctx.call("update-scene-object", { type: "Token", objectId: foe.id, data: { "delta.system.attributes.hp.max": 300, "delta.system.attributes.hp.value": 300 } });

    // Only the wanted weapons in hand.
    const inHand = await gm(`return game.actors.get(args.a).items.filter(i => "equipped" in (i.system ?? {})).map(i => ({ _id: i.id, "system.equipped": !!i.system.equipped }));`, { a: mage.actorId });
    ctx.restore(() => gm(`const a = game.actors.get(args.a); await a.updateEmbeddedDocuments("Item", args.list.filter(u => a.items.has(u._id))); return true;`, { a: mage.actorId, list: inHand }));
    const blade = await ctx.ensureItem(mage, found.uuid);
    const mace = await ctx.ensureItem(mage, "Compendium.dnd5e.equipment24.Item.phbwepMace000000");
    const hold = async (...ids) => {
      await gm(`const a = game.actors.get(args.a); await a.updateEmbeddedDocuments("Item", a.items.filter(i => (i.type === "weapon") || (i.system?.type?.value === "shield"))
        .map(i => ({ _id: i.id, "system.equipped": args.ids.includes(i.id) }))); return true;`, { a: mage.actorId, ids });
      await pause(500);
    };
    await hold(blade);
    const names = await gm(`const a = game.actors.get(args.a); return { blade: a.items.get(args.b).name, mace: a.items.get(args.m).name };`, { a: mage.actorId, b: blade, m: mace });
    await place(1);

    const budget = () => ctx.engine("budget", { tokenId: mage.id });
    const ids = { mage: mage.id, foe: foe.id };
    const peek = () => ctx.asPlayer(PEEK, ids);
    const strike = async (label, { entry=null, twice=0 }={}) => {
      const before = ctx.ownCombat ? await budget() : null;
      const start = await ctx.asPlayer(STRIKE, { ...ids, entry, twice });
      let seen = null, refused = null;
      for ( const stop = Date.now() + 30000; !start?.error && (Date.now() < stop); await pause(400) ) {
        seen = await ctx.asPlayer(LOOK, { ...ids, last: start?.last ?? null });
        refused ??= seen?.refused ?? null;
        // A window with no attack made ends the wait at once; when the first of two clicks attacks, its damage can come after the
        // second one's window: it is still waited for.
        if ( seen?.damage || (refused && !seen?.usage && !twice) ) break;
      }
      if ( seen?.usage ) await ctx.settle(seen.usage, { timeoutMs: 20000 }).catch(() => null);
      await pause(1500);
      const after = ctx.ownCombat ? await budget() : null;
      const out = { ...start, ...seen, refused, action: [before?.action, after?.action], bonus: [before?.bonus, after?.bonus] };
      ctx.log(`${label}: ${JSON.stringify(out)}`);
      return out;
    };
    /** The attack made: which activity, which die, what it cost, and no window. */
    const made = (s, wanted, label, mode=null) => {
      const isMain = wanted === main;
      ctx.expect(!s.refused, `${label}: no do-it-anyway window (${s.refused ?? "none"})`);
      ctx.expect(s.activity === wanted.id, `${label}: the ${isMain ? "Action attack" : "Bonus Attack"} is used (${s.activity ?? s.error ?? "nothing"})`);
      ctx.expect((s.damage ?? "").includes(isMain ? "1d6" : "1d4"), `${label}: ${isMain ? "1d6" : "1d4"} damage (${s.damage})`);
      ctx.expect(s.author === "claude player", `${label}: played by the player (${s.author})`);
      if ( ctx.ownCombat ) ctx.expect(isMain ? ((s.action[0] === 1) && (s.action[1] === 0) && (s.bonus[1] === s.bonus[0])) : ((s.bonus[0] === 1) && (s.bonus[1] === 0)),
        `${label}: ${isMain ? "the action" : "the Bonus Action"} is spent (action ${s.action.join(" → ")}, bonus ${s.bonus.join(" → ")})`);
      if ( mode ) ctx.expect(s.mode === mode, `${label}: attack mode ${mode} (${s.mode})`);
    };
    const entries = (p, name) => (p?.menu ?? []).filter(l => l.includes(name));
    /** The Action attack stays offered, on the click and in the menu. */
    const mainOffered = (p, label) => {
      ctx.expect((p?.click?.item === blade) && (p.click.activity === main.id), `${label}: a click uses the Action attack (${JSON.stringify(p?.click)})`);
      ctx.expect(entries(p, names.blade).length && !entries(p, names.blade).some(l => l.includes(bonus.name)), `${label}: the menu offers the Action attack (${entries(p, names.blade).join(" | ")})`);
    };
    const toMage = async () => {
      for ( let i = 0; i < 4; i++ ) {
        const s = await ctx.combat();
        const c = s.combat ?? s.combats?.[0] ?? s;
        if ( c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId === mage.id ) return;
        await ctx.nextTurn();
        await pause(900);
      }
    };
    const newTurn = async () => { await ctx.nextTurn(); await pause(900); await toMage(); };

    // 1. By click.
    await ctx.startCombat([mage, foe]);
    await toMage();
    made(await strike("1a. first click"), main, "1a. first click");
    made(await strike("1b. second click"), bonus, "1b. second click");
    const third = await strike("1c. third click");
    ctx.expect(!!third.refused && !third.usage, `1c. third click, action and Bonus Action spent: the do-it-anyway window opens (${third.refused ?? "none"})`);
    mainOffered(await peek(), "1c. both spent");

    // 2. Outside the Wizard's turn.
    await ctx.nextTurn();
    await pause(900);
    mainOffered(await peek(), "2. on the Zombi's turn");

    // 3. By the menu; the GM's menu too.
    await toMage();
    mainOffered(await peek(), "3. start of the turn");
    made(await strike("3a. menu", { entry: `Attack: ${names.blade}` }), main, "3a. menu, first attack");
    const gmSees = await gm(PEEK, ids);
    ctx.expect(entries(gmSees, names.blade).every(l => l.includes(bonus.name)) && (gmSees?.click?.activity === bonus.id), `3. the GM's menu offers the Bonus Attack too (${entries(gmSees, names.blade).join(" | ")})`);
    const second = await strike("3b. menu", { entry: `Attack: ${names.blade}` });
    made(second, bonus, "3b. menu, second attack");
    ctx.expect((second.label ?? "").includes(bonus.name), `3b. the entry names the Bonus Attack (${second.label})`);

    // 4. Thrown.
    await newTurn();
    await place(4);
    made(await strike("4a. thrown", { entry: `Throw: ${names.blade}` }), main, "4a. thrown, first attack", "thrown");
    made(await strike("4b. thrown", { entry: `Throw: ${names.blade}` }), bonus, "4b. thrown, second attack", "thrown");
    const left = await gm(`return game.actors.get(args.a).items.get(args.b)?.system.quantity ?? null;`, { a: mage.actorId, b: blade });
    ctx.expect(left === 1, `4. the blade is not spent (${left})`);
    await place(1);

    // 5. The Bonus Action spent on something else.
    await newTurn();
    made(await strike("5a. first click"), main, "5a. first click");
    await gm(`const c = game.combat.combatants.find(x => x.tokenId === args.t); await c.setFlag("${MODULE_ID}", "turn.bonus", 0); return true;`, { t: mage.id });
    await pause(500);
    const noBonus = await strike("5b. Bonus Action spent");
    ctx.expect(!!noBonus.refused && !noBonus.usage, `5b. Bonus Action already spent: the window of the Action attack, as before (${noBonus.refused ?? "none"})`);
    mainOffered(await peek(), "5b. Bonus Action spent");

    // 6. An ordinary weapon; and its attack opens nothing on the blade.
    await newTurn();
    await hold(mace);
    const m1 = await strike("6a. Mace");
    ctx.expect(!!m1.damage && !m1.refused && (m1.action[1] === 0), `6a. the Mace attacks with the action (${m1.damage}, action ${m1.action.join(" → ")})`);
    const m2 = await strike("6b. Mace again");
    ctx.expect(!!m2.refused && !m2.usage, `6b. the Mace's second attack opens the do-it-anyway window (${m2.refused ?? "none"})`);
    await hold(blade);
    mainOffered(await peek(), "6c. action spent with the Mace, the blade in hand");

    // 7. Two clicks: a deliberate second one, then a double click, quick or slow; then, the Bonus Action still there, the turn's end.
    const twoClicks = async (label, wait) => {
      await newTurn();
      const s = await strike(label, { twice: wait });
      ctx.expect((s.activity === main.id) && (s.damage ?? "").includes("1d6"), `${label}: the Action attack is made (${s.activity}, ${s.damage})`);
      await pause(4000);
      const uses = await ctx.asPlayer(`const all = game.messages.contents;
        document.querySelectorAll('.application button[data-action="go"]').forEach(b => b.closest(".application").querySelector('[data-action="close"]')?.click());
        return all.slice(all.findIndex(m => m.id === args.last) + 1).filter(m => (m.type === "usage") && (m.speaker?.token === args.mage))
          .map(m => m.getAssociatedActivity?.()?.id);`, { ...ids, last: s.last });
      return { gap: s.gap, uses, left: (await budget()).bonus };
    };
    const calm = await twoClicks("7. a second click 1200 ms after", 1200);
    ctx.expect((calm.uses.length === 2) && (calm.uses[1] === bonus.id) && (calm.left === 0),
      `7. a second click ${calm.gap} ms after the first: the Bonus Attack is made (${calm.uses.length} uses, bonus ${calm.left})`);
    for ( const wait of [90, 250, 450] ) {
      let r = null;
      // The page can be slower than asked: only two clicks really 600 ms apart at most are a double click.
      for ( let n = 0; (n < 4) && !(r?.gap <= 600); n++ ) r = await twoClicks(`7. double click, ${wait} ms`, wait);
      ctx.expect((r.gap <= 600) && (r.uses.length === 1) && (r.left === 1),
        `7. double click, ${wait} ms asked, ${r.gap} real: one attack, the Bonus Action kept (${r.uses.length} use(s), bonus ${r.left})`);
    }
    const still = await peek();
    ctx.expect(still?.click?.activity === bonus.id, `7. the turn goes on: a click would make the Bonus Attack (${JSON.stringify(still?.click)})`);
    await ctx.nextTurn();
    await pause(900);
    mainOffered(await peek(), "7. on the Zombi's turn, the Bonus Action unspent");

    // 8. Out of combat.
    await ctx.endCombat();
    await pause(1000);
    made(await strike("8a. out of combat"), main, "8a. out of combat, first click");
    made(await strike("8b. out of combat"), main, "8b. out of combat, second click");

    const errors = await ctx.asPlayer(`return (window.__dasErreurs ?? []).slice(-10);`, {});
    ctx.expect(!errors?.length, `no error in the player's console (${JSON.stringify(errors)})`);
  }
};
