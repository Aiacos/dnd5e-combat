/**
 * ROLLS spec (prive/specs/ROLLS.md), ROL-69 on a saving throw, « Arène de test », GM side (no player connected: the question opens on
 * the GM's client). The Guerrier has Heroic Inspiration; the Magicien's Sacred Flame targets him. The GM rerolls the d20 of the
 * Guerrier's save:
 *  - a reroll card is posted, spoken by the Guerrier (his own card), with the old and the new d20;
 *  - the save message keeps its first total (not rewritten);
 *  - the verdict follows the new total: resolution total = first total − old d20 + new d20, success ⇔ total ≥ DC;
 *  - the Inspiration is spent.
 * The wait for the 3D dice is not played: the bench turns Dice So Nice off.
 * `heroicInspiration` (this client) fixed on « every roll » and put back; Inspiration and Hit Points put back.
 */
const MODULE_ID = "dnd5e-combat";
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "rolls spec — Heroic Inspiration on a saving throw: its own card, the save message kept, the verdict on the new total",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( ["Magicien", "Guerrier"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Magicien and Guerrier required: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const fighter = await ctx.token("Guerrier");
    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before }).catch(() => {})); return r; };
    await setting("heroicInspiration", "on");
    await setting("successAtCost", false);
    const hp0 = await ctx.hp(fighter);
    ctx.restore(() => ctx.setHp(fighter, hp0));
    const inspired = async () => !!(await ctx.call("get-actor", { actorId: fighter.actorId }))?.system?.attributes?.inspiration;
    const was = await inspired();
    const setInspiration = on => ctx.call("update-actor", { actorId: fighter.actorId, actorData: { "system.attributes.inspiration": on } });
    ctx.restore(() => setInspiration(was));
    const flame = await ctx.ensureItem(mage, `${PHB}phbsplSacredFlam`, { system: { method: "atwill" } });

    await setInspiration(true);
    const ids = (await ctx.call("list-dialogs", {})).windows.map(w => w.id);
    const since = await ctx.lastMessageId();
    const u = await ctx.use({ tokenId: mage.id, itemId: flame, targetTokenIds: [fighter.id] });
    let seen = null;
    for ( const stop = Date.now() + 15000; !seen && (Date.now() < stop); ) {
      const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: ids, waitMs: 1500, details: true }).catch(() => null);
      for ( const d of r?.windows ?? [] ) {
        if ( !/h[ée]ro[iï]que|Heroic/i.test(`${d.title ?? ""} ${d.content ?? d.text ?? ""}`) ) continue;
        const b = (d.buttons ?? []).find(x => /^\d+$/.test(x.label ?? ""));
        if ( b ) await ctx.call("answer-dialog", { id: d.id, button: b.action ?? b.label }).catch(() => {});
        seen = { buttons: (d.buttons ?? []).map(x => x.label) };
      }
    }
    if ( !ctx.expect(!!seen, `ROL-69: the heroic question opens after the save${seen ? ` (${seen.buttons.join(" / ")})` : ""}`) ) return;
    const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 });
    await pause(1500);
    const msgs = await ctx.messagesSince(since);
    const saveMsg = msgs.find(m => m.type === "save");
    const first = saveMsg?.rolls?.[0];
    const cardMsg = msgs.find(m => m.flags?.[MODULE_ID]?.heroic?.kind === "d20");
    const card = cardMsg?.flags?.[MODULE_ID]?.heroic;
    ctx.expect(!!card, `ROL-69: a reroll card (d20 ${card?.old} → ${card?.new})`);
    const speaker = cardMsg?.speaker?.alias ?? cardMsg?.alias ?? null;
    const actorOf = cardMsg?.speaker?.actor ?? null;
    ctx.expect((speaker === fighter.name) || (actorOf === fighter.actorId), `ROL-69: the card is the Guerrier's own (${speaker ?? actorOf})`);
    ctx.expect(!!saveMsg && (cardMsg?.id !== saveMsg.id), "ROL-69: the reroll is a new message, not the save message");
    const now = saveMsg ? await ctx.call("run-script", { code: `return game.messages.get(${JSON.stringify(saveMsg.id)})?.rolls?.[0]?.total ?? null;` }) : null;
    ctx.expect(Number.isFinite(first?.total) && (now?.result === first.total), `ROL-69: the save message keeps its first total (${first?.total} → ${now?.result})`);
    const t = r?.targets?.find(x => x.name === fighter.name);
    const expected = (card && Number.isFinite(first?.total)) ? first.total - card.old + card.new : NaN;
    ctx.expect(t?.save?.total === expected, `ROL-69: the verdict uses the new total (${first?.total} − ${card?.old} + ${card?.new} = ${expected}; resolution ${t?.save?.total})`);
    const dc = r?.plan?.save?.dc;
    ctx.expect(Number.isFinite(dc) && (t?.save?.success === (t?.save?.total >= dc)), `ROL-69: success ⇔ total ≥ DC (${t?.save?.total} vs ${dc}: ${t?.save?.success})`);
    ctx.expect(!(await inspired()), "ROL-69: the Inspiration is spent");

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
