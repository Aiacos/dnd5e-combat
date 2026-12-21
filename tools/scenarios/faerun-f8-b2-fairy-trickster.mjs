/**
 * Heroes of Faerun F8 B2: Fairy Trickster (`fairy-trickster`, `dnd-heroes-faerun` 2.1.1), « Arène de test ». The Guerrier bears the feat, the Zombi is hit.
 * Flustering Strike (`hitRider`, one option per save activity — both offered when no Ability Score Improvement is readable on the lent item): after a hit,
 * the bearer may force a Wisdom save; failed, the target has Disadvantage on saves until the end of the bearer's next turn; uses = proficiency.
 * Faerie Trod Trotter (`effectWhile { disengaged }`): after the Disengage action the bearer ignores Difficult Terrain for the rest of its turn.
 *  - the hit offers the option; accepted, the save is forced (d20 rigged to 1), the Zombi gets the Flustered effect with Disadvantage on a save;
 *    one use spent;
 *  - contrary: no uses left: no offer after a hit;
 *  - Trod Trotter: before the Disengage action the bearer does not ignore Difficult Terrain; after it, it does; once its turn is over, it does not.
 * Restores: lent feat, uses, effects, HP, combat, dice.
 */
import { lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes, watchWindows, hitFace, unrig, combatWith, lastAttack } from "../lib/faerun-f3.mjs";

const MODULE_ID = "dnd5e-combat";

export default {
  name: "faerun F8 B2 — Fairy Trickster: Flustering Strike after a hit (Wisdom save, Disadvantage on saves), Faerie Trod Trotter after Disengage",

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const bearer = await ctx.token("Guerrier");
    const foe = await ctx.token("Zombi");
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 20000, args, code }))?.result;
    ctx.restore(() => unrig(ctx));
    const hp0 = await ctx.hp(foe);
    ctx.restore(() => ctx.setHp(foe, hp0));
    const hpB = await ctx.hp(bearer);
    ctx.restore(() => ctx.setHp(bearer, hpB));
    ctx.restore(() => ctx.removeEffectsFrom(foe, "fairy-trickster"));
    const pos = await ctx.position(foe);
    ctx.restore(() => ctx.call("move-token", { tokenId: foe.id, x: pos.x, y: pos.y, elevation: pos.elevation }).catch(() => {}));
    const grid = await ctx.gridSize();
    const home = await ctx.position(bearer);
    await ctx.call("move-token", { tokenId: foe.id, x: home.x + grid, y: home.y, elevation: home.elevation });
    const { itemId } = await lend(ctx, bearer, HOF("hofFairyTrickste"));
    const weapon = ((await ctx.call("get-actor", { actorId: bearer.actorId })).items ?? []).find(i => (i.type === "weapon") && i.system?.equipped && Object.values(i.system?.activities ?? {}).some(a => (a.type === "attack") && (a.attack?.type?.value === "melee")));
    if ( !ctx.expect(!!weapon, "the Guerrier has an equipped weapon") ) return;
    const aim = await script(`const a = canvas.tokens.get(args.a).actor, t = canvas.tokens.get(args.t).actor; return { ac: t.system.attributes.ac.value, bonus: 4 + a.system.attributes.prof };`, { a: bearer.id, t: foe.id });
    const face = hitFace(aim.ac, aim.bonus);
    const { turnOf } = await combatWith(ctx, [[bearer, 20], [foe, 5]]);
    ctx.expect(await turnOf(bearer), "the Guerrier's turn");
    const uses = () => script(`const i = canvas.tokens.get(args.a).actor.items.get(args.i); return { spent: i.system.uses.spent, max: i.system.uses.max };`, { a: bearer.id, i: itemId });
    const flustered = () => script(`return canvas.tokens.get(args.t).actor.effects.filter(e => /Flustered/i.test(e.name) && !e.disabled).map(e => ({ name: e.name, modes: e.system.changes.map(c => c.value) }));`, { t: foe.id });
    let rigAt = 0;
    const u0 = await uses();
    ctx.expect(Number(u0.max) >= 2, `the feat has its uses (proficiency: ${JSON.stringify(u0)})`);

    /**
     * The Guerrier hits with the weapon (d20 rigged: the hitting die, then 1s for the damage dice and the Zombi's save); the window of the feat
     * answered by `answer`. The rig lasts the whole strike (`ms`; `unrig` puts the dice back right after): its default 20 s ran out before the
     * forced save on a loaded bench (full pass of 2026-12-20), and a random save the Zombi made left no effect. Spare 1s cover any extra die.
     */
    const strike = async (answer, { waitEffect=false }={}) => {
      const since = await ctx.lastMessageId();
      rigAt = await script(`return Date.now();`);
      await ctx.engine("rigD20", { sequence: [face, 1, 1, 1, 1, 1], ms: 120000 });
      const watch = watchWindows(ctx, answer);
      const used = await ctx.use({ tokenId: bearer.id, itemId: weapon._id, activityType: "attack", consume: false, targetTokenIds: [foe.id], confirmed: true }).catch(err => ({ error: err.message }));
      if ( used?.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 40000 }).catch(() => null);
      await pause(3500);
      // The forced save is rolled by the GM client after the window: keep the dice rigged until its effect is there (slow on a loaded machine).
      for ( let n = 0; waitEffect && (n < 30) && !(await flustered()).length; n++ ) await pause(1000);
      const windows = await watch.stop();
      await unrig(ctx);
      return { windows, attack: await lastAttack(ctx, since, bearer.name) };
    };
    const ours = (w, b) => (/Fairy Trickster|Flustering|Save Using/i.test(`${w.title} ${w.text} ${w.buttons.join(" ")}`)) ? (b.find(x => /Charisma/i.test(x.label ?? ""))?.action ?? null) : null;
    let s = await strike(ours, { waitEffect: true });
    const asked = s.windows.filter(w => /Save Using Charisma/i.test(`${w.title} ${w.text} ${w.buttons.join(" ")}`));
    ctx.expect(asked.length >= 1 && asked.some(w => w.answered), `the hit offers Flustering Strike and it is accepted (${JSON.stringify(s.windows.map(w => [w.title, w.buttons]))} attack: ${JSON.stringify(s.attack)?.slice(0, 400)})`);
    await pause(2000);
    // The save and its effect can lag on a loaded machine (two benches at once): wait for the effect, up to 20 s.
    let fx = await flustered();
    for ( let n = 0; (n < 20) && !fx.length; n++ ) { await pause(1000); fx = await flustered(); }
    // The d20 rolls since the rig (attack, then the Zombi's save): kind, d20, total, and seconds after the rig (the rig's span).
    const around = await script(`const a = canvas.tokens.get(args.t).actor; return { effects: a.effects.map(e => e.name), save: game.messages.contents.slice(-20).filter(m => (m.timestamp >= args.at) && m.rolls?.some(r => r.dice?.[0]?.faces === 20)).map(m => ({ type: m.flags?.dnd5e?.roll?.type ?? m.type, d20: m.rolls[0].dice?.[0]?.total ?? null, total: m.rolls[0].total ?? null, after: Math.round((m.timestamp - args.at) / 100) / 10 })) };`, { t: foe.id, at: rigAt });
    ctx.log(`d20 rolls since the rig: ${JSON.stringify(around.save)}`);
    ctx.expect(fx.length === 1 && fx[0].modes.every(v => Number(v) === -1), `the Zombi carries Flustered with Disadvantage on every save (${JSON.stringify(fx)}; around: ${JSON.stringify(around)})`);
    const u1 = await uses();
    ctx.expect(Number(u1.spent) === Number(u0.spent) + 1, `one use spent (${u0.spent} → ${u1.spent})`);

    // Contrary: no uses left.
    await script(`await canvas.tokens.get(args.a).actor.items.get(args.i).update({ "system.uses.spent": args.max }); return true;`, { a: bearer.id, i: itemId, max: Number(u0.max) });
    ctx.restore(() => script(`await canvas.tokens.get(args.a).actor.items.get(args.i).update({ "system.uses.spent": args.n }); return true;`, { a: bearer.id, i: itemId, n: Number(u0.spent) }));
    await ctx.removeEffectsFrom(foe, "fairy-trickster");
    s = await strike(ours);
    ctx.expect(!s.windows.some(w => /Save Using|Flustering/i.test(`${w.title} ${w.text} ${w.buttons.join(" ")}`)), `contrary, no uses left: no offer (${JSON.stringify(s.windows.map(w => w.title))})`);

    // Faerie Trod Trotter.
    const ignores = () => script(`return canvas.tokens.get(args.a).actor.system.attributes.movement.ignoredDifficultTerrain.has("all");`, { a: bearer.id });
    ctx.expect(!(await ignores()), "before Disengage: Difficult Terrain still costs the bearer");
    const items = ((await ctx.call("get-actor", { actorId: bearer.actorId })).items ?? []);
    const disengage = items.find(i => i.flags?.[MODULE_ID]?.basicAction === "disengage");
    if ( ctx.expect(!!disengage, "the Disengage item is on the Guerrier") ) {
      await ctx.use({ tokenId: bearer.id, itemId: disengage._id, activityType: "utility", consume: false }).catch(err => ctx.log(`disengage: ${err.message}`));
      let on = false;
      for ( let i = 0; (i < 15) && !on; i++ ) { await pause(500); on = await ignores(); }
      ctx.expect(on, "after Disengage: the bearer ignores Difficult Terrain");
      for ( let i = 0; (i < 3) && (await ignores()); i++ ) { await ctx.nextTurn(); await pause(2500); }
      ctx.expect(!(await ignores()), "once its turn is over: Difficult Terrain costs again");
    }
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
