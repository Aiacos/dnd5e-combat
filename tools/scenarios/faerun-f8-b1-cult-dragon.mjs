/**
 * Heroes of Faerun F8, lot B1, Cult of the Dragon Initiate (`cult-of-the-dragon-initiate`, premium module `dnd-heroes-faerun` 2.1.1),
 * « Arène des sorts », the Héros (a character). Terms: Dragon's Terror — a Wisdom save or Frightened until the end of the character's next
 * turn; on a success, or when the effect ends, the creature is immune to it for 24 hours. Inspired by Fear — when the character causes a
 * creature to be Frightened and is the source of its fear, it may gain Heroic Inspiration if it lacks it; once until a Short or Long Rest.
 *  - a failed save: the Ennemi is Frightened, the offer « You frightened… » opens, accepted: the Héros has Heroic Inspiration, the use is spent;
 *  - a second Frightened while the Héros holds Inspiration: no offer (the opposite);
 *  - the effect lasts through the Ennemi's turn and ends at the end of the Héros's next turn; then the Ennemi is immune: a new Terror does not
 *    target it (no save);
 *  - a successful save: the Allié is immune at once, and a new Terror does not target it either;
 * Played in a combat. Restores: lent items, effects, statuses, Inspiration, Hit Points, settings, dice.
 */
import { lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes, watchWindows, yes, unrig, combatWith } from "../lib/faerun-f3.mjs";
import { freshTurn } from "../lib/faerun-f6.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

const GIFT = "k8lZ0OQqHr9En6Rm";

export default {
  name: "faerun F8 B1 — Cult of the Dragon Initiate: Terror's 24-hour immunity (success and end of effect), Inspired by Fear once",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const hero = await ctx.token("Héros");
    const foe = await ctx.token("Ennemi au contact");
    const near = await ctx.token("Allié");
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
    ctx.restore(() => unrig(ctx));
    for ( const t of [hero, foe, near] ) { const hp = await ctx.hp(t); ctx.restore(() => ctx.setHp(t, hp)); }
    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before })); };
    await setting("reactionPrompts", "ask");

    const featId = (await lend(ctx, hero, HOF("hofCultoftheDrag"))).itemId;
    ctx.restore(() => ctx.removeEffectsFrom(hero, "cult-of-the-dragon-initiate"));
    for ( const t of [foe, near] ) {
      ctx.restore(() => ctx.removeStatusEffects(t, "frightened"));
      ctx.restore(() => ctx.removeEffectsFrom(t, "cult-of-the-dragon-initiate"));
    }
    const inspired = () => script(`return !!canvas.tokens.get(args.t).actor.system.attributes.inspiration;`, { t: hero.id });
    const setInspired = v => script(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.inspiration": args.v }); return true;`, { t: hero.id, v });
    const was = await inspired();
    ctx.restore(() => setInspired(was));
    await setInspired(false);
    const spent = () => script(`return canvas.tokens.get(args.t).actor.items.get(args.i).system.activities.get(args.a).uses.spent;`, { t: hero.id, i: featId, a: GIFT });
    const resetUse = () => script(`await canvas.tokens.get(args.t).actor.items.get(args.i).system.activities.get(args.a).update({ "uses.spent": 0 }); return true;`, { t: hero.id, i: featId, a: GIFT });
    const frightened = t => script(`return canvas.tokens.get(args.t).actor.statuses.has("frightened");`, { t: t.id });
    const immune = t => script(`return canvas.tokens.get(args.t).actor.effects.filter(e => e.flags?.["dnd5e-combat"]?.mark === "immune:dragons-terror").length;`, { t: t.id });
    await resetUse();

    const fight = await combatWith(ctx, [[hero, 20], [foe, 10], [near, 5]]);
    ctx.restore(async () => { if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; } });
    if ( !ctx.expect(await fight.turnOf(hero), "the Héros's turn") ) return;

    /** Terror on `target`, the d20 forced to `face` (1 fails the save, 20 passes it); the offer after a fear is answered (`accept`). */
    const terror = async (target, face, accept=true) => {
      await freshTurn(ctx, hero);
      await ctx.engine("rigD20", { face, count: 4 });
      const watch = watchWindows(ctx, (w, buttons) => /frightened/i.test(w.text) && /React/i.test(w.text) ? (accept ? yes(buttons) : (buttons.find(b => /not react|ne pas/i.test(`${b.label}`))?.action ?? null)) : null);
      const used = await ctx.use({ tokenId: hero.id, itemId: featId, activityType: "save", consume: false, targetTokenIds: [target.id], usageConfig: { "dnd5e-combat": { confirmed: true } } }).catch(err => ({ error: err.message }));
      const settled = used?.usageMessageId ? await ctx.settle(used.usageMessageId, { timeoutMs: 30000 }).catch(() => null) : null;
      await pause(3000);
      const windows = await watch.stop();
      await unrig(ctx);
      return { windows, settled, entry: settled?.targets?.find(t => t.name === target.name) ?? null };
    };
    const offered = r => r.windows.filter(w => /You frightened/i.test(w.text));

    // 1. A failed save: Frightened, the offer, accepted.
    let r = await terror(foe, 1);
    ctx.log(`Terror (failed save) windows: ${JSON.stringify(r.windows)} entry: ${JSON.stringify(r.entry?.save ?? null)}`);
    ctx.expect(await frightened(foe), "a failed save: the Ennemi is Frightened");
    ctx.expect(offered(r).length >= 1, "Inspired by Fear: the offer opens");
    ctx.expect(await inspired(), "accepted: the Héros has Heroic Inspiration");
    ctx.expect((await spent()) === 1, `... and the use is spent (${await spent()})`);
    // 2. Another fear while the Héros holds Inspiration: no offer.
    await resetUse();
    r = await terror(near, 1);
    ctx.expect(await frightened(near) && !offered(r).length, `the Héros holds Inspiration: a second fear opens no offer (offers ${offered(r).length})`);
    await ctx.removeStatusEffects(near, "frightened");
    await pause(1500);

    // 3. The effect lasts through the Ennemi's turn and the Héros's next turn, then the immunity.
    ctx.expect(await fight.turnOf(foe) && await frightened(foe), "the Ennemi's turn: still Frightened");
    ctx.expect(await fight.turnOf(hero) && await frightened(foe), "the Héros's next turn: still Frightened");
    await ctx.nextTurn();
    await pause(3500);
    ctx.expect(!(await frightened(foe)), "the end of the Héros's next turn: the Frightened condition is gone");
    ctx.expect((await immune(foe)) === 1, `... and the Ennemi is immune for 24 hours (${await immune(foe)})`);
    ctx.expect(await fight.turnOf(hero), "the Héros's turn again");
    r = await terror(foe, 1, false);
    ctx.expect(!(await frightened(foe)) && !(r.entry?.save), `a new Terror on the immune Ennemi: not frightened, no save (${JSON.stringify(r.entry?.save ?? null)})`);

    // 4. A successful save: immune at once.
    r = await terror(near, 20, false);
    ctx.expect(!(await frightened(near)) && (await immune(near)) === 1, `a successful save: the Allié is not Frightened and is immune (${await immune(near)})`);
    r = await terror(near, 1, false);
    ctx.expect(!(await frightened(near)) && !(r.entry?.save), `a new Terror on the immune Allié: no save, not frightened (${JSON.stringify(r.entry?.save ?? null)})`);
    await ctx.endCombat();
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
