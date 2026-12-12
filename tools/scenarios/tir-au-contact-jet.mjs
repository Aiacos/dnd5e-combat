/**
 * Discord (Hazuma81, 2026-12-02): a ranged spell attack made next to an enemy. The card said « Disadvantage: ranged attack in close
 * combat », but the roll looked like a normal one. The Sorcerer casts Fire Bolt at the Zombie standing next to him:
 *  - the engine decides the close-combat Disadvantage (`situation.closeCombat`);
 *  - dnd5e rolls it: two d20, the lower kept (`advantageMode` -1);
 *  - the card shows both dice.
 * Positions are put back at the end.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "tir au contact — the close-combat Disadvantage is the one rolled",

  async run(ctx) {
    const sorc = await ctx.token("Ensorceleur");
    const zombi = await ctx.token("Zombi");
    const hp0 = await ctx.hp(zombi);
    ctx.restore(() => ctx.setHp(zombi, hp0));
    const rows = await ctx.engine("setting", { key: "chatRows", value: false });
    ctx.restore(() => ctx.engine("setting", { key: "chatRows", value: rows.before }));

    const grid = await ctx.gridSize();
    const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: sorc.id });
    await ctx.stage({ tokens: { Zombi: [data.x + grid, data.y] } });
    await pause(800);

    const used = await ctx.use({ tokenId: sorc.id, identifier: "fire-bolt", activityType: "attack", targetTokenIds: [zombi.id] });
    await ctx.settle(used.usageMessageId);
    await pause(1500);
    const attack = (await ctx.messagesSince(used.usageMessageId)).find(m => m.type === "attack");
    const roll = attack?.rolls?.[0] ?? null;
    const mods = attack?.flags?.[MODULE_ID]?.modifiers ?? { advantage: [], disadvantage: [] };
    const list = side => (mods[side] ?? []).map(r => `${r.who}.${r.key}`);
    const cards = await ctx.engine("chatCards", { count: 12 });
    const line = cards.find(c => c.id === used.usageMessageId)?.rolls?.[0] ?? "";
    ctx.log(`mode ${roll?.options?.advantageMode} · ${roll?.formula} · options ${JSON.stringify({ a: roll?.options?.advantage, d: roll?.options?.disadvantage })} · card « ${line} »`);

    ctx.expect(list("disadvantage").includes("situation.closeCombat") && !list("advantage").length,
      `close combat: Disadvantage decided (${list("disadvantage").join(", ") || "none"}; advantage ${list("advantage").join(", ") || "none"})`);
    ctx.expect(roll?.options?.advantageMode === -1 && /^2d20(kl|dis)/.test(roll?.formula ?? ""),
      `rolled with Disadvantage: two d20, lower kept (mode ${roll?.options?.advantageMode}, ${roll?.formula})`);
    const dice = (line.match(/\(([^)]*)\)/)?.[1] ?? "").replace(/d20/g, "").match(/\d+/g) ?? [];
    ctx.expect(dice.length === 2, `the card shows both d20 (« ${line} »)`);
  }
};
