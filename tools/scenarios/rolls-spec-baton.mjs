/**
 * ROLLS spec (prive/specs/ROLLS.md), ROL-58, « Arène de test », GM side, in a combat. The Guerrier carries a Staff of Charming (Dungeon
 * Master's Guide, lent equipped and attuned); the Magicien casts Charm Person on him alone, the Guerrier's d20 rigged to 1. The GM is
 * asked whether the staff turns the failed save into a success (Resist Enchantment); answered yes:
 *  - the save counts as a success;
 *  - the property's own use is spent (once until the next dawn), the staff's charges are unchanged, the Reaction is unchanged;
 *  - opposite: a second failed save before dawn is not offered the property (no question, the save stays failed).
 * Not applicable without the premium module. Effects, statuses, items and the combat put back.
 */
const RESIST = "tEk1wNWngqDYOgOB";
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "rolls spec — Staff of Charming: a failed save against an Enchantment spell turned into a success, once until dawn, no charge, no Reaction",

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
      return { charges: item?.system?.uses?.spent ?? null, resist: item?.system?.activities?.[RESIST]?.uses?.spent ?? null };
    };
    await ctx.startCombat([mage, fighter]);
    await pause(1000);
    const before = await staffState();
    const reaction0 = (await ctx.engine("budget", { tokenId: fighter.id }))?.reaction;
    /** Charm Person on the Guerrier, his d20 rigged to 1: the staff's question (answered "Succeed" if `resist`), and his save. */
    const charmOnce = async resist => {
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
          const keep = (d.buttons ?? []).find(x => x !== b);
          await ctx.call("answer-dialog", { id: d.id, button: resist ? (b.action ?? b.label) : (keep?.action ?? keep?.label) });
        }
        if ( !resist && (Date.now() > stop - 8000) ) break;   // the opposite: no question within 12 s is enough
      }
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 });
      await pause(1500);
      return { asked, save: r?.targets?.find(x => x.name === fighter.name)?.save };
    };

    const first = await charmOnce(true);
    ctx.expect(!!first.asked, `ROL-58: the GM is asked whether the staff resists (${first.asked?.join(" / ") ?? "no question"})`);
    ctx.expect(first.save?.success === true, `ROL-58: the failed save counts as a success (${JSON.stringify(first.save)})`);
    const after = await staffState();
    ctx.expect(((after.resist ?? 0) - (before.resist ?? 0)) === 1, `ROL-58: the property's own use is spent (${before.resist} → ${after.resist})`);
    ctx.expect(after.charges === before.charges, `ROL-58: the staff's charges are unchanged (${before.charges} → ${after.charges})`);
    const reaction = (await ctx.engine("budget", { tokenId: fighter.id }))?.reaction;
    ctx.expect(Number.isFinite(reaction0) && (reaction === reaction0), `ROL-58: the Guerrier's Reaction is unchanged (${reaction0} → ${reaction})`);

    await ctx.removeEffectsFrom(fighter, "charm-person").catch(() => {});
    await ctx.removeStatusEffects(fighter, "charmed").catch(() => {});
    const second = await charmOnce(false);
    ctx.expect(!second.asked, `ROL-58: opposite — a second failed save before dawn: no question (${second.asked?.join(" / ") ?? "none"})`);
    ctx.expect(second.save?.success === false, `ROL-58: opposite — the second save stays failed (${JSON.stringify(second.save)})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
