/**
 * Issue #463 (Hammer, 2026-12-22): Polymorph (2024) has two activities, a save (timed, spends the slot) and a transform (no casting time,
 * no slot). Written before the fix. « Arène des sorts », the spell cast as a click does
 * (`item.use()`), the target already designated:
 *  1. an enemy fails its save (a forced 1): a Beast form is then asked for, or the target is transformed;
 *  2. the spell clicked again while its Concentration holds: the transformation can be reached, a second save is not started;
 *  3. an ally: the GM is asked whether this NPC is willing, before any save (the player side: `issue-463-consent`);
 *  4. contrary: an enemy succeeds (a forced 20): no form is asked, the Concentration ends;
 *  5. control: True Polymorph (same two activities, no rule in the Core): dnd5e's own activity choice stays open, both activities in it;
 *  6. control: the transform activity used directly asks for the creature (dnd5e's compendium browser): report of its filters.
 * Puts back: effects, Hit Points, windows, targets, lent spells.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "issue 463 — Polymorph: the form after a failed save, the willing creature",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const [caster, enemy, ally] = [await ctx.token("Lanceur"), await ctx.token("Cible"), await ctx.token("Allié")];
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
    for ( const t of [enemy, ally] ) { const hp = await ctx.hp(t); ctx.restore(() => ctx.setHp(t, hp)); }
    const poly = await ctx.ensureItem(caster, PHB + "phbsplPolymorph0", { system: { method: "atwill" } });
    const truePoly = await ctx.ensureItem(caster, PHB + "phbsplTruePolymo", { system: { method: "atwill" } });

    const clean = async () => {
      await script(`const w = window.__das463; if ( w ) { Hooks.off("dnd5e.postUseActivity", w.used); Hooks.off("renderActivityChoiceDialog", w.choice); delete window.__das463; }
        for ( const a of [...foundry.applications.instances.values()] ) if ( ["ActivityChoiceDialog", "CompendiumBrowser", "DialogV2"].includes(a.constructor.name) ) await a.close();
        for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false });
        await canvas.tokens.get(args.c).actor.endConcentration(); return true;`, { c: caster.id });
      await pause(1000);
    };
    ctx.restore(clean);

    /** Clicks the item on a target, and notes the activities used and dnd5e's activity choice (left open, or answered by the engine). */
    const click = (itemId, target, activityId=null) => script(`
      const item = canvas.tokens.get(args.c).actor.items.get(args.i);
      for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false });
      if ( args.t ) canvas.tokens.get(args.t).setTarget(true, { releaseOthers: true });
      const w = window.__das463 = { activities: [], offered: [], hidden: null, since: Date.now() };
      w.used = Hooks.on("dnd5e.postUseActivity", a => { if ( a.item?.id === item.id ) w.activities.push(a.type); });
      w.choice = Hooks.on("renderActivityChoiceDialog", (app, el) => { w.offered = [...el.querySelectorAll('[data-action="choose"][data-activity-id]')]
        .map(b => item.system.activities.get(b.dataset.activityId)?.type); setTimeout(() => { w.hidden = el.style.visibility === "hidden"; }, 0); });
      (args.a ? item.system.activities.get(args.a) : item).use({}, { configure: false }).catch(err => { w.error = err.message; });
      return true;`, { c: caster.id, t: target?.id ?? null, i: itemId, a: activityId });

    /** What the GM's client shows now: activities used, windows, last resolution of the cast, state of the target. */
    const look = target => script(`
      const w = window.__das463; const actor = canvas.tokens.get(args.c).actor; const doc = args.t ? canvas.tokens.get(args.t)?.actor : null;
      const windows = [...foundry.applications.instances.values()].filter(a => a.rendered && ["ActivityChoiceDialog", "CompendiumBrowser", "DialogV2"].includes(a.constructor.name)
        || (a.options?.classes ?? []).some(c => /^dnd5e-combat/.test(c)))
        .map(a => ({ kind: a.constructor.name, title: a.title ?? "", text: (a.element?.textContent ?? "").replace(/\\s+/g, " ").trim().slice(0, 160),
          buttons: [...(a.element?.querySelectorAll("button[data-action]") ?? [])].map(b => b.textContent.trim()).filter(Boolean).slice(0, 6) }));
      const cards = game.messages.contents.filter(m => m.timestamp >= w.since);
      const saves = cards.flatMap(m => m.flags?.["dnd5e-combat"]?.resolution?.targets ?? []).map(t => ({ name: t.name, save: t.save ? { success: t.save.success, total: t.save.total, auto: t.save.auto } : null }));
      return { activities: w.activities, offered: w.offered, hidden: w.hidden, error: w.error ?? null, windows, saves,
        cardButtons: cards.flatMap(m => [...(document.querySelectorAll('[data-message-id="' + m.id + '"] button[data-action]') ?? [])].map(b => b.dataset.action)),
        concentrating: Array.from(actor.concentration?.items ?? []).map(i => i.system.identifier), polymorphed: !!doc?.isPolymorphed };`, { c: caster.id, t: target?.id ?? null });

    const until = async (target, test, ms=15000) => {
      let s = null;
      for ( const stop = Date.now() + ms; Date.now() < stop; await pause(700) ) { s = await look(target); if ( test(s) ) break; }
      return s;
    };
    const saved = s => s.saves.some(x => x.save && (x.save.success !== null) && (x.save.success !== undefined));
    const asksForm = s => s.polymorphed || s.windows.some(w => (w.kind === "CompendiumBrowser") || /form|beast|bête/i.test(`${w.title} ${w.text}`));
    const show = s => JSON.stringify(s).slice(0, 900);

    // 1. A failed save.
    await clean();
    await ctx.engine("rigD20", { face: 1, count: 1 });
    await click(poly, enemy);
    let s = await until(enemy, saved);
    ctx.log(`failed save: ${show(s)}`);
    if ( !ctx.expect(s.saves.some(x => x.save?.success === false), "1. the enemy fails its save") ) return;
    s = await until(enemy, asksForm, 8000);
    ctx.log(`8 s after the failed save: ${show(s)}`);
    ctx.expect(asksForm(s), "1. after the failed save, a Beast form is asked for (or the target is transformed)");
    ctx.expect(s.concentrating.includes("polymorph"), "1. the caster concentrates on Polymorph");

    // 2. The spell clicked again, its Concentration still held.
    await script(`const w = window.__das463; Hooks.off("dnd5e.postUseActivity", w.used); Hooks.off("renderActivityChoiceDialog", w.choice); return true;`);
    await click(poly, enemy);
    s = await until(enemy, x => x.activities.length || (x.hidden === false), 8000);
    ctx.log(`clicked again: ${show(s)}`);
    ctx.expect(asksForm(s) || (s.hidden === false) || s.activities.includes("transform"), `2. the transformation can be reached (offered ${s.offered}, answered by the engine: ${s.hidden}, used ${s.activities})`);
    ctx.expect(!s.activities.includes("save"), "2. no second save is started");

    // 3. A willing creature.
    await clean();
    await click(poly, ally);
    const asksWilling = x => x.windows.some(w => /willing|consent/i.test(`${w.title} ${w.text}`));
    s = await until(ally, x => asksWilling(x) || saved(x));
    ctx.log(`ally: ${show(s)}`);
    ctx.expect(asksWilling(s), "3. the GM is asked whether the ally is willing");
    ctx.expect(!s.saves.some(x => Number.isFinite(x.save?.total)), "3. no save rolled before the answer");

    // 4. A successful save. The question of 3, closed, means « unwilling »: that save is let through first.
    await ctx.engine("rigD20", { face: 20, count: 1 });
    await clean();
    await pause(4000);
    await clean();
    await ctx.engine("rigD20", { face: 20, count: 1 });
    await click(poly, enemy);
    s = await until(enemy, saved);
    await pause(4000);
    s = await look(enemy);
    ctx.log(`successful save: ${show(s)}`);
    ctx.expect(s.saves.some(x => x.save?.success === true) && !asksForm(s), "4. a successful save: no form asked, nothing transformed");
    ctx.expect(!s.concentrating.includes("polymorph"), "4. a successful save: the Concentration ends");

    // 5. True Polymorph.
    await clean();
    await click(truePoly, enemy);
    s = await until(enemy, x => x.hidden !== null || x.activities.length, 8000);
    ctx.log(`True Polymorph: ${show(s)}`);
    ctx.expect((s.hidden === false) && s.offered.includes("save") && s.offered.includes("transform"), "5. True Polymorph: dnd5e's choice stays open with both activities");

    // 6. The transform activity on its own.
    await clean();
    await click(poly, enemy, "hlx4hgfxnG7Bn87r");
    s = await until(enemy, x => x.windows.length || x.activities.length, 10000);
    const locked = await script(`const b = [...foundry.applications.instances.values()].find(a => a.constructor.name === "CompendiumBrowser"); return b ? b.options.filters?.locked ?? null : null;`);
    ctx.log(`transform used directly: ${show(s)} / filters ${JSON.stringify(locked)}`);
    ctx.expect(s.windows.some(w => w.kind === "CompendiumBrowser"), "6. the transform activity opens dnd5e's compendium browser");
  }
};
