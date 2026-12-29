/**
 * Helpers of the issue #461 scenarios (Counterspell against a smite): the table, the windows answered on the GM's client, what a hit left behind.
 * The world document writes go through the connector's test tool (`run-script`), on the token's actor (the Bandit is not linked).
 */
import { script, MODULE_ID } from "./faerun-f8.mjs";
import { lendPhb } from "./faerun-f8-simbul.mjs";

export { script, MODULE_ID, lendPhb };
export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
export const COUNTER = /Counterspell|Contresort/i;

/** Puts back, at the scenario's end, an actor's Hit Points, Armor Class and spell slots, and the token's place; clears concentration. */
export async function keep(ctx, token) {
  const before = await script(ctx, `const d = canvas.tokens.get(args.t).document; const s = d.actor.system._source;
    return { x: d.x, y: d.y, hp: s.attributes.hp, ac: s.attributes.ac, spells: s.spells };`, { t: token.id });
  ctx.restore(() => script(ctx, `const d = canvas.tokens.get(args.t).document; const { x, y, hp, ac, spells } = args.before;
    await d.actor.update({ "system.attributes.hp": hp, "system.attributes.ac": ac, "system.spells": spells });
    await d.update({ x, y }, { animate: false }); return true;`, { t: token.id, before }).catch(err => ctx.log(`${token.name} not put back: ${err.message}`)));
  return before;
}

export const setActor = (ctx, token, update) => script(ctx, `await canvas.tokens.get(args.t).actor.update(args.update); return true;`, { t: token.id, update });

/** The caster's Constitution save against this creature's Counterspell: DC 60 (always failed) or 0 (always made). */
export const setCounterDc = (ctx, token, itemId, dc) => script(ctx, `await canvas.tokens.get(args.t).actor.items.get(args.i).update({
  "system.activities.dnd5eactivity000.save.dc": { calculation: "", formula: String(args.dc) } }); return true;`, { t: token.id, i: itemId, dc });

/** Counterspell at will on a token (no slot to refill). Returns the item id. */
export async function lendCounterspell(ctx, token) {
  return lendPhb(ctx, token, "counterspell", "atwill");
}

/** A new combat of the scenario on the first token's turn: every budget is whole. */
export async function freshFight(ctx, tokens) {
  if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
  await ctx.startCombat(tokens);
  await script(ctx, `const c = game.combats.get(args.c);
    for ( const [i, id] of args.ids.entries() ) await c.setInitiative(c.combatants.find(x => x.tokenId === id).id, 30 - i);
    await c.update({ turn: 0 }); return true;`, { c: ctx.ownCombat, ids: tokens.map(t => t.id) });
  await pause(1500);
}

/** What the caster and the target show now. */
export const readState = (ctx, caster, target, smite) => script(ctx, `const a = canvas.tokens.get(args.c).actor; const b = canvas.tokens.get(args.t).actor;
  const spells = Object.fromEntries(Object.entries(a.system.spells).map(([k, s]) => [k, s.value]));
  return { spells, spent: a.items.get(args.i)?.system.uses?.spent ?? null, concentrating: a.concentration.effects.size, hp: b.system.attributes.hp.value,
    statuses: [...b.statuses], effects: b.effects.map(e => e.name) };`, { c: caster.id, t: target.id, i: smite });

/**
 * Answers the GM's windows until they are quiet for `quietMs`: `rule(window)` returns the button to press (or null: left alone, the timer
 * decides). Returns the windows seen: `{ title, counter, labels, pressed }`. `delay`: the time taken to answer a Counterspell window.
 */
export async function answerWindows(ctx, rule, { known=[], quietMs=9000, ms=90000, delay=0, until=null }={}) {
  const seen = []; const done = [...known];
  let last = Date.now();
  for ( const stop = Date.now() + ms; (Date.now() < stop) && ((Date.now() - last) < quietMs); ) {
    const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: done, waitMs: 1000, details: true }).catch(() => null);
    for ( const d of r?.windows ?? [] ) {
      last = Date.now(); done.push(d.id);
      const labels = (d.buttons ?? []).map(b => b.label ?? "");
      const counter = labels.some(l => COUNTER.test(l));
      const button = rule({ ...d, counter, labels });
      if ( counter && delay ) await pause(delay);
      if ( button ) await ctx.call("answer-dialog", { id: d.id, button: button.action ?? button.label }).catch(() => {});
      last = Date.now();
      seen.push({ title: d.title, counter, labels, pressed: button?.label ?? null });
    }
    if ( until && (await until()) ) break;
  }
  return seen;
}

export const knownWindows = async ctx => ((await ctx.call("list-dialogs", {})).windows ?? []).map(w => w.id);

/** The cards of the engine since a message: the Counterspell gate, the damage rolls with their smite, the saves a smite asks. */
export async function cardsSince(ctx, since) {
  const messages = await ctx.messagesSince(since);
  const flags = m => m.flags?.[MODULE_ID] ?? {};
  return { gate: messages.map(m => flags(m).gate).find(g => g?.kind === "counterspell") ?? null,
    damage: messages.filter(m => m.type === "damage").map(m => ({ smite: flags(m).smite ?? null, formulas: (m.rolls ?? []).map(r => r.formula) })),
    smiteSave: messages.some(m => flags(m).areaTick?.event === "cunningStrike") };
}
