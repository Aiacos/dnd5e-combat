/**
 * Issue #463: other ways into and out of Polymorph's form, on the « Grande cible » of « Arène des sorts » (the main path: `issue-463-form`).
 *  1. Dispel Magic (level 4) from another creature on the transformed one: true form, the caster's Concentration ends;
 *  2. Moonbeam from another creature, its save failed: true form, once, without an error (what the caster's Concentration becomes is logged);
 *  3. a Wand of Polymorph: its spell opens the same list and transforms; its Concentration broken: true form.
 * Puts back: forms, effects, Hit Points, areas, lent items.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const WOLF = "Compendium.dnd-monster-manual.actors.Actor.mmDireWolf000000";
const WAND = "Compendium.dnd-dungeon-masters-guide.equipment.Item.dmgWandOfPolymor";
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "issue 463 — Polymorph ended by Dispel Magic or Moonbeam, cast from a wand",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 30000, args, code }))?.result;
    const [caster, other, big] = [await ctx.token("Lanceur"), await ctx.token("Allié"), await ctx.token("Grande cible")];
    for ( const t of [caster, big] ) { const hp = await ctx.hp(t); ctx.restore(() => ctx.setHp(t, hp)); }
    const atWill = { system: { method: "atwill" } };
    const polymorph = await ctx.ensureItem(caster, PHB + "phbsplPolymorph0", atWill);
    const dispel = await ctx.ensureItem(other, PHB + "phbsplDispelMagi", atWill);
    const moonbeam = await ctx.ensureItem(other, PHB + "phbsplMoonbeam00", atWill);

    const state = () => script(`const a = canvas.scene.tokens.get(args.t).actor; const c = canvas.scene.tokens.get(args.c).actor;
      return { actor: a.id, shaped: !!a.isPolymorphed, held: a.effects.some(e => e.getFlag("dnd5e-combat", "polymorph")), conc: c.concentration.effects.size, sheets: game.actors.filter(x => x.isPolymorphed).length };`, { t: big.id, c: caster.id });
    const until = async (read, test, ms=20000) => {
      let v = null;
      for ( const stop = Date.now() + ms; Date.now() < stop; await pause(400) ) { v = await read(); if ( test(v) ) break; }
      return v;
    };
    const clean = async () => {
      await script(`for ( const a of [...foundry.applications.instances.values()] ) if ( ["CompendiumBrowser", "DialogV2"].includes(a.constructor.name) ) await a.close();
        await canvas.scene.deleteEmbeddedDocuments("Region", canvas.scene.regions.filter(r => /Moonbeam|Rayon de lune/i.test(r.name)).map(r => r.id));
        for ( const id of args.ids ) await canvas.scene.tokens.get(id).actor.endConcentration();
        await new Promise(r => setTimeout(r, 2500));
        for ( const t of [...canvas.scene.tokens] ) if ( t.actor?.isPolymorphed ) await t.actor.revertOriginalForm({ renderSheet: false }); return true;`, { ids: [caster.id, other.id] });
    };
    ctx.restore(clean);
    /** Answers « unwilling », then picks the wolf in the list; what the list was held to. */
    const pick = () => until(() => script(`const all = [...foundry.applications.instances.values()].filter(a => a.rendered);
      const b = all.find(a => a.constructor.name === "CompendiumBrowser");
      if ( !b ) { all.find(a => a.element?.querySelector('button[data-action="pick1"]'))?.element.querySelector('button[data-action="pick0"]').click(); return null; }
      const max = b.options.filters?.locked?.additional?.cr?.max; b.selected.add(args.w); await b.close(); return { max };`, { w: WOLF }), v => !!v, 25000);
    const transform = async use => {
      await ctx.engine("rigD20", { face: 1, count: 1 });
      const using = use();
      const list = await pick();
      const used = await using;
      const s = await until(state, v => v.held);
      return { list, used, ok: s.shaped && s.held && (s.conc === 1), s };
    };
    const spell = () => ctx.use({ tokenId: caster.id, itemId: polymorph, activityType: "save", targetTokenIds: [big.id], consume: false });
    const home = (await state()).actor;

    // 1. Dispel Magic.
    await clean();
    let t = await transform(spell);
    if ( !ctx.expect(t.ok, `1. transformed (${JSON.stringify(t.s)})`) ) return;
    await ctx.use({ tokenId: other.id, itemId: dispel, consume: false, targetTokenIds: [big.id], usageConfig: { spell: { slot: "spell4" } } });
    let s = await until(state, v => !v.shaped);
    await pause(1500);
    s = await state();
    ctx.expect(!s.shaped && (s.actor === home) && !s.conc && !s.sheets, `1. dispelled: true form, the Concentration ends (${JSON.stringify(s)})`);

    // 2. Moonbeam.
    await clean();
    t = await transform(spell);
    ctx.expect(t.ok, "2. transformed");
    const box = await ctx.box(big);
    await ctx.engine("rigD20", { face: 1, count: 1 });
    const beam = await ctx.use({ tokenId: other.id, itemId: moonbeam, activityType: "save", consume: false,
      area: { shape: "circle", x: box.x + (box.width / 2), y: box.y + (box.height / 2), radius: box.width / 4 } });
    if ( beam.usageMessageId ) await ctx.settle(beam.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
    await until(state, v => !v.shaped);
    await pause(1500);
    s = await state();
    ctx.log(`2. the caster's Concentration after Moonbeam: ${s.conc}`);
    ctx.expect(!s.shaped && (s.actor === home) && !s.sheets, `2. Moonbeam, save failed: true form (${JSON.stringify(s)})`);

    // 3. The wand.
    await clean();
    // The 2024 wand: the system also ships the 2014 one, whose Polymorph is a lone `transform` activity without a save.
    const wandUuid = await script("return (await fromUuid(args.w))?.uuid ?? null;", { w: WAND });
    if ( !wandUuid ) ctx.log("3. the premium 2024 Wand of Polymorph is not installed: not played");
    else {
      const wand = await ctx.ensureItem(caster, wandUuid, { system: { equipped: true, attuned: true } });
      t = await transform(() => ctx.use({ tokenId: caster.id, itemId: wand, activityType: "cast", targetTokenIds: [big.id] }));
      ctx.expect(t.list?.max === 2, `3. the wand opens the same list (${JSON.stringify({ list: t.list, used: t.used?.used, reason: t.used?.reason })})`);
      ctx.expect(t.ok, `3. transformed by the wand (${JSON.stringify(t.s)})`);
      await script("await canvas.scene.tokens.get(args.c).actor.endConcentration(); return true;", { c: caster.id });
      await until(state, v => !v.shaped);
      await pause(1500);
      s = await state();
      ctx.expect(!s.shaped && (s.actor === home) && !s.sheets, `3. true form at the end (${JSON.stringify(s)})`);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? `: ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 400)}` : ""}`);
  }
};
