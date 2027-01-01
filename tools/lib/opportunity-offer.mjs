/**
 * A creature really walks away from another, in combat, and the Opportunity Attack window is waited for where it opens: at the GM or
 * at the player of the creature that would strike. Shared by scenarios; read from the open windows, never from the console:
 * the connector keeps the engine's lines only once told to watch them, and forgets it when the GM's client reloads.
 */
import { gm, pause } from "./flight-spells.mjs";

const combatOf = async ctx => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
const turnOf = async ctx => { const c = await combatOf(ctx); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };

/**
 * A new combat, `mover` before `striker`. The turn is brought to the mover: initiative set after the start leaves the pointer on
 * whoever rolled higher.
 * @returns {Promise<boolean>}  Is it the mover's turn?
 */
export async function moverFirst(ctx, mover, striker) {
  await ctx.startCombat([mover, striker]);
  const combat = await combatOf(ctx);
  for ( const [t, value] of [[mover, 20], [striker, 10]] ) {
    await ctx.call("set-initiative", { combatantId: combat.combatants.find(c => c.tokenId === t.id).id, value, combatId: ctx.ownCombat });
  }
  await ctx.quiet("initiatives set");
  for ( let i = 0; (i < 3) && ((await turnOf(ctx)) !== mover.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await ctx.quiet("back to the mover's turn"); }
  return (await turnOf(ctx)) === mover.id;
}

/** The reaction window of `name` at the GM, or any at the player (the test player owns the striker), declined. */
async function declineOne(ctx, name) {
  const at = (await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 400 }).catch(() => null))?.windows ?? [];
  const mine = at.find(w => (w.title ?? "").endsWith(` — ${name}`) && (w.buttons ?? []).some(b => b.action === "none"));
  if ( mine ) { await ctx.call("answer-dialog", { id: mine.id, button: "none" }); return { at: "GM", title: mine.title, others: [] }; }
  const title = await ctx.asPlayer(`const w = [...foundry.applications.instances.values()].find(a => a.rendered && a.element?.classList?.contains("dnd5e-combat-reaction"));
    if ( !w ) return null;
    const title = w.title;
    w.element.querySelector('button[data-action="none"]')?.click();
    return title;`);
  return title ? { at: "player", title, others: [] } : { at: null, others: at.map(w => w.title) };
}

/**
 * The GM drags `mover` to `to`. The window of `striker` is waited for until the mover has arrived and `quiet` ms more, 25 s at most.
 * @returns {Promise<{offer: object|null, arrived: boolean, others: string[]}>}  `others`: the other windows seen at the GM (a refusal…).
 */
export async function walkAway(ctx, mover, striker, to, { quiet=4000 }={}) {
  // Not awaited in the page: the move waits for the answer to the window, longer than a command may last.
  await gm(ctx, `canvas.tokens.get(args.id).document.move([{ x: args.to.x, y: args.to.y, action: "walk" }], { method: "dragging" }).catch(err => console.warn("walkAway |", err)); return true;`, { id: mover.id, to });
  const others = new Set();
  let offer = null, arrivedAt = 0;
  for ( const stop = Date.now() + 25000; (Date.now() < stop) && !(arrivedAt && (Date.now() - arrivedAt > quiet)); await pause(300) ) {
    const seen = await declineOne(ctx, striker.name);
    if ( seen.at ) offer ??= seen;
    for ( const title of seen.others ) others.add(title);
    const at = await ctx.position(mover);
    if ( !arrivedAt && (Math.abs(at.x - to.x) < 2) && (Math.abs(at.y - to.y) < 2) ) arrivedAt = Date.now();
  }
  return { offer, arrived: arrivedAt > 0, others: [...others] };
}
