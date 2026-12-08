/**
 * Arcana Unleashed, bench campaign C4 (theme E, checks 28 and 29): spell components waived by a rule (`spellComponents`, lot 6, F10).
 *  28. Enchantment Adept (`waive` V, S, M, school enc, slot):
 *      - Charm Person (Enchantment, level 1, with a slot) under Silence: no "silenced" issue; hands full: no "no free hand" issue;
 *      - cast for real (Bandit targeted): no Counterspell window — the engine logs that no Counterspell is possible;
 *      - a cantrip of the school (Friends, no slot) stays bound to its components: under Silence the issue is there;
 *      - Spell Duelist's Trophy (`waive` somatic, slot, attuned): Burning Hands with full hands — refused while the Trophy is not
 *        attuned, allowed once attuned; the Verbal component stays (Silence still refuses it).
 *  29. A mastered school (Mastered Enchantment, Rote Casting `dmBX0iiHGU3WSvLT`): the level 1 spell its advancement grants — played here
 *      (Charm Person), made by the advancement's own `createItemData` (`flags.dnd5e.advancementOrigin` = "<feat id>.dmBX0iiHGU3WSvLT") —
 *      goes out with no level 1 slot left: no slot spent, usage card made, and Silence does not block it.
 * Arène de test: Magicien, Bandit. Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`.
 * Remis en état : items prêtés, Silence, mains (armes), emplacements, effets du Bandit.
 */
import { aun, available, lend, setSlots } from "../lib/arcana.mjs";

const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Arcana Unleashed C4 — composantes : Adepte d'Enchantement, Trophée du duelliste, école maîtrisée",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Bandit"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien ou Bandit absent : non applicable"); return; }
    const wizard = await ctx.token("Magicien");
    const bandit = await ctx.token("Bandit");
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    ctx.restore(() => ctx.call("set-status", { tokenId: wizard.id, statusId: "silenced", active: false }).catch(() => {}));
    ctx.restore(() => ctx.call("set-status", { tokenId: bandit.id, statusId: "charmed", active: false }).catch(() => {}));
    ctx.restore(() => ctx.removeEffectsFrom(bandit, "charm-person").catch(() => {}));
    const silence = active => ctx.call("set-status", { tokenId: wizard.id, statusId: "silenced", active });

    /** What the engine says of a use of `itemId`'s first activity: its issues (silenced, no free hand), the components it waives. */
    const judge = itemId => script(`
      const actor = canvas.tokens.get(args.t)?.actor;
      const activity = actor?.items.get(args.i)?.system.activities.contents[0];
      if ( !activity ) return null;
      const { useIssues } = await import("/modules/dnd5e-combat/scripts/runtime/turn/turn.mjs");
      const { waivedFor, atWillCast } = await import("/modules/dnd5e-combat/scripts/adapter/spells/components.mjs");
      const { verbalBlockOf } = await import("/modules/dnd5e-combat/scripts/adapter/effects/conditions.mjs");
      const { somaticBlockOf } = await import("/modules/dnd5e-combat/scripts/adapter/spells/hands.mjs");
      const usageConfig = { consume: { spellSlot: activity.requiresSpellSlot } };
      const lines = useIssues(activity, { usageConfig }).lines;
      return { lines, silenced: !!verbalBlockOf(activity), handsFull: somaticBlockOf(activity, { usageConfig })?.items ?? null,
        waived: [...waivedFor(activity, usageConfig)], atWill: atWillCast(activity), props: [...(activity.item.system.properties ?? [])] };`,
    { t: wizard.id, i: itemId });

    /**
     * A use as a player makes it (`confirmed: false`: the legality check runs; nobody reacts), the GM client's console caught meanwhile.
     * Rend `{ usage, legality, gates, log }` — `legality`: the text of a legality window that opened (closed with "cancel").
     */
    const realUse = async (itemId, activityType, targetTokenIds) => {
      await script(`window.__c4log = []; if ( !window.__c4wrap ) { const o = console.log; window.__c4wrap = o;
        console.log = (...a) => { try { const t = a.map(String).join(" "); if ( t.includes("dnd5e-combat") ) window.__c4log.push(t); } catch {} return o.apply(console, a); }; }
        return true;`);
      const known = new Set((((await ctx.call("list-dialogs", {}).catch(() => null))?.windows) ?? []).map(w => w.id));
      const since = await ctx.lastMessageId();
      // `consume: true`: a player's use spends what it costs (the connector's default spends nothing — no slot, so no "slot" rule).
      const used = await ctx.use({ tokenId: wizard.id, itemId, activityType, targetTokenIds, consume: true,
        usageConfig: { "dnd5e-combat": { confirmed: false, autoReact: "none" } } }).catch(err => ({ error: err.message }));
      await pause(2500);
      const fresh = ((await ctx.call("list-dialogs", { details: true }).catch(() => null))?.windows ?? []).filter(w => !known.has(w.id));
      for ( const d of fresh ) await ctx.call("answer-dialog", { id: d.id, button: "cancel" }).catch(() => ctx.call("answer-dialog", { id: d.id, close: true }).catch(() => {}));
      const msgs = await ctx.messagesSince(since);
      const log = await script(`const l = window.__c4log ?? []; if ( window.__c4wrap ) { console.log = window.__c4wrap; delete window.__c4wrap; } return l;`);
      return { usage: used?.usageMessageId ?? msgs.find(m => m.type === "usage")?.id ?? null, error: used?.error ?? null,
        legality: fresh.map(d => `${d.title}: ${d.content ?? d.text ?? ""}`.replace(/<[^>]+>/g, " ").slice(0, 200)).join(" | ") || null,
        gates: msgs.map(m => m.flags?.["dnd5e-combat"]?.gate?.kind).filter(Boolean),
        log: (log ?? []).filter(l => /Counterspell|at will|cast|slot/i.test(l)).slice(0, 8) };
    };

    // Hands full: a weapon in each hand (the Magicien's quarterstaff and a lent dagger), restored at the end.
    const fillHands = async () => {
      const ids = await script(`
        const actor = canvas.tokens.get(args.t)?.actor;
        const weapons = actor.items.filter(i => i.type === "weapon" && (i.system.type?.value !== "natural"));
        const before = actor.items.filter(i => ["weapon", "equipment"].includes(i.type)).map(i => ({ _id: i.id, "system.equipped": !!i.system.equipped }));
        return { before, weapons: weapons.map(i => ({ id: i.id, name: i.name, two: i.system.properties?.has?.("two") })) };`, { t: wizard.id });
      ctx.restore(() => script(`const actor = canvas.tokens.get(args.t)?.actor;
        await actor.updateEmbeddedDocuments("Item", args.before.filter(b => actor.items.get(b._id)));`, { t: wizard.id, before: ids.before }).catch(() => {}));
      const shield = await ctx.ensureItem(wizard, "Compendium.dnd5e.equipment24.Item.phbarmShield0000", { ready: true }).catch(() => null);
      const dagger = await ctx.ensureItem(wizard, "Compendium.dnd5e.equipment24.Item.phbwepDagger0000", { ready: true }).catch(() => null);
      ctx.log(`mains : bouclier ${shield ?? "absent"}, dague ${dagger ?? "absente"} ; armes ${JSON.stringify(ids.weapons)}`);
      await script(`const actor = canvas.tokens.get(args.t)?.actor;
        await actor.updateEmbeddedDocuments("Item", args.ids.filter(id => actor.items.get(id)).map(_id => ({ _id, "system.equipped": true })));`,
      { t: wizard.id, ids: [shield, dagger].filter(Boolean) });
      await pause(800);
    };

    const silencedLine = await script(`return game.i18n.localize("DND5ECOMBAT.Souci.silenced");`);
    const handsLine = await script(`return game.i18n.localize("DND5ECOMBAT.Souci.noFreeHand").split("{")[0].trim();`);
    const hasLine = (j, start) => (j?.lines ?? []).some(l => start && l.startsWith(start));
    await setSlots(ctx, wizard, { spell1: 4 });

    // --- 28. Enchantment Adept ------------------------------------------------------------------------------------------------
    const charm = await ctx.ensureItem(wizard, PHB + "phbsplCharmPerso");
    const mockery = await ctx.ensureItem(wizard, PHB + "phbsplViciousMoc");
    const before = await judge(charm);
    ctx.log(`Charm Person sans l'Adepte : ${JSON.stringify(before)}`);
    const adeptId = (await lend(ctx, wizard, aun("feats", "aunEnchantmentAd"))).itemId;
    await fillHands();
    await silence(true);
    await pause(600);
    const adept = await judge(charm);
    ctx.log(`Charm Person avec l'Adepte, Silence, mains pleines : ${JSON.stringify(adept)}`);
    ctx.expect(["vocal", "somatic", "material"].every(c => adept?.waived?.includes(c)), `l'Adepte lève V, S et M de Charm Person (${adept?.waived})`);
    ctx.expect(!adept?.silenced && !hasLine(adept, silencedLine), "sous Silence : pas de refus (sort d'Enchantement à emplacement)");
    ctx.expect(!adept?.handsFull && !hasLine(adept, handsLine), `mains pleines : pas de refus (${JSON.stringify(adept?.handsFull)})`);
    const cantrip = await judge(mockery);
    ctx.log(`Vicious Mockery (tour de magie d'Enchantement, V) : ${JSON.stringify(cantrip)}`);
    ctx.expect(!!cantrip && !cantrip.waived.length && (cantrip.silenced || hasLine(cantrip, silencedLine)),
      "un tour de magie d'Enchantement (sans emplacement) reste soumis à ses composantes : Silence le refuse");

    // Cast for real, as a player would (`confirmed: false`: the engine's legality check runs), the engine's console caught in the GM
    // client: no legality window, the cast goes out, and the gate logs that no Counterspell is possible.
    const cast = await realUse(charm, "save", [bandit.id]);
    ctx.log(`lancer : ${JSON.stringify(cast)}`);
    ctx.expect(!cast.legality, `pas de fenêtre de légalité (${cast.legality ?? ""})`);
    ctx.expect(!!cast.usage, "Charm Person part sous Silence, mains pleines");
    ctx.expect(cast.log.some(l => /no Counterspell possible/.test(l)) && !cast.gates.includes("counterspell"),
      "pas de fenêtre de Contresort (aucune composante perçue)");
    await ctx.removeEffectsFrom(bandit, "charm-person").catch(() => {});

    // --- 28. Spell Duelist's Trophy -------------------------------------------------------------------------------------------
    const burning = await ctx.ensureItem(wizard, PHB + "phbsplBurningHan");
    await silence(false);
    const trophy = (await lend(ctx, wizard, aun("items", "aunSpellDuelispp"), { system: { equipped: true, attuned: false } })).itemId;
    await pause(600);
    const loose = await judge(burning);
    ctx.log(`Burning Hands, Trophée non harmonisé : ${JSON.stringify(loose)}`);
    ctx.expect(!!loose?.handsFull && hasLine(loose, handsLine), "Trophée non harmonisé : mains pleines, Burning Hands refusé");
    await ctx.call("upsert-actor-item", { actorId: wizard.actorId, itemData: { "system.attuned": true }, match: { path: "_id", value: trophy } });
    await pause(800);
    const tight = await judge(burning);
    ctx.log(`Burning Hands, Trophée harmonisé : ${JSON.stringify(tight)}`);
    ctx.expect(!tight?.handsFull && !hasLine(tight, handsLine), "Trophée harmonisé : la composante somatique est levée, pas de refus");
    ctx.expect(!(tight?.waived ?? []).includes("vocal"), "le Trophée ne lève que S (V reste)");
    await silence(true);
    await pause(500);
    const tightSilent = await judge(burning);
    ctx.expect(tightSilent?.silenced === true, "Trophée harmonisé, sous Silence : Burning Hands reste refusé (V)");
    await silence(false);

    // --- 29. A mastered school --------------------------------------------------------------------------------------------------
    // The Adept is taken off first: it waives the same components for a slotted Enchantment spell.
    await ctx.call("remove-embedded-item", { documentType: "Actor", id: wizard.actorId, itemId: adeptId }).catch(() => {});
    const feat = (await lend(ctx, wizard, aun("feats", "aunMasteredEncha"))).itemId;
    // The spell the ItemChoice advancement grants, made as dnd5e makes it (`createItemData`: `advancementOrigin`; `applySpellChanges`:
    // method, always prepared), then created on the sheet (the advancement manager would save it with the actor).
    const made = await script(`const actor = canvas.tokens.get(args.t)?.actor;
      const adv = actor?.items.get(args.f)?.advancement?.byId?.["dmBX0iiHGU3WSvLT"];
      if ( !adv ) return { error: "advancement absent" };
      const data = await adv.createItemData(args.uuid);
      adv.configuration.spell?.applySpellChanges(data, {});
      const [item] = await actor.createEmbeddedDocuments("Item", [data], { keepId: true });
      return { id: item.id, origin: item.getFlag("dnd5e", "advancementOrigin") ?? null, method: item.system.method, prepared: item.system.prepared };`,
    { t: wizard.id, f: feat, uuid: PHB + "phbsplCharmPerso" });
    ctx.log(`sort accordé : ${JSON.stringify(made)}`);
    if ( !ctx.expect(!!made?.id, `Rote Casting accorde Charm Person (${made?.error ?? "ok"})`) ) return;
    const granted = made.id;
    ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: wizard.actorId, itemId: granted }).catch(() => {}));
    ctx.expect(made.origin === `${feat}.dmBX0iiHGU3WSvLT`, `advancementOrigin = « <don>.dmBX0iiHGU3WSvLT » (${made.origin})`);
    const advData = await script(`const f = canvas.tokens.get(args.t)?.actor?.items.get(args.f);
      return Object.values(f?.advancement?.byId ?? {}).map(a => ({ id: a.id, type: a.constructor.typeName ?? a.type, title: a.title,
        restriction: a.configuration?.restriction ?? null }));`, { t: wizard.id, f: feat });
    ctx.log(`progressions de Mastered Enchantment : ${JSON.stringify(advData)}`);
    ctx.expect((advData ?? []).some(a => a.id === "dmBX0iiHGU3WSvLT"), "le don porte la progression Rote Casting dmBX0iiHGU3WSvLT");
    await setSlots(ctx, wizard, { spell1: 0 });
    await silence(true);
    await pause(600);
    const rote = await judge(granted);
    ctx.log(`sort accordé (Charm Person), 0 emplacement, Silence : ${JSON.stringify(rote)}`);
    ctx.expect(rote?.atWill === true, "le sort accordé est lancé à volonté (atWillCast)");
    ctx.expect(!rote?.silenced && !hasLine(rote, silencedLine), "Silence ne bloque pas le sort accordé");
    const slots0 = await script(`return canvas.tokens.get(args.t)?.actor?.system.spells.spell1.value;`, { t: wizard.id });
    const u = await realUse(granted, "save", [bandit.id]);
    const slots1 = await script(`return canvas.tokens.get(args.t)?.actor?.system.spells.spell1.value;`, { t: wizard.id });
    ctx.log(`lancer à volonté : ${JSON.stringify({ ...u, slots: [slots0, slots1] })}`);
    ctx.expect(!u.legality, `pas de fenêtre de légalité (ni emplacement manquant, ni Silence) (${u.legality ?? ""})`);
    ctx.expect(!!u.usage, `à 0 emplacement de niveau 1, sous Silence, le sort accordé part (${u.error ?? "carte d'utilisation"})`);
    ctx.expect(slots1 === slots0, `aucun emplacement dépensé (${slots0} → ${slots1})`);
    await silence(false);
    await ctx.removeEffectsFrom(bandit, "charm-person").catch(() => {});

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
