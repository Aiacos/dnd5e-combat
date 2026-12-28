/**
 * Issue #475, the player side — the out-of-reach warning of a Riposte opens on the client of the player who owns the Guerrier. Same set-up
 * as `issue-475-riposte-reach.mjs`, the Guerrier given to « claude player » for the scenario; the Bandit misses him with a Glaive from 10 feet:
 *  1. cancelled: no attack, no die, the Reaction kept, nothing on the GM's client;
 *  2. « Attack anyway »: the player's attack, one die and the Reaction, the GM told;
 *  3. « Attack anyway » after the asking side gave up (65 s; it waits 56 s with 10 s windows): nothing spent, no attack.
 * Restores: what `prepare` changes, the settings, the ownership, the combat, dice.
 */
import { pause, watchWindows, unrig, combatWith } from "../lib/faerun-f3.mjs";
import { freshTurn } from "../lib/faerun-f6.mjs";
import { prepare } from "./issue-466-riposte-weapon.mjs";

const MODULE_ID = "dnd5e-combat";

/** On the player's page: answers the reaction, the weapon (`pick`), then the warning (`warning`, after `wait` ms); what opened, in order. */
const ANSWER = `
  const seen = [], known = new Set(foundry.applications.instances.values());
  const later = ms => new Promise(r => setTimeout(r, ms));
  const SELECT = "button[data-action^=use], button[data-action^=pick], button[data-action=go]";
  for ( const stop = Date.now() + args.ms; Date.now() < stop; await later(200) ) {
    const app = [...foundry.applications.instances.values()].find(a => !known.has(a) && a.rendered && a.element?.querySelector(SELECT));
    if ( !app ) continue;
    known.add(app);
    const buttons = [...app.element.querySelectorAll("button[data-action]")];
    const warning = buttons.some(b => b.dataset.action === "go");
    const reaction = !warning && buttons.some(b => b.dataset.action.startsWith("use"));
    const wanted = warning ? buttons.find(b => b.dataset.action === args.warning)
      : reaction ? buttons.find(b => b.dataset.action.startsWith("use")) : buttons.find(b => b.textContent.trim() === args.pick);
    seen.push({ kind: warning ? "warning" : (reaction ? "reaction" : "choice"), title: app.title, answered: wanted?.textContent.trim() ?? null });
    await later(warning ? args.wait : 300);
    wanted?.click();
    if ( warning ) break;
  }
  await later(4000);
  return { user: game.user.name, seen };`;

export default {
  name: "issue 475 — Riposte out of reach, on the player's client: cancel, attack anyway, a late answer",
  players: true,

  async run(ctx) {
    const set = await prepare(ctx);
    if ( !set ) return;
    const { script, fighter, bandit, held, pool, glaive, place, f, grid } = set;
    for ( const [key, value] of [["refusalMode", "level"], ["forcedAlerts", true], ["combatWindowSeconds", 10], ["combatWindowUnlimited", false]] ) {
      const was = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: was.before }));
    }
    const owner = await script(`const a = canvas.tokens.get(args.t).actor, u = game.users.find(x => x.active && !x.isGM);
      if ( !u ) return null;
      const before = a.ownership[u.id] ?? null;
      await a.update({ ["ownership." + u.id]: 3 });
      return { id: u.id, name: u.name, before };`, { t: fighter.id });
    if ( !ctx.expect(!!owner, "a player is connected") ) return;
    ctx.restore(() => script(`await canvas.tokens.get(args.t).actor.update(args.before === null ? { ["ownership.-=" + args.id]: null } : { ["ownership." + args.id]: args.before });`,
      { t: fighter.id, ...owner }));
    await place(f.x + 2 * grid, f.y, f.elevation);
    await pause(1000);
    const fight = await combatWith(ctx, [[bandit, 20], [fighter, 10]]);
    ctx.expect(await fight.turnOf(bandit), "the Bandit's turn");

    const attacked = async ({ warning, wait=500 }) => {
      await script(`const a = canvas.tokens.get(args.t).actor; await a.items.get(args.p).update({ "system.uses.spent": 0 });
        await a.update({ "system.attributes.hp.value": a.system.attributes.hp.max }); return true;`, { t: fighter.id, p: pool });
      await freshTurn(ctx, fighter);
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { sequence: [1, 19, 19, 19] });
      const watch = watchWindows(ctx, () => null);
      const player = ctx.asPlayer(ANSWER, { warning, wait, pick: held.sword, ms: 25000 + wait });
      await pause(500);
      const use = await ctx.use({ tokenId: bandit.id, itemId: glaive, activityType: "attack", consume: false, targetTokenIds: [fighter.id],
        usageConfig: { [MODULE_ID]: { autoReact: "ask" } } }).catch(err => ({ error: err.message }));
      if ( use?.usageMessageId ) await ctx.settle(use.usageMessageId, { timeoutMs: 90000 }).catch(() => null);
      const side = await player;
      await unrig(ctx);
      const gm = (await watch.stop()).filter(w => /Riposte|Which weapon|quelle arme|attack anyway/i.test(`${w.title} ${w.text} ${w.buttons.join(" ")}`));
      const messages = await ctx.messagesSince(since);
      const ids = messages.filter(m => (m.type === "attack") && (m.alias === fighter.name)).map(m => m.id);
      const authors = await script(`return args.ids.map(id => game.messages.get(id).author?.name ?? null);`, { ids });
      const out = { seen: side?.seen ?? [], gm, authors, alerts: messages.map(m => m.flags?.[MODULE_ID]?.gmAlert?.text).filter(Boolean),
        dice: await script(`return canvas.tokens.get(args.t).actor.items.get(args.p).system.uses.spent;`, { t: fighter.id, p: pool }),
        reaction: (await fight.budgetOf(fighter)).reaction };
      ctx.log(`${warning} after ${wait} ms: ${JSON.stringify({ ...out, error: use?.error ?? null })}`);
      return out;
    };

    let r = await attacked({ warning: "cancel" });
    ctx.expect(r.seen.map(w => w.kind).join() === "reaction,choice,warning", `1. on the player's client: reaction, weapon, warning (${r.seen.map(w => w.kind).join(", ") || "nothing"})`);
    ctx.expect(!r.gm.length, `1. nothing of it on the GM's client (${r.gm.map(w => w.title).join(", ") || "none"})`);
    ctx.expect(!r.authors.length && (r.dice === 0) && (r.reaction === 1), `1. cancelled: no attack, no die, the Reaction kept (${r.authors.length} attack, ${r.dice} die, reaction ${r.reaction})`);
    r = await attacked({ warning: "go" });
    ctx.expect((r.authors.length === 1) && (r.authors[0] === owner.name), `2. attack anyway: the player's attack (${r.authors.join(", ") || "none"})`);
    ctx.expect((r.dice === 1) && (r.reaction === 0), `2. one die and the Reaction spent (${r.dice}, reaction left ${r.reaction})`);
    ctx.expect(r.alerts.length === 1, `2. the GM is told (${r.alerts.join(" | ") || "no alert"})`);
    r = await attacked({ warning: "go", wait: 65000 });
    ctx.expect(!r.alerts.length, `3. the GM is not told of an override that did not happen (${r.alerts.join(" | ") || "none"})`);
    ctx.expect(!r.authors.length && (r.dice === 0) && (r.reaction === 1), `3. answered too late: no attack, no die, the Reaction kept (${r.authors.length} attack, ${r.dice} die, reaction ${r.reaction})`);
    await ctx.endCombat();
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
