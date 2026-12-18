/**
 * Heroes of Faerun F3, Dragonscarred (`dragonscarred`, premium module `dnd-heroes-faerun` 2.1.1), « Arène des sorts », in combat.
 * Term: when the character deals damage on its own turn with the Attack or Magic action, Dragon's Terror may be used as a Bonus Action
 * until the end of that turn.
 *  - data: Charisma is no longer locked in the ability score improvement;
 *  - without the mark, Terror is refused (a window with « use anyway », given up): the Cible is not Frightened;
 *  - a Fire Bolt hit (action) on the character's turn: the mark is placed with NO window, and Terror then goes through (the Cible, a failed
 *    save, is Frightened);
 *  - the mark ends with the turn: back on the character's next turn, Terror is refused again;
 *  - damage dealt on someone else's turn (the Cible's) places no mark.
 * Restores: lent items, effects, combat, Hit Points, dice.
 */
import { lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes, phbSpell, watchWindows, aimFor, hitFace, unrig } from "../lib/faerun-f3.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";


export default {
  name: "faerun F3 — Dragonscarred: the mark after damage on one's own turn (no window), Terror as a Bonus Action only with it",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const caster = await ctx.token("Lanceur");
    const foe = await ctx.token("Cible");
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
    ctx.restore(() => unrig(ctx));
    for ( const t of [caster, foe] ) { const hp = await ctx.hp(t); ctx.restore(() => ctx.setHp(t, hp)); }
    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before })); };
    await setting("reactionPrompts", "ask");
    await setting("refusalMode", "window");

    const featId = (await lend(ctx, caster, HOF("hofDragonscarred"))).itemId;
    const boltUuid = await phbSpell(ctx, "fire-bolt");
    const bolt = (await lend(ctx, caster, boltUuid)).itemId;
    ctx.restore(() => ctx.removeEffectsFrom(caster, "dragonscarred"));
    ctx.restore(() => ctx.removeStatusEffects(foe, "frightened"));
    ctx.restore(() => ctx.removeEffectsFrom(foe, "dragonscarred"));

    // Data: the locked abilities.
    const locked = await script(`const a = canvas.tokens.get(args.t).actor.items.get(args.i).advancement.byId?.v1EPmPE0rI7wlOYj?.configuration?.locked; return a ? [...a] : null;`, { t: caster.id, i: featId });
    for ( let i = 0; (i < 12) && !locked; i++ ) await pause(500);
    const lockedNow = await script(`const a = canvas.tokens.get(args.t).actor.items.get(args.i).advancement.byId?.v1EPmPE0rI7wlOYj?.configuration?.locked; return a ? [...a] : null;`, { t: caster.id, i: featId });
    ctx.expect(Array.isArray(lockedNow) && !lockedNow.includes("cha") && lockedNow.includes("str"), `data: Charisma is not locked (${JSON.stringify(lockedNow)})`);

    const marks = () => script(`return canvas.tokens.get(args.t).actor.effects.filter(e => /Fearsome Power/i.test(e.name)).length;`, { t: caster.id });
    const frightened = () => script(`return canvas.tokens.get(args.t).actor.statuses.has("frightened");`, { t: foe.id });
    const aim = await aimFor(ctx, caster, foe);
    const face = hitFace(aim.ac, aim.spell);

    // Combat: the Lanceur, then the Cible.
    const all = [caster, foe];
    await ctx.startCombat(all);
    await pause(1500);
    const live = await ctx.combat(); const cb = live.combat ?? live.combats?.[0] ?? live;
    for ( const [t, n] of [[caster, 20], [foe, 10]] ) await ctx.call("set-initiative", { combatantId: cb.combatants.find(x => x.tokenId === t.id).id, value: n, combatId: ctx.ownCombat });
    const current = async () => { const s = await ctx.combat(); const c = s.combat ?? s.combats?.[0] ?? s; return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const turnOf = async t => { for ( let i = 0; (i < 6) && ((await current()) !== t.id); i++ ) { await ctx.nextTurn(); await pause(2500); } return (await current()) === t.id; };
    ctx.expect(await turnOf(caster), "the Lanceur's turn");

    /** The engine's reading of Terror's use right now (the reasons it would be refused), and Terror used by the bench. */
    const terrorIssues = async () => (await ctx.engine("issues", { tokenId: caster.id, itemId: featId, activityType: "save" })) ?? [];
    const needsMark = lines => lines.some(l => /Fearsome Power/i.test(l));
    const terror = async () => {
      await ctx.engine("rigD20", { face: 1, count: 4 });
      const used = await ctx.use({ tokenId: caster.id, itemId: featId, activityType: "save", consume: false, targetTokenIds: [foe.id] }).catch(err => ({ error: err.message }));
      if ( used?.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      await pause(2500);
      await unrig(ctx);
      return { used };
    };
    const fireBolt = async () => {
      await ctx.engine("rigD20", { face, count: 4 });
      const watch = watchWindows(ctx, () => null);
      const hp0 = await ctx.hp(foe);
      const used = await ctx.use({ tokenId: caster.id, itemId: bolt, activityType: "attack", consume: false, targetTokenIds: [foe.id], usageConfig: { "dnd5e-combat": { autoReact: true } } }).catch(err => ({ error: err.message }));
      const settled = used?.usageMessageId ? await ctx.settle(used.usageMessageId, { timeoutMs: 40000 }).catch(() => null) : null;
      await pause(2500);
      const windows = await watch.stop();
      await unrig(ctx);
      // The bolt must have resolved and hurt the Cible: a refused use would leave « no mark » true for the wrong reason.
      return { used, windows, hit: settled?.targets?.find(t => t.name === foe.name)?.hit === true, hurt: hp0 - (await ctx.hp(foe)) };
    };

    // Without the mark: the engine refuses (a reason that names the mark, forceable like any refusal).
    let lines = await terrorIssues();
    ctx.log(`Terror without the mark: ${JSON.stringify(lines)}`);
    ctx.expect(needsMark(lines), "no mark: Terror is refused, the reason names the mark");

    // The mark: Fire Bolt on the Lanceur's turn.
    ctx.expect((await marks()) === 0, "before any damage: no mark");
    const f = await fireBolt();
    ctx.log(`Fire Bolt windows: ${JSON.stringify(f.windows)}`);
    ctx.expect(f.hit && f.hurt > 0, `the Fire Bolt hit and dealt damage (hit ${f.hit}, ${f.hurt} Hit Points)`);
    ctx.expect((await marks()) === 1, `damage with the Magic action on its own turn: the mark is placed (${await marks()})`);
    ctx.expect(!f.windows.length, `... with no window (${JSON.stringify(f.windows.map(w => w.title))})`);
    lines = await terrorIssues();
    ctx.expect(!needsMark(lines), `with the mark: Terror is allowed (${JSON.stringify(lines)})`);
    const t = await terror();
    ctx.expect(!!t.used?.usageMessageId, `with the mark: Terror goes through (${t.used?.error ?? "ok"})`);
    ctx.expect(await frightened(), "with the mark and a failed save: the Cible is Frightened");

    // The mark ends with the turn; the next turn Terror is refused again.
    await ctx.removeStatusEffects(foe, "frightened");
    ctx.expect(await turnOf(foe), "the Cible's turn");
    ctx.expect((await marks()) === 0, "the mark ended with the Lanceur's turn");
    // Damage on someone else's turn: no mark.
    const other = await fireBolt();
    ctx.expect(other.hit && other.hurt > 0, `the Fire Bolt on the Cible's turn resolved and dealt damage (hit ${other.hit}, ${other.hurt} Hit Points, ${other.used?.error ?? "ok"})`);
    ctx.expect((await marks()) === 0, "damage dealt on another creature's turn: no mark");
    ctx.expect(await turnOf(caster), "the Lanceur's turn again");
    ctx.expect((await marks()) === 0, "a new turn: no mark carried over");
    lines = await terrorIssues();
    ctx.expect(needsMark(lines), `new turn, no mark: Terror is refused again (${JSON.stringify(lines)})`);
    await ctx.endCombat();
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
