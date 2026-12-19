/**
 * Heroes of Faerun F8, Simbul's Synostodweomer, the slots the Core spends itself (no usage card), « Arène de test ». The Paladin (a player
 * character with a spellcasting ability, eight Hit Dice d10) casts the spell on himself (slot 7), then:
 *  0. the cast that creates the effect offers nothing (it starts when the spell takes effect), and the modifier written is the Paladin's own;
 *  1. Lightning Arrow on a hit (the Core's smite, slot 3): ONE window, 1 to 3 d10; "2 d10" spent, healed with the stored modifier;
 *  2. Lightning Arrow on a miss (its slot is spent there too): one window, "1 d10";
 *  3. Magic Missile readied (slot 1 spent when it is readied): one window then; its release offers nothing, no more dice spent.
 * Puts back: slots, lent items, effects, hit points, Hit Dice, positions, combat.
 */
import { setSlots, answerChoice, buttonLike } from "../lib/arcana.mjs";
import { pause } from "../lib/faerun-f3.mjs";
import { script, MODULE_ID } from "../lib/faerun-f8.mjs";
import { lendSimbul, lendPhb, giveHitDice, state, synostodweomerOf, clearSimbul, castAndAnswer, answerDiceWindows, healCards, diceLog, shapeOf, adds } from "../lib/faerun-f8-simbul.mjs";

const LIGHTNING = /foudre|Lightning/i;
const NONE = /Pas de|^No |Rien|Nothing/i;

export default {
  name: "faerun F8 — Simbul's Synostodweomer: a smite or a readied spell spends a slot with no card, and offers the dice once",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( ["Paladin", "Bandit", "Zombi"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Paladin, Bandit, Zombi required: not applicable"); return; }
    const pal = await ctx.token("Paladin"); const bandit = await ctx.token("Bandit"); const zombi = await ctx.token("Zombi");
    const hp0 = await ctx.hp(pal);
    ctx.restore(() => ctx.setHp(pal, hp0));
    const homes = new Map();
    for ( const t of [pal, bandit, zombi] ) homes.set(t.id, await ctx.position(t));
    const grid = await ctx.gridSize();
    const g = homes.get(pal.id);
    ctx.restore(async () => { for ( const t of [pal, bandit, zombi] ) { const h = homes.get(t.id); await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation ?? 0 }).catch(() => {}); } });
    const { data: bdata } = await ctx.call("get-scene-object", { type: "Token", objectId: bandit.id });
    const max0 = bdata.delta?.system?.attributes?.hp?.max ?? null;
    ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id, data: max0 === null ? { "delta.system.attributes.hp.-=max": null } : { "delta.system.attributes.hp.max": max0 } }).catch(() => {}));
    await ctx.call("update-scene-object", { type: "Token", objectId: bandit.id, data: { "delta.system.attributes.hp.max": 300, "delta.system.attributes.hp.value": 300 } });
    await giveHitDice(ctx, pal, { levels: 8 });
    await setSlots(ctx, pal, { spell1: 2, spell3: 3, spell7: 1 });
    const mod = await script(ctx, `return canvas.tokens.get(args.t).actor.system.attributes.spell.mod;`, { t: pal.id });
    const simbul = await lendSimbul(ctx, pal);
    const arrow = await lendPhb(ctx, pal, "lightning-arrow");
    await ctx.call("upsert-actor-item", { actorId: pal.actorId, itemData: { "system.method": "spell", "system.prepared": 1 }, match: { path: "_id", value: arrow } });
    await lendPhb(ctx, pal, "magic-missile");
    const javelin = await ctx.itemId(pal.id, "javelin");
    const jav0 = (await script(ctx, `return canvas.tokens.get(args.t).actor.items.get(args.i)?.system.quantity ?? 0;`, { t: pal.id, i: javelin }));
    ctx.restore(() => script(ctx, `await canvas.tokens.get(args.t).actor.items.get(args.i)?.update({ "system.quantity": args.n }); return true;`, { t: pal.id, i: javelin, n: jav0 }).catch(() => {}));
    ctx.restore(() => clearSimbul(ctx, pal).catch(() => {}));
    const slotsOf = () => script(ctx, `const s = canvas.tokens.get(args.t).actor.system.spells; return { s1: s.spell1.value, s3: s.spell3.value, s7: s.spell7.value };`, { t: pal.id });
    const checkHeal = (r, die, n, before, after, what) => {
      const h = r[0];
      ctx.expect(!!h && (JSON.stringify(shapeOf(h)) === JSON.stringify({ [die]: n })) && adds(h, mod), `${what}: ${n}${die} + ${mod} rolled, the total their sum plus the stored modifier (${JSON.stringify(h)})`);
      ctx.expect(r.length === 1, `${what}: one healing card, not two (${r.length})`);
      ctx.expect(after.hp === Math.min(before.hp + (h?.total ?? 0), before.max), `${what}: healed exactly that (${before.hp} → ${after.hp})`);
      ctx.expect(before.bySize[die] - after.bySize[die] === n, `${what}: exactly ${n} Hit Dice spent (${before.bySize[die]} → ${after.bySize[die]})`);
    };

    // 0. The cast that creates the effect offers nothing; the modifier is the Paladin's.
    await ctx.setHp(pal, 10);
    let r = await castAndAnswer(ctx, pal, { itemId: simbul, slot: 7, answers: { "*": 1 }, targets: [pal], ms: 9000, quietMs: 3000 });
    const effect = await synostodweomerOf(ctx, pal);
    ctx.log(`self cast: ${JSON.stringify({ effect, windows: r.windows.length, log: r.log })}`);
    ctx.expect(!r.error && !!effect, `Simbul's Synostodweomer was cast on himself (${r.error ?? "ok"})`);
    ctx.expect(r.windows.length === 0 && r.heal.length === 0, `the cast that creates the effect offers no dice (${r.windows.length} window, ${r.heal.length} heal)`);
    ctx.expect(effect?.mod === mod, `the modifier written is the Paladin's own spellcasting modifier (${effect?.mod} vs ${mod})`);

    // 1 and 2. The Core's smite: Lightning Arrow on a hit, then on a miss.
    await ctx.call("move-token", { tokenId: bandit.id, x: g.x + 4 * grid, y: g.y, elevation: 0 }); await pause(700);
    const throwUntil = async (hit, count) => {
      for ( let n = 0; n < 12; n++ ) {
        await script(ctx, `await canvas.tokens.get(args.t).actor.items.get(args.i).update({ "system.quantity": 10 }); return true;`, { t: pal.id, i: javelin });
        await setSlots(ctx, pal, { spell3: 3 });
        await ctx.setHp(pal, 10);
        const before = await state(ctx, pal);
        const since = await ctx.lastMessageId();
        const used = await ctx.use({ tokenId: pal.id, itemId: javelin, activityType: "attack", targetTokenIds: [bandit.id], usageConfig: { [MODULE_ID]: { attackMode: "thrown", cost: "free" } } });
        // A hit: the smite question (the miss question is declined if it comes); a miss: only the miss question, the Lightning Arrow's own.
        const ask = await answerChoice(ctx, hit ? /Châtiment|Smite|toucher|hit|rate |misses/i : /rate |misses/i,
          (b, d) => buttonLike(/rate |misses/i.test(`${d.title} ${d.content ?? d.text}`) === hit ? NONE : LIGHTNING)(b, d), { ms: 30000 });
        const settled = await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
        const touched = settled?.targets?.find(t => t.name === bandit.name)?.hit === true;
        if ( touched !== hit ) { await pause(1500); continue; }
        const windows = await answerDiceWindows(ctx, { d10: count }, { ms: 20000, quietMs: 9000 });
        await pause(3000);
        return { ask, windows, before, after: await state(ctx, pal), heal: await healCards(ctx, since), log: await diceLog(ctx) };
      }
      return null;
    };
    for ( const [hit, count, what] of [[true, 2, "Lightning Arrow, a hit"], [false, 1, "Lightning Arrow, a miss"]] ) {
      // A smite takes the Bonus Action: each part starts a new combat, so the Paladin's turn is whole.
      if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
      await ctx.startCombat([pal, bandit]);
      r = await throwUntil(hit, count);
      if ( !ctx.expect(!!r, `${what}: the javelin ${hit ? "hits" : "misses"} (12 tries at most)`) ) continue;
      ctx.log(`${what}: ${JSON.stringify({ windows: r.windows.map(w => w.options), heal: r.heal, log: r.log })}`);
      ctx.expect(r.windows.length === 1 && JSON.stringify(r.windows[0].options) === JSON.stringify(["No d10", "1 d10", "2 d10", "3 d10"]),
        `${what}: one window only, 1 to 3 d10, the slot's level (${JSON.stringify(r.windows.map(w => w.options))})`);
      checkHeal(r.heal, "d10", count, r.before, r.after, what);
      ctx.expect((await slotsOf()).s3 === 2, `${what}: the level 3 slot is spent (${(await slotsOf()).s3} of 3 left)`);
    }

    // 3. Magic Missile readied: the slot is spent when it is readied.
    await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null;
    await ctx.call("move-token", { tokenId: zombi.id, x: g.x + grid, y: g.y, elevation: 0 }); await pause(700);
    await ctx.startCombat([pal, zombi]);
    const combat = await ctx.combat();
    const c = combat.combat ?? combat.combats?.[0] ?? combat;
    for ( const [t, v] of [[pal, 20], [zombi, 10]] ) await ctx.call("set-initiative", { combatantId: c.combatants.find(x => x.tokenId === t.id).id, value: v, combatId: ctx.ownCombat });
    for ( let i = 0; i < 4; i++ ) { const now = await ctx.combat(); const cc = now.combat ?? now.combats?.[0] ?? now; if ( cc.combatants?.find(x => x.id === cc.currentCombatantId)?.tokenId === pal.id ) break; await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    await setSlots(ctx, pal, { spell1: 2, spell3: 0 });
    await ctx.setHp(pal, 10);
    const before = await state(ctx, pal);
    const since = await ctx.lastMessageId();
    const readying = ctx.engine("ready", { tokenId: pal.id, name: "Magic Missile", trigger: "attacks" });
    const windows = await answerDiceWindows(ctx, { d10: 1 }, { ms: 20000, quietMs: 9000 });
    const set = await readying;
    await pause(3000);
    const after = await state(ctx, pal);
    ctx.expect(set?.set && (set.slots.spell1 === 1), `Magic Missile readied, the level 1 slot spent (${JSON.stringify(set?.slots)})`);
    ctx.expect(windows.length === 1 && JSON.stringify(windows[0].options) === JSON.stringify(["No d10", "1 d10"]), `readying: one window, none or 1 d10 (${JSON.stringify(windows.map(w => w.options))})`);
    checkHeal(await healCards(ctx, since), "d10", 1, before, after, "readying");
    // Its release: the Zombi strikes, the reaction is accepted; no slot is spent, no window opens, nothing more is spent.
    await ctx.nextTurn(); await pause(1500);
    const mark = await ctx.lastMessageId();
    const striking = ctx.use({ tokenId: zombi.id, identifier: "slam", activityType: "attack", targetTokenIds: [pal.id] }).catch(() => null);
    const reaction = await answerChoice(ctx, /Réaction|Reaction|prêt|ready/i, buttonLike(/Projectile|Missile/i), { ms: 40000 });
    await striking;
    const late = await answerDiceWindows(ctx, { d10: 1 }, { ms: 8000, quietMs: 4000 });
    await pause(4000);
    const done = await state(ctx, pal);
    ctx.expect(!!reaction, "the readied spell is offered after the Zombi's attack");
    ctx.expect(!!(await ctx.messagesSince(mark)).find(m => m.flags?.[MODULE_ID]?.readiedRelease === true), "the readied spell is released (card readiedRelease)");
    ctx.expect(late.length === 0, `its release opens no Hit Dice window (${late.length})`);
    ctx.expect((await healCards(ctx, mark)).length === 0 && (done.bySize.d10 === after.bySize.d10), `no healing card, no die spent at the release (${after.bySize.d10} → ${done.bySize.d10})`);
    ctx.expect((await slotsOf()).s1 === 1, `no other slot spent by the release (${(await slotsOf()).s1} of level 1 left)`);
  }
};
