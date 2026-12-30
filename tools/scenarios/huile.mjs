/**
 * Oil (SPEC §54). Item lent from the Player's Handbook compendium.
 *  1. The Wizard throws a vial at the Zombi until a failed save: "Covered in oil" (1 minute).
 *  2. Bludgeoning damage: the oil does not ignite, the mark stays.
 *  3. Fire damage: 5 extra fire damage, announced in the chat, the mark drops.
 * Restores HP and effects; removes the lent item.
 */
import { RESTORED_KEEP } from "../lib/stages.mjs";

const OIL = "Compendium.dnd-players-handbook.equipment.Item.8dJcpxveaFEzjK5C";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "huile — couvert d'huile, puis le feu l'enflamme",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( ["Magicien", "Zombi"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Magicien and Zombi required: not applicable"); return; }
    const packs = await ctx.call("list-compendiums", {}).catch(() => null);
    if ( !JSON.stringify(packs ?? "").includes("dnd-players-handbook.equipment") ) { ctx.log("Player's Handbook missing: not applicable"); return; }
    await ctx.stage(RESTORED_KEEP);
    const mage = await ctx.token("Magicien");
    const zombi = await ctx.token("Zombi");
    const hp0 = await ctx.hp(zombi);
    const oiled = async () => (await ctx.effects(zombi)).filter(e => e.flags?.["dnd5e-combat"]?.mark === "oiled");
    const clear = async () => {
      for ( const e of await oiled() ) await ctx.call("remove-embedded-effect", { documentType: "Token", id: zombi.id, effectId: e._id ?? e.id }).catch(() => {});
    };
    ctx.restore(async () => { await clear(); if ( hp0 !== null ) await ctx.setHp(zombi, hp0); });

    const oil = await ctx.ensureItem(mage, OIL);
    let covered = false;
    for ( let i = 0; (i < 20) && !covered; i++ ) {
      await clear();
      const used = await ctx.use({ tokenId: mage.id, itemId: oil, activityType: "save", targetTokenIds: [zombi.id] });
      const r = await ctx.settle(used.usageMessageId, { timeoutMs: 45000 });
      const save = r.targets.find(t => t.name === "Zombi")?.save;
      await pause(1500);
      if ( save?.success === false ) covered = (await oiled()).length === 1;
      else if ( save?.success ) ctx.expect(!(await oiled()).length, `save succeeded (${save.total}): no oil`);
    }
    if ( !ctx.expect(covered, "save failed: the Zombi is covered in oil (20 tries at most)") ) return;
    const mark = (await oiled())[0];
    ctx.expect((mark.duration?.seconds ?? mark.duration?.value) === 60, `the oil dries after 1 minute (${JSON.stringify(mark.duration)})`);

    await ctx.setHp(zombi, hp0);
    await ctx.engine("hurt", { tokenId: zombi.id, amount: 3, type: "bludgeoning" });
    await pause(2000);
    ctx.expect(((await ctx.hp(zombi)) === hp0 - 3) && ((await oiled()).length === 1), `bludgeoning damage: 3 HP, the oil does not ignite (${hp0} → ${await ctx.hp(zombi)})`);

    await ctx.setHp(zombi, hp0);
    const since = await ctx.lastMessageId();
    await ctx.engine("hurt", { tokenId: zombi.id, amount: 3, type: "fire" });
    await pause(2500);
    const hp = await ctx.hp(zombi);
    ctx.expect(hp === hp0 - 8, `fire damage: 3 + 5 from the burning oil (${hp0} → ${hp})`);
    ctx.expect(!(await oiled()).length, "the oil has burned: the mark drops");
    ctx.expect((await ctx.messagesSince(since)).some(m => m.flags?.["dnd5e-combat"]?.oilBurns), "announced in chat");
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
