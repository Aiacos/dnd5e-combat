/**
 * Heroes of Faerun F8, Holy Star of Mystra, a deflected CONCENTRATION spell, « Arène des sorts »: the Cible casts Hold Person (level 2
 * slot) at the Lanceur, who carries the mote and succeeds his save; « Turn it back ».
 *  1. the Cible fails his own save: he is Paralyzed, the effect hangs on HIS concentration, he still holds it (the original card, where
 *     the Lanceur succeeded, did not end it as « nobody affected »), the Lanceur is untouched; his concentration ended, the effect falls;
 *  2. the Cible succeeds his own save: nobody is affected at all, so his concentration ends (setting « end when nobody is affected »),
 *     nothing on either creature;
 *  3. the original card is marked as turned back;
 *  4. a REPEATED save is not the save made when the spell is cast: Hold Person fails on the Lanceur first, then he succeeds his end-of-turn save
 *     (a `resave` card): no window.
 * Puts back: slots, lent items, effects, hit points, the setting.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { setSlots, lend, answerChoice } from "../lib/arcana.mjs";
import { hasHeroes, pause } from "../lib/faerun-f3.mjs";
import { script } from "../lib/faerun-f8.mjs";
import { lendStar, clearStar, castStar, castAtBearer, DEFLECT_WINDOW } from "../lib/faerun-f8-star.mjs";

const PHB = id => `Compendium.dnd-players-handbook.spells.Item.${id}`;
const YES = /turn it back|le retourner|devolver|renvoy/i;

export default {
  name: "faerun F8 — Holy Star of Mystra: a deflected concentration spell hangs on its caster's concentration",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const bearer = await ctx.token("Lanceur");
    const foe = await ctx.token("Cible");
    const hp = new Map();
    for ( const t of [bearer, foe] ) hp.set(t, await ctx.hp(t));
    const mode0 = (await ctx.engine("setting", { key: "reactionPrompts" }))?.now ?? "level";
    const end0 = await ctx.engine("setting", { key: "endUnaffected", value: true });
    ctx.restore(async () => {
      await ctx.engine("setting", { key: "reactionPrompts", value: mode0 }).catch(() => {});
      await ctx.engine("setting", { key: "endUnaffected", value: end0?.before ?? true }).catch(() => {});
      for ( const [t, v] of hp ) await ctx.setHp(t, v).catch(() => {});
    });
    await ctx.engine("setting", { key: "reactionPrompts", value: "ask" });
    await ctx.setHp(bearer, 500);
    await ctx.setHp(foe, 500);
    await setSlots(ctx, bearer, { spell8: 6 });
    await setSlots(ctx, foe, { spell2: 9 });
    const star = await lendStar(ctx, bearer);
    ctx.restore(() => clearStar(ctx, bearer, star).catch(() => {}));
    const hold = (await lend(ctx, foe, PHB("phbsplHoldPerson"), { system: { method: "spell" } })).itemId;
    ctx.restore(() => script(ctx, `const a = canvas.tokens.get(args.t).actor; const ids = a.effects.filter(e => e.statuses.has("paralyzed") || e.statuses.has("concentrating")).map(e => e.id);
      if ( ids.length ) await a.deleteEmbeddedDocuments("ActiveEffect", ids); return true;`, { t: foe.id }).catch(() => {}));
    /** The state of a creature: paralyzed, concentration (id), and the names of what hangs on that concentration. */
    const state = who => script(ctx, `const a = canvas.tokens.get(args.t).actor;
      const c = a.effects.find(e => e.statuses.has("concentrating"));
      return { paralyzed: a.statuses.has("paralyzed"), conc: c?.id ?? null, deps: c ? c.getDependents().map(d => d.name) : [] };`, { t: who.id });
    const reset = async () => {
      await script(ctx, `const a = canvas.tokens.get(args.t).actor; const ids = a.effects.filter(e => e.statuses.has("paralyzed") || e.statuses.has("concentrating")).map(e => e.id);
        if ( ids.length ) await a.deleteEmbeddedDocuments("ActiveEffect", ids); return true;`, { t: foe.id });
      await setSlots(ctx, foe, { spell2: 9 });
      if ( !(await script(ctx, `return canvas.tokens.get(args.t).actor.effects.some(e => e.name === "Holy Star of Mystra");`, { t: bearer.id })) ) { await setSlots(ctx, bearer, { spell8: 6 }); await castStar(ctx, bearer, star, { target: null }); }
    };

    await castStar(ctx, bearer, star, { target: null });

    // 1. The Cible fails his own save.
    let r = await castAtBearer(ctx, { foe, bearer, itemId: hold, slot: 2, pick: YES, foeFace: 1 });
    await pause(2500);
    let f = await state(foe); let b = await state(bearer);
    ctx.log(`failed: ${JSON.stringify({ window: r.asked?.buttons, error: r.error, foe: f, bearer: b, types: r.types })}`);
    ctx.expect(!r.error && !!r.asked, `the Lanceur succeeded his save and the window opened (${JSON.stringify(r.asked?.buttons)})`);
    ctx.expect(f.paralyzed && !b.paralyzed, `the Cible who fails his own save is Paralyzed, the Lanceur is not (${JSON.stringify([f.paralyzed, b.paralyzed])})`);
    ctx.expect(!!f.conc && f.deps.some(n => /paraly/i.test(n)), `the effect hangs on the Cible's own concentration, which is still there (${JSON.stringify(f)})`);
    const original = r.cards.find(m => m.type === "usage" && !m.flags?.["dnd5e-combat"]?.areaTick);
    ctx.expect(!!original?.flags?.["dnd5e-combat"]?.reflected, `the original card is marked as turned back (${JSON.stringify(Object.keys(original?.flags?.["dnd5e-combat"] ?? {}))})`);
    await script(ctx, `const a = canvas.tokens.get(args.t).actor; await a.effects.get(args.c)?.delete(); return true;`, { t: foe.id, c: f.conc });
    await pause(2500);
    f = await state(foe);
    ctx.expect(!f.paralyzed && !f.conc, `his concentration ended: the effect falls (${JSON.stringify(f)})`);

    // 2. The Cible succeeds his own save: nobody is affected at all.
    await reset();
    r = await castAtBearer(ctx, { foe, bearer, itemId: hold, slot: 2, pick: YES, foeFace: 20 });
    await pause(2500);
    f = await state(foe); b = await state(bearer);
    ctx.log(`succeeded: ${JSON.stringify({ window: r.asked?.buttons, error: r.error, foe: f, bearer: b, types: r.types })}`);
    ctx.expect(!r.error && !!r.asked && r.replay.length === 1, `the spell was turned back (${r.replay.length} replay)`);
    ctx.expect(!f.paralyzed && !b.paralyzed, "nobody is Paralyzed");
    ctx.expect(!f.conc, `nobody affected at all: the Cible's concentration ends, as the setting says (${JSON.stringify(f)})`);
    // 4. A repeated save opens no window.
    await reset();
    const dc0 = await script(ctx, `const a = canvas.tokens.get(args.t).actor; const v = a.system.bonuses.spell.dc; await a.update({ "system.bonuses.spell.dc": "+30" }); return v ?? "";`, { t: foe.id });
    ctx.restore(() => script(ctx, `await canvas.tokens.get(args.t).actor.update({ "system.bonuses.spell.dc": args.v }); return true;`, { t: foe.id, v: dc0 }).catch(() => {}));
    await ctx.startCombat([bearer, foe]);
    ctx.restore(async () => { if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; } });
    await pause(1500);
    const live = await ctx.combat(); const cb = live.combat ?? live.combats?.[0] ?? live;
    for ( const [t, n] of [[foe, 20], [bearer, 10]] ) await ctx.call("set-initiative", { combatantId: cb.combatants.find(x => x.tokenId === t.id).id, value: n, combatId: ctx.ownCombat });
    const current = async () => { const st = await ctx.combat(); const c = st.combat ?? st.combats?.[0] ?? st; return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    for ( let i = 0; (i < 4) && ((await current()) !== foe.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    r = await castAtBearer(ctx, { foe, bearer, itemId: hold, slot: 2, face: 1, ms: 8000 });
    await pause(2000);
    b = await state(bearer);
    ctx.expect(!r.error && !r.asked && b.paralyzed, `the first save fails: Paralyzed, no window (${JSON.stringify({ window: r.asked?.buttons, paralyzed: b.paralyzed })})`);
    await script(ctx, `await canvas.tokens.get(args.t).actor.update({ "system.bonuses.spell.dc": args.v }); return true;`, { t: foe.id, v: dc0 });
    await ctx.engine("rigD20", { face: 20, count: 4 });
    const sinceTurn = await ctx.lastMessageId();
    await ctx.nextTurn();
    await pause(2500);
    await ctx.nextTurn();
    const again = await answerChoice(ctx, DEFLECT_WINDOW, null, { ms: 12000 });
    await pause(1500);
    const resaves = (await ctx.messagesSince(sinceTurn)).filter(m => m.flags?.["dnd5e-combat"]?.resave);
    b = await state(bearer);
    ctx.log(`end-of-turn save: window ${JSON.stringify(again?.buttons ?? null)}, resave cards ${resaves.length}, paralyzed ${b.paralyzed}`);
    ctx.expect(resaves.length >= 1 && !b.paralyzed, `he succeeds his end-of-turn save (a repeated-save card), the effect ends (${resaves.length} card, Paralyzed ${b.paralyzed})`);
    ctx.expect(!again, "... and that repeated save opens no deflection window");
    await ctx.endCombat();
    ctx.ownCombat = null;
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
