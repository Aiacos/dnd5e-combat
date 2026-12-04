/**
 * Arcana Unleashed, bench campaign C1 (theme A, check 3, Channel Divinity; theme B, checks 7, 8 and 10): the Arcana Domain's answers
 * to the cleric's own spells (`afterCast`).
 *  1. Modify Magic, Fortifying Spell (no slot filter, check 7): Cure Wounds on the Guerrier → the question offers the spell's target;
 *     chosen → 2d8 + 5 temporary hit points (7 to 21), one Channel Divinity use spent (consumed without dnd5e's window, check 3). A
 *     cantrip on the Bandit (Sacred Flame) is answered too (no slot filter: the question comes, "Nobody" answered). Channel Divinity
 *     spent out → no question at all (the feature is not insistent once it can't be paid).
 *  2. Dispelling Recovery (checks 8 and 10): Lesser Restoration (a Core `cures` entry) on the Guerrier → the question comes ("Nobody");
 *     Bless (neither heals nor cures) → none; Cure Wounds without a target → none; Cure Wounds on the Guerrier → the Guerrier offered,
 *     chosen → Dispel Magic used (its card), the feature's use spent; once more → none (no use left).
 * Check 9 (targets set by the GM, `setTargets`): the Fortifying Spell card's `system.targets` names the Guerrier (the data every client
 * renders); the card as a player sees it needs a player client that owns Alara: not played here.
 * Arène de test: Alara (cleric 5), Guerrier, Bandit. Features and spells lent, slots set for the scenario.
 * Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`. Remis en état : items prêtés, emplacements, PV
 * temporaires, Conduit divin, effets des sorts.
 */
import { answerChoice, aun, available, buttonLike, keepVitals, lend, openDialogs, readItem, setSlots, vitals } from "../lib/arcana.mjs";

const PHB = id => `Compendium.dnd-players-handbook.spells.Item.${id}`;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Arcana Unleashed C1 — après son sort : Modify Magic (Conduit divin) et Dispelling Recovery (soin, état retiré, cible)",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Alara", "Guerrier", "Bandit"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Alara, Guerrier ou Bandit absent : non applicable"); return; }
    const alara = await ctx.token("Alara");
    const fighter = await ctx.token("Guerrier");
    const bandit = await ctx.token("Bandit");
    for ( const t of [alara, fighter] ) await keepVitals(ctx, t);
    await setSlots(ctx, alara, { spell1: 4, spell2: 3, spell3: 2 });
    const cd = await ctx.itemId(alara.id, "channel-divinity-cleric").catch(() => null)
      ?? await ctx.itemId(alara.id, "channel-divinity").catch(() => null);
    if ( !ctx.expect(!!cd, "Alara a Conduit divin") ) return;
    const cd0 = await readItem(ctx, alara, cd);
    const setCd = spent => ctx.call("upsert-actor-item", { actorId: alara.actorId, itemData: { "system.uses.spent": spent }, match: { path: "_id", value: cd } });
    ctx.restore(() => setCd(cd0.uses.spent));
    ctx.restore(() => ctx.removeEffectsNamed(fighter, /Bless|Bénédiction/i).catch(() => {}));

    const cast = async (itemId, level, targets, re, pick, ms=10000) => {
      const known = await openDialogs(ctx);
      const since = await ctx.lastMessageId();
      const used = await ctx.use({ tokenId: alara.id, itemId, consume: false, targetTokenIds: targets.map(t => t.id),
        ...(level ? { usageConfig: { spell: { slot: `spell${level}` } } } : {}) });
      const asked = await answerChoice(ctx, re, pick, { ms, known });
      await ctx.settle(used.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      await pause(2500);
      return { asked, since };
    };
    const cure = await ctx.itemId(alara.id, "cure-wounds");
    const flame = await ctx.itemId(alara.id, "sacred-flame");

    // 1. Modify Magic.
    const modify = await lend(ctx, alara, aun("subclasses", "aunModifyMagic00"));
    await setCd(0);
    await ctx.setHp(fighter, (await vitals(ctx, fighter)).max - 5);
    await ctx.call("update-actor", { actorId: fighter.actorId, actorData: { "system.attributes.hp.temp": 0 } }).catch(() => {});
    const m = await cast(cure, 1, [fighter], /Modify Magic/, buttonLike(/^Guerrier$/));
    ctx.log(`Modify Magic : ${JSON.stringify(m.asked)}`);
    ctx.expect(!!m.asked && (m.asked.buttons ?? []).includes("Guerrier"), "Modify Magic : après Soins, la cible du sort est proposée");
    // Check 9, data side: the feature's usage card names the creature chosen (targets set by the GM, `setTargets`).
    const card = (await ctx.call("run-script", { code: `const ms = game.messages.contents.slice(-15).filter(m => (m.type === "usage")
        && (m.getAssociatedItem?.()?.system.identifier === "modify-magic"));
      const m = ms.at(-1);
      return m ? (m.system.targets ?? []).map(t => t.name) : null;` }))?.result ?? null;
    ctx.expect(Array.isArray(card) && (card.length === 1) && (card[0] === "Guerrier"), `la carte de Fortifying Spell vise le Guerrier (${JSON.stringify(card)})`);
    const temp = (await vitals(ctx, fighter))?.temp ?? 0;
    ctx.expect((temp >= 7) && (temp <= 21), `Fortifying Spell : 2d8 + 5 PV temporaires au Guerrier (${temp})`);
    ctx.expect((await readItem(ctx, alara, cd))?.uses?.spent === 1, `une utilisation de Conduit divin dépensée (${(await readItem(ctx, alara, cd))?.uses?.spent})`);
    const f = await cast(flame, 0, [bandit], /Modify Magic/, buttonLike(/^Nobody$|^Personne$/));
    ctx.log(`Modify Magic après un tour de magie : ${JSON.stringify(f.asked)}`);
    ctx.expect(!!f.asked, "Modify Magic : aussi proposé après un tour de magie (pas de filtre d'emplacement), « Personne » répondu");
    await setCd(Number(cd0.uses.max) || 1);
    const none = await cast(cure, 1, [fighter], /Modify Magic/, () => null, 6000);
    ctx.expect(!none.asked, "Modify Magic : Conduit divin épuisé → aucune question");
    await setCd(0);
    await ctx.call("run-script", { code: `await canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.delete();`, args: { t: alara.id, i: modify.itemId } });

    // 2. Dispelling Recovery.
    const recovery = await lend(ctx, alara, aun("subclasses", "aunDispellingRec"));
    const resto = await ctx.itemId(alara.id, "lesser-restoration");
    const r = await cast(resto, 2, [fighter], /Dispelling Recovery/, buttonLike(/^Nobody$|^Personne$/));
    ctx.expect(!!r.asked, "Dispelling Recovery : proposé après Restauration partielle (un sort qui retire un état)");
    const bless = await ctx.itemId(alara.id, "bless");
    const b = await cast(bless, 1, [fighter], /Dispelling Recovery/, () => null, 6000);
    ctx.expect(!b.asked, "Dispelling Recovery : rien après Bénédiction (ni soin ni état retiré)");
    const n = await cast(cure, 1, [], /Dispelling Recovery/, () => null, 6000);
    ctx.expect(!n.asked, "Dispelling Recovery : Soins sans cible → aucune question");
    const d = await cast(cure, 1, [fighter], /Dispelling Recovery/, buttonLike(/^Guerrier$/), 10000);
    ctx.log(`Dispelling Recovery : ${JSON.stringify(d.asked)}`);
    ctx.expect(!!d.asked && (d.asked.buttons ?? []).includes("Guerrier"), "Dispelling Recovery : après Soins sur le Guerrier, le Guerrier proposé");
    await pause(2000);
    const msgs = await ctx.messagesSince(d.since);
    const dispel = msgs.find(m => m.flags?.["dnd5e-combat"]?.dispel);
    ctx.expect(!!dispel, `Dissipation de la magie jouée sur le Guerrier (carte de dissipation : ${dispel ? "oui" : msgs.map(m => m.type).join(", ")})`);
    ctx.expect((await readItem(ctx, alara, recovery.itemId))?.uses?.spent === 1, "l'utilisation de Dispelling Recovery dépensée");
    const again = await cast(cure, 1, [fighter], /Dispelling Recovery/, () => null, 6000);
    ctx.expect(!again.asked, "Dispelling Recovery : plus d'utilisation → aucune question");

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
