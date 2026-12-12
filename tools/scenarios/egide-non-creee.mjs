/**
 * Discord support (Hazuma81, 2026-12-03): "When I click on Arcane Ward, it doesn't let me choose an action"; the slot is spent,
 * "+X arcane ward" shows, yet the wizard takes all the damage. Cause: Player's Handbook 3.0.0 gave "Expend Spell Slot for Ward" a
 * Bonus Action, the only timed activity of the item, so the engine's activity choice (§42.1) ran it on every plain click and
 * "Create Ward" (no activation) was never used: the ward never existed (`absorb.activeAfter`, §16.11).
 * Fix: while the pool is not created, the choice goes to its creating activity (core/engine/activity-choice.mjs `create`).
 * Played on the "Arène de l'abjuration" (`node tools/arene-abjuration.mjs`), starting from a ward never created since the last long
 * rest (a compendium item: no use spent, so the sheet shows the ward full):
 *  1. Not created, plain click (`item.use()`): "Create Ward" runs, the ward is full and Combat UI's portrait gets it (api.ui.wards).
 *  2. Created, plain click: "Expend Spell Slot for Ward" runs (the refill), as before.
 *  3. Not created: damage goes straight to the hit points (the ward does not exist yet).
 *  4. Created: the same damage is absorbed.
 * Everything is put back: HP, ward, creation, spell slots, new effects.
 */
const MODULE_ID = "dnd5e-combat";
const CREATE = "Hha69hPMTYWhDE4A";
const EXPEND = "gfUOIb6wmIKrXloQ";
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "arcane ward — a plain click creates it first, then refills it; damage absorbed only once created",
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

    const live = async () => (await ctx.call("run-script", { waitMs: 8000, args: { abj: abj.id, ward }, code: `
      const A = canvas.tokens.get(args.abj).actor, w = A.items.get(args.ward);
      return { hp: A.system.attributes.hp.value, max: A.system.attributes.hp.max,
        ward: { max: Number(w.system.uses.max) || 0, value: Number(w.system.uses.value) || 0, spent: Number(w.system.uses.spent) || 0,
          created: (w.system.activities.get("${CREATE}")?.uses?.spent ?? 0) > 0 },
        expendActivation: w.system.activities.get("${EXPEND}")?.activation?.type ?? null,
        slots: { 1: A.system.spells.spell1.value, 2: A.system.spells.spell2.value },
        // What Combat UI draws on the portrait (api.ui.wards, §108): only active wards.
        shown: (game.modules.get("${MODULE_ID}").api.ui.wards?.(A) ?? []).map(x => ({ value: x.value, max: x.max })),
        effects: A.effects.map(e => e.name) };` })).result;
    const set = ({ hp, spent, created } = {}) => ctx.call("run-script", { waitMs: 8000, args: { abj: abj.id, ward, hp, spent, created }, code: `
      const A = canvas.tokens.get(args.abj).actor, w = A.items.get(args.ward);
      if ( args.hp != null ) await A.update({ "system.attributes.hp.value": args.hp, "system.attributes.hp.temp": 0 });
      const upd = {};
      if ( args.spent != null ) upd["system.uses.spent"] = args.spent;
      if ( args.created != null ) upd["system.activities.${CREATE}.uses.spent"] = args.created ? 1 : 0;
      if ( Object.keys(upd).length ) await w.update(upd);
      return true;` });
    const hurt = n => ctx.call("run-script", { waitMs: 8000, args: { abj: abj.id, n }, code: `
      await canvas.tokens.get(args.abj).actor.applyDamage([{ value: args.n, type: "bludgeoning" }], { isDelta: true }); return true;` });
    /** A plain click on the item: `item.use()`, the activity choice answered by the engine. Which activity ran. */
    const click = async () => (await ctx.call("run-script", { waitMs: 15000, args: { abj: abj.id, ward }, code: `
      const w = canvas.tokens.get(args.abj).actor.items.get(args.ward);
      const before = game.messages.contents.at(-1)?.id;
      await w.use({}, { configure: false });
      await new Promise(r => setTimeout(r, 1500));
      const msgs = game.messages.contents;
      const fresh = msgs.slice(msgs.findIndex(m => m.id === before) + 1);
      const usage = fresh.find(m => m.getAssociatedItem?.() === w);
      return { activity: usage?.getAssociatedActivity?.()?.id ?? null, name: usage?.getAssociatedActivity?.()?.name ?? null };` })).result ?? {};

    const s0 = await live();
    ctx.log(`Expend Spell Slot for Ward activation: "${s0.expendActivation ?? ""}" (Player's Handbook 3.0.0: "bonus")`);
    const effects0 = new Set(s0.effects);
    ctx.restore(() => set({ hp: s0.max, spent: 0, created: false }));
    ctx.restore(() => ctx.call("run-script", { args: { abj: abj.id, slots: s0.slots }, code: `
      await canvas.tokens.get(args.abj).actor.update({ "system.spells.spell1.value": args.slots[1], "system.spells.spell2.value": args.slots[2] });
      return true;` }));
    ctx.restore(async () => {
      for ( const e of (await ctx.effects(abj)).filter(e => !effects0.has(e.name)) ) {
        await ctx.call("remove-embedded-effect", { documentType: "Actor", id: abj.actorId, effectId: e._id ?? e.id }).catch(() => {});
      }
    });

    // 1. Not created: a plain click creates the ward.
    await set({ hp: s0.max, spent: 5, created: false });
    const s1b = await live();
    ctx.expect(s1b.shown.length === 0, `not created: nothing for Combat UI's portrait (api.ui.wards: ${JSON.stringify(s1b.shown)})`);
    const c1 = await click();
    ctx.log(`not created, plain click ran: ${c1.name ?? "nothing"}`);
    ctx.expect(c1.activity === CREATE, `not created: a plain click runs "Create Ward" (ran: ${c1.name})`);
    const s1 = await live();
    ctx.expect(s1.ward.created && (s1.ward.value === s1.ward.max), `the ward is created, full (${s1.ward.value}/${s1.ward.max})`);
    ctx.expect((s1.shown.length === 1) && (s1.shown[0].value === s1.ward.max),
      `created: Combat UI's portrait gets the ward (api.ui.wards: ${JSON.stringify(s1.shown)})`);

    // 2. Created: a plain click refills it (the only timed activity in the 3.0.0 item).
    if ( s0.expendActivation ) {
      await set({ spent: 6 });
      const c2 = await click();
      ctx.log(`created, plain click ran: ${c2.name ?? "nothing"}`);
      ctx.expect(c2.activity === EXPEND, `created: a plain click runs "Expend Spell Slot for Ward" (ran: ${c2.name})`);
    } else ctx.log("Expend Spell Slot for Ward has no activation here (item older than Player's Handbook 3.0.0): step 2 skipped");

    // 3. Not created: damage goes straight to the hit points.
    await set({ hp: s0.max, spent: 0, created: false });
    await hurt(6);
    await pause(1500);
    const s3 = await live();
    ctx.expect(s0.max - s3.hp === 6, `not created: 6 damage all reach the HP (${s0.max} → ${s3.hp})`);
    ctx.expect(s3.ward.spent === 0, `not created: the ward spends nothing (spent ${s3.ward.spent})`);

    // 4. Created: the same damage is absorbed.
    await set({ hp: s0.max, spent: 0, created: true });
    await hurt(6);
    await pause(1500);
    const s4 = await live();
    ctx.expect(s4.hp === s0.max, `created: the HP do not move (${s0.max} → ${s4.hp})`);
    ctx.expect(s4.ward.spent === 6, `created: the ward absorbs 6 (spent ${s4.ward.spent})`);
  }
};
