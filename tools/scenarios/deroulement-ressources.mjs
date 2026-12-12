/**
 * Turn spec TRN-64 (§417, §410): in "Notice" and "Off" (`refusalMode`), a use whose resource is missing goes without a window, and the
 * missing resource is still not spent. "Arène des refus" (`node tools/arene-refus.mjs`).
 *  1. Notice: the Mage with no 1st-level slot casts Mage Armor on himself: no window, the card goes, marked, slots stay at 0; the
 *     Guerrier with no use of Second Wind: the card goes, uses stay spent.
 *  2. Off: the same Mage Armor: no window, the card goes, unmarked, slots stay at 0.
 *  3. Opposite: Notice, one slot left: Mage Armor goes and spends it (nothing is missing, nothing is withheld).
 * The setting, slots, preparation and uses are put back.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Action impossible, Notice and Off: a missing resource is still not spent",
  scene: "Arène des refus",

  async run(ctx) {
    const mage = await ctx.token("Mage des refus");
    const fighter = await ctx.token("Guerrier des refus");
    const actorIdOf = async t => (await ctx.call("get-scene-object", { type: "Token", objectId: t.id })).data.actorId;
    const mageId = await actorIdOf(mage);
    const fighterId = await actorIdOf(fighter);
    const armor = await ctx.itemId(mage.id, "mage-armor");
    const wind = await ctx.itemId(fighter.id, "second-wind");
    const actor = id => ctx.call("get-actor", { actorId: id });
    const itemOf = async (id, itemId) => ((await actor(id)).items ?? []).find(i => i._id === itemId);
    const slotsLeft = async () => (await actor(mageId)).system?.spells?.spell1?.value;

    const slots = (await actor(mageId)).system?.spells?.spell1 ?? {};
    const spent = (await itemOf(fighterId, wind))?.system?.uses?.spent ?? 0;
    const modeBefore = (await ctx.engine("setting", { key: "refusalMode" }))?.now ?? "level";
    const mode = value => ctx.engine("setting", { key: "refusalMode", value });
    ctx.restore(() => mode(modeBefore));
    ctx.restore(async () => {
      await ctx.call("update-actor", { actorId: mageId, actorData: { "system.spells.spell1.value": slots.value ?? slots.max ?? 2 } }).catch(() => {});
      await ctx.call("upsert-actor-item", { actorId: fighterId, itemData: { "system.uses.spent": spent }, match: { path: "_id", value: wind } }).catch(() => {});
    });
    ctx.restore(() => ctx.removeEffectsNamed(mage, /Mage Armor|Armure du mage/i));

    const legality = async (name, ms) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 1000 }).catch(() => null);
        const d = (r?.windows ?? []).find(w => (w.title ?? "").endsWith(` — ${name}`));
        if ( d ) return d;
      }
      return null;
    };
    /** Uses the activity with its resource consumed; any legality window found is answered "cancel" and returned. */
    const attempt = async (token, itemId, activityType) => {
      const since = await ctx.lastMessageId();
      await ctx.call("use-activity", { tokenId: token.id, itemId, activityType, configure: false, consume: true,
        targetTokenIds: [token.id], usageConfig: { [MODULE_ID]: { autoReact: "none" } } });
      const dialog = await legality(token.name, 3000);
      if ( dialog ) await ctx.call("answer-dialog", { id: dialog.id, button: "cancel" });
      await pause(2500);
      const card = (await ctx.messagesSince(since)).find(m => m.type === "usage");
      return { dialog, card, marked: !!card?.flags?.[MODULE_ID]?.overridden?.length };
    };

    // 1. Notice.
    await mode("notice");
    await ctx.call("update-actor", { actorId: mageId, actorData: { "system.spells.spell1.value": 0 } });
    let r = await attempt(mage, armor, "utility");
    ctx.expect(!r.dialog && !!r.card && r.marked, `notice, no slot: no window, the card goes, marked (window ${!!r.dialog}, card ${!!r.card}, marked ${r.marked})`);
    ctx.expect((await slotsLeft()) === 0, `notice: no slot spent (${await slotsLeft()})`);
    const max = Number((await itemOf(fighterId, wind))?.system?.uses?.max) || 2;
    await ctx.call("upsert-actor-item", { actorId: fighterId, itemData: { "system.uses.spent": max }, match: { path: "_id", value: wind } });
    r = await attempt(fighter, wind, "heal");
    ctx.expect(!r.dialog && !!r.card && r.marked, `notice, no use of Second Wind: no window, the card goes, marked (window ${!!r.dialog}, card ${!!r.card})`);
    const nowSpent = Number((await itemOf(fighterId, wind))?.system?.uses?.spent);
    ctx.expect(nowSpent === max, `notice: no use spent beyond the empty pool (${nowSpent} / ${max})`);

    // 2. Off.
    await mode("off");
    await ctx.removeEffectsNamed(mage, /Mage Armor|Armure du mage/i);
    r = await attempt(mage, armor, "utility");
    ctx.expect(!r.dialog && !!r.card && !r.marked, `off, no slot: no window, the card goes, unmarked (window ${!!r.dialog}, card ${!!r.card}, marked ${r.marked})`);
    ctx.expect((await slotsLeft()) === 0, `off: no slot spent (${await slotsLeft()})`);

    // 3. Opposite: the resource is there, it is spent.
    await mode("notice");
    await ctx.removeEffectsNamed(mage, /Mage Armor|Armure du mage/i);
    await ctx.call("update-actor", { actorId: mageId, actorData: { "system.spells.spell1.value": 1 } });
    r = await attempt(mage, armor, "utility");
    ctx.expect(!!r.card && !r.marked, `notice, one slot: the card goes, nothing forced (card ${!!r.card}, marked ${r.marked})`);
    ctx.expect((await slotsLeft()) === 0, `the slot that was there is spent (${await slotsLeft()})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
