/**
 * Helpers of the `npc-saves-window*` scenarios (#363): dnd5e's roll windows on the GM's client, watched and answered, and the saving
 * throws really rolled, read from the chat.
 */
import { script } from "./faerun-f8.mjs";

export const MODULE_ID = "dnd5e-combat";
export const SWITCH = "autoRollSavesNpc";
export const PHB = "Compendium.dnd-players-handbook.spells.Item.";
export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Body of a script (GM) or of a player's page: notes every dnd5e roll window (`window.__dasSaves.windows`: whose, when opened and closed,
 * how many save cards the chat held at that moment, the button it opened on, its formula) and does `args.act` with it: "none", "close",
 * "default" (the button it opened on) or a button of the window ("advantage", "normal", "disadvantage"). Any engine question
 * (DialogV2: a reaction…) is noted and closed.
 */
export const WATCH = `
  for ( const [h, id] of window.__dasSaves?.hooks ?? [] ) Hooks.off(h, id);
  const saves = () => game.messages.contents.filter(m => m.type === "save").length;
  const w = window.__dasSaves = { act: args.act, windows: [], questions: [], hooks: [] };
  const on = (h, fn) => w.hooks.push([h, Hooks.on(h, fn)]);
  on("renderRollConfigurationDialog", app => {
    if ( w.windows.some(x => x.id === app.id) ) return;
    const subject = app.config?.subject;
    w.windows.push({ id: app.id, title: String(app.title ?? ""), who: subject?.token?.name ?? subject?.name ?? null, actorId: subject?.id ?? null,
      opened: Date.now(), closed: null, savesBefore: saves(), preselected: app.element?.querySelector("button[autofocus]")?.dataset.action ?? null,
      formula: app.rolls?.[0]?.formula ?? null });
    if ( w.act === "close" ) setTimeout(() => app.close(), 700);
    else if ( w.act === "default" ) setTimeout(() => app.element?.querySelector("button[autofocus]")?.click(), 700);
    else if ( w.act !== "none" ) setTimeout(() => app.element?.querySelector('button[data-action="' + w.act + '"]')?.click(), 700);
  });
  on("closeRollConfigurationDialog", app => { const x = w.windows.find(x => x.id === app.id); if ( x ) x.closed = Date.now(); });
  on("renderDialogV2", app => {
    if ( w.questions.some(q => q.id === app.id) ) return;
    w.questions.push({ id: app.id, title: String(app.title ?? "") });
    setTimeout(() => app.close(), 300);
  });
  return true;`;
export const SEEN = `const w = window.__dasSaves; return w ? { windows: w.windows, questions: w.questions.map(q => q.title) } : null;`;
export const UNWATCH = `for ( const [h, id] of window.__dasSaves?.hooks ?? [] ) Hooks.off(h, id); window.__dasSaves = null; return true;`;

export const watch = (ctx, act) => script(ctx, WATCH, { act });
export const seen = ctx => script(ctx, SEEN);

/** Clicks `button` in the roll window open on the GM's client (null: closes it). False when there is none. */
export const answer = (ctx, button=null) => script(ctx, `
  const app = [...foundry.applications.instances.values()].find(a => a.rendered && (a instanceof dnd5e.applications.dice.RollConfigurationDialog));
  if ( !app ) return false;
  if ( args.button ) app.element.querySelector('button[data-action="' + args.button + '"]').click(); else await app.close();
  return true;`, { button });

/** Waits until a roll window is open on the GM's client (`ms` at most). */
export async function opened(ctx, ms=10000) {
  for ( const stop = Date.now() + ms; Date.now() < stop; await pause(200) ) {
    const w = (await seen(ctx))?.windows?.find(x => !x.closed);
    if ( w ) return w;
  }
  return null;
}

/** The save cards posted after the message `since`: whose, of what kind, with what die (`mode`: 1 Advantage, -1 Disadvantage). */
export const savesSince = (ctx, since) => script(ctx, `
  const list = game.messages.contents;
  const from = args.since ? list.findIndex(m => m.id === args.since) + 1 : 0;
  return list.slice(from).filter(m => m.type === "save").map(m => ({ id: m.id, who: m.speaker?.alias ?? null, author: m.author?.name ?? null,
    kind: m.system?.type ?? null, formula: m.rolls[0]?.formula ?? null, mode: m.rolls[0]?.options?.advantageMode ?? 0, total: m.rolls[0]?.total ?? null }));`, { since });

/** The settings every scenario of the family fixes, put back at the end; the watcher removed. `seconds`: the window delay. */
export async function prepare(ctx, { seconds=6 }={}) {
  const set = (key, value) => ctx.engine("setting", { key, value });
  for ( const [key, value] of [["combatWindowSeconds", seconds], ["combatWindowUnlimited", false], ["legendaryResistance", "never"],
    ["npcSaveChoice", "best"], ["successAtCost", false], [SWITCH, true]] ) {
    const { before } = await set(key, value);
    ctx.restore(() => set(key, before));
  }
  ctx.restore(() => script(ctx, UNWATCH));
  await ctx.closeWindowsAfter();
  return { auto: on => set(SWITCH, on) };
}

/** A use as a person makes it: without the scenario mark `autoReact`, which keeps every window shut. */
export const asPerson = { [MODULE_ID]: { confirmed: true, autoReact: null } };

export async function noErrors(ctx) {
  const errors = await ctx.clientErrors();
  ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
}
