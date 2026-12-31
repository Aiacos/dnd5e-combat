/**
 * Heroes of Faerun F4, Death Armor (`death-armor`, premium module `dnd-heroes-faerun` 2.1.1), "Arène des sorts". Term: a creature that hits the
 * bearer with a melee attack roll from within 5 feet takes 2d4 necrotic damage, once per turn.
 *  - before the spell: a melee hit on the Lanceur has no answer (the rule is carried by the spell's effect);
 *  - the Lanceur casts Death Armor on himself; the effect is there;
 *  - opposites with the effect on: a MISS, a THROWN dagger from 5 feet (not a melee attack), a Glaive hit from 10 feet (not within 5 feet):
 *    no answer, no damage, and the once-per-turn mark stays unspent (the next real hit still answers);
 *  - a melee hit from 5 feet: a retaliation card, 2d4 damage of the necrotic type, taken by the attacker only;
 *  - a second melee hit in the same turn: no card, no damage (once per turn, for the armor); a hit by ANOTHER attacker in the same turn: no card
 *    either (the limit is the armor's, not each attacker's);
 *  - the effect placed by the cast lasts one hour; with it, a death saving throw has Advantage, and without it a normal one (the material component
 *    follows dnd5e's setting, not played);
 *  - the next creature's turn, another melee hit: it answers again (the mark is the turn's);
 *  - the effect removed: a melee hit has no answer again.
 * Restores: lent items, effects, Hit Points, positions, dice, combat.
 */
import { lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes, unrig, combatWith } from "../lib/faerun-f3.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

const EQ24 = "Compendium.dnd5e.equipment24.Item.";

export default {
  name: "faerun F4 — Death Armor: 2d4 necrotic to a melee attacker within 5 feet, once per turn, only while the effect is there",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const bearer = await ctx.token("Lanceur");
    const enemy = await ctx.token("Ennemi au contact");
    const pal = await ctx.token("Allié");
    const grid = await ctx.gridSize();
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
    const bp = await ctx.position(bearer); const ep = await ctx.position(enemy); const pp = await ctx.position(pal);
    ctx.restore(() => unrig(ctx));
    for ( const t of [bearer, enemy, pal] ) {
      const hp = await ctx.hp(t); ctx.restore(() => ctx.setHp(t, hp));
      ctx.restore(() => ctx.removeEffectsFrom(t, "death-armor"));
    }
    for ( const [t, p] of [[enemy, ep], [pal, pp]] ) ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: p.x, y: p.y, elevation: p.elevation }).catch(() => {}));

    const armorId = (await lend(ctx, bearer, HOF("hofDeathArmor000"))).itemId;
    const daggerE = (await lend(ctx, enemy, `${EQ24}phbwepDagger0000`, { ready: true })).itemId;
    const glaiveE = (await lend(ctx, enemy, `${EQ24}phbwepGlaive0000`, { ready: true })).itemId;
    const daggerP = (await lend(ctx, pal, `${EQ24}phbwepDagger0000`, { ready: true })).itemId;
    const carried = () => script(`const a = canvas.tokens.get(args.t).actor; return a.effects.filter(e => String(e.origin ?? "").includes(args.item) || (e._stats?.compendiumSource ?? "").includes("7SHyUO2S0yxtrn92")).length;`, { t: bearer.id, item: armorId });
    const cards = since => ctx.messagesSince(since).then(list => list.filter(m => m.flags?.["dnd5e-combat"]?.retaliation?.item === "death-armor"));

    const fight = await combatWith(ctx, [[enemy, 20], [pal, 15], [bearer, 5]]);
    ctx.expect(await fight.turnOf(enemy), "the Ennemi's turn");

    /** `attacker` hits (or misses) the bearer with `item`; the bearer's and the attacker's Hit Points around it, and the retaliation cards. */
    const strike = async (attacker, item, { face=20, mode=null, anyTurn=false }={}) => {
      await ctx.setHp(bearer, 60);
      const before = await ctx.hp(attacker);
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { sequence: [face, face, face, face] });
      const used = await ctx.use({ tokenId: attacker.id, itemId: item, activityType: "attack", consume: false, targetTokenIds: [bearer.id],
        usageConfig: { ...(mode ? { attackMode: mode } : {}), "dnd5e-combat": { autoReact: true, ...(anyTurn ? { confirmed: true } : {}) } } }).catch(err => ({ error: err.message }));
      const settled = used?.usageMessageId ? await ctx.settle(used.usageMessageId, { timeoutMs: 40000 }).catch(() => null) : null;
      await pause(3000);
      await unrig(ctx);
      const found = await cards(since);
      const rolls = found.length ? await script(`return (game.messages.get(args.id)?.rolls ?? []).map(r => ({ formula: r.formula, total: r.total, type: r.options?.type ?? null }));`, { id: found[0].id }) : [];
      return { hit: settled?.targets?.find(t => t.name === bearer.name)?.hit === true, cards: found.length, rolls, lost: before - (await ctx.hp(attacker)) };
    };
    const silent = (s, label, hit) => ctx.expect((s.hit === hit) && (s.cards === 0) && (s.lost === 0), `${label}: ${hit ? "hits" : "misses"}, no answer, no damage (${JSON.stringify({ hit: s.hit, cards: s.cards, lost: s.lost })})`);

    // Before the spell.
    let s = await strike(enemy, daggerE);
    silent(s, "before the spell, a melee hit", true);

    // The spell, on himself.
    const cast = await ctx.use({ tokenId: bearer.id, itemId: armorId, activityType: "utility", consume: false, targetTokenIds: [bearer.id] });
    await ctx.settle(cast.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
    for ( let i = 0; (i < 12) && !(await carried()); i++ ) await pause(700);
    ctx.expect((await carried()) === 1, "the bearer carries the Death Armor effect");
    const lasting = await script(`const a = canvas.tokens.get(args.t).actor; const e = a.effects.find(e => String(e.origin ?? "").includes(args.item) || (e._stats?.compendiumSource ?? "").includes("7SHyUO2S0yxtrn92")); const d = e?.toObject().duration ?? null; return { duration: d, seconds: e?.duration?.seconds ?? null, rounds: e?.duration?.rounds ?? null, units: e?.duration?.units ?? null, value: e?.duration?.value ?? null };`, { t: bearer.id, item: armorId });
    ctx.log(`the placed effect's duration: ${JSON.stringify(lasting)}`);
    const lastsAnHour = ((lasting?.units === "hour") && (Number(lasting.value) === 1)) || (Number(lasting?.seconds) === 3600) || (Number(lasting?.rounds) === 600);
    ctx.expect(lastsAnHour, `the placed effect lasts one hour (${JSON.stringify({ units: lasting?.units, value: lasting?.value, seconds: lasting?.seconds, rounds: lasting?.rounds })})`);
    const deathSave = async () => {
      await ctx.setHp(bearer, 0);
      await pause(800);
      return script(`const a = canvas.tokens.get(args.t).actor; const rolls = await a.rollDeathSave({ configure: false, fastForward: true }, { configure: false }, { create: true }); const r = rolls?.[0] ?? null; return r ? { mode: r.options?.advantageMode ?? null, hasAdvantage: r.hasAdvantage ?? null, dice: r.dice?.[0]?.number ?? null, formula: r.formula } : null;`, { t: bearer.id });
    };
    ctx.restore(() => ctx.removeStatusEffects(bearer, "unconscious").catch(() => {}));
    let save = await deathSave();
    ctx.log(`death save with the effect: ${JSON.stringify(save)}`);
    ctx.expect(!!save && ((save.mode === 1) || (save.hasAdvantage === true) || (save.dice === 2)), `with the effect: the death saving throw has Advantage (${JSON.stringify(save)})`);
    await ctx.setHp(bearer, 60);

    // The opposites: nothing answers and the once-per-turn mark stays free.
    s = await strike(enemy, daggerE, { face: 1 });
    silent(s, "a melee MISS", false);
    s = await strike(enemy, daggerE, { mode: "thrown" });
    silent(s, "a THROWN dagger from 5 feet (not a melee attack)", true);
    await ctx.call("move-token", { tokenId: enemy.id, x: bp.x, y: bp.y - 2 * grid, elevation: bp.elevation });
    await pause(1200);
    s = await strike(enemy, glaiveE);
    silent(s, "a Glaive hit from 10 feet (not within 5 feet)", true);
    await ctx.call("move-token", { tokenId: enemy.id, x: ep.x, y: ep.y, elevation: ep.elevation });
    await pause(1200);

    // The melee hit from 5 feet answers; a second one in the same turn does not.
    s = await strike(enemy, daggerE);
    ctx.log(`first hit: ${JSON.stringify(s)}`);
    ctx.expect(s.hit && (s.cards === 1), `a melee hit from 5 feet: one retaliation card (${s.cards})`);
    ctx.expect(s.rolls.length === 1 && /^2d4/.test(String(s.rolls[0]?.formula)) && (s.rolls[0].type === "necrotic"), `the damage is 2d4 necrotic (${JSON.stringify(s.rolls)})`);
    ctx.expect(s.lost >= 2 && s.lost <= 8, `the attacker takes the damage (${s.lost})`);
    s = await strike(enemy, daggerE);
    ctx.expect(s.hit && (s.cards === 0) && (s.lost === 0), `a second melee hit in the same turn: no answer, no damage (${JSON.stringify({ cards: s.cards, lost: s.lost })})`);
    // Another attacker, still the Ennemi's turn: the armor has answered once this turn, whoever strikes (the Allié is forced to attack out of its turn).
    s = await strike(pal, daggerP, { anyTurn: true });
    ctx.expect(s.hit && (s.cards === 0) && (s.lost === 0), `another attacker's melee hit in the same turn: no answer either, once per turn for the armor (${JSON.stringify({ hit: s.hit, cards: s.cards, lost: s.lost })})`);

    // The next creature's turn: it answers again.
    ctx.expect(await fight.turnOf(pal), "the Allié's turn");
    s = await strike(pal, daggerP);
    ctx.expect(s.hit && (s.cards === 1) && (s.lost >= 2) && (s.lost <= 8), `the next turn, another melee hit: it answers again (${JSON.stringify({ cards: s.cards, lost: s.lost })})`);

    // The effect removed: no answer.
    await ctx.removeEffectsFrom(bearer, "death-armor");
    for ( let i = 0; (i < 8) && (await carried()); i++ ) { await script(`const a = canvas.tokens.get(args.t).actor; for ( const e of a.effects.filter(e => String(e.origin ?? "").includes(args.item)) ) await e.delete(); return true;`, { t: bearer.id, item: armorId }); await pause(500); }
    ctx.expect((await carried()) === 0, "the effect is removed");
    // One Death Saving Throw per turn (PR #517): the first one counted for the turn the bearer had last; this one needs a new turn of theirs.
    ctx.expect(await fight.turnOf(bearer), "the bearer's own turn, for a new death saving throw");
    save = await deathSave();
    ctx.log(`death save without the effect: ${JSON.stringify(save)}`);
    ctx.expect(!!save && (save.mode !== 1) && (save.hasAdvantage !== true) && (save.dice !== 2), `without the effect: a normal death saving throw (${JSON.stringify(save)})`);
    await ctx.setHp(bearer, 60);
    ctx.expect(await fight.turnOf(enemy), "the Ennemi's next turn");
    s = await strike(enemy, daggerE);
    silent(s, "without the effect, a melee hit", true);

    await ctx.endCombat();
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
