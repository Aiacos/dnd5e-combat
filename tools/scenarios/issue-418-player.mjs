/**
 * Issue #418, player side — the spending of a use is written by the GM (`onUsageMessage`, executor) and reaches the player's client
 * through the server: the lock waits for it (3 s at most). Test arena, the Wizard (a player's character) in contact with the
 * Zombie, in combat on the Wizard's turn; on the player's client (`claude player`):
 *  1. the Dagger used twice in a row (a double click): one usage card, paid from the action; the second use waits, then is ignored
 *     in silence — no action left, no window on the player's screen (owner's answer, 2026-12-13);
 *  2. a single click with no action left: the legality window on the player's screen, as always — closed from the player's page.
 * Put back: the Zombie's hit points, the Wizard's place, the combat; the player's targets and windows.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** On the player's page: view the scene, target the Zombie, `count` uses of the Dagger back to back (2: a double click). */
const DOUBLE = `
  if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene)?.view(); await new Promise(r => setTimeout(r, 2500)); }
  // The combat started by the GM may not have reached this client yet: without it, no budget, no legality, no lock.
  for ( let i = 0; (i < 40) && !game.combats.get(args.cid)?.started; i++ ) await new Promise(r => setTimeout(r, 250));
  if ( game.combat?.id !== args.cid ) return { error: "the combat has not reached the player" };
  const token = canvas.tokens.get(args.token);
  if ( !token?.actor?.isOwner ) return { error: "the Wizard is not this player's" };
  const item = token.actor.items.find(i => i.system?.identifier === "dagger");
  const activity = item.system.activities.find(a => a.type === "attack");
  for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false });
  canvas.tokens.get(args.target).setTarget(true, { releaseOthers: false });
  token.control({ releaseOthers: true });
  globalThis.__das418 = { first: game.messages.contents.at(-1)?.id ?? null, item: item.id, windows: new Set(foundry.applications.instances.values()) };
  const config = () => ({ consume: false, subsequentActions: false, "${MODULE_ID}": { autoReact: "none", attackMode: "oneHanded" } });
  for ( let i = 0; i < (args.count ?? 2); i++ ) activity.use(config(), { configure: false }).catch(() => {});
  return { user: game.user.name, scene: canvas.scene?.id };`;

/** On the player's page: the Dagger's cards since, the windows opened since (closed when asked). */
const READ = `
  const seen = globalThis.__das418 ?? {};
  const all = game.messages.contents;
  const from = seen.first ? all.findIndex(m => m.id === seen.first) + 1 : 0;
  const cards = all.slice(from).filter(m => (m.type === "usage") && (m.getAssociatedItem?.()?.id === seen.item));
  // Compared by instance, not by id: a window closed in step 1 and reopened in step 2 keeps its id.
  const opened = [...foundry.applications.instances.entries()].filter(([, app]) => !seen.windows?.has(app) && app.rendered);
  const titles = opened.map(([, app]) => app.title);
  if ( args.close ) for ( const [, app] of opened ) await app.close().catch(() => {});
  return { cards: cards.map(m => ({ id: m.id, spent: m.getFlag("${MODULE_ID}", "spent") ?? null })), windows: titles };`;

export default {
  name: "issue #418, player side — a player's double click gives one use (the GM writes the spending), its double ignored in silence",
  players: true,

  async run(ctx) {
    const mage = await ctx.token("Magicien");
    const zombi = await ctx.token("Zombi");
    const { sceneId } = await ctx.scene();
    const hp0 = await ctx.hp(zombi);
    ctx.restore(() => ctx.setHp(zombi, hp0));
    const size = await ctx.gridSize();
    const home = { x: mage.x, y: mage.y };
    const moveMage = async (x, y) => {
      const r = await ctx.call("move-token", { tokenId: mage.id, x, y });
      if ( !r?.moved ) throw new Error(`Wizard not moved to ${x},${y}`);
    };
    ctx.restore(() => moveMage(home.x, home.y));
    await moveMage(zombi.x + size, zombi.y);

    await ctx.startCombat([mage, zombi]);
    const current = async () => {
      const s = await ctx.combat();
      const c = s.combat ?? s.combats?.[0] ?? s;
      return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId;
    };
    for ( let i = 0; (i < 3) && ((await current()) !== mage.id); i++ ) { await ctx.nextTurn(); await pause(800); }
    ctx.restore(() => ctx.asPlayer(READ, { close: true }).catch(() => {}));

    const go = await ctx.asPlayer(DOUBLE, { scene: sceneId, token: mage.id, target: zombi.id, cid: ctx.ownCombat });
    ctx.log(`player: ${JSON.stringify(go)}`);
    if ( !ctx.expect(!go?.error, `the player uses the Wizard's Dagger (${go?.error ?? go?.user})`) ) return;
    let r = { cards: [], windows: [] };
    for ( const until = Date.now() + 9000; Date.now() < until; await pause(500) ) {
      r = await ctx.asPlayer(READ, { close: false });
      if ( r.cards.some(c => c.spent) ) break;
    }
    await pause(3000);   // the waiting double is judged once the spending reached the player
    r = await ctx.asPlayer(READ, { close: false });
    const spent = r.cards.map(c => c.spent).filter(Boolean);
    ctx.log(`Dagger cards: ${r.cards.length}; spending: ${spent.map(s => `action ${s.before?.action}→${s.after?.action}`).join(", ") || "none"}; player windows: ${r.windows.join(", ") || "none"}`);
    ctx.expect(r.cards.length === 1, `one usage card for the player's double click (${r.cards.length})`);
    ctx.expect(spent.length === 1 && (spent[0].before?.action ?? 0) >= 1, "the card is paid from the action, by the GM");
    ctx.expect(r.windows.length === 0, `the second use is ignored in silence: no window on the player's screen (${r.windows.join(", ") || "none"})`);
    await ctx.asPlayer(READ, { close: true });

    // 2. A single click with no action left: the legality window, as always.
    await ctx.asPlayer(DOUBLE, { scene: sceneId, token: mage.id, target: zombi.id, cid: ctx.ownCombat, count: 1 });
    let w = { cards: [], windows: [] };
    for ( const until = Date.now() + 6000; Date.now() < until; await pause(400) ) {
      w = await ctx.asPlayer(READ, { close: false });
      if ( w.windows.length ) break;
    }
    ctx.expect(w.windows.length >= 1, `a single click with no action left opens the legality window on the player's screen (${w.windows.join(", ") || "none"})`);
    ctx.expect(w.cards.length === 0, `that refused click leaves no card (${w.cards.length})`);
    await ctx.asPlayer(READ, { close: true });
  }
};
