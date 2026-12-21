/**
 * Heroes of Faerun F8, Simbul's Synostodweomer with Holy Star of Mystra, « Arène des sorts »: the Héros bears the Synostodweomer (the Lanceur's +5)
 * and casts Hold Person at the Lanceur, who carries the Holy Star's mote. The Lanceur succeeds on his save and turns the spell back on its caster.
 *  1. the Héros's own cast (a slot 3) opens ONE Hit Dice window: « 2 d12 » is answered, two dice are spent and rolled, +5;
 *  2. the replay of the spell against himself (the Lanceur turned it back: no slot, a card flagged as the deflection's replay) is not a cast with a
 *     slot: no second window, no more dice spent, no second heal card, and the slot count is that of the cast alone.
 * Puts back: slots, lent items, effects (paralysis, concentration), hit points, Hit Dice, the Héros's place.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { setSlots, lend } from "../lib/arcana.mjs";
import { hasHeroes, pause, watchWindows } from "../lib/faerun-f3.mjs";
import { MODULE_ID, script } from "../lib/faerun-f8.mjs";
import { lendStar, clearStar, castStar, slotsLeft, DEFLECT_WINDOW } from "../lib/faerun-f8-star.mjs";
import { bearWithSimbul, DICE_WINDOW, state } from "../lib/faerun-f8-simbul.mjs";

const PHB = id => `Compendium.dnd-players-handbook.spells.Item.${id}`;
const YES = /turn it back|le retourner|devolver|renvoy/i;

export default {
  name: "faerun F8 — Simbul's Synostodweomer: the replay of a deflected spell is not a cast with a slot",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const lanceur = await ctx.token("Lanceur");
    const hero = await ctx.token("Héros");
    const hp = new Map();
    for ( const t of [lanceur, hero] ) hp.set(t, await ctx.hp(t));
    const mode0 = (await ctx.engine("setting", { key: "reactionPrompts" }))?.now ?? "level";
    const clean = () => script(ctx, `let n = 0; for ( const t of args.ts ) { const a = canvas.tokens.get(t).actor; const ids = a.effects.filter(e => e.statuses.has("paralyzed") || e.statuses.has("concentrating")).map(e => e.id);
      if ( ids.length ) await a.deleteEmbeddedDocuments("ActiveEffect", ids); n += ids.length; } return n;`, { ts: [hero.id] });
    ctx.restore(async () => {
      await ctx.engine("setting", { key: "reactionPrompts", value: mode0 }).catch(() => {});
      await clean().catch(() => {});
      for ( const [t, v] of hp ) await ctx.setHp(t, v).catch(() => {});
    });
    await ctx.engine("setting", { key: "reactionPrompts", value: "ask" });
    await ctx.setHp(lanceur, 500);
    await ctx.setHp(hero, 100);
    await setSlots(ctx, hero, { spell3: 9 });
    await bearWithSimbul(ctx, lanceur, hero, { levels: 8 });
    await setSlots(ctx, lanceur, { spell8: 6 });
    const star = await lendStar(ctx, lanceur);
    ctx.restore(() => clearStar(ctx, lanceur, star).catch(() => {}));
    await castStar(ctx, lanceur, star, { target: null });
    const hold = (await lend(ctx, hero, PHB("phbsplHoldPerson"), { system: { method: "spell" } })).itemId;

    await ctx.engine("rigD20", { face: 20, count: 4 });   // the Lanceur's save succeeds
    await ctx.call("get-client-errors", { levels: ["log", "warn"], clear: true, limit: 200 });
    const before = await state(ctx, hero);
    const slotsBefore = await slotsLeft(ctx, hero, 3);
    const since = await ctx.lastMessageId();
    const watch = watchWindows(ctx, (w, buttons) => {
      const text = `${w.title} ${w.text}`;
      if ( DICE_WINDOW.test(text) ) return buttons.find(b => /^2 d12$/i.test(b.label ?? ""))?.action ?? null;
      if ( DEFLECT_WINDOW.test(text) ) { ctx.engine("rigD20", { face: 1, count: 4 }); return buttons.find(b => YES.test(b.label ?? ""))?.action ?? null; }
      return null;
    });
    const used = await ctx.use({ tokenId: hero.id, itemId: hold, consume: true, targetTokenIds: [lanceur.id],
      usageConfig: { spell: { slot: "spell3" }, [MODULE_ID]: { autoReact: null } } }).catch(err => ({ error: err.message }));
    if ( used?.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(err => ctx.log(`settle: ${err.message}`));
    await pause(9000);
    const seen = await watch.stop();
    const cards = await ctx.messagesSince(since);
    const after = await state(ctx, hero);
    const dice = seen.filter(w => DICE_WINDOW.test(`${w.title} ${w.text}`));
    const deflect = seen.filter(w => DEFLECT_WINDOW.test(`${w.title} ${w.text}`));
    const replays = cards.filter(m => m.type === "usage" && m.flags?.[MODULE_ID]?.areaTick);
    const heals = cards.filter(m => /Synostodweomer/i.test(m.flavor ?? ""));
    ctx.log(`windows ${JSON.stringify(seen.map(w => [w.title, w.answered]))}, cards ${JSON.stringify(cards.map(c => c.type))}`);
    ctx.expect(!used?.error, `Hold Person was cast (${used?.error ?? "ok"})`);
    ctx.expect(dice.length === 1, `the Héros's own cast opens one Hit Dice window, and the replay none (${dice.length})`);
    ctx.expect(deflect.length === 1 && !!deflect[0].answered && replays.length === 1, `the Lanceur turned the spell back (${deflect.length} window, ${replays.length} replay card)`);
    ctx.expect(before.bySize.d12 - after.bySize.d12 === 2 && heals.length === 1, `exactly the two dice of his own cast are spent, one heal card (${before.bySize.d12} → ${after.bySize.d12}, ${heals.length})`);
    ctx.expect((await slotsLeft(ctx, hero, 3)) === slotsBefore - 1, `the slot count is that of the cast alone (${slotsBefore} → ${await slotsLeft(ctx, hero, 3)})`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
