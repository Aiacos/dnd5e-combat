/**
 * Simulated Vision (P1): the "who sees whom" facts set the roll's Advantage or Disadvantage.
 * Sorcerer and Zombie in the open: nothing. Invisible Zombie (the Sorcerer has no Blindsight):
 * "target unseen" → Disadvantage, and the Zombie still sees the Sorcerer. Blinded Zombie:
 * "attacker unseen" → Advantage. The conditions are removed at the end of the scenario.
 */
const MODULE_ID = "dnd5e-combat";

export default {
  name: "vision — non vu, invisible, aveuglé",

  async run(ctx) {
    const sorc = await ctx.token("Ensorceleur");
    const zombi = await ctx.token("Zombi");
    const hp0 = await ctx.hp(zombi);
    ctx.restore(() => ctx.setHp(zombi, hp0));
    const status = (id, active) => ctx.call("set-status", { tokenId: zombi.id, statusId: id, active });
    ctx.restore(() => status("invisible", false));
    ctx.restore(() => status("blinded", false));

    async function shoot(label) {
      const used = await ctx.use({ tokenId: sorc.id, identifier: "fire-bolt", activityType: "attack", targetTokenIds: [zombi.id] });
      await ctx.settle(used.usageMessageId);
      const attack = (await ctx.messagesSince(used.usageMessageId)).find(m => m.type === "attack");
      const mods = attack?.flags?.[MODULE_ID]?.modifiers ?? { advantage: [], disadvantage: [] };
      const list = side => (mods[side] ?? []).map(r => `${r.who}.${r.key}`);
      ctx.log(`${label}: advantage [${list("advantage").join(", ")}] disadvantage [${list("disadvantage").join(", ")}]`);
      return { advantage: list("advantage"), disadvantage: list("disadvantage") };
    }

    const open = await shoot("in the open");
    ctx.expect(!open.advantage.includes("attacker.unseen") && !open.disadvantage.includes("target.unseen"),
      "in the open: neither « attaquant non vu » nor « cible non vue »");

    await status("invisible", true);
    const invisible = await shoot("Zombi invisible");
    ctx.expect(invisible.disadvantage.includes("target.unseen"), "Zombi invisible: « cible non vue de l'attaquant » → Disadvantage");
    ctx.expect(!invisible.disadvantage.includes("target.invisible"), "the Invisible state no longer counts by itself (vision judges it)");
    ctx.expect(!invisible.advantage.includes("attacker.unseen"), "the invisible Zombi still sees the Ensorceleur: no Advantage");
    await status("invisible", false);

    await status("blinded", true);
    const blinded = await shoot("Zombi blinded");
    ctx.expect(blinded.advantage.includes("attacker.unseen"), "Zombi blinded: « attaquant non vu de la cible » → Advantage");
    ctx.expect(!blinded.advantage.includes("target.blinded"), "the Aveuglé state no longer counts by itself");
    await status("blinded", false);
  }
};
