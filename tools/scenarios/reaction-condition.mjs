/**
 * Reactions spec REA-34 (§19.8): a creature that just gained a condition is offered a reaction window. « Arène des refus »
 * (`node tools/arene-refus.mjs`), out of combat. A test feat lent to the Guerrier des refus, its rule set in the world overlay
 * (a reflexive answer to Frightened, ending it):
 *   { on: "gainsCondition", if: { "condition.gained": "frightened" }, do: [{ type: "use", activity }, { type: "endCondition" }] }
 *  1. Frightened is set on the Guerrier: its window opens (« You gain the Frightened condition »); taken, Frightened ends.
 *  2. Opposite: Poisoned (a condition the rule does not name) opens no window.
 *  3. Opposite: Frightened on the Mage des refus (no such feat) opens no window.
 * Puts back statuses, the test feat and the overlay.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const FEAT = "essai-reaction-etat-das";
const ACTIVITY = "essaiReactEtat01";
const RULE = { triggers: [{ on: "gainsCondition", if: { "condition.gained": "frightened" },
  do: [{ type: "use", activity: ACTIVITY }, { type: "endCondition" }] }] };

export default {
  name: "reactions REA-34 — gaining a condition opens a reaction window",
  scene: "Arène des refus",

  async run(ctx) {
    const fighter = await ctx.token("Guerrier des refus");
    const mage = await ctx.token("Mage des refus");
    const reactionPrompts = (await ctx.engine("setting", { key: "reactionPrompts" }))?.now;
    ctx.restore(() => ctx.engine("setting", { key: "reactionPrompts", value: reactionPrompts }).catch(() => {}));
    await ctx.engine("setting", { key: "reactionPrompts", value: "ask" });
    for ( const t of [fighter, mage] ) {
      ctx.restore(async () => { for ( const s of ["frightened", "poisoned"] ) await ctx.removeStatusEffects(t, s).catch(() => {}); });
    }

    const itemData = { name: "Test: reflexive answer", type: "feat", img: "icons/svg/terror.svg",
      system: { identifier: FEAT, activities: { [ACTIVITY]: { _id: ACTIVITY, type: "utility", name: "Shake it off",
        activation: { type: "reaction", value: 1 }, range: { units: "self" } } } } };
    await ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData, match: { path: "system.identifier", value: FEAT } });
    const lent = await ctx.itemId(fighter.id, FEAT);
    ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: fighter.actorId, itemId: lent }).catch(() => {}));
    const { before } = await ctx.engine("overrideContent", { identifier: FEAT, entry: RULE });
    ctx.restore(() => ctx.engine("overrideContent", { identifier: FEAT, entry: before }).catch(() => {}));

    const windowAny = async ms => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 800 }).catch(() => null);
        const d = (r?.windows ?? []).find(w => /^Reaction — /.test(w.title ?? "") && (w.buttons ?? []).some(b => b.action === "none"));
        if ( d ) return d;
      }
      return null;
    };
    ctx.restore(async () => { const d = await windowAny(300); if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "none" }).catch(() => {}); });
    const has = async (t, s) => (await ctx.effects(t)).some(e => (e.statuses ?? []).includes(s));
    for ( const t of [fighter, mage] ) {
      for ( const s of ["frightened", "poisoned"] ) if ( await has(t, s) ) await ctx.removeStatusEffects(t, s);
    }

    // 1. Frightened: the window opens; taken, the condition ends.
    let since = await ctx.lastMessageId();
    await ctx.call("set-status", { tokenId: fighter.id, statusId: "frightened", active: true });
    let d = await windowAny(8000);
    if ( ctx.expect(!!d && d.title.endsWith(` — ${fighter.name}`), `REA-34: Frightened opens the Guerrier's reaction window (${d?.title ?? "none"}: ${(d?.text ?? "").replace(/\s+/g, " ").slice(0, 100)})`) ) {
      ctx.expect(/frightened/i.test(d.text ?? ""), "the window names the condition");
      await ctx.call("answer-dialog", { id: d.id, button: "use0" });
      await pause(3000);
      const used = (await ctx.messagesSince(since)).some(m => (m.type === "usage") && (m.alias === fighter.name));
      ctx.expect(used, "taken: the Guerrier's usage card");
      ctx.expect(!(await has(fighter, "frightened")), "taken: Frightened ends (endCondition)");
    }

    // 2. Opposite: Poisoned — not named by the rule.
    await ctx.call("set-status", { tokenId: fighter.id, statusId: "poisoned", active: true });
    d = await windowAny(5000);
    if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "none" }).catch(() => {});
    ctx.expect(!d, `REA-34 opposite: Poisoned opens no window${d ? ` (« ${d.title} »)` : ""}`);
    await ctx.removeStatusEffects(fighter, "poisoned");

    // 3. Opposite: Frightened on the Mage, who has no such feat.
    await ctx.call("set-status", { tokenId: mage.id, statusId: "frightened", active: true });
    d = await windowAny(5000);
    if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "none" }).catch(() => {});
    ctx.expect(!d, `REA-34 opposite: Frightened on the Mage opens no window${d ? ` (« ${d.title} »)` : ""}`);
    await ctx.removeStatusEffects(mage, "frightened");

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
