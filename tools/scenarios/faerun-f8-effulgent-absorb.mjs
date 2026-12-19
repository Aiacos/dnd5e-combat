/**
 * Heroes of Faerun F8, Elminster's Effulgent Spheres, Absorb Energy, « Arène des sorts »: the Cible hits the Lanceur with a test feature
 * dealing FIXED damage (20 fire, a cold and fire mix…), so every Resistance is read off the hit points exactly.
 *  1. 20 fire: the window offers Fire only; « Fire »: the blow that triggered it is HALVED (10), one sphere spent, the Fire effect only;
 *  2. a second fire blow: no window (already Resistant), still halved, no second sphere; a cold blow: the window, « do not react »: the
 *     whole 20, no sphere spent, no Cold effect;
 *  3. fire + cold in one blow: one button per type; Cold chosen: the cold halved, the fire whole (18), the Cold effect only, one sphere;
 *  4. bludgeoning + cold (a hail storm): Cold only is offered; slashing and necrotic blows: no window, whole damage, nothing spent;
 *  5. Immune to fire: no window, nothing taken;
 *  6. in combat: the Reaction spent, a later blow offers no window (and the Resistance holds); the effect stays through the other
 *     creatures' turns and is gone when the caster's next turn starts;
 *  7. no sphere left: the spell is gone and no window opens; the spell's effect gone with spheres left: no window either.
 * Puts back: slots, lent items, effects, hit points, immunity, combat, the « Reactions » setting.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { setSlots } from "../lib/arcana.mjs";
import { hasHeroes, pause } from "../lib/faerun-f3.mjs";
import { script, lendSpheres, spheresLeft, setSpheres, sphereEffects, clearEffects, cast, fixedBlast, strike } from "../lib/faerun-f8.mjs";

export default {
  name: "faerun F8 — Effulgent Spheres: Absorb Energy gives the Resistance to the chosen type before the damage lands, once per Reaction",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const caster = await ctx.token("Lanceur");
    const foe = await ctx.token("Cible");
    const third = await ctx.token("Cible voisine");
    const hp = new Map();
    for ( const t of [caster, foe, third] ) hp.set(t, await ctx.hp(t));
    const mode0 = (await ctx.engine("setting", { key: "reactionPrompts" }))?.now ?? "level";
    ctx.restore(async () => {
      await ctx.engine("setting", { key: "reactionPrompts", value: mode0 }).catch(() => {});
      if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
      for ( const [t, v] of hp ) await ctx.setHp(t, v).catch(() => {});
    });
    await ctx.engine("setting", { key: "reactionPrompts", value: "ask" });
    await setSlots(ctx, caster, { spell6: 4 });
    const item = await lendSpheres(ctx, caster);
    ctx.restore(() => clearEffects(ctx, caster, item).catch(() => {}));
    const features = {
      fire: await fixedBlast(ctx, foe, "F8 Fire", [["20", ["fire"]]]),
      cold: await fixedBlast(ctx, foe, "F8 Cold", [["20", ["cold"]]]),
      mix: await fixedBlast(ctx, foe, "F8 Mix", [["12", ["fire"]], ["12", ["cold"]]]),
      hail: await fixedBlast(ctx, foe, "F8 Hail", [["12", ["bludgeoning"]], ["12", ["cold"]]]),
      slash: await fixedBlast(ctx, foe, "F8 Slash", [["20", ["slashing"]]]),
      dark: await fixedBlast(ctx, foe, "F8 Dark", [["20", ["necrotic"]]]),
      odd: await fixedBlast(ctx, foe, "F8 Odd", [["21", ["fire"]]]),
      half: await fixedBlast(ctx, foe, "F8 Half", [["21", ["fire"]]], { dc: 1, onSave: "half" })
    };
    const fresh = async n => { await clearEffects(ctx, caster, item); await setSpheres(ctx, caster, item, 0); await cast(ctx, caster, item, 6); await setSpheres(ctx, caster, item, n); };
    const resistances = async () => (await sphereEffects(ctx, caster, item)).filter(n => n !== "Orbiting Spheres");
    const buttons = r => (r.asked?.buttons ?? []).filter(l => !/not react|ne pas/i.test(l));
    const hit = (key, pick, opts) => strike(ctx, foe, features[key], caster, pick, opts);

    // 1. Fire: the blow itself is resisted.
    await fresh(6);
    let r = await hit("fire", /Fire|Feu/i);
    ctx.log(`fire window: ${JSON.stringify(r.asked?.buttons)}`);
    ctx.expect(!!r.asked && buttons(r).length === 1 && /Fire|Feu/i.test(buttons(r)[0]), `the window offers Fire only (${JSON.stringify(buttons(r))})`);
    ctx.expect(r.lost === 10, `Fire chosen: the blow that triggered the Reaction is halved, 20 -> 10 (${r.lost})`);
    ctx.expect((await spheresLeft(ctx, caster, item)) === 5, `one sphere spent (${await spheresLeft(ctx, caster, item)} of 6)`);
    ctx.expect(JSON.stringify(await resistances()).match(/Fire/i) && (await resistances()).length === 1, `the Fire effect only (${JSON.stringify(await resistances())})`);

    // 2. Already Resistant: nothing offered; another type, refused.
    r = await hit("fire", /Fire|Feu/i, { ms: 7000 });
    ctx.expect(!r.asked, "a second fire blow: no window (already Resistant, no second reduction)");
    ctx.expect(r.lost === 10 && (await spheresLeft(ctx, caster, item)) === 5, `still halved, no second sphere (${r.lost}, ${await spheresLeft(ctx, caster, item)} left)`);
    r = await hit("cold", null);
    ctx.expect(!!r.asked, "a cold blow: the window opens");
    ctx.expect(r.lost === 20 && (await spheresLeft(ctx, caster, item)) === 5, `« do not react »: the whole 20 and no sphere spent (${r.lost}, ${await spheresLeft(ctx, caster, item)} left)`);
    ctx.expect(!JSON.stringify(await resistances()).match(/Cold/i), `no Cold effect after « do not react » (${JSON.stringify(await resistances())})`);

    // 3. Two types in one blow: one button each, one chosen.
    await clearEffects(ctx, caster, item, { orbiting: false });
    r = await hit("mix", /Cold|Froid/i);
    ctx.log(`mix window: ${JSON.stringify(r.asked?.buttons)}`);
    ctx.expect(buttons(r).length === 2 && buttons(r).some(l => /Fire|Feu/i.test(l)) && buttons(r).some(l => /Cold|Froid/i.test(l)), `one button per type (${JSON.stringify(buttons(r))})`);
    ctx.expect(r.lost === 18, `Cold chosen: the cold half (6) and the fire whole (12) = 18 (${r.lost})`);
    ctx.expect((await resistances()).length === 1 && /Cold/i.test((await resistances())[0]) && (await spheresLeft(ctx, caster, item)) === 4, `the Cold effect only, one sphere (${JSON.stringify(await resistances())}, ${await spheresLeft(ctx, caster, item)})`);

    // 4. A type that is not eligible is never offered; a blow of none.
    await clearEffects(ctx, caster, item, { orbiting: false });
    r = await hit("hail", /Cold|Froid/i);
    ctx.expect(buttons(r).length === 1 && /Cold|Froid/i.test(buttons(r)[0]), `bludgeoning with cold: Cold only (${JSON.stringify(buttons(r))})`);
    ctx.expect(r.lost === 18, `the bludgeoning whole, the cold halved (${r.lost})`);
    await clearEffects(ctx, caster, item, { orbiting: false });
    const before = await spheresLeft(ctx, caster, item);
    for ( const key of ["slash", "dark"] ) {
      r = await hit(key, null, { ms: 6000 });
      ctx.expect(!r.asked && r.lost === 20, `${key}: no window, the whole damage (${r.lost})`);
    }
    ctx.expect((await spheresLeft(ctx, caster, item)) === before, "nothing spent for a blow of another type");

    // 4 bis. Rounding down, and a save for half: 21 -> 10; 21 saved for half (10) then halved by the Resistance -> 5 (21 x 1/4 = 5.25).
    await clearEffects(ctx, caster, item, { orbiting: false });
    r = await hit("odd", /Fire|Feu/i);
    ctx.expect(r.lost === 10, `an odd 21 of fire with the Resistance rounds down: 10 (${r.lost})`);
    await clearEffects(ctx, caster, item, { orbiting: false });
    r = await hit("half", /Fire|Feu/i, { face: 20 });
    ctx.expect(r.lost === 5, `a save-for-half spell, the save made, then the Resistance: 21 -> 5, rounded down (${r.lost})`);

    // 4 ter. The LAST sphere spent by Absorb Energy: the spell ends, and the Resistance still halves that blow and lasts.
    await fresh(1);
    r = await hit("fire", /Fire|Feu/i);
    ctx.expect(r.lost === 10, `the last sphere spent by Absorb Energy: the blow is still halved, 20 -> 10 (${r.lost})`);
    ctx.expect((await spheresLeft(ctx, caster, item)) === 0 && !(await sphereEffects(ctx, caster, item)).includes("Orbiting Spheres"), `... and the spell ends (${await spheresLeft(ctx, caster, item)} left, ${JSON.stringify(await sphereEffects(ctx, caster, item))})`);
    ctx.expect((await resistances()).length === 1 && /Fire/i.test((await resistances())[0]), `... the Fire Resistance stays (${JSON.stringify(await resistances())})`);
    r = await hit("fire", null, { ms: 7000 });
    ctx.expect(!r.asked && r.lost === 10, `... and keeps halving the next fire blow, with no window and no sphere (${r.lost})`);

    // 5. Immune to fire: nothing to offer.
    await script(ctx, `const a = canvas.tokens.get(args.t).actor; await a.update({ "system.traits.di.value": [...a.system.traits.di.value, "fire"] }); return true;`, { t: caster.id });
    ctx.restore(() => script(ctx, `const a = canvas.tokens.get(args.t).actor; await a.update({ "system.traits.di.value": a.system.traits.di.value.filter(x => x !== "fire") }); return true;`, { t: caster.id }).catch(() => {}));
    r = await hit("fire", null, { ms: 6000 });
    ctx.expect(!r.asked && r.lost === 0, `Immune to fire: no window, nothing taken (${r.lost})`);
    await script(ctx, `const a = canvas.tokens.get(args.t).actor; await a.update({ "system.traits.di.value": a.system.traits.di.value.filter(x => x !== "fire") }); return true;`, { t: caster.id });

    // 6. In combat: one Reaction, the effect until the caster's next turn.
    await fresh(6);
    await ctx.startCombat([caster, foe, third]);
    await pause(1500);
    const live = await ctx.combat(); const cb = live.combat ?? live.combats?.[0] ?? live;
    for ( const [t, n] of [[caster, 20], [foe, 15], [third, 10]] ) await ctx.call("set-initiative", { combatantId: cb.combatants.find(x => x.tokenId === t.id).id, value: n, combatId: ctx.ownCombat });
    const current = async () => { const st = await ctx.combat(); const c = st.combat ?? st.combats?.[0] ?? st; return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    for ( let i = 0; (i < 4) && ((await current()) !== caster.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    ctx.expect((await current()) === caster.id, "combat: the caster's turn");
    r = await hit("fire", /Fire|Feu/i);
    ctx.expect(r.lost === 10, `in combat: Fire chosen, halved (${r.lost})`);
    const reaction = (await ctx.engine("budget", { tokenId: caster.id }))?.reaction;
    ctx.expect(reaction === 0, `the Reaction is spent (${reaction})`);
    r = await hit("cold", null, { ms: 7000 });
    ctx.expect(!r.asked && r.lost === 20, `the Reaction spent: no window for a cold blow, the whole 20 (${r.lost})`);
    r = await hit("fire", null, { ms: 7000 });
    ctx.expect(!r.asked && r.lost === 10, `the Resistance holds for the next blows of its type (${r.lost})`);
    ctx.expect((await spheresLeft(ctx, caster, item)) === 5, `one sphere in all (${await spheresLeft(ctx, caster, item)})`);
    await ctx.nextTurn(); await pause(2000);
    ctx.expect((await resistances()).length === 1, `another creature's turn: the Resistance stays (${JSON.stringify(await resistances())})`);
    await ctx.nextTurn(); await pause(2000);
    ctx.expect((await resistances()).length === 1, `the third creature's turn: it stays (${JSON.stringify(await resistances())})`);
    await ctx.nextTurn(); await pause(2500);
    ctx.expect((await current()) === caster.id && !(await resistances()).length, `the caster's next turn starts: the Resistance is gone (${JSON.stringify(await resistances())})`);
    await ctx.endCombat();
    ctx.ownCombat = null;

    // 7. No sphere, no spell, no window.
    await fresh(1);
    await setSpheres(ctx, caster, item, 0);
    await pause(2500);
    ctx.expect(!(await sphereEffects(ctx, caster, item)).includes("Orbiting Spheres"), "no sphere left: the spell is gone");
    r = await hit("fire", null, { ms: 7000 });
    ctx.expect(!r.asked && r.lost === 20, `no sphere left: no window, the whole 20 (${r.lost})`);
    await fresh(3);
    await clearEffects(ctx, caster, item);
    r = await hit("fire", null, { ms: 7000 });
    ctx.log(`spell gone, 3 spheres left: window ${JSON.stringify(r.asked?.buttons ?? null)}, lost ${r.lost}`);
    ctx.expect(!r.asked && r.lost === 20, `the spell gone with 3 spheres left: no window (${r.lost})`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
