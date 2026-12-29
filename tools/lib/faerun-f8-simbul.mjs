/**
 * Helpers of the Heroes of Faerun F8 scenarios of Simbul's Synostodweomer (`tools/scenarios/faerun-f8-simbul-*.mjs`): the spell on the Lanceur,
 * the Héros as the bearer (a Barbarian given more Hit Dice, and a second class for the multiclass case), the spells he casts, and the Hit Dice
 * window answered size by size.
 */

import { lend, setSlots, answerChoice, buttonLike } from "./arcana.mjs";
import { HOF, pause, phbSpell } from "./faerun-f3.mjs";
import { script, MODULE_ID } from "./faerun-f8.mjs";

export const SIMBUL = HOF("hofSimbulsSynost");
export const SIMBUL_CAST = "EJ1suBcxXzFmYw3v";
export const SIMBUL_EFFECT = "ZFeU6lKzEXaAhvu7";
export const DICE_WINDOW = /Hit Dice after|dés de vie .* après|dados de vida .* após/i;

/** The Lanceur's Simbul's Synostodweomer, lent as a prepared spell; put back by the harness. */
export async function lendSimbul(ctx, caster) {
  return (await lend(ctx, caster, SIMBUL, { system: { method: "spell" } })).itemId;
}

/** A PHB spell lent to a token by its dnd5e identifier (as a prepared spell, or `method`), rends its item id. */
export async function lendPhb(ctx, token, identifier, method="spell") {
  const uuid = await phbSpell(ctx, identifier);
  if ( !uuid ) throw new Error(`no PHB spell ${identifier}`);
  return (await lend(ctx, token, uuid, { system: { method } })).itemId;
}

/** Moves a token to a cell next to another (the Héros goes to the Lanceur's side for a touch), and puts it back at the end. */
export async function moveBeside(ctx, token, other) {
  const was = await script(ctx, `const d = canvas.tokens.get(args.t).document; return { x: d.x, y: d.y };`, { t: token.id });
  await script(ctx, `const o = canvas.tokens.get(args.o).document; await canvas.tokens.get(args.t).document.update({ x: o.x + canvas.grid.size, y: o.y }); return true;`, { t: token.id, o: other.id });
  ctx.restore(() => script(ctx, `await canvas.tokens.get(args.t).document.update({ x: args.x, y: args.y }); return true;`, { t: token.id, x: was.x, y: was.y }).catch(() => {}));
}

/**
 * Gives the bearer Hit Dice for the scenario: the Barbarian's levels (d12), and, with `second`, a second class of that size and levels; the dice
 * are all unspent. Puts everything back at the end.
 */
export async function giveHitDice(ctx, bearer, { levels=8, second=null }={}) {
  const r = await script(ctx, `const a = canvas.tokens.get(args.t).actor; const cls = Object.values(a.classes)[0];
    const was = { id: cls.id, levels: cls.system.levels, spent: cls.system.hd.spent };
    await cls.update({ "system.levels": args.levels, "system.hd.spent": 0 });
    let extra = null;
    if ( args.second ) {
      const [made] = await a.createEmbeddedDocuments("Item", [{ name: "Test Wizard", type: "class", system: { identifier: "test-wizard", levels: args.second.levels, hd: { denomination: args.second.die, spent: 0 } } }]);
      extra = made.id;
    }
    return { was, extra };`, { t: bearer.id, levels, second });
  ctx.restore(() => script(ctx, `const a = canvas.tokens.get(args.t).actor;
    if ( args.extra ) await a.items.get(args.extra)?.delete();
    await a.items.get(args.was.id)?.update({ "system.levels": args.was.levels, "system.hd.spent": args.was.spent }); return true;`, { t: bearer.id, ...r }).catch(() => {}));
}

/** Sets how many Hit Dice of the bearer are unspent, by class id order (largest class first): `left` = [d12 left, second left]. */
export async function setDiceLeft(ctx, bearer, left) {
  return script(ctx, `const a = canvas.tokens.get(args.t).actor; const classes = Object.values(a.classes);
    for ( const [i, n] of args.left.entries() ) { const c = classes[i]; if ( c ) await c.update({ "system.hd.spent": c.system.hd.max - n }); }
    return Object.fromEntries(Object.entries(a.system.attributes.hd.bySize));`, { t: bearer.id, left });
}

/** The bearer's unspent Hit Dice by size, and his hit points. */
export const state = (ctx, bearer) => script(ctx, `const a = canvas.tokens.get(args.t).actor; const hp = a.system.attributes.hp;
  return { bySize: { ...a.system.attributes.hd.bySize }, pool: a.system.attributes.hd.value, hp: hp.value, max: hp.max };`, { t: bearer.id });

/** The effect of the spell on a token: its flag and its duration, or null. */
export const synostodweomerOf = (ctx, token) => script(ctx, `const a = canvas.tokens.get(args.t).actor;
  const e = a.effects.find(x => /Synostodweomer/i.test(x.name));
  return e ? { id: e.id, name: e.name, mod: e.getFlag("dnd5e-combat", "hitDiceMod") ?? null, seconds: e.duration?.seconds ?? null, origin: e.origin ?? null, disabled: e.disabled } : null;`, { t: token.id });

/** Removes the spell's effect from a token. */
export const clearSimbul = (ctx, token) => script(ctx, `const a = canvas.tokens.get(args.t).actor;
  const ids = a.effects.filter(x => /Synostodweomer/i.test(x.name)).map(x => x.id); if ( ids.length ) await a.deleteEmbeddedDocuments("ActiveEffect", ids); return ids.length;`, { t: token.id });

/** The Lanceur casts the spell on the touched creature (slot 7), settled. */
export async function castSimbul(ctx, caster, itemId, target, slot=7) {
  const used = await ctx.use({ tokenId: caster.id, itemId, activityId: SIMBUL_CAST, targetTokenIds: [target.id], consume: true, usageConfig: { spell: { slot: `spell${slot}` } } });
  if ( used?.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 30000 }).catch(err => ctx.log(`cast settle: ${err.message}`));
  await pause(2000);
  return used;
}

/**
 * Gives the bearer a Warlock class (Pact Magic) of `levels` levels with all its Pact slots (level 4, two slots at 7); removed at the end. Rends
 * `{ level, max }` of the pact.
 */
export async function givePact(ctx, bearer, levels=7) {
  const r = await script(ctx, `const a = canvas.tokens.get(args.t).actor;
    const [made] = await a.createEmbeddedDocuments("Item", [{ name: "Test Warlock", type: "class", system: { identifier: "test-warlock", levels: args.levels,
      hd: { denomination: "d8", spent: 0 }, spellcasting: { progression: "pact", ability: "cha" } } }]);
    await a.update({ "system.spells.pact.value": a.system.spells.pact.max });
    return { id: made.id, level: a.system.spells.pact.level, max: a.system.spells.pact.max };`, { t: bearer.id, levels });
  ctx.restore(() => script(ctx, `await canvas.tokens.get(args.t).actor.items.get(args.id)?.delete(); return true;`, { t: bearer.id, id: r.id }).catch(() => {}));
  return r;
}

/** The die size a Hit Dice window is about ("d12"), read from its text. */
const dieOf = text => /\b(d\d+)\b/i.exec(text)?.[1]?.toLowerCase() ?? null;

/**
 * Answers the Hit Dice windows that come, from `answers` (die → count; absent or 0: "No", `null` for a die: the window is closed), until none
 * comes for `quietMs` (the first wait is `ms`). Returns the windows seen: `{ die, options, answered, text }`.
 */
export async function answerDiceWindows(ctx, answers, { ms=25000, quietMs=12000 }={}) {
  const windows = [];
  for ( let wait = ms; ; wait = quietMs ) {
    const w = await answerChoice(ctx, DICE_WINDOW, (buttons, d) => {
      const die = dieOf(`${d.title ?? ""} ${d.content ?? d.text ?? ""}`);
      const n = (die in answers) ? answers[die] : answers["*"];
      if ( n === null ) return null;
      return buttonLike(new RegExp(n ? '^' + n + ' ' + die + '$' : '^No ' + die + '$', "i"))(buttons, d);
    }, { ms: wait });
    if ( !w ) break;
    windows.push({ die: dieOf(w.text), options: (w.options?.length ? w.options : w.buttons).map(o => o.trim()), answered: w.answered, text: w.text });
  }
  return windows;
}

/** The healing cards of the spell posted since a message (flavor "Simbul's Synostodweomer"): flavor, total, formula, dice, flat part. */
export async function healCards(ctx, since) {
  const cards = await ctx.messagesSince(since);
  return script(ctx, `const out = []; for ( const id of args.ids ) { const m = game.messages.get(id);
      if ( !m?.rolls?.length || !/Synostodweomer/i.test(m.flavor ?? "") ) continue;
      const r = m.rolls[0]; out.push({ flavor: m.flavor, total: r.total, formula: r.formula,
        dice: r.dice.map(d => ({ faces: d.faces, results: d.results.map(x => x.result) })), flat: r.terms.filter(t => t.constructor.name === "NumericTerm").reduce((n, t) => n + t.number, 0) }); }
    return out;`, { ids: cards.map(c => c.id) });
}

/** The engine's own lines about the Hit Dice (the last few). */
export async function diceLog(ctx) { return (await ctx.engineLog()).map(String).filter(l => /Hit Dice|Synostodweomer/i.test(l)).slice(-6); }

/**
 * The bearer casts `itemId` (slot level `slot`, or none); each Hit Dice window is answered from `answers` (see `answerDiceWindows`). Returns the
 * windows seen, the cards, the error and the heal cards (the roll's dice and flat part) when there are some.
 */
export async function castAndAnswer(ctx, bearer, { itemId, slot=null, answers={}, ms=25000, quietMs=12000, usage={}, targets=null, activityId=null, activityType=null, consume=true }={}) {
  await ctx.call("get-client-errors", { levels: ["log", "warn"], clear: true, limit: 200 });
  const since = await ctx.lastMessageId();
  const used = ctx.use({ tokenId: bearer.id, itemId, ...(activityId ? { activityId } : {}), ...(activityType ? { activityType } : {}), consume, targetTokenIds: (targets ?? [bearer]).map(t => t.id),
    usageConfig: { ...(slot ? { spell: { slot: (typeof slot === "number") ? `spell${slot}` : slot } } : {}), ...usage } }).catch(err => ({ error: err.message }));
  const windows = await answerDiceWindows(ctx, answers, { ms, quietMs });
  const done = await used;
  if ( done?.usageMessageId ) await ctx.settle(done.usageMessageId, { timeoutMs: 45000 }).catch(err => ctx.log(`settle: ${err.message}`));
  await pause(2500);
  const cards = await ctx.messagesSince(since);
  return { windows, log: await diceLog(ctx), cards, types: cards.map(c => c.type), error: done?.error ?? null, heal: await healCards(ctx, since), used: done };
}

export { setSlots, MODULE_ID };

/** The dice a heal card rolled, by size (`{ d12: 4, d6: 2 }`), their sum, and whether its total is that sum plus `flat`. */
export const shapeOf = h => Object.fromEntries((h?.dice ?? []).map(d => [`d${d.faces}`, d.results.length]));
export const sumOf = h => (h?.dice ?? []).flatMap(d => d.results).reduce((a, b) => a + b, 0);
export const adds = (h, flat) => !!h && (h.flat === flat) && (h.total === sumOf(h) + flat);

/** The Lanceur casts the spell on the Héros beside him, with the Hit Dice and slots the scenario needs; rends the Simbul item id. */
export async function bearWithSimbul(ctx, caster, hero, { levels=8, second=null, casterSlots=3 }={}) {
  await setSlots(ctx, caster, { spell7: casterSlots });
  await giveHitDice(ctx, hero, { levels, second });
  const item = await lendSimbul(ctx, caster);
  ctx.restore(() => clearSimbul(ctx, hero).catch(() => {}));
  await moveBeside(ctx, hero, caster);
  await castSimbul(ctx, caster, item, hero);
  return item;
}
