/**
 * Heroes of Faerun F8 lot C: Boon of Revelry (`boon-of-revelry`, premium module `dnd-heroes-faerun` 2.1.1), « Arène des sorts ».
 * The Lanceur carries the boon and the Otto's Irresistible Dance it grants (marked as that advancement's spell); the Allié is its target.
 *  - Inspire the Dance: under Silence the Dance raises no « silenced » issue and waives Verbal, Somatic and Material; another spell of the
 *    same bearer (Magic Missile) is still refused under Silence;
 *  - concentration: damage taken while concentrating on the Dance asks no concentration save (`concentrationKeptBy` names the boon);
 *    concentrating on another spell (Bless) keeps the save;
 *  - Make Them Sing (reading B of Q2): the Allié, Charmed by the Dance (failed save), is refused a spell with a Verbal component with the
 *    boon's reason, is not refused a spell cast without it, and not refused when merely Charmed by another source.
 * Restores: lent items, effects, statuses, concentration, dice.
 */
import { lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes, phbSpell, unrig } from "../lib/faerun-f3.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

const ADVANCEMENT = "s7bFJGCaEPeZDgyi";

export default {
  name: "faerun F8 C — Boon of Revelry: Inspire the Dance (no components, concentration kept), Make Them Sing (no Verbal spell when Charmed by the Dance)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const lead = await ctx.token("Lanceur");
    const ally = await ctx.token("Allié");
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 30000, args, code }))?.result;
    ctx.restore(() => unrig(ctx));
    for ( const t of [lead, ally] ) {
      for ( const s of ["silenced", "charmed"] ) ctx.restore(() => ctx.call("set-status", { tokenId: t.id, statusId: s, active: false }).catch(() => {}));
      ctx.restore(() => script(`const a = canvas.tokens.get(args.t).actor; for ( const e of [...a.effects].filter(e => e.statuses.has("concentrating") || e.statuses.has("charmed")) ) await e.delete(); return true;`, { t: t.id }).catch(() => {}));
    }
    const uuids = { dance: await phbSpell(ctx, "ottos-irresistible-dance"), missile: await phbSpell(ctx, "magic-missile"), bless: await phbSpell(ctx, "bless") };
    if ( !ctx.expect(Object.values(uuids).every(Boolean), `the three PHB spells are found (${JSON.stringify(uuids)})`) ) return;

    const boon = (await lend(ctx, lead, HOF("hofBoonofRevelry"))).itemId;
    const dance = (await lend(ctx, lead, uuids.dance)).itemId;
    const missile = (await lend(ctx, lead, uuids.missile)).itemId;
    const bless = (await lend(ctx, lead, uuids.bless)).itemId;
    await script(`const a = canvas.tokens.get(args.t).actor; await a.items.get(args.d).setFlag("dnd5e", "advancementOrigin", args.o); return true;`,
      { t: lead.id, d: dance, o: `${boon}.${ADVANCEMENT}` });
    await pause(800);

    /** What the engine says of a use of the first activity of an item: its issues, the components waived. */
    const judge = (token, itemId) => script(`
      const activity = canvas.tokens.get(args.t)?.actor.items.get(args.i)?.system.activities.contents[0];
      if ( !activity ) return null;
      const { useIssues } = await import("/modules/dnd5e-combat/scripts/runtime/turn/turn.mjs");
      const { waivedFor } = await import("/modules/dnd5e-combat/scripts/adapter/spells/components.mjs");
      const usageConfig = { consume: { spellSlot: activity.requiresSpellSlot } };
      return { lines: useIssues(activity, { usageConfig }).lines, waived: [...waivedFor(activity, usageConfig)] };`, { t: token.id, i: itemId });
    const silencedLine = await script(`return game.i18n.localize("DND5ECOMBAT.Souci.silenced");`);
    const has = (r, line) => (r?.lines ?? []).some(l => l === line);

    // ---- Inspire the Dance: no components, even silenced ----------------------------------------------------------------------------
    await ctx.call("set-status", { tokenId: lead.id, statusId: "silenced", active: true });
    await pause(800);
    const danced = await judge(lead, dance);
    ctx.log(`Dance under Silence: ${JSON.stringify(danced)}`);
    ctx.expect(!has(danced, silencedLine) && ["vocal", "somatic", "material"].every(c => danced?.waived?.includes(c)), "the Dance under Silence: not refused, all three components waived");
    const missed = await judge(lead, missile);
    ctx.expect(has(missed, silencedLine) && !missed?.waived?.length, "another spell of the same bearer (Magic Missile) is still refused under Silence");
    await ctx.call("set-status", { tokenId: lead.id, statusId: "silenced", active: false });

    // ---- Concentration kept on the Dance, not on another spell ----------------------------------------------------------------------
    const keeper = async itemId => script(`const a = canvas.tokens.get(args.t).actor;
      for ( const e of [...a.effects].filter(e => e.statuses.has("concentrating")) ) await e.delete();
      await a.beginConcentrating(a.items.get(args.i).system.activities.contents[0]);
      const { concentrationKeptBy } = await import("/modules/dnd5e-combat/scripts/adapter/spells/concentration.mjs");
      return concentrationKeptBy(a)?.name ?? null;`, { t: lead.id, i: itemId });
    const onDance = await keeper(dance);
    ctx.expect(!!onDance, `concentrating on the Dance: no concentration save after damage (kept by ${onDance})`);
    const onBless = await keeper(bless);
    ctx.expect(onBless === null, `concentrating on Bless: the save stays (${onBless})`);
    await script(`for ( const e of [...canvas.tokens.get(args.t).actor.effects].filter(e => e.statuses.has("concentrating")) ) await e.delete(); return true;`, { t: lead.id });

    // ---- Make Them Sing -------------------------------------------------------------------------------------------------------------
    const allyMissile = (await lend(ctx, ally, uuids.missile)).itemId;
    const allyQuiet = (await lend(ctx, ally, uuids.missile)).itemId;
    await script(`const a = canvas.tokens.get(args.t).actor.items.get(args.i); await a.update({ "system.properties": [...a.system.properties].filter(p => p !== "vocal") }); return true;`, { t: ally.id, i: allyQuiet });
    const songLine = await script(`return game.i18n.format("DND5ECOMBAT.Souci.noVerbalSong", { item: args.n });`, { n: (await script(`return canvas.tokens.get(args.t).actor.items.get(args.i).name;`, { t: lead.id, i: boon })) });
    // Charmed by another source first: nothing.
    await ctx.call("set-status", { tokenId: ally.id, statusId: "charmed", active: true });
    await pause(600);
    const other = await judge(ally, allyMissile);
    ctx.expect(!has(other, songLine), "Charmed by another source: the Verbal spell is not refused");
    await ctx.call("set-status", { tokenId: ally.id, statusId: "charmed", active: false });
    await pause(600);
    // The Dance itself, the Allié failing the save.
    await ctx.engine("rigD20", { sequence: [1, 1, 1, 1] });
    const cast = await ctx.use({ tokenId: lead.id, itemId: dance, consume: false, targetTokenIds: [ally.id] }).catch(err => ({ error: err.message }));
    if ( cast?.usageMessageId ) await ctx.settle(cast.usageMessageId, { timeoutMs: 40000 }).catch(() => null);
    await unrig(ctx);
    await pause(1500);
    const charmed = await script(`return canvas.tokens.get(args.t).actor.statuses.has("charmed");`, { t: ally.id });
    if ( !ctx.expect(charmed === true, `the Allié is Charmed by the Dance (${cast?.error ?? "ok"})`) ) return;
    const sung = await judge(ally, allyMissile);
    ctx.log(`Allié, Magic Missile: ${JSON.stringify(sung)}`);
    ctx.expect(has(sung, songLine), "Charmed by the Dance: a spell with a Verbal component is refused, with the boon's reason");
    const quiet = await judge(ally, allyQuiet);
    ctx.expect(!has(quiet, songLine), "the same spell cast without a Verbal component is not refused");
    // The Dance ended (the bearer's concentration): the refusal goes with it.
    await script(`const a = canvas.tokens.get(args.t).actor; for ( const e of [...a.effects].filter(e => e.statuses.has("charmed") || e.statuses.has("concentrating")) ) await e.delete();
      for ( const e of [...canvas.tokens.get(args.l).actor.effects].filter(e => e.statuses.has("concentrating")) ) await e.delete(); return true;`, { t: ally.id, l: lead.id });
    await pause(800);
    ctx.expect(!has(await judge(ally, allyMissile), songLine), "the Charmed effect gone: no refusal");
  }
};
