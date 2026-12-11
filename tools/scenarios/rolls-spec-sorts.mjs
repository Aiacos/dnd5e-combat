/**
 * ROLLS spec (prive/specs/ROLLS.md), « Arène des sorts », GM side:
 *  1. ROL-50, the opposite case: Enthralling Speech on the Cible with no combat — the Cible is not fought, so it rolls its save
 *     (no automatic success).
 *  2. ROL-38, Magical Ambush: the Lanceur carries a feature with the identifier `magical-ambush` (lent for the scenario, a plain
 *     feat: the engine reads only the identifier) and casts Sacred Flame on the Cible — visible first: a plain save; Invisible:
 *     the save is rolled with Disadvantage (two d20 keeping the lower).
 * Effects, statuses and lent items taken off at the end.
 */
const MODULE_ID = "dnd5e-combat";
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const AMBUSH = "magical-ambush";
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "rolls spec — spells: Enthralling Speech on a creature not fought, Magical Ambush",
  scene: "Arène des sorts",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( ["Lanceur", "Cible"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Lanceur and Cible required: not applicable"); return; }
    const caster = await ctx.token("Lanceur");
    const target = await ctx.token("Cible");
    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before })); return r; };
    await setting("successAtCost", false);
    await setting("heroicInspiration", "off");
    await setting("legendaryResistance", "never");
    await setting("npcSaveChoice", "best");
    const hp0 = await ctx.hp(target);
    ctx.restore(() => ctx.setHp(target, hp0));
    const targetOf = r => r?.targets?.find(x => x.name === "Cible") ?? null;
    const atWill = { system: { method: "atwill" } };
    const part = async (name, fn) => {
      try { await fn(); } catch ( err ) { ctx.expect(false, `${name}: ${err.message}`); }
      await pause(800);
    };
    const saveRoll = async since => {
      for ( let i = 0; i < 20; i++ ) {
        const roll = (await ctx.messagesSince(since)).filter(m => m.type === "save").flatMap(m => m.rolls ?? [])[0];
        if ( roll ) return roll;
        await pause(500);
      }
      return null;
    };

    await part("ROL-50", async () => {
      const combats = await ctx.call("run-script", { code: `return game.combats.filter(c => c.started && c.combatants.some(k => k.tokenId === ${JSON.stringify(target.id)})).length;` });
      if ( !ctx.expect(!combats?.result, `ROL-50: the Cible is in no combat (${combats?.result})`) ) return;
      await ctx.ensureItem(caster, `${PHB}phbsplEnthrall00`, atWill);
      ctx.restore(() => ctx.removeEffectsFrom(target, "enthrall").catch(() => {}));
      const u = await ctx.use({ tokenId: caster.id, identifier: "enthrall", targetTokenIds: [target.id] });
      const r = await ctx.settle(u.usageMessageId).catch(() => null);
      const save = targetOf(r)?.save;
      ctx.expect(!!save && (save.auto !== "fighting") && Number.isFinite(save.total), `ROL-50: not fought, the Cible rolls its save (${JSON.stringify(save)})`);
      await ctx.removeEffectsFrom(target, "enthrall").catch(() => {});
    });

    await part("ROL-38", async () => {
      const flame = await ctx.ensureItem(caster, `${PHB}phbsplSacredFlam`, atWill);
      const itemData = { name: "Test: Magical Ambush", type: "feat", img: "icons/svg/upgrade.svg", system: { identifier: AMBUSH } };
      await ctx.call("upsert-actor-item", { actorId: caster.actorId, itemData, match: { path: "system.identifier", value: AMBUSH } });
      const lent = await ctx.itemId(caster.id, AMBUSH);
      ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: caster.actorId, itemId: lent }).catch(() => {}));
      ctx.restore(() => ctx.call("set-status", { tokenId: caster.id, statusId: "invisible", active: false }).catch(() => {}));
      const cast = async () => {
        const since = await ctx.lastMessageId();
        const u = await ctx.use({ tokenId: caster.id, itemId: flame, targetTokenIds: [target.id] });
        await ctx.settle(u.usageMessageId, { timeoutMs: 30000 });
        const roll = await saveRoll(since);
        await ctx.setHp(target, hp0);
        return String(roll?.formula ?? "");
      };
      await ctx.call("set-status", { tokenId: caster.id, statusId: "invisible", active: false });
      await pause(500);
      const seen = await cast();
      ctx.expect(seen && !/kl|dis/.test(seen), `ROL-38: the Lanceur seen — a plain save (${seen || "no save roll"})`);
      await ctx.call("set-status", { tokenId: caster.id, statusId: "invisible", active: true });
      await pause(800);
      const hidden = await cast();
      ctx.expect(/kl|dis/.test(hidden), `ROL-38: the Lanceur Invisible with Magical Ambush — the save has Disadvantage (${hidden || "no save roll"})`);
      await ctx.call("set-status", { tokenId: caster.id, statusId: "invisible", active: false });
    });

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
