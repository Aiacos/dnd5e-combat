/**
 * Heroes of Faerun F8, lot B1, Lords' Alliance Agent (`lords-alliance-agent`, premium module `dnd-heroes-faerun` 2.1.1), « Arène des sorts », the Lanceur.
 * Terms: Inspiring Strike — once per turn, on a Critical Hit, the character may give Heroic Inspiration to an ally within 30 ft who sees
 * or hears it and lacks it. Reassert Honor — when an enemy it sees damages an ally within 5 ft of it, the character has Advantage on its next
 * attack roll against that enemy before the end of its next turn (no choice).
 *  - a hit that is not critical: no offer, nothing given (the opposite);
 *  - a Critical Hit: the offer opens; accepted, the Héros (a character) gains Heroic Inspiration;
 *  - a second Critical Hit the same turn: no offer (once per turn);
 *  - the ally already holding Inspiration: no offer;
 *  - an enemy hurting the Allié (within 5 ft of the Lanceur): the enemy carries the mark, with no window; the Lanceur's next attack on it has
 *    Advantage and uses the mark up; the attack after that has none;
 *  - an enemy hurting the Héros (more than 5 ft away): no mark.
 * Played in a combat (the once-per-turn mark is read inside one). Restores: lent items, effects, Hit Points, Inspiration, settings, dice.
 */
import { lend, captureConsole } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes, watchWindows, yes, aimFor, hitFace, unrig, combatWith, lastAttack } from "../lib/faerun-f3.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

export default {
  name: "faerun F8 B1 — Lords' Alliance Agent: Inspiring Strike on a Critical Hit once per turn, Reassert Honor's Advantage",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const agent = await ctx.token("Lanceur");
    const foe = await ctx.token("Ennemi au contact");
    const near = await ctx.token("Allié");
    const hero = await ctx.token("Héros");
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
    ctx.restore(() => unrig(ctx));
    for ( const t of [agent, foe, near, hero] ) { const hp = await ctx.hp(t); ctx.restore(() => ctx.setHp(t, hp)); }
    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before })); };
    await setting("reactionPrompts", "ask");
    for ( const t of [agent, foe, near, hero] ) await script(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.value": 90, "system.attributes.hp.max": 90 }); return true;`, { t: t.id });

    await lend(ctx, agent, HOF("hofLordsAlliance"));
    const dagger = (await lend(ctx, agent, "Compendium.dnd5e.equipment24.Item.phbwepDagger0000", { ready: true })).itemId;
    const foeDagger = (await lend(ctx, foe, "Compendium.dnd5e.equipment24.Item.phbwepDagger0000", { ready: true })).itemId;
    const inspired = t => script(`return !!canvas.tokens.get(args.t).actor.system.attributes.inspiration;`, { t: t.id });
    const setInspired = (t, v) => script(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.inspiration": args.v }); return true;`, { t: t.id, v });
    const marks = () => script(`return canvas.tokens.get(args.t).actor.effects.filter(e => /Reasserted Honor/i.test(e.name)).length;`, { t: foe.id });
    const wasInspired = await inspired(hero);
    ctx.restore(() => setInspired(hero, wasInspired));
    ctx.restore(() => ctx.removeEffectsFrom(foe, "lords-alliance-agent"));

    const fight = await combatWith(ctx, [[agent, 20], [foe, 10], [near, 5], [hero, 4]]);
    ctx.restore(async () => { if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; } });
    if ( !ctx.expect(await fight.turnOf(agent), "the Lanceur's turn") ) return;

    /** One dagger attack of `who` on `at` with the d20 forced; the windows are answered (the offer: yes or no; the ally choice: the Héros). */
    const strike = async (who, itemId, at, dice, accept=true) => {
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { face: dice, count: 4 });
      const watch = watchWindows(ctx, (w, buttons) => {
        if ( /Inspiring Strike/i.test(`${w.title} ${w.text}`) && !/which ally/i.test(w.text) ) return accept ? yes(buttons) : (buttons.find(b => /decline|no|non|cancel|skip/i.test(`${b.action} ${b.label}`))?.action ?? null);
        if ( /which ally|quel allié/i.test(w.text) ) return buttons.find(b => /Héros/.test(b.label))?.action ?? null;
        return null;
      });
      const used = await ctx.use({ tokenId: who.id, itemId, activityType: "attack", consume: false, targetTokenIds: [at.id],
        usageConfig: { "dnd5e-combat": { autoReact: true, confirmed: true } } }).catch(err => ({ error: err.message }));
      if ( used?.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 40000 }).catch(() => null);
      await pause(2500);
      const windows = await watch.stop();
      await unrig(ctx);
      return { windows, attack: await lastAttack(ctx, since, who.name) };
    };
    const offered = r => r.windows.filter(w => /Inspiring Strike/i.test(`${w.title} ${w.text}`));
    const aim = await aimFor(ctx, agent, foe);
    const face = hitFace(aim.ac, aim.prof + 3);

    // 1. A hit that is not critical: nothing offered.
    await setInspired(hero, false);
    let r = await strike(agent, dagger, foe, face);
    ctx.expect(!offered(r).length && !(await inspired(hero)), `a hit that is not a Critical Hit: no offer, no Inspiration (windows ${offered(r).length})`);
    // 2. A Critical Hit: offered, accepted.
    r = await strike(agent, dagger, foe, 20);
    ctx.log(`critical windows: ${JSON.stringify(r.windows)}`);
    ctx.expect(offered(r).length >= 1, "a Critical Hit: the offer opens");
    ctx.expect(await inspired(hero), "accepted: the Héros gains Heroic Inspiration");
    // 3. Same turn, a second Critical Hit: no offer.
    await setInspired(hero, false);
    r = await strike(agent, dagger, foe, 20);
    ctx.expect(!offered(r).length && !(await inspired(hero)), `a second Critical Hit the same turn: no offer, nothing given (windows ${offered(r).length})`);
    // 4. A new turn, the Héros already inspired and the Allié not a candidate: no offer.
    ctx.expect(await fight.turnOf(foe) && await fight.turnOf(agent), "round done: the Lanceur's turn again");
    await setInspired(hero, true);
    r = await strike(agent, dagger, foe, 20);
    const allyCandidates = await script(`return canvas.tokens.get(args.t).actor.type;`, { t: near.id });
    ctx.log(`Allié actor type: ${allyCandidates}`);
    if ( allyCandidates !== "character" ) ctx.expect(!offered(r).length, `every ally already holds Inspiration (or is no character): no offer (windows ${offered(r).length})`);

    // 5. Reassert Honor: the enemy hurts the Allié (5 ft from the Lanceur): marked, no window.
    await setInspired(hero, false);
    ctx.expect(await fight.turnOf(foe), "the enemy's turn");
    const aimNear = await aimFor(ctx, foe, near);
    r = await strike(foe, foeDagger, hero, hitFace(aimNear.ac, aimNear.prof + 3));
    ctx.expect((await marks()) === 0, "the enemy hurts the Héros (more than 5 ft from the Lanceur): no mark");
    const cap = await captureConsole(ctx);
    r = await strike(foe, foeDagger, near, hitFace(aimNear.ac, aimNear.prof + 3));
    ctx.log(`enemy on the Allié: attack ${JSON.stringify(r.attack)}, console ${JSON.stringify((await cap.lines(25)) ?? [])}`);
    ctx.expect((await marks()) === 1, `the enemy hurts the Allié within 5 ft: the enemy carries the mark (${await marks()})`);
    ctx.expect(!r.windows.some(w => /Reassert/i.test(`${w.title} ${w.text}`)), "... with no window");
    ctx.expect(await fight.turnOf(agent), "the Lanceur's next turn");
    r = await strike(agent, dagger, foe, face);
    ctx.expect(r.attack?.mode === 1, `the Lanceur's next attack on the enemy has Advantage (mode ${r.attack?.mode})`);
    ctx.expect((await marks()) === 0, "... and uses the mark up");
    r = await strike(agent, dagger, foe, face);
    ctx.expect(r.attack?.mode === 0, `the attack after that has none (mode ${r.attack?.mode})`);
    await ctx.endCombat();
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
