/**
 * §207, Buck's Discord report « Critical hit did not roll extra damage » (2026-12-03): his critical damage cards read « 1d8 + 8 - 1 »
 * (Quarterstaff), « 1d10 + 10 » (Fire Bolt), « 1d6 + 6 + 4 » (Javelin) — one die rolled plus its maximum, never the die twice.
 * Repro (Paladin's longsword against the Bandit, 300 HP for the test), DAS Critical Hits rule « standard », d20 forced to 20:
 *  1. dnd5e's « Maximize Critical Damage Dice » (`dnd5e.criticalDamageMaxDice`) off: the weapon die is rolled twice (2d8).
 *  2. The same setting on: dnd5e rolls the die once and adds its maximum as a flat bonus (1d8 + 8) — the cards of the report.
 * Restores both settings, HP, positions.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "buck-critique-des — a Critical Hit doubles the weapon dice, or adds their maximum under dnd5e's Max Dice setting",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const need = ["Paladin", "Bandit"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} needed: not applicable`); return; }
    const pal = await ctx.token("Paladin");
    const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const home = { pal: await ctx.position(pal), bandit: await ctx.position(bandit) };
    ctx.restore(async () => {
      await ctx.call("move-token", { tokenId: bandit.id, x: home.bandit.x, y: home.bandit.y, elevation: home.bandit.elevation ?? 0 }).catch(() => {});
    });
    const { data: bdata } = await ctx.call("get-scene-object", { type: "Token", objectId: bandit.id });
    const max0 = bdata.delta?.system?.attributes?.hp?.max ?? null;
    ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id,
      data: max0 === null ? { "delta.system.attributes.hp.-=max": null } : { "delta.system.attributes.hp.max": max0 } }).catch(() => {}));
    const tough = () => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id, data: { "delta.system.attributes.hp.max": 300, "delta.system.attributes.hp.value": 300 } });

    const ours = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before })); return r; };
    const dnd5e = async (key, value) => {
      const r = await ctx.engine("foreignSetting", { namespace: "dnd5e", key, value });
      ctx.restore(() => ctx.engine("foreignSetting", { namespace: "dnd5e", key, value: r.before }));
      return r;
    };
    await ours("criticalMode", "standard");
    await ours("critMargin", 0);
    await ours("theaterOfMind", false);
    const mods0 = await dnd5e("criticalDamageModifiers", false);
    ctx.log(`world values before the test: dnd5e.criticalDamageModifiers=${mods0.before}`);

    const sword = await ctx.itemId(pal.id, "longsword");
    await ctx.call("move-token", { tokenId: bandit.id, x: home.pal.x + grid, y: home.pal.y, elevation: home.pal.elevation ?? 0 });
    await pause(700);

    /** One attack with the d20 forced to 20: the damage message of the hit, or null. */
    const critHit = async () => {
      await tough();
      await ctx.engine("rigD20", { face: 20, count: 2, ms: 60000 });   // two draws in case of advantage or disadvantage
      const since = await ctx.lastMessageId();
      const u = await ctx.use({ tokenId: pal.id, itemId: sword, activityType: "attack", targetTokenIds: [bandit.id] });
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      const t = r?.targets?.find(x => x.name === bandit.name);
      ctx.log(`verdict: ${JSON.stringify(t ? { hit: t.hit, critical: t.critical, reason: t.reason } : null)}`);
      await pause(2000);
      return { t, damage: (await ctx.messagesSince(since)).find(m => m.type === "damage") ?? null };
    };
    const describe = damage => (damage?.rolls ?? []).map(r => `${r.formula}${r.options?.isCritical || r.isCritical ? " (crit)" : ""}`).join(" | ");
    const firstFormula = damage => String(damage?.rolls?.[0]?.formula ?? "");

    for ( const [label, maxDice, test] of [
      ["Max Dice off", false, f => /\b2d8\b/.test(f)],
      ["Max Dice on", true, f => /\b1d8\b/.test(f) && /\+\s*8\b/.test(f)]
    ] ) {
      const r = await dnd5e("criticalDamageMaxDice", maxDice);
      if ( label === "Max Dice off" ) ctx.log(`world value before the test: dnd5e.criticalDamageMaxDice=${r.before}`);
      const { t, damage } = await critHit();
      if ( !ctx.expect(t?.critical === true, `${label}: the hit is a Critical Hit`) ) continue;
      ctx.expect(!!damage, `${label}: a damage message`);
      ctx.expect(test(firstFormula(damage)), `${label}: damage formula ${describe(damage) || "none"}`);
      const errors = await ctx.clientErrors();
      ctx.expect(!errors.length, `${label}: no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
    }
  }
};
