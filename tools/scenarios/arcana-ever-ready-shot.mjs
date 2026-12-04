/**
 * Arcana Unleashed, V4 (lot 0 bench list; lot 6): Ever-Ready Shot (Arcane Archer 10) regains one Arcane Shot use when initiative is
 * rolled — and only one. The feature's ModifyItem advancement (`UMD7ZTUmkPj4n9L2`) puts on Arcane Shot a remote enchantment
 * (`w4Ywdh7WdM5QNnNT`) that adds a dnd5e recovery `{ period: "initiative", formula: "1" }`; DAS also declares
 * `regainOnInitiative: { item: "arcane-shot", upTo: 1 }` on `ever-ready-shot` (lot 6): both on the same roll gave two uses (bench,
 * 2026-12-04: 0 use left → 2 back), so the DAS entry is gone and dnd5e's recovery alone gives the use.
 * Arène de test, Guerrier: Arcane Shot and Ever-Ready Shot lent (`subclasses` pack), the advancement played as dnd5e plays it, Arcane
 * Shot at 0 uses, initiative rolled: exactly one use back. Then the same with one use left: no change from DAS (`upTo: 1`), dnd5e's
 * +1 only. Intelligence 16 for the scenario (3 uses): a double gain cannot hide under the cap.
 * Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`. Remis en état : items prêtés, Intelligence, combat.
 */
import { applyModifyItem, aun, available, readItem } from "../lib/arcana.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Arcana Unleashed — Ever-Ready Shot regagne une seule utilisation à l'initiative (V4)",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Guerrier") ) { ctx.log("Guerrier absent : non applicable"); return; }
    const hero = await ctx.token("Guerrier");
    // Arcane Shot has max(Int modifier, 1) uses: Intelligence 16 for the scenario (3 uses), so a double gain cannot hide under the cap.
    const actor0 = await ctx.call("get-actor", { actorId: hero.actorId });
    const int0 = actor0.system?.abilities?.int?.value ?? 10;
    ctx.restore(() => ctx.call("update-actor", { actorId: hero.actorId, actorData: { "system.abilities.int.value": int0 } }));
    await ctx.call("update-actor", { actorId: hero.actorId, actorData: { "system.abilities.int.value": 16 } });
    const shotId = await ctx.ensureItem(hero, aun("subclasses", "aunArcaneShot000"));
    const featId = await ctx.ensureItem(hero, aun("subclasses", "aunEverreadyShot"));
    const made = await applyModifyItem(ctx, hero, featId, "UMD7ZTUmkPj4n9L2");
    ctx.log(`avancement joué : ${JSON.stringify(made)}`);
    const shot0 = await readItem(ctx, hero, shotId);
    ctx.log(`Arcane Shot : ${JSON.stringify(shot0?.uses)}`);
    if ( !ctx.expect(shot0?.uses?.recovery?.some(r => r.period === "initiative"), "l'enchantement d'Ever-Ready Shot ajoute la récupération « initiative » à Arcane Shot") ) return;
    const max = Number(shot0.uses.max) || 0;
    if ( !ctx.expect(max >= 1, `Arcane Shot a des utilisations (${max})`) ) return;

    const setSpent = spent => ctx.call("upsert-actor-item", { actorId: hero.actorId, itemData: { "system.uses.spent": spent }, match: { path: "_id", value: shotId } });
    await ctx.startCombat([hero]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const cid = (await state()).combatants.find(c => c.tokenId === hero.id)?.id;
    const rollAndRead = async () => {
      await ctx.call("update-combat", { combatId: ctx.ownCombat, combatantId: cid, initiative: null }).catch(() => {});
      await ctx.call("roll-initiative", { combatId: ctx.ownCombat, combatantIds: [cid] });
      await pause(3000);
      return (await readItem(ctx, hero, shotId))?.uses;
    };

    // 1. No use left: exactly one back.
    await setSpent(max);
    await pause(500);
    const a = await rollAndRead();
    ctx.log(`à 0 utilisation (${max} max), après l'initiative : ${JSON.stringify(a)}`);
    ctx.expect(a?.spent === max - 1, `à 0 utilisation : une seule utilisation regagnée (dépensées ${max} → ${a?.spent})`);

    // 2. One use left (only when max ≥ 2): dnd5e's +1, nothing from DAS.
    if ( max >= 2 ) {
      await setSpent(max - 1);
      await pause(500);
      const b = await rollAndRead();
      ctx.log(`à 1 utilisation, après l'initiative : ${JSON.stringify(b)}`);
      ctx.expect(b?.spent === max - 2, `à 1 utilisation : +1 exactement (dépensées ${max - 1} → ${b?.spent})`);
    } else ctx.log(`maximum ${max} : le cas « 1 utilisation restante » ne se joue pas`);

  }
};
