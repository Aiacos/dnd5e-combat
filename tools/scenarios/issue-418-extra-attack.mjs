/**
 * Issue #418 — the double click of a creature with two attacks per Attack action. Test arena, the Wizard in contact with the Zombie,
 * an « Extra Attack (test) » feature lent (the engine knows it by its identifier `extra-attack`), in combat on the Wizard's turn:
 *  1. the Dagger used twice in a row (a double click): two usage cards; the first paid « action 1→0 », the second counted inside the
 *     same action (no second action spent), with no window (no legality refusal, no « do it anyway »);
 *  2. a third use then meets the « no action left » legality window, which is closed.
 * Put back: the lent feature, the Zombie's hit points, the Wizard's place, any window left open, the user's targets, the combat.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const WAITS = /waits until the use in progress/;

/** `count` uses of the Dagger, back to back, without waiting for the first (what a fast double click does). */
const USE = `
  const token = canvas.tokens.get(args.token);
  const item = token.actor.items.get(args.item);
  const activity = item.system.activities.find(a => a.type === "attack");
  for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false });
  canvas.tokens.get(args.target).setTarget(true, { releaseOthers: false });
  token.control({ releaseOthers: true });
  if ( args.reset ) globalThis.__das418x = { first: game.messages.contents.at(-1)?.id ?? null, item: item.id };
  const config = () => ({ consume: false, subsequentActions: false, "${MODULE_ID}": { autoReact: "none", attackMode: "oneHanded" } });
  for ( let i = 0; i < args.count; i++ ) activity.use(config(), { configure: false }).catch(() => {});
  return true;`;

/** The Dagger's usage cards since the first USE. */
const CARDS = `
  const seen = globalThis.__das418x ?? {};
  const all = game.messages.contents;
  const from = seen.first ? all.findIndex(m => m.id === seen.first) + 1 : 0;
  const cards = all.slice(from).filter(m => (m.type === "usage") && (m.getAssociatedItem?.()?.id === seen.item));
  return { cards: cards.map(m => ({ id: m.id, spent: m.getFlag("${MODULE_ID}", "spent") ?? null })) };`;

export default {
  name: "issue #418 — with Extra Attack, a double click gives both attacks of one action, a third meets the window",

  async run(ctx) {
    const mage = await ctx.token("Magicien");
    const zombi = await ctx.token("Zombi");
    const hp0 = await ctx.hp(zombi);
    ctx.restore(() => ctx.setHp(zombi, hp0));
    const page = (code, args={}) => ctx.call("run-script", { waitMs: 15000, args, code }).then(r => r.result ?? {});
    const waitsSoFar = async () => (await ctx.engineLog()).filter(l => WAITS.test(l)).length;

    const size = await ctx.gridSize();
    const home = { x: mage.x, y: mage.y };
    const moveMage = async (x, y) => {
      const r = await ctx.call("move-token", { tokenId: mage.id, x, y });
      if ( !r?.moved ) throw new Error(`Wizard not moved to ${x},${y}`);
    };
    ctx.restore(() => moveMage(home.x, home.y));
    await moveMage(zombi.x + size, zombi.y);

    // Extra Attack, for the scenario (the engine knows it by its identifier, adapter/turn/turn.mjs attacksPerAction).
    const actorId = mage.actorId;
    const extra = await ctx.call("upsert-actor-item", { actorId, itemData: { name: "Extra Attack (test)", type: "feat", system: { identifier: "extra-attack" } },
      match: { path: "system.identifier", value: "extra-attack" } });
    const extraId = extra.itemId ?? extra.id ?? extra.item?._id;
    if ( extra.action === "created" || extra.created ) ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: actorId, itemId: extraId }).catch(() => {}));

    await ctx.startCombat([mage, zombi]);
    const current = async () => {
      const s = await ctx.combat();
      const c = s.combat ?? s.combats?.[0] ?? s;
      return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId;
    };
    for ( let i = 0; (i < 3) && ((await current()) !== mage.id); i++ ) { await ctx.nextTurn(); await pause(800); }
    if ( !ctx.expect((await current()) === mage.id, "the Wizard's turn") ) return;

    const before = new Set((await ctx.engine("windows")).map(w => w.id));
    const fresh = async () => (await ctx.engine("windows")).filter(w => !before.has(w.id));
    const closeFresh = async () => { for ( const w of await fresh() ) await ctx.engine("closeWindow", { id: w.id }).catch(() => {}); };
    ctx.restore(closeFresh);
    const dagger = await ctx.itemId(mage.id, "dagger");

    // 1. The double click: both attacks of the one action.
    const waits0 = await waitsSoFar();
    await page(USE, { token: mage.id, item: dagger, target: zombi.id, count: 2, reset: true });
    let r = { cards: [] };
    for ( const until = Date.now() + 9000; Date.now() < until; await pause(400) ) {
      r = await page(CARDS);
      if ( (r.cards.length >= 2) && r.cards.every(c => c.spent) ) break;
    }
    await pause(1500);
    r = await page(CARDS);
    const windows1 = await fresh();
    const spent = r.cards.map(c => c.spent).filter(Boolean);
    const show = s => `action ${s.before?.action}→${s.after?.action}`;
    ctx.log(`1. Dagger cards: ${r.cards.length}; spending: ${spent.map(show).join(", ") || "none"}; windows: ${windows1.map(w => w.title).join(", ") || "none"}; waits logged: ${(await waitsSoFar()) - waits0}`);
    ctx.log(`budget after: ${JSON.stringify((await ctx.engine("budget", { tokenId: mage.id }))?.attacks ?? null)}`);
    ctx.expect(r.cards.length === 2, `two usage cards for the double click (${r.cards.length})`);
    ctx.expect((spent[0]?.before?.action === 1) && (spent[0]?.after?.action === 0), `the first is paid from the action (${spent[0] ? show(spent[0]) : "none"})`);
    ctx.expect(spent[1] && ((spent[1].before?.action ?? 0) === 0) && ((spent[1].after?.action ?? 0) === 0),
      `the second is counted inside the same action, no second action spent (${spent[1] ? show(spent[1]) : "none"})`);
    ctx.expect(windows1.length === 0, `no window for the second attack (${windows1.map(w => w.title).join(", ") || "none"})`);
    await closeFresh();
    await pause(1500);

    // 2. A third use: no attack left in the action.
    await page(USE, { token: mage.id, item: dagger, target: zombi.id, count: 1 });
    let shown = [];
    for ( const until = Date.now() + 6000; Date.now() < until; await pause(300) ) { shown = await fresh(); if ( shown.length ) break; }
    ctx.expect(shown.length >= 1, `a third use opens the « no action left » window (${shown.map(w => w.title).join(", ") || "none"})`);
    await closeFresh();
    await pause(2000);
    const third = (await page(CARDS)).cards.length;
    ctx.expect(third === 2, `the third use, refused, leaves no card (${third} card(s) in all)`);
  }
};
