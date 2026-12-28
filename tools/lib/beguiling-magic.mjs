/**
 * Set-up shared by the Beguiling Magic scenarios (`tools/scenarios/beguiling-magic*.mjs`): the Barde of the « Arène de test » made a College
 * of Glamour bard with the installed features, the spells it casts, the creatures in place. Everything is put back by the harness.
 */
import { lend, setSlots, readItem } from "./arcana.mjs";
import { phbSpell, pause } from "./faerun-f3.mjs";
import { script } from "./faerun-f8.mjs";

const CLASSES = "Compendium.dnd-players-handbook.classes.Item.";
export const OFFER = /right after|juste après/i;
export const NOBODY = /^(Nobody|Personne)$/i;

/** Everything a scenario needs, or null (said « not applicable ») when the tokens or the premium module are not there. */
export async function glamourBard(ctx) {
  const { tokens, sceneId } = await ctx.scene();
  const missing = ["Barde", "Bandit", "Zombi", "Guerrier"].filter(n => !tokens.some(t => t.name === n));
  if ( missing.length ) { ctx.log(`${missing.join(", ")} missing: not applicable`); return null; }
  if ( !(await script(ctx, `return !!game.packs.get("dnd-players-handbook.classes");`)) ) { ctx.log("Player's Handbook absent: not applicable"); return null; }
  const [bard, bandit, zombi, fighter] = [await ctx.token("Barde"), await ctx.token("Bandit"), await ctx.token("Zombi"), await ctx.token("Guerrier")];

  // The bard's own subclass, if it has another one, leaves its place for the scenario.
  const was = await script(ctx, `const a = canvas.tokens.get(args.t).actor;
    const cls = a.items.find(i => (i.type === "class") && (i.system.identifier === "bard"));
    const sub = a.items.find(i => i.type === "subclass");
    return { cls: cls?.id ?? null, level: cls?.system.levels ?? 0, sub: sub ? sub.toObject() : null };`, { t: bard.id });
  if ( !ctx.expect(!!was.cls, "the Barde has the bard class") ) return null;
  // Level 3, the level of the feature.
  const level = n => script(ctx, `await canvas.tokens.get(args.t).actor.items.get(args.c).update({ "system.levels": args.n }); return true;`, { t: bard.id, c: was.cls, n });
  if ( was.level < 3 ) {
    await level(3);
    ctx.restore(() => level(was.level).catch(() => {}));
  }
  if ( was.sub && (was.sub.system.identifier !== "college-glamour") ) {
    await script(ctx, `await canvas.tokens.get(args.t).actor.items.get(args.i)?.delete({ dnd5e: { skipAdvancement: true } }); return true;`, { t: bard.id, i: was.sub._id });
    ctx.restore(() => script(ctx, `await canvas.tokens.get(args.t).actor.createEmbeddedDocuments("Item", [args.d], { keepId: true }); return true;`, { t: bard.id, d: was.sub }).catch(() => {}));
  }
  if ( was.sub?.system.identifier !== "college-glamour" ) await lend(ctx, bard, `${CLASSES}phbbrdGlamour000`);
  const magic = (await lend(ctx, bard, `${CLASSES}phbbrdBeguilingM`)).itemId;
  const inspiration = await ctx.itemId(bard.id, "bardic-inspiration");
  const setSpent = (itemId, spent) => script(ctx, `await canvas.tokens.get(args.t).actor.items.get(args.i).update({ "system.uses.spent": args.n }); return true;`, { t: bard.id, i: itemId, n: spent });
  const insp0 = (await readItem(ctx, bard, inspiration)).uses;
  ctx.restore(() => setSpent(inspiration, insp0.spent).catch(() => {}));
  await setSlots(ctx, bard, { spell1: 9 });

  const spells = {};
  for ( const id of ["bane", "vicious-mockery", "healing-word", "disguise-self"] ) spells[id] = await ctx.ensureItem(bard, await phbSpell(ctx, id), { system: { method: "spell" } });

  // The Bandit at 20 ft and the Guerrier at 10 ft; the Zombi at 65 ft, out of the feature's 60.
  const grid = await ctx.gridSize();
  const home = await ctx.position(bard);
  for ( const [t, x] of [[fighter, 2], [bandit, 4], [zombi, 13]] ) {
    const h = await ctx.position(t);
    ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {}));
    await ctx.call("move-token", { tokenId: t.id, x: home.x + (x * grid), y: home.y, elevation: 0 });
  }
  const clean = async () => {
    for ( const t of [bandit, fighter, zombi] ) await ctx.removeEffectsFrom(t, "beguiling-magic", "bane").catch(() => {});
    await ctx.removeEffectsNamed(bard, /Concentrat/i).catch(() => {});
  };
  ctx.restore(clean);
  await pause(1000);

  /** The conditions the feature can set, on a token, with their duration in seconds. */
  const conditions = t => script(ctx, `return canvas.tokens.get(args.t).actor.effects.filter(e => /Beguiling (Fear|Charm)/.test(e.name))
    .map(e => ({ statuses: [...e.statuses], seconds: e.duration?.seconds ?? null, value: e.duration?.value ?? null, units: e.duration?.units ?? null }));`, { t: t.id });
  /** What is spent: the feature's use, the Bardic Inspirations, the level 1 slots left. */
  const spent = async () => ({ magic: (await readItem(ctx, bard, magic)).uses.spent, inspiration: (await readItem(ctx, bard, inspiration)).uses.spent,
    slots: await script(ctx, `return canvas.tokens.get(args.t).actor.system.spells.spell1.value;`, { t: bard.id }) });
  /** Before a case: the feature's use and the Inspirations as asked (`left`: how many Inspirations are left), nothing left of the case before. */
  const reset = async ({ used=0, left=insp0.max }={}) => { await clean(); await setSpent(magic, used); await setSpent(inspiration, insp0.max - left); await pause(500); };
  /** The last usage card of one of the bard's items, once its resolution is over (null: no card, or not over in time). */
  const settled = async (itemId, { after=0, ms=15000 }={}) => {
    const id = await script(ctx, `return game.messages.contents.findLast(m => (m.type === "usage") && (m.timestamp >= args.after) && (m.getAssociatedItem?.()?.id === args.i))?.id ?? null;`, { i: itemId, after });
    return id ? await ctx.settle(id, { timeoutMs: ms }).catch(() => null) : null;
  };
  /** Since a moment: was a card made for one of the bard's items; how many d20 rolls a token made. */
  const carded = (itemId, after) => script(ctx, `return game.messages.contents.some(m => (m.type === "usage") && (m.timestamp >= args.after) && (m.getAssociatedItem?.()?.id === args.i));`, { i: itemId, after });
  const d20s = (t, after) => script(ctx, `return game.messages.contents.filter(m => (m.timestamp >= args.after) && (m.speaker?.token === args.t) && m.rolls?.some(r => r.formula.includes("d20"))).length;`, { t: t.id, after });
  /** The save the feature must ask for, read on the bard. */
  const spellDc = () => script(ctx, `return canvas.tokens.get(args.t).actor.system.attributes.spell.dc;`, { t: bard.id });
  return { sceneId, carded, d20s, spellDc, settled, bard, bandit, zombi, fighter, magic, inspiration, spells, inspirations: insp0.max, clean, conditions, spent, reset };
}
