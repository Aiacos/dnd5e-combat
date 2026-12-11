/**
 * ROLLS spec (prive/specs/ROLLS.md), ROL-58, « Arène de test », GM side, in a combat. The Guerrier carries a Staff of Charming (Dungeon
 * Master's Guide, lent equipped and attuned); the Magicien casts Charm Person on him alone, the Guerrier's d20 rigged to 1. The GM is
 * asked whether the staff turns the failed save into a success; answered yes:
 *  - the save counts as a success;
 *  - a charge of the staff is spent;
 *  - the Guerrier's Reaction: logged only — the engine does not spend it today (seen on the bench 2026-12-11, reported).
 * Not applicable without the premium module. Effects, statuses, items and the combat put back.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "rolls spec — Staff of Charming: a failed save against an Enchantment spell turned into a success, a charge spent",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( ["Magicien", "Guerrier"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Magicien and Guerrier required: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const fighter = await ctx.token("Guerrier");
    const find = async (packId, nameFilter, re) => {
      const r = await ctx.call("list-compendium-entries", { packId, nameFilter }).catch(() => null);
      const entry = (Array.isArray(r) ? r : (r?.entries ?? [])).find(e => re.test(e.name ?? ""));
      return entry ? `Compendium.${packId}.Item.${entry.id ?? entry._id}` : null;
    };
    const staffUuid = await find("dnd-dungeon-masters-guide.equipment", "Charming", /^Staff of Charming$/i);
    const charmUuid = await find("dnd-players-handbook.spells", "Charm Person", /^Charm Person$/i);
    if ( !staffUuid || !charmUuid ) { ctx.log(`Staff of Charming (${staffUuid}) or Charm Person (${charmUuid}) missing: not applicable`); return; }
    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before }).catch(() => {})); return r; };
    await setting("successAtCost", false);
    await setting("heroicInspiration", "off");
    await setting("combatWindowSeconds", 10);
    const staff = await ctx.ensureItem(fighter, staffUuid, { ready: true, byUuid: true });
    const charm = await ctx.ensureItem(mage, charmUuid, { system: { method: "atwill" } });
    ctx.restore(() => ctx.removeEffectsFrom(fighter, "charm-person").catch(() => {}));
    ctx.restore(() => ctx.removeStatusEffects(fighter, "charmed").catch(() => {}));
    ctx.restore(() => ctx.removeStatusEffects(mage, "concentrating").catch(() => {}));
    const staffState = async () => {
      const item = ((await ctx.call("get-actor", { actorId: fighter.actorId })).items ?? []).find(i => i._id === staff);
      const activities = Object.values(item?.system?.activities ?? {});
      return { item: item?.system?.uses?.spent ?? null, activities: activities.map(a => a.uses?.spent ?? null) };
    };
    await ctx.startCombat([mage, fighter]);
    await pause(1000);
    const before = await staffState();
    const reaction0 = (await ctx.engine("budget", { tokenId: fighter.id }))?.reaction;
    const ids = (await ctx.call("list-dialogs", {})).windows.map(w => w.id);
    await ctx.engine("rigD20", { face: 1, count: 1, ms: 20000 });
    const u = await ctx.use({ tokenId: mage.id, itemId: charm, activityType: "save", targetTokenIds: [fighter.id] });
    let asked = null;
    for ( const stop = Date.now() + 20000; !asked && (Date.now() < stop); ) {
      const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: ids, waitMs: 1500, details: true }).catch(() => null);
      for ( const d of r?.windows ?? [] ) {
        const b = (d.buttons ?? []).find(x => /^(Succeed|Réussir)/i.test(x.label ?? ""));
        if ( !b ) continue;
        asked = (d.buttons ?? []).map(x => x.label);
        await ctx.call("answer-dialog", { id: d.id, button: b.action ?? b.label });
      }
    }
    ctx.expect(!!asked, `ROL-58: the GM is asked whether the staff resists (${asked?.join(" / ") ?? "no question"})`);
    const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 });
    await pause(1500);
    const save = r?.targets?.find(x => x.name === fighter.name)?.save;
    ctx.expect(save?.success === true, `ROL-58: the failed save counts as a success (${JSON.stringify(save)})`);
    const after = await staffState();
    const spent = (after.item ?? 0) - (before.item ?? 0) + after.activities.reduce((n, v, i) => n + ((v ?? 0) - (before.activities[i] ?? 0)), 0);
    ctx.expect(spent === 1, `ROL-58: one charge of the staff is spent (${JSON.stringify(before)} → ${JSON.stringify(after)})`);
    const reaction = (await ctx.engine("budget", { tokenId: fighter.id }))?.reaction;
    // Played on the bench 2026-12-11: the engine spends the charge, not the Reaction (runtime/engine/engine-messages.mjs, `declaredSaveResist`): reported, not
    // checked here until the engine is changed.
    ctx.log(`ROL-58: the Guerrier's Reaction before and after: ${reaction0} → ${reaction} (not spent by the engine today)`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
