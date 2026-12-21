/**
 * Heroes of Faerun F8, Simbul's Synostodweomer, the cases the first round did not play, « Arène des sorts ». The Héros bears the effect (eight
 * Hit Dice d12) and casts Longstrider:
 *  1. a Pact Magic slot (a Warlock class of seven levels: slot of level 4): the windows add up to the pact slot's level, d12 first then d8;
 *  2. a spell from a scroll (no slot spent): the cast happens, nothing is offered;
 *  3. a spell used again with no slot (Expeditious Retreat recast): the first cast offers dice, its recast (a card marked `recast`) offers none;
 *  4. two casts one after the other: the second window offers the dice really left (eight, three spent: five), not eight;
 *  5. two casts at the same time: one window at a time, the second reads the dice after the first has spent them;
 *  6. two effects on one creature, from two casters (the second with a modifier of 8): one window, and the best modifier heals;
 *  7. a bearer that is an unlinked token (his actor is a copy): the modifier is written on its effect, the window opens and heals;
 *  8. a healing roll that fails: no Hit Die is spent, nothing is healed, and the next cast offers the dice again.
 * Puts back: slots, lent items, scroll, class, effects, tokens, hit points, Hit Dice, positions.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { setSlots } from "../lib/arcana.mjs";
import { hasHeroes } from "../lib/faerun-f3.mjs";
import { script, MODULE_ID } from "../lib/faerun-f8.mjs";
import { lendSimbul, lendPhb, moveBeside, giveHitDice, givePact, setDiceLeft, state, synostodweomerOf, clearSimbul, castSimbul, castAndAnswer, answerDiceWindows, DICE_WINDOW, shapeOf, adds } from "../lib/faerun-f8-simbul.mjs";

const opts = (n, die) => ["No " + die, ...Array.from({ length: n }, (_, i) => `${i + 1} ${die}`)];

export default {
  name: "faerun F8 — Simbul's Synostodweomer: a Pact slot, a scroll, a recast, two casts, two effects, an unlinked token",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const caster = await ctx.token("Lanceur"); const hero = await ctx.token("Héros"); const ally = await ctx.token("Allié");
    const hp0 = await ctx.hp(hero);
    ctx.restore(() => ctx.setHp(hero, hp0));
    await setSlots(ctx, caster, { spell7: 4 });
    await setSlots(ctx, ally, { spell7: 2 });
    await setSlots(ctx, hero, { spell1: 9, spell3: 9, spell6: 9 });
    await giveHitDice(ctx, hero, { levels: 8 });
    const simbul = await lendSimbul(ctx, caster);
    ctx.restore(async () => { for ( const t of [hero, caster, ally] ) await clearSimbul(ctx, t).catch(() => {}); });
    const life = await lendPhb(ctx, hero, "longstrider");
    await moveBeside(ctx, hero, caster);
    await castSimbul(ctx, caster, simbul, hero);
    const effect = await synostodweomerOf(ctx, hero);
    if ( !ctx.expect(effect?.mod === 5, `the effect is on the Héros with the Lanceur's +5 (${JSON.stringify(effect)})`) ) return;
    const fresh = async hp => { await setDiceLeft(ctx, hero, [8]); await ctx.setHp(hero, hp ?? 100); return state(ctx, hero); };
    const cast = (opt={}) => castAndAnswer(ctx, hero, { itemId: life, targets: [hero], ...opt });
    const flat = (h, n) => adds(h, n);

    // 1. Pact Magic.
    const pact = await givePact(ctx, hero, 7);
    ctx.expect(pact.level === 4, `the Warlock class gives a Pact slot of level 4 (${JSON.stringify(pact)})`);
    let before = await fresh();
    let r = await cast({ slot: "pact", answers: { d12: 3, d8: 1 } });
    let after = await state(ctx, hero);
    ctx.log(`pact: ${JSON.stringify({ windows: r.windows.map(w => w.options), heal: r.heal, log: r.log })}`);
    ctx.expect(r.windows.length === 2 && JSON.stringify(r.windows[0].options) === JSON.stringify(opts(4, "d12")) && JSON.stringify(r.windows[1].options) === JSON.stringify(opts(1, "d8")),
      `pact slot of level 4: d12 up to 4, then d8 up to the one still allowed (${JSON.stringify(r.windows.map(w => w.options))})`);
    ctx.expect(JSON.stringify(shapeOf(r.heal[0])) === JSON.stringify({ d12: 3, d8: 1 }) && flat(r.heal[0], 5), `3 d12 + 1 d8 + 5 rolled (${JSON.stringify(r.heal[0])})`);
    ctx.expect((before.bySize.d12 - after.bySize.d12 === 3) && (before.bySize.d8 - after.bySize.d8 === 1), `three d12 and one d8 spent (${JSON.stringify(before.bySize)} → ${JSON.stringify(after.bySize)})`);
    ctx.expect((await script(ctx, `return canvas.tokens.get(args.t).actor.system.spells.pact.value;`, { t: hero.id })) === 1, "one Pact slot of two is spent");
    await script(ctx, `await canvas.tokens.get(args.t).actor.items.get(args.id)?.delete(); return true;`, { t: hero.id, id: pact.id });

    // 2. A scroll: no slot is spent. The Héros is given a Ranger level (Longstrider is on its list), else the Core refuses to read the scroll.
    before = await fresh();
    const ranger = await script(ctx, `const a = canvas.tokens.get(args.t).actor;
      const [made] = await a.createEmbeddedDocuments("Item", [{ name: "Test Ranger", type: "class", system: { identifier: "ranger", levels: 1, hd: { denomination: "d10", spent: 0 } } }]); return made.id;`, { t: hero.id });
    ctx.restore(() => script(ctx, `await canvas.tokens.get(args.t).actor.items.get(args.i)?.delete(); return true;`, { t: hero.id, i: ranger }).catch(() => {}));
    const scroll = await script(ctx, `const a = canvas.tokens.get(args.t).actor; const s = await Item.implementation.createScrollFromSpell(a.items.get(args.i), {}, { dialog: false });
      const [made] = await a.createEmbeddedDocuments("Item", [s.toObject()]); return made.id;`, { t: hero.id, i: life });
    ctx.restore(() => script(ctx, `await canvas.tokens.get(args.t).actor.items.get(args.i)?.delete(); return true;`, { t: hero.id, i: scroll }).catch(() => {}));
    r = await castAndAnswer(ctx, hero, { itemId: scroll, activityId: "dnd5eactivity000", targets: [hero], answers: { "*": 2 }, ms: 12000, quietMs: 4000 });
    ctx.log(`scroll: ${JSON.stringify({ used: r.used, types: r.types, windows: r.windows.length })}`);
    ctx.expect(!r.error && r.types.includes("usage"), `the scroll was read, the spell cast from it (${r.error ?? r.types.join(",")})`);
    ctx.expect(r.windows.length === 0 && r.heal.length === 0, `a spell cast from a scroll spends no slot: no window, no healing (${r.windows.length} windows)`);
    await script(ctx, `await canvas.tokens.get(args.t).actor.items.get(args.i)?.delete(); return true;`, { t: hero.id, i: ranger });

    // 3. A recast.
    const retreat = await lendPhb(ctx, hero, "expeditious-retreat");
    before = await fresh();
    r = await castAndAnswer(ctx, hero, { itemId: retreat, slot: 1, targets: [hero], answers: { d12: 1 } });
    ctx.expect(r.windows.length === 1 && r.heal.length === 1, `Expeditious Retreat cast with a slot offers the dice once (${r.windows.length} window)`);
    r = await castAndAnswer(ctx, hero, { itemId: retreat, targets: [hero], answers: { d12: 1 }, ms: 12000, quietMs: 4000 });
    ctx.expect(r.cards.some(c => c.flags?.[MODULE_ID]?.recast), `its recast was played: a card marked recast (${r.types.join(",")})`);
    ctx.expect(r.windows.length === 0 && r.heal.length === 0, `its recast, with no slot, offers nothing (${r.windows.length} windows)`);
    await script(ctx, `const a = canvas.tokens.get(args.t).actor; await a.endConcentration?.(); return true;`, { t: hero.id });

    // 4. Two casts, one after the other.
    await fresh();
    r = await cast({ slot: 3, answers: { d12: 3 } });
    r = await cast({ slot: 6, answers: { d12: 5 } });
    ctx.log(`second cast: ${JSON.stringify(r.windows.map(w => w.options))}`);
    ctx.expect(r.windows.length === 1 && JSON.stringify(r.windows[0].options) === JSON.stringify(opts(5, "d12")), `second cast, slot 6: five dice left, so up to 5 (${JSON.stringify(r.windows.map(w => w.options))})`);
    ctx.expect((await state(ctx, hero)).bySize.d12 === 0, "all eight dice are spent by the two casts");

    // 5. Two casts at once: nothing is answered until both are made; one window is open, the other waits for it.
    await fresh();
    const use = slot => ctx.use({ tokenId: hero.id, itemId: life, consume: true, targetTokenIds: [hero.id], usageConfig: { spell: { slot: `spell${slot}` } } }).catch(() => null);
    const both = [use(6), use(6)];
    await new Promise(res => setTimeout(res, 9000));
    const open = ((await ctx.call("list-dialogs", { dialogsOnly: true }).catch(() => null))?.windows ?? []).filter(w => DICE_WINDOW.test(`${w.title ?? ""} ${w.content ?? w.text ?? ""}`)).length;
    ctx.expect(open === 1, `two casts at once: one Hit Dice window is open, not two (${open})`);
    const windows = await answerDiceWindows(ctx, { d12: 3 }, { ms: 20000, quietMs: 12000 });
    for ( const used of await Promise.all(both) ) if ( used?.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 20000 }).catch(() => null);
    const sizes = windows.map(w => w.options.length - 1).sort();
    ctx.log(`parallel: ${JSON.stringify(windows.map(w => w.options))}`);
    ctx.expect(windows.length === 2 && sizes[0] === 5 && sizes[1] === 6, `the first window offers up to 6, the second the dice left after it (5, never 6 again): ${JSON.stringify(sizes)}`);

    // 6. Two effects from two casters: one offer, the best modifier.
    await clearSimbul(ctx, hero);
    await lendSimbul(ctx, ally);
    await moveBeside(ctx, hero, caster);
    await castSimbul(ctx, caster, simbul, hero);
    const allyItem = await script(ctx, `return canvas.tokens.get(args.t).actor.items.find(i => i.system.identifier === "simbuls-synostodweomer")?.id ?? null;`, { t: ally.id });
    await castSimbul(ctx, ally, allyItem, hero);
    const mark = await script(ctx, `const a = canvas.tokens.get(args.t).actor; const es = a.effects.filter(e => /Synostodweomer/i.test(e.name));
      if ( es.length > 1 ) await es[1].setFlag("dnd5e-combat", "hitDiceMod", 8); return es.map(e => e.getFlag("dnd5e-combat", "hitDiceMod"));`, { t: hero.id });
    ctx.expect(mark.length === 2, `two effects on the Héros, from two casters (${JSON.stringify(mark)})`);
    await fresh();
    r = await cast({ slot: 3, answers: { d12: 1 } });
    ctx.expect(r.windows.length === 1 && flat(r.heal[0], 8) && (r.heal.length === 1), `one window, one healing, with the best modifier +8 (${JSON.stringify(r.heal)})`);
    await clearSimbul(ctx, hero);

    // 8. A roll that fails loses nothing.
    await castSimbul(ctx, caster, simbul, hero);
    const patch = on => script(ctx, `const proto = CONFIG.Dice.DamageRoll.prototype;
      if ( args.on ) { globalThis.__simbulOwn = Object.hasOwn(proto, "evaluate"); globalThis.__simbulEval = proto.evaluate; proto.evaluate = async function() { throw new Error("test: the roll fails"); }; }
      else if ( globalThis.__simbulEval ) { if ( globalThis.__simbulOwn ) proto.evaluate = globalThis.__simbulEval; else delete proto.evaluate; globalThis.__simbulEval = null; }
      return true;`, { on });
    ctx.restore(() => patch(false).catch(() => {}));
    before = await fresh(50);
    await patch(true);
    r = await cast({ slot: 3, answers: { d12: 2 } });
    await patch(false);
    after = await state(ctx, hero);
    ctx.log(`failing roll: ${JSON.stringify({ windows: r.windows.length, heal: r.heal, before, after, log: r.log })}`);
    ctx.expect(r.windows.length === 1 && r.heal.length === 0, `the window opened, no healing card came (${r.windows.length} window, ${r.heal.length} card)`);
    ctx.expect(after.bySize.d12 === before.bySize.d12 && (after.hp === before.hp), `a roll that fails spends no die and heals nothing (${before.bySize.d12} → ${after.bySize.d12} d12, ${before.hp} → ${after.hp} HP)`);
    r = await cast({ slot: 3, answers: { d12: 2 } });
    ctx.expect(r.windows.length === 1 && flat(r.heal[0], 5), `the next cast offers the dice and heals (${r.windows.length} window, ${JSON.stringify(r.heal[0])})`);
    await clearSimbul(ctx, hero);

    // 7. An unlinked token.
    const syn = await script(ctx, `const base = canvas.tokens.get(args.h); const data = base.document.toObject(); delete data._id;
      const [made] = await canvas.scene.createEmbeddedDocuments("Token", [{ ...data, name: "Synthetic bearer", actorLink: false, x: canvas.tokens.get(args.c).document.x + canvas.grid.size, y: canvas.tokens.get(args.c).document.y + canvas.grid.size }]);
      return { id: made.id, linked: made.actorLink };`, { h: hero.id, c: caster.id });
    ctx.restore(() => script(ctx, `await canvas.scene.tokens.get(args.id)?.delete(); return true;`, { id: syn.id }).catch(() => {}));
    ctx.expect(syn.linked === false, "the bearer is an unlinked token");
    const bearer = { id: syn.id };
    await castSimbul(ctx, caster, simbul, bearer);
    const written = await synostodweomerOf(ctx, bearer);
    ctx.expect(written?.mod === 5, `the modifier is written on the effect of an unlinked token's actor (${JSON.stringify(written)})`);
    await script(ctx, `const a = canvas.tokens.get(args.t).actor; await a.update({ "system.attributes.hp.value": 20, "system.spells.spell3.value": 3, "system.spells.spell3.override": 3 }); return a.system.attributes.hd.value;`, { t: syn.id });
    r = await castAndAnswer(ctx, bearer, { itemId: await script(ctx, `return canvas.tokens.get(args.t).actor.items.find(i => i.system.identifier === "longstrider")?.id ?? null;`, { t: syn.id }), slot: 3, targets: [bearer], answers: { d12: 2 } });
    ctx.log(`unlinked: ${JSON.stringify({ windows: r.windows.map(w => w.options), heal: r.heal, log: r.log })}`);
    ctx.expect(r.windows.length === 1 && flat(r.heal[0], 5), `the unlinked token is offered its dice and healed with +5 (${r.windows.length} window, ${JSON.stringify(r.heal[0])})`);
  }
};
