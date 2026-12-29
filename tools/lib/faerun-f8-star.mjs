/**
 * Helpers of the Heroes of Faerun F8 scenarios of Holy Star of Mystra (`tools/scenarios/faerun-f8-holy-star-*.mjs`): the spell on the
 * Lanceur of the Arène des sorts, its mote, its concentration, the slots, and a spell cast at the Lanceur by another creature.
 */

import { lend, answerChoice } from "./arcana.mjs";
import { HOF, pause } from "./faerun-f3.mjs";
import { script } from "./faerun-f8.mjs";

export const HOLY_STAR = HOF("hofHolyStarofMys");
export const STAR_CAST = "y2TqbGhkeDe8oiei";
export const MOTE = "Mn7CmPM3Xk1Kfiae";
export const MOTE_NAME = /Holy Star of Mystra/i;

/** The Lanceur's Holy Star of Mystra, lent as a prepared spell; put back by the harness. */
export async function lendStar(ctx, caster) {
  return (await lend(ctx, caster, HOLY_STAR, { system: { method: "spell" } })).itemId;
}

/** The names of the effects of the item on the token's actor (what the spell placed there). */
export const starEffects = (ctx, token, itemId) => script(ctx, `return canvas.tokens.get(args.t).actor.effects
  .filter(e => (e.origin ?? "").includes(args.i)).map(e => e.name).sort();`, { t: token.id, i: itemId });

/** Removes every effect of the item from the token, and the concentration the caster holds on it. */
export const clearStar = (ctx, caster, itemId) => script(ctx, `const a = canvas.tokens.get(args.t).actor;
  const ids = a.effects.filter(e => (e.origin ?? "").includes(args.i) || e.statuses?.has("concentrating")).map(e => e.id);
  if ( ids.length ) await a.deleteEmbeddedDocuments("ActiveEffect", ids); return ids.length;`, { t: caster.id, i: itemId });

/** The concentration effect the caster holds on the item (id, or null). */
export const concentrationId = (ctx, caster, itemId) => script(ctx, `const a = canvas.tokens.get(args.t).actor;
  const e = a.effects.find(x => x.statuses?.has("concentrating") && ((x.getFlag("dnd5e", "item")?.id === args.i) || (x.getFlag("dnd5e", "item")?.data?._id === args.i)));
  return e?.id ?? null;`, { t: caster.id, i: itemId });

/** Slots left of a level. */
export const slotsLeft = (ctx, token, level) => script(ctx, `return canvas.tokens.get(args.t).actor.system.spells["spell" + args.l].value;`, { t: token.id, l: level });

/** The light a token sheds now: `{ bright, dim }` of its document. */
export const lightOf = (ctx, token) => script(ctx, `const l = canvas.tokens.get(args.t).document.light; return { bright: l.bright, dim: l.dim };`, { t: token.id });

/**
 * Casts the spell (or uses it again: a recast). `target`: the creature the bolt is aimed at, or null for a cast without the bolt;
 * `slot`: the slot level; the slots are filled first (never what limits a scenario).
 */
export async function castStar(ctx, caster, itemId, { target=null, slot=8 }={}) {
  const used = await ctx.use({ tokenId: caster.id, itemId, activityId: STAR_CAST, targetTokenIds: target ? [target.id] : [], consume: true,
    usageConfig: { spell: { slot: `spell${slot}` } } });
  if ( used?.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 30000 }).catch(err => ctx.log(`cast settle: ${err.message}`));
  await pause(2500);
  return used;
}

export const DEFLECT_WINDOW = /deflect|renvoy|desvi|devolv/i;

/**
 * The foe casts `itemId` at the bearer(s). The bearer's d20s are forced to `face`; when the deflection window opens it is answered with
 * `pick` (a label pattern, or null to close it) and the foe's own d20s are then forced to `foeFace`. The caller keeps the hit points
 * (the bearer must never be damaged: a concentration save would end the mote). Returns what the window said, the cards, the error.
 */
export async function castAtBearer(ctx, { foe, bearer, itemId, slot=null, targets=null, face=20, pick=null, foeFace=null, ms=30000, activityId=null, area=null }) {
  await ctx.engine("rigD20", { face, count: 4 });
  const since = await ctx.lastMessageId();
  const used = ctx.use({ tokenId: foe.id, itemId, ...(activityId ? { activityId } : {}), consume: true, targetTokenIds: area ? [] : (targets ?? [bearer]).map(t => t.id), ...(area ? { area } : {}),
    usageConfig: { ...(slot ? { spell: { slot: `spell${slot}` } } : {}), "dnd5e-combat": { autoReact: null } } }).catch(err => ({ error: err.message }));
  const asked = await answerChoice(ctx, DEFLECT_WINDOW, buttons => (pick ? buttons.find(b => pick.test(b.label ?? ""))?.action ?? null : null),
    { ms, before: (pick && foeFace) ? () => ctx.engine("rigD20", { face: foeFace, count: 4 }) : null });
  const done = await used;
  if ( done?.usageMessageId ) await ctx.settle(done.usageMessageId, { timeoutMs: 45000 }).catch(err => ctx.log(`settle: ${err.message}`));
  await pause(3000);
  const cards = await ctx.messagesSince(since);
  return { asked, since, cards, types: cards.map(m => m.type), replay: cards.filter(m => m.type === "usage" && m.flags?.["dnd5e-combat"]?.areaTick), error: done?.error ?? null };
}
