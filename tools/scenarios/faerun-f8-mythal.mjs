/**
 * Heroes of Faerun F8, Mythal Touched (`mythal-touched`, premium module `dnd-heroes-faerun` 2.1.1), « Arène des sorts », the Héros (a
 * character) carries the feat, the Lanceur casts at it. Terms: when a spell attack hits the bearer, or it fails a saving throw against a
 * spell, it may take a Reaction to roll on the Mythal-Touched Magic table (DC 8 + the increased ability's modifier + Proficiency Bonus); uses
 * = Proficiency Bonus per Long Rest. The d20s are forced on the GM client, walking several results:
 *  - Fire Bolt hits by 1, the table 15 (14-17): the window opens, +2 AC for the Héros and the hit becomes a miss;
 *  - Hold Person failed, the table 20: the spell dissipates — the Héros is no longer Paralyzed, the Lanceur's slot is given back;
 *  - Hold Person failed, the table 1 (1-2): the force burst around the Héros, 2d8 (a level 2 spell);
 *  - Hold Person failed, the table 12 (11-13): the Héros and the Lanceur fail their Constitution save, both Stunned;
 *  - Hold Person failed, the table 9 (8-10): the Héros fails the gravity save and is lifted;
 *  - opposite: no use left, a failed save opens no window; a dagger attack (lent to the Ennemi) that hits opens none either.
 * Out of combat (a Reaction is not counted there). Not checked here: the Stunned ending at the end of each creature's next turn.
 * Restores: lent items, slots, effects, statuses, Hit Points, elevations, settings, dice.
 */
import { lend, setSlots } from "../lib/arcana.mjs";
import { HOF, PHB, pause, hasHeroes, watchWindows, unrig, aimFor, hitFace } from "../lib/faerun-f3.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

const ARMOR = "dasMythalArmor01";

export default {
  name: "faerun F8 — Mythal Touched: the Mythal Ward reaction and its d20 table (AC, dissipation, burst, stun, gravity), no use: no window",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const hero = await ctx.token("Héros");
    const caster = await ctx.token("Lanceur");
    const foe = await ctx.token("Ennemi au contact");
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
    ctx.restore(() => unrig(ctx));
    const { tokens } = await ctx.scene();
    for ( const t of tokens ) {
      const live = await ctx.token(t.name).catch(() => null);
      if ( !live ) continue;
      const hp = await ctx.hp(live);
      const elevation = await script(`return canvas.tokens.get(args.t)?.document.elevation ?? 0;`, { t: live.id });
      ctx.restore(async () => {
        await ctx.setHp(live, hp);
        await script(`await canvas.tokens.get(args.t)?.document.update({ elevation: args.e }); return true;`, { t: live.id, e: elevation });
        for ( const s of ["stunned", "paralyzed"] ) await ctx.removeStatusEffects(live, s).catch(() => {});
        await ctx.removeEffectsFrom(live, "mythal-touched").catch(() => {});
      });
    }
    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before })); };
    await setting("reactionPrompts", "ask");

    const featId = (await lend(ctx, hero, HOF("hofMythalTouched"))).itemId;
    const bolt = (await lend(ctx, caster, PHB("phbsplFireBolt00"))).itemId;
    const hold = (await lend(ctx, caster, PHB("phbsplHoldPerson"))).itemId;
    const dagger = (await lend(ctx, foe, "Compendium.dnd-players-handbook.equipment.Item.phbwepDagger0000")).itemId;
    await setSlots(ctx, caster, { spell2: 3 });
    const refillSlots = () => script(`await canvas.tokens.get(args.t).actor.update({ "system.spells.spell2.value": 3 }); return true;`, { t: caster.id });
    ctx.restore(() => script(`await canvas.tokens.get(args.t)?.actor?.endConcentration(); return true;`, { t: caster.id }).catch(() => {}));

    // What the engine reads on the lent feat (the activities after the data fixes, the declared rules): logged for a failure.
    for ( let i = 0; i < 20; i++ ) {
      if ( await script(`return !!canvas.tokens.get(args.t).actor.items.get(args.i)?.system.activities.get("dasMythalWard001");`, { t: hero.id, i: featId }) ) break;
      await pause(500);
    }
    ctx.log(`feat as read: ${JSON.stringify(await script(`const i = canvas.tokens.get(args.t).actor.items.get(args.i); const c = game.modules.get("dnd5e-combat").api.content.of(i); const e = c?.entry ?? c;
      return { identifier: i.system.identifier, activities: i.system.activities.map(a => [a.id, a.type, a.activation?.type]), triggers: (e?.triggers ?? []).map(t => t.on), table: !!e?.mythalTable,
        owner: i.actor.hasPlayerOwner, prompts: game.settings.get("dnd5e-combat", "reactionPrompts") };`, { t: hero.id, i: featId }))}`);
    const spent = () => script(`return canvas.tokens.get(args.t).actor.items.get(args.i).system.uses.spent;`, { t: hero.id, i: featId });
    const setSpent = n => script(`await canvas.tokens.get(args.t).actor.items.get(args.i).update({ "system.uses.spent": args.n }); return true;`, { t: hero.id, i: featId, n });
    const usesMax = await script(`return canvas.tokens.get(args.t).actor.items.get(args.i).system.uses.max;`, { t: hero.id, i: featId });
    const state = t => script(`const a = canvas.tokens.get(args.t).actor; return { statuses: [...a.statuses], armor: a.effects.some(e => e._stats?.compendiumSource?.endsWith?.(args.armor) || e._stats?.duplicateSource?.endsWith?.(args.armor)),
      elevation: canvas.tokens.get(args.t).document.elevation, slot2: a.system.spells?.spell2?.value ?? null, concentrating: a.statuses.has("concentrating") };`, { t: t.id, armor: ARMOR });
    const clear = async ({ keepUses=false }={}) => {
      for ( const t of [hero, caster] ) {
        for ( const s of ["stunned", "paralyzed"] ) await ctx.removeStatusEffects(t, s).catch(() => {});
        await ctx.removeEffectsFrom(t, "mythal-touched").catch(() => {});
      }
      await script(`await canvas.tokens.get(args.t)?.actor?.endConcentration(); return true;`, { t: caster.id });
      await ctx.setHp(hero, 300);
      if ( !keepUses ) await setSpent(0);
      await refillSlots();
      await pause(800);
    };
    const mythalButton = buttons => buttons.find(b => /Mythal/i.test(`${b.label}`))?.action ?? null;

    /** Casts `itemId` at the Héros with the d20s forced to `sequence`; the windows seen, the settled resolution and the chat since. */
    const cast = async (itemId, activityType, sequence, { answer=true, keepUses=false }={}) => {
      await clear({ keepUses });
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { sequence, count: sequence.length + 6, ms: 30000 });
      const watch = watchWindows(ctx, (w, buttons) => (answer ? mythalButton(buttons) : null));
      const used = await ctx.use({ tokenId: caster.id, itemId, activityType, targetTokenIds: [hero.id], consume: true, usageConfig: { "dnd5e-combat": { confirmed: true, autoReact: null } } })
        .catch(err => ({ error: err.message }));
      const settled = used?.usageMessageId ? await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null) : null;
      await pause(6000);
      const windows = await watch.stop();
      await unrig(ctx);
      const messages = await ctx.messagesSince(since);
      return { windows, settled, entry: settled?.targets?.find(t => t.name === hero.name) ?? null, messages, error: used?.error ?? null };
    };
    const offered = r => r.windows.filter(w => w.buttons.some(b => /Mythal/i.test(b)));
    const tableShown = r => r.messages.some(m => /Mythal/i.test(`${m.flavor ?? ""} ${m.content ?? ""}`));
    const rolled = (r, re) => r.messages.flatMap(m => (m.rolls ?? []).map(x => x.formula ?? "")).filter(f => re.test(f));

    // 1. Fire Bolt hits by 1; the table 15: +2 AC, the hit becomes a miss.
    const { ac, spell } = await aimFor(ctx, caster, hero);
    let r = await cast(bolt, "attack", [hitFace(ac, spell), 15, 15, 15, 15, 15, 15, 15, 15]);
    ctx.log(`Fire Bolt + 15: ${JSON.stringify({ windows: r.windows, entry: r.entry, error: r.error })}`);
    let s = await state(hero);
    ctx.expect(offered(r).length === 1, `a spell attack that hits: the Mythal Ward window opens (${offered(r).length})`);
    ctx.expect(tableShown(r), "the table's roll is shown in chat");
    ctx.expect(s.armor, "14-17: the Héros has +2 AC");
    ctx.expect(r.entry?.hit === false, `... and the spell attack becomes a miss (hit: ${r.entry?.hit})`);
    ctx.expect((await spent()) === 1, `one use of the feat is spent (${await spent()})`);

    // 2. Hold Person failed; the table 20: the spell dissipates, the slot is given back.
    const before = (await state(caster)).slot2;
    r = await cast(hold, "save", [1, 20]);
    await pause(4000);
    s = await state(hero);
    const c = await state(caster);
    ctx.log(`Hold Person + 20: ${JSON.stringify({ windows: r.windows, save: r.entry?.save, hero: s, caster: c, before })}`);
    ctx.expect(r.entry?.save?.success === false && offered(r).length === 1, "a failed save against a spell: the window opens");
    ctx.expect(!s.statuses.includes("paralyzed"), `20: the spell dissipates, the Héros is not Paralyzed (${s.statuses.join(", ")})`);
    ctx.expect(c.slot2 === before, `... the Lanceur's slot is given back (${before} -> ${c.slot2})`);
    ctx.expect(!c.concentrating, "... and the Lanceur no longer concentrates on it");

    // 3. The table 1: the force burst, 2d8 for a level 2 spell.
    r = await cast(hold, "save", [1, 1]);
    await pause(4000);
    const burst = rolled(r, /2d8/);
    ctx.log(`Hold Person + 1: rolls ${JSON.stringify(r.messages.flatMap(m => (m.rolls ?? []).map(x => x.formula)))}`);
    // The same cast without the 20 keeps its slot spent: the 20 above did give one back.
    ctx.expect((await state(caster)).slot2 === 2, `without the 20 the slot stays spent (3 -> ${(await state(caster)).slot2})`);
    ctx.expect(burst.length >= 1, `1-2: the force burst rolls 2d8 (${burst.join(" | ")})`);

    // 4. The table 12: the Héros and the Lanceur fail their Constitution save, both Stunned.
    r = await cast(hold, "save", [1, 12, 1, 1]);
    await pause(5000);
    ctx.expect((await state(hero)).statuses.includes("stunned"), "11-13: the Héros is Stunned");
    ctx.expect((await state(caster)).statuses.includes("stunned"), "... and so is the Lanceur");

    // 5. The table 9: the Héros fails the gravity save and is lifted.
    const ground = (await state(hero)).elevation;
    r = await cast(hold, "save", [1, 9, 1, 1, 1, 1, 1]);
    await pause(5000);
    s = await state(hero);
    ctx.expect(s.elevation > ground, `8-10: the Héros falls upward (elevation ${ground} -> ${s.elevation})`);
    await script(`await canvas.tokens.get(args.t).document.update({ elevation: args.e }); return true;`, { t: hero.id, e: ground });

    // Opposite: no use left — a failed save opens no window.
    await setSpent(usesMax);
    const none = await cast(hold, "save", [1], { answer: false, keepUses: true });
    ctx.log(`no use left: ${JSON.stringify({ windows: none.windows, save: none.entry?.save, error: none.error, spent: await spent(), max: usesMax })}`);
    ctx.expect(none.entry?.save?.success === false && !offered(none).length, `no use left: no window (${offered(none).length})`);
    // Opposite: a weapon attack that hits opens no window.
    {
      await clear({ keepUses: false });
      const watch = watchWindows(ctx, () => null);
      await ctx.engine("rigD20", { face: 19, count: 2 });
      const used = await ctx.use({ tokenId: foe.id, itemId: dagger, activityType: "attack", targetTokenIds: [hero.id], consume: true, usageConfig: { "dnd5e-combat": { confirmed: true, autoReact: null } } }).catch(() => null);
      const settled = used?.usageMessageId ? await ctx.settle(used.usageMessageId, { timeoutMs: 30000 }).catch(() => null) : null;
      ctx.expect(settled?.targets?.find(t => t.name === hero.name)?.hit === true, "the dagger attack hits the Héros");
      await pause(3000);
      const seen = await watch.stop();
      await unrig(ctx);
      ctx.expect(!seen.some(w => w.buttons.some(b => /Mythal/i.test(b))), "a weapon attack that hits: no Mythal Ward window");
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
