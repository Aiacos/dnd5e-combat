/**
 * Heroes of Faerun F3, Lordly Resolve (`lordly-resolve`, premium module `dnd-heroes-faerun` 2.1.1), « Arène des sorts ». Term: up to three
 * creatures cannot be Charmed or Frightened (the Charmed or Frightened one has Advantage on new saves), a Prone creature may stand up with its
 * Reaction if its Speed is not 0, and the effect ends when the leader is Incapacitated.
 *  - before: Charm Person and Fear work on the Allié and on the Cible voisine (the opposite), and no save Advantage is read;
 *  - the Lanceur uses Lordly Resolve on the Allié and the Cible voisine; both carry the effect, the Cible does not;
 *  - Charm Person and Fear on a warded creature: not affected (immune, whatever the source's type); on the Cible (not warded): Charmed / Frightened;
 *  - the engine reads the save Advantage marks on the warded creatures (`saveChance`), not on the Cible;
 *  - Prone creatures: the one with a Speed is offered to stand up with its Reaction (accepted: no longer Prone), the one with Speed 0 is not asked;
 *  - the leader Incapacitated: the effect ends on both.
 * Restores: lent items, effects, Speeds, statuses, Hit Points, dice.
 */
import { lend, answerChoice, buttonLike } from "../lib/arcana.mjs";
import { HOF, PHB, pause, hasHeroes, unrig } from "../lib/faerun-f3.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

const CHARM = "phbsplCharmPerso";
const FEAR = "phbsplFear000000";

export default {
  name: "faerun F3 — Lordly Resolve: no Charmed or Frightened for three creatures, the save Advantage, standing up with the Reaction, the end at Incapacitated",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const leader = await ctx.token("Lanceur");
    const ally = await ctx.token("Allié");
    const pal = await ctx.token("Cible voisine");
    const plain = await ctx.token("Cible");
    const enemy = await ctx.token("Ennemi au contact");
    const grid = await ctx.gridSize();
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
    ctx.restore(() => unrig(ctx));
    for ( const t of [leader, ally, pal, plain, enemy] ) {
      const hp = await ctx.hp(t); ctx.restore(() => ctx.setHp(t, hp));
      ctx.restore(() => ctx.removeEffectsFrom(t, "lordly-resolve", "charm-person", "fear"));
      for ( const s of ["charmed", "frightened", "prone", "incapacitated"] ) ctx.restore(() => ctx.removeStatusEffects(t, s));
    }
    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before })); };
    await setting("reactionPrompts", "ask");

    const lordly = (await lend(ctx, leader, HOF("hofLordlyResolve"))).itemId;
    const charm = (await lend(ctx, enemy, PHB(CHARM), { system: { method: "atwill" } })).itemId;
    const fear = (await lend(ctx, enemy, PHB(FEAR), { system: { method: "atwill" } })).itemId;
    ctx.restore(() => ctx.removeEffectsNamed(enemy, /concentr/i));

    const status = (t, s) => script(`return canvas.tokens.get(args.t).actor.statuses.has(args.s);`, { t: t.id, s });
    const bolstered = t => script(`return canvas.tokens.get(args.t).actor.effects.filter(e => /Bolstered/i.test(e.name)).length;`, { t: t.id });
    const clearStatus = async (t, ...list) => { for ( const s of list ) await ctx.removeStatusEffects(t, s); };
    /** Charm Person (or Fear) on `target` with the save forced to fail; the settled verdict for that target. */
    const cast = async (itemId, target, shape) => {
      await ctx.engine("rigD20", { sequence: [1, 1, 1, 1] });
      const box = await ctx.box(target);
      const area = shape ? { shape: "circle", x: box.x + box.width / 2, y: box.y + box.height / 2, radius: grid / 2 } : undefined;
      const u = await ctx.use({ tokenId: enemy.id, itemId, activityType: "save", consume: false, targetTokenIds: [target.id], ...(area ? { area } : {}) });
      if ( u.regionId ) ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: u.regionId }).catch(() => {}));
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(2000);
      await unrig(ctx);
      return r?.targets?.find(x => x.name === target.name) ?? null;
    };

    // Before: the conditions land on the creatures that will be warded.
    let v = await cast(charm, ally, false);
    ctx.expect(!v?.unaffected && await status(ally, "charmed"), `before: Charm Person charms the Allié (${JSON.stringify(v?.unaffected ?? v?.save ?? null)})`);
    await clearStatus(ally, "charmed"); await ctx.removeEffectsFrom(ally, "charm-person");
    const noMark = await ctx.engine("saveChance", { casterId: enemy.id, targetId: ally.id, itemId: charm });
    ctx.expect(!(noMark?.advantage ?? []).includes("saveAdvantage"), `before: no save Advantage against Charm Person (${JSON.stringify(noMark?.advantage)})`);

    // Lordly Resolve on the Allié and the Cible voisine.
    const used = await ctx.use({ tokenId: leader.id, itemId: lordly, activityType: "utility", consume: false, targetTokenIds: [ally.id, pal.id] });
    await ctx.settle(used.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
    await pause(2500);
    ctx.expect((await bolstered(ally)) === 1 && (await bolstered(pal)) === 1, `the two chosen creatures carry the effect (${await bolstered(ally)}, ${await bolstered(pal)})`);
    ctx.expect((await bolstered(plain)) === 0 && (await bolstered(leader)) === 0, "the Cible and the leader carry nothing");
    const changes = await script(`const e = canvas.tokens.get(args.t).actor.effects.find(e => /Bolstered/i.test(e.name)); return e ? e.system.changes.map(c => c.key) : null;`, { t: ally.id });
    ctx.expect(Array.isArray(changes) && !changes.includes("system.traits.ci.value") && changes.some(k => /saveAdvantage\.charmed/.test(k)) && changes.some(k => /saveAdvantage\.frightened/.test(k)),
      `the effect carries the two save marks, no condition immunity (${JSON.stringify(changes)})`);

    // The conditions no longer land on the warded; they land on the Cible.
    v = await cast(charm, ally, false);
    ctx.expect(v?.unaffected?.reason === "immune" && !(await status(ally, "charmed")), `Charm Person on the warded Allié: not affected (${v?.unaffected?.reason ?? "?"})`);
    v = await cast(fear, pal, true);
    ctx.expect(v?.unaffected?.reason === "immune" && !(await status(pal, "frightened")), `Fear on the warded Cible voisine: not affected (${v?.unaffected?.reason ?? "?"})`);
    v = await cast(charm, plain, false);
    ctx.expect(!v?.unaffected && await status(plain, "charmed"), `Charm Person on the Cible (not warded): Charmed (${JSON.stringify(v?.unaffected ?? null)})`);
    v = await cast(fear, plain, true);
    ctx.expect(!v?.unaffected && await status(plain, "frightened"), "Fear on the Cible (not warded): Frightened");
    await clearStatus(plain, "charmed", "frightened"); await ctx.removeEffectsFrom(plain, "charm-person", "fear");

    // The save Advantage marks.
    const withMark = await ctx.engine("saveChance", { casterId: enemy.id, targetId: ally.id, itemId: charm });
    const without = await ctx.engine("saveChance", { casterId: enemy.id, targetId: plain.id, itemId: charm });
    ctx.expect((withMark?.advantage ?? []).includes("saveAdvantage"), `the warded Allié: Advantage on the save against a Charm (${JSON.stringify(withMark?.advantage)})`);
    ctx.expect(!(without?.advantage ?? []).includes("saveAdvantage"), `the Cible: none (${JSON.stringify(without?.advantage)})`);
    const withFear = await ctx.engine("saveChance", { casterId: enemy.id, targetId: pal.id, itemId: fear });
    ctx.expect((withFear?.advantage ?? []).includes("saveAdvantage"), `the warded Cible voisine: Advantage on the save against a Fear (${JSON.stringify(withFear?.advantage)})`);

    // Prone: the one with a Speed is asked, the one with no Speed is not (a new use for each).
    const speeds = [];
    for ( const t of [ally, pal] ) speeds.push([t, await script(`const m = canvas.tokens.get(args.t).actor.system.attributes.movement; return { walk: m.walk ?? 0, fly: m.fly ?? 0, swim: m.swim ?? 0, climb: m.climb ?? 0, burrow: m.burrow ?? 0 };`, { t: t.id })]);
    for ( const [t, s] of speeds ) ctx.restore(() => script(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.movement": args.s }); return true;`, { t: t.id, s }));
    await script(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.movement": { walk: 0, fly: 0, swim: 0, climb: 0, burrow: 0 } }); return true;`, { t: pal.id });
    for ( const t of [ally, pal] ) await script(`await canvas.tokens.get(args.t).actor.toggleStatusEffect("prone", { active: true }); return true;`, { t: t.id });
    await ctx.removeEffectsFrom(ally, "lordly-resolve"); await ctx.removeEffectsNamed(ally, /Bolstered/i); await ctx.removeEffectsNamed(pal, /Bolstered/i);
    const asking = ctx.use({ tokenId: leader.id, itemId: lordly, activityType: "utility", consume: false, targetTokenIds: [ally.id, pal.id] });
    const asked = await answerChoice(ctx, /Prone|stand/i, buttonLike(/stand|Reaction/i), { ms: 25000 });
    const finished = await asking.catch(() => null);
    await ctx.settle(finished?.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
    await pause(2500);
    ctx.log(`stand-up window: ${JSON.stringify(asked)}`);
    ctx.expect(!!asked, "the Prone creature with a Speed is offered to stand up with its Reaction");
    ctx.expect(!(await status(ally, "prone")), "accepted: the Allié is no longer Prone");
    ctx.expect(await status(pal, "prone"), "Speed 0: not asked, still Prone");
    const second = await answerChoice(ctx, /Prone|stand/i, null, { ms: 3000 });
    ctx.expect(!second, "no second window for the creature with no Speed");
    await script(`await canvas.tokens.get(args.t).actor.toggleStatusEffect("prone", { active: false }); return true;`, { t: pal.id });

    // The leader Incapacitated: the effect ends.
    await script(`await canvas.tokens.get(args.t).actor.toggleStatusEffect("incapacitated", { active: true }); return true;`, { t: leader.id });
    await pause(3500);
    ctx.expect((await bolstered(pal)) === 0, `the leader Incapacitated: the effect ends (${await bolstered(pal)} left on the Cible voisine)`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
