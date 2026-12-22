/**
 * Issue #466, the player side — Riposte: the reaction window, then the weapon window, open on the client of the player who owns the Guerrier,
 * never on the GM's. Same set-up as `issue-466-riposte-weapon.mjs` (its `prepare`), the Guerrier given to « claude player » for the
 * scenario; the Bandit misses him (natural 1). The player accepts, then picks:
 *  1. the Longsword: the attack is the Longsword's, rolled by the player, one Superiority Die and the Reaction spent;
 *  2. the Dagger, after 3 seconds in each window: the Dagger's attack;
 *  3. declines: no weapon window, no attack, nothing spent.
 * Restores: what `prepare` changes, the ownership, the combat, dice.
 */
import { pause, watchWindows, unrig, combatWith } from "../lib/faerun-f3.mjs";
import { freshTurn } from "../lib/faerun-f6.mjs";
import { prepare } from "./issue-466-riposte-weapon.mjs";

/** On the player's page: answers the reaction window (`accept`), then the weapon window (`pick`, a label); what opened, in order. */
const ANSWER = `
  const seen = [], known = new Set(foundry.applications.instances.values());
  const later = ms => new Promise(r => setTimeout(r, ms));
  for ( const stop = Date.now() + args.ms; Date.now() < stop; await later(200) ) {
    const app = [...foundry.applications.instances.values()].find(a => !known.has(a) && a.rendered && a.element?.querySelector("button[data-action^=use], button[data-action^=pick]"));
    if ( !app ) continue;
    known.add(app);
    const buttons = [...app.element.querySelectorAll("button[data-action^=use], button[data-action^=pick], button[data-action=none]")];
    const labels = buttons.map(b => b.textContent.trim());
    const reaction = buttons.some(b => b.dataset.action.startsWith("use"));
    const wanted = reaction ? buttons.find(b => args.accept ? b.dataset.action.startsWith("use") : (b.dataset.action === "none")) : buttons.find(b => b.textContent.trim() === args.pick);
    seen.push({ kind: reaction ? "reaction" : "choice", title: app.title, labels, answered: wanted?.textContent.trim() ?? null });
    await later(args.slow);
    wanted?.click();
    if ( !reaction || !args.accept ) break;
  }
  await later(4000);
  return { user: game.user.name, seen };`;

export default {
  name: "issue 466 — Riposte, on the player's client: the reaction, then the weapon he picks",
  players: true,

  async run(ctx) {
    const set = await prepare(ctx);
    if ( !set ) return;
    const { script, fighter, bandit, held, pool, blade } = set;
    const owner = await script(`const a = canvas.tokens.get(args.t).actor, u = game.users.find(x => x.active && !x.isGM);
      if ( !u ) return null;
      const before = a.ownership[u.id] ?? null;
      await a.update({ ["ownership." + u.id]: 3 });
      return { id: u.id, name: u.name, before };`, { t: fighter.id });
    if ( !ctx.expect(!!owner, "a player is connected") ) return;
    ctx.restore(() => script(`await canvas.tokens.get(args.t).actor.update(args.before === null ? { ["ownership.-=" + args.id]: null } : { ["ownership." + args.id]: args.before });`,
      { t: fighter.id, ...owner }));
    const fight = await combatWith(ctx, [[bandit, 20], [fighter, 10]]);
    ctx.expect(await fight.turnOf(bandit), "the Bandit's turn");

    const attacked = async ({ accept=true, pick=null, slow=300 }) => {
      await script(`const a = canvas.tokens.get(args.t).actor; await a.items.get(args.p).update({ "system.uses.spent": 0 });
        await a.update({ "system.attributes.hp.value": a.system.attributes.hp.max }); return true;`, { t: fighter.id, p: pool });
      await freshTurn(ctx, fighter);
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { sequence: [1, 19, 19, 19] });
      const watch = watchWindows(ctx, () => null);
      const player = ctx.asPlayer(ANSWER, { accept, pick, slow, ms: 25000 });
      await pause(500);
      const use = await ctx.use({ tokenId: bandit.id, itemId: blade, activityType: "attack", consume: false, targetTokenIds: [fighter.id],
        usageConfig: { "dnd5e-combat": { autoReact: "ask" } } }).catch(err => ({ error: err.message }));
      const settled = use?.usageMessageId ? await ctx.settle(use.usageMessageId, { timeoutMs: 30000 }).catch(() => null) : null;
      const side = await player;
      await unrig(ctx);
      const gm = (await watch.stop()).filter(w => /Riposte|Which weapon|quelle arme/i.test(`${w.title} ${w.text} ${w.buttons.join(" ")}`));
      const ids = (await ctx.messagesSince(since)).filter(m => (m.type === "attack") && (m.alias === fighter.name)).map(m => m.id);
      const attacks = await script(`return args.ids.map(id => { const m = game.messages.get(id); return { weapon: m.getAssociatedItem?.()?.name ?? null, author: m.author?.name ?? null, targets: (m.system?.targets ?? []).map(t => t.token) }; });`, { ids });
      const dice = await script(`return canvas.tokens.get(args.t).actor.items.get(args.p).system.uses.spent;`, { t: fighter.id, p: pool });
      const out = { error: use?.error ?? null, hit: settled?.targets?.find(t => t.name === fighter.name)?.hit ?? null, seen: side?.seen ?? [], gm, attacks, dice, reaction: (await fight.budgetOf(fighter)).reaction };
      ctx.log(`${accept ? `pick ${pick}` : "decline"}: ${JSON.stringify(out)}`);
      return out;
    };

    for ( const [n, pick, slow] of [[1, held.sword, 300], [2, held.dagger, 3000]] ) {
      const r = await attacked({ pick, slow });
      const choice = r.seen.find(w => w.kind === "choice");
      ctx.expect((r.seen.length === 2) && (r.seen[0].kind === "reaction") && !!choice, `${n}. on the player's client: the reaction, then the weapon (${r.seen.map(w => w.kind).join(", ") || "nothing"})`);
      ctx.expect((choice?.labels.length === held.order.length) && (choice?.labels.at(-1) === held.unarmed), `${n}. every melee attack, the Unarmed Strike last (${choice?.labels.join(", ") ?? "no window"})`);
      ctx.expect(!r.gm.length, `${n}. nothing of it on the GM's client (${r.gm.map(w => w.title).join(", ") || "none"})`);
      ctx.expect((r.attacks.length === 1) && (r.attacks[0].weapon === pick) && (r.attacks[0].author === owner.name) && r.attacks[0].targets[0]?.endsWith(`.Token.${bandit.id}`),
        `${n}. the weapon picked attacks the Bandit, rolled by the player (${JSON.stringify(r.attacks)})`);
      ctx.expect((r.dice === 1) && (r.reaction === 0), `${n}. one die and the Reaction spent (${r.dice}, reaction left ${r.reaction})`);
    }
    const r = await attacked({ accept: false });
    ctx.expect((r.seen.length === 1) && (r.seen[0].kind === "reaction") && !r.attacks.length && (r.dice === 0) && (r.reaction === 1), `3. declined: no weapon window, no attack, nothing spent (${r.seen.length} window, ${r.attacks.length} attack, ${r.dice} die, reaction ${r.reaction})`);
    await ctx.endCombat();
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
