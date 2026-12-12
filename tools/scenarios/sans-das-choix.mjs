/**
 * Table report (2026-12-03, Bramo in Ravenloft-local): "Use without DAS" on Arcane Ward did not open dnd5e's activity choice — the
 * engine answered it anyway (runtime/engine/activity-choice.mjs reads the rendered dialog, which does not carry the "without DAS" mark, set
 * only at `dnd5e.preUseActivity`, after the choice). Fix §611: `useWithoutDas` marks the item before `item.use()`, and the choice is
 * left to the player for a marked item.
 * Played on the "Arène de l'abjuration" (`node tools/arene-abjuration.mjs`), the ward created (Player's Handbook 3.0.0: a plain click
 * runs "Expend Spell Slot for Ward", the only timed activity):
 *  1. "Use without DAS" (`api.vanilla.use`): dnd5e's activity choice stays open and visible, with every activity of the item.
 *  2. Closed without choosing: nothing used (no card).
 * Everything is put back: the ward, its creation.
 */
const MODULE_ID = "dnd5e-combat";
const CREATE = "Hha69hPMTYWhDE4A";
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "use without DAS — dnd5e's activity choice is left to the player (Arcane Ward)",
  scene: "Arène de l'abjuration",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Abjurateur") ) {
      ctx.log("Abjurateur missing (node tools/arene-abjuration.mjs): not applicable");
      return;
    }
    const abj = await ctx.token("Abjurateur");
    const ward = await ctx.itemId(abj.id, "arcane-ward").catch(() => null);
    if ( !ctx.expect(!!ward, "the Abjurer has Arcane Ward") ) return;

    const set = created => ctx.call("run-script", { waitMs: 8000, args: { abj: abj.id, ward, created }, code: `
      const w = canvas.tokens.get(args.abj).actor.items.get(args.ward);
      await w.update({ "system.uses.spent": 0, "system.activities.${CREATE}.uses.spent": args.created ? 1 : 0 });
      return true;` });
    ctx.restore(() => set(false));
    await set(true);

    const r = (await ctx.call("run-script", { waitMs: 15000, args: { abj: abj.id, ward }, code: `
      const w = canvas.tokens.get(args.abj).actor.items.get(args.ward);
      const before = game.messages.contents.length;
      game.modules.get("${MODULE_ID}").api.vanilla.use(w);
      let app = null;
      for ( let i = 0; i < 20 && !app; i++ ) {
        await new Promise(r => setTimeout(r, 250));
        app = [...foundry.applications.instances.values()].find(a => a.constructor.name === "ActivityChoiceDialog" && a.item === w) ?? null;
      }
      await new Promise(r => setTimeout(r, 1000));
      const open = !!app?.rendered;
      const visible = !!app?.element && (app.element.style.visibility !== "hidden");
      const buttons = app?.element?.querySelectorAll('[data-action="choose"][data-activity-id]').length ?? 0;
      const total = w.system.activities.filter(a => a.canUse).length;
      await app?.close();
      await new Promise(r => setTimeout(r, 1000));
      return { open, visible, buttons, total, cards: game.messages.contents.length - before };` })).result ?? {};

    ctx.expect(r.open, `without DAS: dnd5e's activity choice is open (${r.open})`);
    ctx.expect(r.visible, "without DAS: the choice is visible, not answered by the engine");
    ctx.expect((r.buttons === r.total) && (r.total > 1), `without DAS: every activity offered (${r.buttons}/${r.total})`);
    ctx.expect(r.cards === 0, `closed without choosing: nothing used (${r.cards} card(s))`);
    await pause(500);
  }
};
