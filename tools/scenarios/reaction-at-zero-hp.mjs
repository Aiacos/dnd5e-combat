/**
 * Reactions spec REA-39: a creature at 0 Hit Points is not offered the « damaged » or « missed » window. « Arène des refus »
 * (`node tools/arene-refus.mjs`), out of combat. A test feat lent to the Guerrier des refus, its rule set in the world overlay:
 * { on: ["isDamaged", "isMissed"], do: [{ type: "use", activity }] }. The Mage des refus casts Ray of Frost at the Guerrier, its d20
 * rigged (20: a hit, 1: a miss); every window is declined.
 *  1. Opposite first, the Guerrier standing: a hit opens its « damaged » window, a miss its « missed » window.
 *  2. The Guerrier at 0 Hit Points: neither a hit nor a miss opens a window.
 * Note: dnd5e may mark a character at 0 Hit Points Unconscious, which also stops reactions (REA-60); the proof shows the window is not
 * offered, whatever stops it first. Puts back Hit Points, death saves, statuses, the test feat and the overlay.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const FEAT = "essai-reaction-zero-pv-das";
const ACTIVITY = "essaiReactZero01";
const RULE = { triggers: [{ on: ["isDamaged", "isMissed"], do: [{ type: "use", activity: ACTIVITY }] }] };

export default {
  name: "reactions REA-39 — no « damaged » or « missed » window at 0 Hit Points",
  scene: "Arène des refus",

  async run(ctx) {
    const mage = await ctx.token("Mage des refus");
    const fighter = await ctx.token("Guerrier des refus");
    const ray = await ctx.itemId(mage.id, "ray-of-frost");
    if ( !ctx.expect(!!ray, "the Mage knows Ray of Frost") ) return;
    const hp = await ctx.hp(fighter);
    const death = (await ctx.call("get-actor", { actorId: fighter.actorId }))?.system?.attributes?.death ?? null;
    ctx.restore(async () => {
      await ctx.setHp(fighter, hp);
      if ( death ) await ctx.call("update-actor", { actorId: fighter.actorId, actorData: { "system.attributes.death": death } }).catch(() => {});
      for ( const s of ["unconscious", "prone", "dead"] ) await ctx.removeStatusEffects(fighter, s).catch(() => {});
    });
    const settings = {};
    for ( const key of ["reactionPrompts", "refusalMode"] ) settings[key] = (await ctx.engine("setting", { key }))?.now;
    ctx.restore(async () => { for ( const [key, value] of Object.entries(settings) ) await ctx.engine("setting", { key, value }).catch(() => {}); });
    await ctx.engine("setting", { key: "reactionPrompts", value: "ask" });
    await ctx.engine("setting", { key: "refusalMode", value: "off" });

    const itemData = { name: "Test: react when hurt or missed", type: "feat", img: "icons/svg/aura.svg",
      system: { identifier: FEAT, activities: { [ACTIVITY]: { _id: ACTIVITY, type: "utility", name: "React",
        activation: { type: "reaction", value: 1 }, range: { units: "self" } } } } };
    await ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData, match: { path: "system.identifier", value: FEAT } });
    const lent = await ctx.itemId(fighter.id, FEAT);
    ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: fighter.actorId, itemId: lent }).catch(() => {}));
    const { before } = await ctx.engine("overrideContent", { identifier: FEAT, entry: RULE });
    ctx.restore(() => ctx.engine("overrideContent", { identifier: FEAT, entry: before }).catch(() => {}));

    const windowOf = async ms => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 800 }).catch(() => null);
        const d = (r?.windows ?? []).find(w => (w.title ?? "").endsWith(` — ${fighter.name}`) && (w.buttons ?? []).some(b => b.action === "none"));
        if ( d ) return d;
      }
      return null;
    };
    ctx.restore(async () => { const d = await windowOf(300); if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "none" }).catch(() => {}); });

    /** Ray of Frost at the Guerrier, d20 rigged to `face`; rends `{ hit, window }` — the Guerrier's window text, declined, or null. */
    const shoot = async face => {
      await ctx.engine("rigD20", { face, count: 1 });
      const u = await ctx.use({ tokenId: mage.id, itemId: ray, activityType: "attack", targetTokenIds: [fighter.id],
        usageConfig: { [MODULE_ID]: { confirmed: true, cost: "free", autoReact: false } } });
      const res = u?.usageMessageId ? await ctx.settle(u.usageMessageId, { timeoutMs: 30000 }).catch(() => null) : null;
      const hit = res?.targets?.find?.(t => t.name === fighter.name)?.hit ?? null;
      const d = await windowOf(6000);
      if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "none" }).catch(() => {});
      await pause(1000);
      return { hit, step: res?.step ?? null, window: d ? (d.text ?? d.title ?? "").replace(/\s+/g, " ").slice(0, 120) : null };
    };

    // The arena's Mannequin stands next to the Mage: a hostile creature within 5 ft gives the Ray of Frost Disadvantage (closeCombat),
    // and `rigD20` rigs one die of the two — the « rigged 20 » then hit only when the other die allowed it (2026-12-15: missed twice).
    // The Mannequin steps away for the scenario (put back by the launcher), so each shot standing is a single d20.
    const g = await ctx.gridSize();
    const at = await ctx.position(mage);
    await ctx.stage({ tokens: { "Mannequin des refus": [at.x + 6 * g, at.y] } });
    const reasons = await ctx.engine("attackReasons", { attackerId: mage.id, targetId: fighter.id, itemId: ray }).catch(() => null);
    if ( !ctx.expect(!!reasons && !reasons.advantage.length && !reasons.disadvantage.length,
      `standing: Ray of Frost at the Guerrier is a single d20 (${JSON.stringify(reasons)})`) ) return;

    // 1. Standing: both windows open.
    await ctx.setHp(fighter, hp);
    let r = await shoot(20);
    ctx.expect(r.hit === true, `standing, rigged 20: Ray of Frost hits (${JSON.stringify(r)})`);
    ctx.expect(!!r.window && /wound/i.test(r.window), `REA-39 opposite: standing, the « damaged » window opens (${r.window})`);
    await ctx.setHp(fighter, hp);
    r = await shoot(1);
    ctx.expect(r.hit === false, `standing, rigged 1: Ray of Frost misses (${JSON.stringify(r)})`);
    ctx.expect(!!r.window && /miss/i.test(r.window), `REA-39 opposite: standing, the « missed » window opens (${r.window})`);

    // 2. At 0 Hit Points: no window.
    await ctx.setHp(fighter, 0);
    await pause(1000);
    const statuses = (await ctx.effects(fighter)).flatMap(e => e.statuses ?? []);
    ctx.log(`at 0 Hit Points, the Guerrier's statuses: ${statuses.join(", ") || "none"}`);
    r = await shoot(1);
    ctx.expect(r.hit === false, `at 0 HP, rigged 1: Ray of Frost misses (${JSON.stringify(r)})`);
    ctx.expect(!r.window, `REA-39: at 0 Hit Points, no « missed » window${r.window ? ` (${r.window})` : ""}`);
    await ctx.setHp(fighter, 0);
    r = await shoot(20);
    ctx.expect(r.hit === true, `at 0 HP, rigged 20: Ray of Frost hits (${JSON.stringify(r)})`);
    ctx.expect(!r.window, `REA-39: at 0 Hit Points, no « damaged » window${r.window ? ` (${r.window})` : ""}`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
