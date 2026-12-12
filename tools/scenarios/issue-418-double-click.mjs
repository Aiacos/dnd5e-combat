/**
 * Issue #418 — a second click on a weapon while its first use is still resolving must not give a free attack. Test arena, the
 * Wizard's turn (one attack per action), in contact with the Zombie:
 *  1. the Dagger is used twice in a row on the GM client, the second call fired before the first one returns (a double click);
 *  2. only one usage card is created for the Dagger — the second use is held by the engine (legality window), not played;
 *  3. the turn's budget shows one spent action, never a second attack beyond it.
 * Put back: the Zombie's hit points, the Wizard's place, any window left open, the combat.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Two uses of the same weapon, back to back, without waiting for the first (what a fast double click does). */
const DOUBLE = `
  const token = canvas.tokens.get(args.token);
  const item = token.actor.items.find(i => i.system?.identifier === "dagger");
  const activity = item.system.activities.find(a => a.type === "attack");
  for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false });
  canvas.tokens.get(args.target).setTarget(true, { releaseOthers: false });
  token.control({ releaseOthers: true });
  globalThis.__das418 = { first: game.messages.contents.at(-1)?.id ?? null, item: item.id };
  const config = () => ({ consume: false, subsequentActions: false, "${MODULE_ID}": { autoReact: "none", attackMode: "oneHanded" } });
  activity.use(config(), { configure: false }).catch(() => {});
  activity.use(config(), { configure: false }).catch(() => {});
  return { activity: activity.uuid };`;

/** The Dagger's usage cards since the double click. */
const READ = `
  const seen = globalThis.__das418 ?? {};
  const all = game.messages.contents;
  const from = seen.first ? all.findIndex(m => m.id === seen.first) + 1 : 0;
  const cards = all.slice(from).filter(m => (m.type === "usage") && (m.getAssociatedItem?.()?.id === seen.item));
  return { cards: cards.map(m => ({ id: m.id, spent: m.getFlag("${MODULE_ID}", "spent") ?? null })) };`;

export default {
  name: "issue #418 — a double click on a weapon gives one use, not a free second attack",

  async run(ctx) {
    const mage = await ctx.token("Magicien");
    const zombi = await ctx.token("Zombi");
    const hp0 = await ctx.hp(zombi);
    ctx.restore(() => ctx.setHp(zombi, hp0));
    const page = (code, args={}) => ctx.call("run-script", { waitMs: 15000, args, code }).then(r => r.result ?? {});

    const size = await ctx.gridSize();
    const home = { x: mage.x, y: mage.y };
    const moveMage = async (x, y) => {
      const r = await ctx.call("move-token", { tokenId: mage.id, x, y });
      if ( !r?.moved ) throw new Error(`Wizard not moved to ${x},${y}`);
    };
    ctx.restore(() => moveMage(home.x, home.y));
    await moveMage(zombi.x + size, zombi.y);

    await ctx.startCombat([mage, zombi]);
    for ( let i = 0; i < 3; i++ ) {
      const state = await ctx.combat();
      const combat = state.combat ?? state.combats?.[0] ?? state;
      const current = combat.combatants?.find(c => c.id === combat.currentCombatantId);
      if ( current?.tokenId === mage.id ) break;
      await ctx.nextTurn();
      await pause(800);
    }

    const before = new Set((await ctx.engine("windows")).map(w => w.id));
    ctx.restore(async () => {
      for ( const w of await ctx.engine("windows") ) if ( !before.has(w.id) ) await ctx.engine("closeWindow", { id: w.id }).catch(() => {});
    });

    // 1. The double click.
    await page(DOUBLE, { token: mage.id, target: zombi.id });

    // 2. Let both uses run to their end (cards, spending written by the GM).
    let r = { cards: [] };
    for ( const until = Date.now() + 6000; Date.now() < until; await pause(400) ) {
      r = await page(READ);
      if ( (r.cards.length >= 2) || r.cards.some(c => c.spent) ) await pause(1500);
      if ( r.cards.some(c => c.spent) ) break;
    }
    await pause(1500);
    r = await page(READ);
    const spent = r.cards.map(c => c.spent).filter(Boolean);
    ctx.log(`Dagger cards: ${r.cards.length}; spending: ${spent.map(s => `action ${s.before?.action}→${s.after?.action}`).join(", ") || "none"}`);
    ctx.expect(r.cards.length === 1, `one usage card for the double click (${r.cards.length})`);

    // 3. The budget: one action spent, no second attack beyond it.
    const windows = (await ctx.engine("windows")).filter(w => !before.has(w.id));
    ctx.log(`windows opened: ${windows.map(w => w.title ?? w.id).join(", ") || "none"}`);
    ctx.expect(spent.every(s => (s.before?.action ?? 0) >= 1), `no use paid from an action already spent (${spent.map(s => s.before?.action).join(", ")})`);
  }
};
