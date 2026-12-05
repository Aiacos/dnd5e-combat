/**
 * Arcana Unleashed, bench campaign C4 (lot 9 6a, check 5): Boon of Erupting Spellpower, Spell Overload (`greatWeaponFighting`, spell
 * form: `spells: "slot"`, `uses`, `status: "prone"`).
 *  5a. Burning Hands (save spell) cast with a slot on the Bandit: the question comes before the damage roll; "Overload" — the damage roll
 *      carries `min3`, the boon's use is spent, the Bandit damaged falls Prone.
 *  5b. Chromatic Orb (spell attack) with a slot, the use given back: asked too, the damage roll carries `min3`.
 *  5c. Fire Bolt (cantrip): no question. Burning Hands with no use left: no question.
 * Great Weapon Fighting (the fighting style, same key) is not played here: its own scenarios cover it.
 * Arène de test: Magicien, Bandit. Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`.
 * Remis en état : items prêtés, emplacements, PV et À terre du Bandit.
 */
import { answerChoice, aun, available, buttonLike, lend, openDialogs, setSlots } from "../lib/arcana.mjs";

const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const OVERLOAD = "vVqhSmWBRTawJwTJ";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Arcana Unleashed C4 — Boon of Erupting Spellpower : dés min3 et À terre, seulement avec un emplacement",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Bandit"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien ou Bandit absent : non applicable"); return; }
    const mage = await ctx.token("Magicien");
    const bandit = await ctx.token("Bandit");
    const hp0 = await ctx.hp(bandit);
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args }))?.result;
    ctx.restore(async () => {
      await ctx.setHp(bandit, hp0?.value ?? hp0).catch(() => {});
      await ctx.call("set-status", { tokenId: bandit.id, statusId: "prone", active: false }).catch(() => {});
    });
    await setSlots(ctx, mage, { spell1: 4 });
    const boon = (await lend(ctx, mage, aun("feats", "aunBoonOfEruptin"))).itemId;
    const burning = (await lend(ctx, mage, PHB + "phbsplBurningHan")).itemId;
    const orb = (await lend(ctx, mage, PHB + "phbsplChromaticO")).itemId;
    const fireBolt = (await lend(ctx, mage, PHB + "phbsplFireBolt00")).itemId;
    const usesLeft = () => script(`const i = canvas.tokens.get(args.t)?.actor?.items.get(args.i); const a = i?.system.activities.get(args.a);
      return { item: i?.system.uses?.value ?? null, activity: a?.uses?.max ? a.uses.value : null };`, { t: mage.id, i: boon, a: OVERLOAD });
    const giveBack = () => ctx.refill(mage, boon);
    const prone = () => script(`return canvas.tokens.get(args.t)?.actor?.statuses.has("prone") ?? null;`, { t: bandit.id });

    /** Casts `spell`, answers the overload question with `answer` ("yes", "no", or null: none expected); what came. */
    const cast = async (itemId, activityType, answer) => {
      await ctx.setHp(bandit, 300);
      await ctx.call("set-status", { tokenId: bandit.id, statusId: "prone", active: false }).catch(() => {});
      const known = await openDialogs(ctx);
      const since = await ctx.lastMessageId();
      const area = (activityType === "save") ? { area: { shape: "rectangle", ...(await ctx.box(bandit)) } } : {};
      const usePromise = ctx.use({ tokenId: mage.id, itemId, activityType, targetTokenIds: [bandit.id], ...area }).catch(err => ({ error: err.message }));
      const asked = await answerChoice(ctx, /Erupting|overload/i, buttonLike(answer === "yes" ? /Overload/ : /Not this time/), { ms: 20000, known });
      const used = await usePromise;
      if ( used?.regionId ) ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: used.regionId }).catch(() => {}));
      if ( used?.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(3000);
      const msgs = await ctx.messagesSince(since);
      const damage = msgs.flatMap(m => (m.rolls ?? []).filter(r => r.options?.type || r.options?.types).map(r => r.formula));
      return { asked, damage, error: used?.error ?? null, prone: await prone(), hp: (await ctx.hp(bandit))?.value };
    };

    // 5a. Save spell with a slot.
    await giveBack();
    const u0 = await usesLeft();
    const a = await cast(burning, "save", "yes");
    const u1 = await usesLeft();
    ctx.log(`Burning Hands : ${JSON.stringify({ ...a, uses: [u0, u1] })}`);
    ctx.expect(!!a.asked, "sort à emplacement (sauvegarde) : la question est posée avant les dégâts");
    ctx.expect(a.damage.some(f => /min3/.test(f)), `les dés de dégâts portent min3 (${a.damage.join(" | ")})`);
    ctx.expect(((u0.activity ?? u0.item) - (u1.activity ?? u1.item)) === 1, `l'utilisation du don est dépensée (${JSON.stringify([u0, u1])})`);
    ctx.expect(a.prone === true, "le Bandit touché par les dégâts tombe À terre");

    // 5b. Spell attack with a slot.
    await giveBack();
    let b = null;
    for ( let n = 0; (n < 5) && !b?.damage?.length; n++ ) b = await cast(orb, "attack", "yes");
    ctx.log(`Chromatic Orb : ${JSON.stringify(b)}`);
    ctx.expect(!!b?.asked, "attaque de sort à emplacement : la question est posée");
    ctx.expect((b?.damage ?? []).some(f => /min3/.test(f)), `les dés de dégâts portent min3 (${(b?.damage ?? []).join(" | ")})`);

    // 5c. Cantrip; no use left.
    await giveBack();
    let c = null;
    for ( let n = 0; (n < 5) && !c?.damage?.length; n++ ) c = await cast(fireBolt, "attack", null);
    ctx.log(`Fire Bolt : ${JSON.stringify(c)}`);
    ctx.expect(!c?.asked, "tour de magie : pas de question");
    ctx.expect(!(c?.damage ?? []).some(f => /min3/.test(f)), "tour de magie : pas de min3");
    await script(`const i = canvas.tokens.get(args.t)?.actor?.items.get(args.i); const a = i?.system.activities.get(args.a);
      if ( a?.uses?.max ) await i.update({ ["system.activities." + args.a + ".uses.spent"]: a.uses.max });
      if ( i?.system.uses?.max ) await i.update({ "system.uses.spent": i.system.uses.max });`, { t: mage.id, i: boon, a: OVERLOAD });
    const d = await cast(burning, "save", null);
    ctx.log(`Burning Hands sans utilisation : ${JSON.stringify(d)}`);
    ctx.expect(!d.asked, "plus d'utilisation : pas de question");

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
