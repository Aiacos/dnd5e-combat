/**
 * Issue #418, the lock held by a window that has nothing to do with it — a plain dialog of another feature (or of another module)
 * stays open on the GM's screen during the whole scenario. A use given up from its own window must free its creature at once, although
 * that dialog is still open. Test arena, the Wizard in contact with the Zombie, then a Goblin Warrior placed for the scenario:
 *  1. the Wizard's action spent by the Dagger, double-clicked: one card only (the lock still holds a true double click);
 *  2. no action left, the Dagger again: the legality window, « Cancel » — no use stays open, and another item is judged at once;
 *  3. the same, the window closed by its cross;
 *  4. the Goblin's Nimble Escape: the « which base action » window closed without a choice — the Goblin is free at once.
 * Put back: the foreign window closed, the Zombie's hit points, the Wizard's place, the combat.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const WAITS = /waits until the use in progress/;

/** The foreign window: a non-modal DialogV2 the engine knows nothing about. */
const FOREIGN = `
  const { DialogV2 } = foundry.applications.api;
  const dialog = new DialogV2({ id: "das418-foreign", window: { title: "Foreign window (#418)" }, modal: false, content: "<p>Left open.</p>",
    buttons: [{ action: "ok", label: "OK", default: true }], position: { left: 20, top: 20 } });
  await dialog.render({ force: true });
  return dialog.rendered;`;
const FOREIGN_OPEN = `return !!foundry.applications.instances.get("das418-foreign")?.rendered;`;
const FOREIGN_CLOSE = `await foundry.applications.instances.get("das418-foreign")?.close(); return true;`;

/** `count` uses of an item's activity, back to back, without waiting for the first. */
const USE = `
  const token = canvas.tokens.get(args.token);
  const item = token.actor.items.get(args.item);
  const activity = item.system.activities.find(a => args.types.includes(a.type));
  for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false });
  if ( args.target ) canvas.tokens.get(args.target).setTarget(true, { releaseOthers: false });
  token.control({ releaseOthers: true });
  globalThis.__das418 = { first: game.messages.contents.at(-1)?.id ?? null, item: item.id };
  const config = () => ({ consume: false, subsequentActions: false,
    "${MODULE_ID}": { autoReact: "none", ...(args.attackMode ? { attackMode: args.attackMode } : {}) } });
  for ( let i = 0; i < (args.count ?? 1); i++ ) activity.use(config(), { configure: false }).catch(() => {});
  return { activity: activity.uuid };`;

/** The item's usage cards since the last USE. */
const CARDS = `
  const seen = globalThis.__das418 ?? {};
  const all = game.messages.contents;
  const from = seen.first ? all.findIndex(m => m.id === seen.first) + 1 : 0;
  return all.slice(from).filter(m => (m.type === "usage") && (m.getAssociatedItem?.()?.id === seen.item)).map(m => !!m.getFlag("${MODULE_ID}", "spent"));`;

const USAGES = `return game.modules.get("${MODULE_ID}").api.ui.usages().map(u => u.item);`;
const ESCAPE = `document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); return true;`;

export default {
  name: "issue #418 — a use given up frees its creature at once, even while an unrelated window stays open",

  async run(ctx) {
    const mage = await ctx.token("Magicien");
    const zombi = await ctx.token("Zombi");
    const hp0 = await ctx.hp(zombi);
    ctx.restore(() => ctx.setHp(zombi, hp0));
    const page = (code, args={}) => ctx.call("run-script", { waitMs: 15000, args, code }).then(r => r.result);
    const waitsSoFar = async () => (await ctx.engineLog()).filter(l => WAITS.test(l)).length;

    const size = await ctx.gridSize();
    const home = { x: mage.x, y: mage.y };
    ctx.restore(() => ctx.call("move-token", { tokenId: mage.id, ...home }));
    const moved = await ctx.call("move-token", { tokenId: mage.id, x: zombi.x + size, y: zombi.y });
    if ( !ctx.expect(!!moved?.moved, "the Wizard is in contact with the Zombie") ) return;
    const { "Gobelin du verrou": goblin } = await ctx.cast({ "Gobelin du verrou": "mmGoblinWarrior0" }, { near: "Zombi", disposition: -1 });

    await ctx.startCombat([mage, zombi, ...(goblin ? [goblin] : [])]);
    const current = async () => {
      const s = await ctx.combat();
      const c = s.combat ?? s.combats?.[0] ?? s;
      return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId;
    };
    const turnOf = async token => {
      for ( let i = 0; (i < 4) && ((await current()) !== token.id); i++ ) { await ctx.nextTurn(); await pause(900); }
      return (await current()) === token.id;
    };
    if ( !ctx.expect(await turnOf(mage), "the Wizard's turn") ) return;

    ctx.restore(() => page(FOREIGN_CLOSE).catch(() => {}));
    if ( !ctx.expect(await page(FOREIGN), "a foreign window is open") ) return;
    const before = new Set((await ctx.engine("windows")).map(w => w.id));
    const fresh = async () => (await ctx.engine("windows")).filter(w => !before.has(w.id));
    const opened = async (ms=6000) => {
      for ( const until = Date.now() + ms; Date.now() < until; await pause(300) ) { const w = await fresh(); if ( w.length ) return w; }
      return [];
    };
    const closeFresh = async () => { for ( const w of await fresh() ) await ctx.engine("closeWindow", { id: w.id }).catch(() => {}); };
    ctx.restore(closeFresh);
    ctx.restore(() => page(ESCAPE).catch(() => {}));

    const dagger = await ctx.itemId(mage.id, "dagger");
    const staff = await ctx.itemId(mage.id, "quarterstaff").catch(() => null);
    const other = staff ?? dagger;
    const strike = (item, count=1) => page(USE, { token: mage.id, item, types: ["attack"], target: zombi.id, attackMode: "oneHanded", count });

    // 1. A true double click, the foreign window open: still one card.
    await strike(dagger, 2);
    let cards = [];
    for ( const until = Date.now() + 6000; Date.now() < until; await pause(400) ) { cards = await page(CARDS); if ( cards.some(Boolean) ) break; }
    await pause(2500);
    cards = await page(CARDS);
    ctx.expect((cards.length === 1) && !(await fresh()).length, `1. the Dagger double-clicked: one card, no window (${cards.length} card(s))`);
    await closeFresh();

    /** The use opens its window, the window is given up, `again` (another use of the creature) must be judged without waiting. */
    const givenUp = async (label, first, giveUp, again) => {
      await first();
      const shown = await opened();
      if ( !ctx.expect(shown.length >= 1, `${label}: the use opens its window (${shown.map(w => w.title).join(", ") || "none"})`) ) return;
      await giveUp(shown);
      await pause(1000);
      const left = await page(USAGES);
      const foreign = await page(FOREIGN_OPEN);
      ctx.expect(foreign, `${label}: the foreign window is still open`);
      ctx.expect(!left.length, `${label}: no use stays open once given up (${left.length})`);
      const waits = await waitsSoFar();
      await again();
      const next = await opened(4000);
      const more = (await waitsSoFar()) - waits;
      ctx.expect((more === 0) && (next.length >= 1), `${label}: the next use is judged at once (${more} « waits », window: ${next.map(w => w.title).join(", ") || "none"})`);
      await closeFresh();
      await pause(1000);
    };
    const cancel = async shown => { for ( const w of shown ) await ctx.call("answer-dialog", { id: w.id, button: "cancel" }); };

    // 2 and 3. The legality window: its button, then its cross.
    await givenUp("2. legality, « Cancel »", () => strike(dagger), cancel, () => strike(other));
    await givenUp("3. legality, the cross", () => strike(dagger), closeFresh, () => strike(other));

    // 4. The base action to choose.
    const escape = goblin ? await ctx.itemId(goblin.id, "nimble-escape").catch(() => null) : null;
    if ( escape && ctx.expect(await turnOf(goblin), "4. the Goblin's turn") ) {
      const hide = () => page(USE, { token: goblin.id, item: escape, types: ["utility"] });
      await givenUp("4. base action to choose, closed", hide, closeFresh, hide);
    }
    else if ( !escape ) ctx.log("4. no Goblin with Nimble Escape: step skipped");
  }
};
