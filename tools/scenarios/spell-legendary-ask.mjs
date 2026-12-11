/**
 * Spells spec SPL-72 (§18.9): with the world setting `legendaryResistance` on "ask", a creature with Legendary Resistance that fails a
 * save against a spell makes the engine ask the GM. « Arène des refus », GM side: the Clerc des refus casts Sacred Flame (Dexterity save)
 * on the Mannequin, given two Legendary Resistances for the scenario; its d20 is forced to 1 (a sure failure).
 *  1. The question comes; "yes": the save becomes a success, one resistance spent, no damage.
 *  2. Again; "no": the save stays failed, nothing more spent, the damage goes through.
 *  3. Opposite, the setting on "never": no question, the failure stays.
 * The settings it reads (`legendaryResistance`, `combatWindowSeconds`, `combatWindowUnlimited`) are fixed and put back; so are the
 * Mannequin's resistances, Hit Points and effects.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const TITLE = /Legendary Resistance|Résistance légendaire/i;

export default {
  name: "spells spec — Legendary Resistance on \"ask\": the GM is asked after a failed save, yes spends one, no keeps the failure",
  scene: "Arène des refus",

  async run(ctx) {
    const cleric = await ctx.token("Clerc des refus");
    const dummy = await ctx.token("Mannequin des refus");
    const flame = await ctx.ensureItem(cleric, "Compendium.dnd-players-handbook.spells.Item.phbsplSacredFlam");

    for ( const [key, value] of [["legendaryResistance", "ask"], ["combatWindowSeconds", 30], ["combatWindowUnlimited", false]] ) {
      const was = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: was.before }).catch(() => {}));
    }
    const actor = async () => { const a = await ctx.call("get-actor", { actorId: dummy.actorId }); return a.actor ?? a; };
    const legres0 = (await actor()).system?.resources?.legres ?? { max: 0, spent: 0 };
    const hp0 = await ctx.hp(dummy);
    const effects0 = new Set((await ctx.effects(dummy)).map(e => e._id ?? e.id));
    ctx.restore(async () => {
      await ctx.call("update-actor", { actorId: dummy.actorId, actorData: { "system.resources.legres.max": legres0.max ?? 0,
        "system.resources.legres.spent": legres0.spent ?? 0 } }).catch(() => {});
      await ctx.setHp(dummy, hp0);
      for ( const e of (await ctx.effects(dummy)).filter(e => !effects0.has(e._id ?? e.id)) ) {
        await ctx.call("remove-embedded-effect", { documentType: "Actor", id: dummy.actorId, effectId: e._id ?? e.id }).catch(() => {});
      }
    });
    await ctx.call("update-actor", { actorId: dummy.actorId, actorData: { "system.resources.legres.max": 2, "system.resources.legres.spent": 0 } });
    const spent = async () => (await actor()).system?.resources?.legres?.spent ?? 0;

    const question = async ms => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 1000 }).catch(() => null);
        const d = (r?.windows ?? []).find(w => TITLE.test(w.title ?? ""));
        if ( d ) return d;
      }
      return null;
    };
    ctx.restore(async () => { const d = await question(300); if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "no" }).catch(() => {}); });

    /** Sacred Flame on the Mannequin, its save forced to a natural 1; `answer` given to the question if one comes. */
    const cast = async answer => {
      await ctx.setHp(dummy, 999);
      await ctx.engine("rigD20", { face: 1, count: 1 });
      const using = ctx.use({ tokenId: cleric.id, itemId: flame, activityType: "save", targetTokenIds: [dummy.id], consume: false });
      const asked = await question(answer ? 12000 : 5000);
      if ( asked ) await ctx.call("answer-dialog", { id: asked.id, button: answer ?? "no" });
      const used = await using;
      const r = used?.usageMessageId ? await ctx.settle(used.usageMessageId, { timeoutMs: 40000 }).catch(() => null) : null;
      await pause(1500);
      const target = r?.targets?.find(t => String(t.token ?? "").endsWith(dummy.id)) ?? null;
      return { asked, save: target?.save ?? null, lost: 999 - (await ctx.hp(dummy)) };
    };

    // 1. "yes".
    const yes = await cast("yes");
    ctx.expect(!!yes.asked, `failed save: the GM is asked (${yes.asked?.title ?? "no question"})`);
    ctx.expect(yes.save?.success === true && yes.save?.resisted === true, `"yes": the failure becomes a success (${JSON.stringify(yes.save)})`);
    ctx.expect((await spent()) === 1, `"yes": one resistance spent (${await spent()})`);
    ctx.expect(yes.lost === 0, `"yes": no damage (${yes.lost})`);

    // 2. "no".
    const no = await cast("no");
    ctx.expect(!!no.asked, "failed again: the GM is asked again");
    ctx.expect(no.save?.success === false, `"no": the save stays failed (${JSON.stringify(no.save)})`);
    ctx.expect((await spent()) === 1, `"no": nothing more spent (${await spent()})`);
    ctx.expect(no.lost > 0, `"no": the damage goes through (${no.lost})`);

    // 3. Opposite: "never", no question.
    await ctx.engine("setting", { key: "legendaryResistance", value: "never" });
    const never = await cast(null);
    ctx.expect(!never.asked, `"never": no question (${never.asked?.title ?? "none"})`);
    ctx.expect(never.save?.success === false && (await spent()) === 1, `"never": the failure stays, nothing spent (${JSON.stringify(never.save)})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
