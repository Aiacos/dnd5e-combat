/**
 * Helpers of the issue #531 and #533 scenarios: a test feature with a Reaction lent to a creature, its rule set in the world overlay; its window
 * answered at the GM or at the player; whose turn it is and the Reactions left.
 */
import { script, MODULE_ID, pause } from "./smite-counter.mjs";

export { script, MODULE_ID, pause };

/** Lends to a token a feature with one Reaction (utility activity) and sets its rule. Returns the item's id. */
export async function lendReaction(ctx, token, { identifier, activity, name, entry }) {
  const itemData = { name, type: "feat", img: "icons/svg/sword.svg", system: { identifier, activities: { [activity]: { _id: activity, type: "utility", name: "",
    activation: { type: "reaction", value: 1 }, target: { affects: { type: "creature", count: "1" } } } } } };
  const { before } = await ctx.engine("overrideContent", { identifier, entry });
  ctx.restore(() => ctx.engine("overrideContent", { identifier, entry: before }));
  const id = await script(ctx, `const [item] = await canvas.tokens.get(args.t).actor.createEmbeddedDocuments("Item", [args.itemData]); return item.id;`,
    { t: token.id, itemData });
  ctx.restore(() => script(ctx, `await canvas.tokens.get(args.t).actor.items.get(args.id)?.delete(); return true;`, { t: token.id, id }));
  return id;
}

/** A creature beside another (one cell to its left), put back at the end. */
export async function besideOf(ctx, token, other) {
  const home = await ctx.position(token);
  ctx.restore(() => ctx.call("move-token", { tokenId: token.id, x: home.x, y: home.y, elevation: home.elevation ?? 0 }));
  const at = await ctx.position(other);
  await ctx.call("move-token", { tokenId: token.id, x: at.x - (await ctx.gridSize()), y: at.y, elevation: at.elevation ?? 0 });
  await pause(1000);
}

/** World settings for the time of the scenario. */
export async function withSettings(ctx, values) {
  for ( const [key, value] of Object.entries(values) ) {
    const now = (await ctx.engine("setting", { key }))?.now;
    ctx.restore(() => ctx.engine("setting", { key, value: now }));
    await ctx.engine("setting", { key, value });
  }
}

/** The token whose turn it is in the scenario's combat, and the round. */
export const turnOf = ctx => script(ctx, `const c = game.combats.get(args.c); return { token: c?.combatant?.tokenId ?? null, round: c?.round ?? null };`, { c: ctx.ownCombat });

export const reactionsLeft = async (ctx, token) => (await ctx.engine("budget", { tokenId: token.id }))?.reaction ?? null;

/** How many uses of an item the chat has received since a message. */
export const reactionsTaken = (ctx, since, itemId) => script(ctx, `const all = game.messages.contents;
  return all.slice(all.findIndex(m => m.id === args.s) + 1).filter(m => (m.type === "usage") && (m.getAssociatedItem?.()?.id === args.i)).length;`, { s: since, i: itemId });

/**
 * At the GM: the next window that offers `name`, within `ms`; `answer` "use" takes it, "none" declines it, null leaves it open.
 * Returns `{ id, title, labels }`, or null without a window.
 */
export async function windowAtGm(ctx, name, { answer="none", known=[], ms=8000 }={}) {
  for ( const stop = Date.now() + ms; Date.now() < stop; ) {
    const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: known, waitMs: 1000, details: true }).catch(() => null);
    for ( const d of r?.windows ?? [] ) {
      const button = (d.buttons ?? []).find(b => /^use\d/.test(b.action ?? "") && (b.label ?? "").includes(name));
      if ( !button ) continue;
      if ( answer ) await ctx.call("answer-dialog", { id: d.id, button: (answer === "use") ? button.action : "none" });
      return { id: d.id, title: d.title, labels: d.buttons.map(b => b.label), button: button.action };
    }
  }
  return null;
}

/** At the player: the same, for any reaction window (class `dnd5e-combat-reaction`) that offers `name`. */
export const windowAtPlayer = (ctx, name, { answer="none", ms=8000 }={}) => ctx.asPlayer(`
  for ( const stop = Date.now() + args.ms; Date.now() < stop; await new Promise(r => setTimeout(r, 200)) ) {
    for ( const app of foundry.applications.instances.values() ) {
      if ( !app.rendered || !app.element?.classList?.contains("dnd5e-combat-reaction") ) continue;
      const buttons = [...app.element.querySelectorAll("button[data-action]")];
      const button = buttons.find(b => /^use\\d/.test(b.dataset.action) && b.textContent.includes(args.name));
      if ( !button ) continue;
      const found = { title: app.title, labels: buttons.map(b => b.textContent.trim()).filter(Boolean) };
      if ( args.answer ) (args.answer === "use" ? button : buttons.find(b => b.dataset.action === "none"))?.click();
      return found;
    }
  }
  return null;`, { name, answer, ms });

/** Every reaction window a side opens, each declined, until none comes for `ms` (`first` for the first one): the labels of their buttons. `look`: windowAtGm or windowAtPlayer. */
export async function declineAll(ctx, look, ms=8000, first=ms) {
  const labels = [], known = [];
  for ( let d; (known.length < 6) && (d = await look(ctx, "", { known, ms: known.length ? ms : first })); ) { labels.push(...d.labels); known.push(d.id); await pause(1000); }
  return labels;
}

/** No error in the GM console. */
export async function noErrors(ctx) {
  const errors = await ctx.clientErrors();
  ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
}
