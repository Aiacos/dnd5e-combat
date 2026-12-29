/**
 * Arcana Unleashed, bench campaign C4 (theme E, check 25; lot 9 § 4): Prismatic Rune — does the conversion really change the
 * spell's damage type? Its five enchantments (`Prismatic Conversion`, remote profiles `…REMOTE`) override `system.damage.types` on
 * the spell, a field dnd5e 6 spells no longer have (the damage is in the activities).
 *  25a. The rune's activity is used: one charge spent.
 *  25b. Its Cold profile is put on Burning Hands (as dnd5e does when the enchantment is dropped on the spell): the enchantment
 *  carries its
 *       profile, the spell's damage parts read cold.
 *  25c. Burning Hands cast on the Bandit: the damage roll on the card is cold, not fire.
 *  25d. After the casting, the enchantment is removed from the spell (`enchantmentSpent`, runtime/items/spent-enchantments.mjs —
 *  the data's
 *       note says so; user's decision 2026-12-05).
 * Arène de test: Magicien, Bandit. Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`.
 * Restored: lent items, the Bandit's HP.
 */
import { aun, available, lend, readItem } from "../lib/arcana.mjs";

const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const CONVERSION = "LQDk66adGiIYcP00";
const COLD = "dYsRUqPmZzREMOTE";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Arcana Unleashed C4 — Prismatic Rune : la conversion change le type des dégâts du sort",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Bandit"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien ou Bandit absent : non applicable"); return; }
    const mage = await ctx.token("Magicien");
    const bandit = await ctx.token("Bandit");
    const hp0 = await ctx.hp(bandit);
    ctx.restore(() => ctx.setHp(bandit, hp0?.value ?? hp0).catch(() => {}));
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args }))?.result;

    const rune = (await lend(ctx, mage, aun("items", "aunPrismaticRu9x"), { ready: true })).itemId;
    const burning = (await lend(ctx, mage, PHB + "phbsplBurningHan")).itemId;
    const spent0 = (await readItem(ctx, mage, rune))?.uses?.spent ?? 0;
    // 25a. The rune's activity: a charge.
    const used = await ctx.use({ tokenId: mage.id, itemId: rune, activityId: CONVERSION, consume: true }).catch(err => ({ error: err.message }));
    await pause(1500);
    const spent1 = (await readItem(ctx, mage, rune))?.uses?.spent ?? 0;
    ctx.log(`Prismatic Conversion utilisée : ${JSON.stringify({ card: used?.usageMessageId ?? null, error: used?.error, charges: [spent0, spent1] })}`);
    ctx.expect(spent1 === spent0 + 1, `une charge de la rune dépensée (${spent0} → ${spent1})`);
    // 25b. The Cold profile on the spell.
    const put = await ctx.engine("enchant", { tokenId: mage.id, itemId: rune, activityId: CONVERSION, targetItemId: burning, profile: COLD });
    await pause(1000);
    const spell = await script(`const s = canvas.tokens.get(args.t)?.actor?.items.get(args.i);
      return { name: s?.name, enchant: s?.effects.map(e => ({ id: e.id, profile: e.getFlag("dnd5e", "enchantmentProfile"), active: e.active })),
        parts: [...(s?.system.activities ?? [])].map(a => (a.damage?.parts ?? []).map(p => [...p.types])) };`, { t: mage.id, i: burning });
    ctx.log(`Burning Hands enchanté : ${JSON.stringify(spell)}`);
    ctx.expect(spell?.enchant?.some(e => (e.id === put?.effectId) && (e.profile === COLD)), "l'enchantement Cold est posé sur le sort, avec son profil distant");
    ctx.expect((spell?.parts ?? []).flat(2).length > 0 && (spell.parts ?? []).flat(2).every(t => t === "cold"), `les dégâts du sort lisent « cold » (${JSON.stringify(spell?.parts)})`);

    // 25c. Cast on the Bandit.
    await ctx.setHp(bandit, 200);
    const since = await ctx.lastMessageId();
    const cast = await ctx.use({ tokenId: mage.id, itemId: burning, activityType: "save", consume: false, targetTokenIds: [bandit.id],
      area: { shape: "rectangle", ...(await ctx.box(bandit)) } })
      .catch(err => ({ error: err.message }));
    if ( cast?.regionId ) ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: cast.regionId }).catch(() => {}));
    if ( cast?.usageMessageId ) await ctx.settle(cast.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
    await pause(2500);
    const msgs = await ctx.messagesSince(since);
    const damage = msgs.flatMap(m => (m.rolls ?? []).map(r => ({ type: m.type, flavor: m.flavor, formula: r.formula, dtype: r.options?.type ?? null, dtypes: r.options?.types ?? null })))
      .filter(r => r.dtype || r.dtypes);
    ctx.log(`lancer : ${JSON.stringify({ card: cast?.usageMessageId ?? null, error: cast?.error, damage })}`);
    ctx.expect(damage.length > 0 && damage.every(r => (r.dtype ?? r.dtypes?.[0]) === "cold"), "Burning Hands lancé : les dégâts roulés sont de froid");
    const hp1 = await ctx.hp(bandit);
    ctx.expect((hp1?.value ?? hp1) < 200, `le Bandit a pris les dégâts (${hp1?.value ?? hp1} / 200)`);

    // 25d. After the casting: the conversion is spent.
    let after = true;
    for ( let n = 0; after && (n < 10); n++ ) {
      await pause(1000);
      after = await script(`return canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.effects.some(e => e.id === args.e) ?? null;`,
        { t: mage.id, i: burning, e: put?.effectId });
    }
    ctx.expect(after === false, `après le lancer, l'enchantement est retiré du sort (${after === null ? "sort introuvable" : after ? "toujours là" : "retiré"})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
