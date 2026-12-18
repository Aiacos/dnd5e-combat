/**
 * §214, diagnosis of a Discord report (2026-12-16): armor training granted by an Active Effect instead of an advancement. The `dnd-6`
 * Wizard (no armor training) wears SRD 2024 chain mail (heavy) and keeps a level 1+ spell; the casting refusal is the engine's
 * legality issue (runtime/turn/turn.mjs, `untrainedArmor`), which reads dnd5e's own `proficiencyMultiplier` of the worn armor.
 *  0. Opposite: no training — dnd5e says untrained (multiplier 0) and the spell has the « armor training » issue.
 *  1. Control (what an advancement writes): `system.traits.armorProf.value` holds « hvy » in the actor's source — no issue.
 *  2. An effect on the actor (key `system.traits.armorProf.value`, Add, « hvy »), applied while the armor is worn — no issue; removed:
 *     the issue comes back.
 *  3. A temporary effect on the actor (1 round, and 1 minute) — no issue while it lasts.
 *  4. A feat carrying a transferred effect (passive) — no issue; the feat removed: the issue comes back.
 *  5. A feat carrying a non-transferred effect (an effect dnd5e never applies to its owner) — dnd5e itself says untrained: the issue stays
 *     (this one is expected: the effect does nothing in dnd5e).
 * Each step also reads what dnd5e says (the armor's `proficiencyMultiplier`, the actor's prepared `armorProf`), to tell an engine defect
 * from a dnd5e behaviour.
 */
const MODULE_ID = "dnd5e-combat";
const SRD = "Compendium.dnd5e.equipment24.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "formation-armure-effet — armor training given by an Active Effect lets the wearer cast",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Magicien") ) { ctx.log("Magicien needed: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const run = code => ctx.call("run-script", { waitMs: 8000, code }).then(r => r?.result ?? r);
    const actorExpr = `canvas.tokens.get(${JSON.stringify(mage.id)}).actor`;

    // The actor's own armor training, as stored, put back at the end.
    const profs0 = await run(`return Array.from(${actorExpr}._source.system.traits?.armorProf?.value ?? []);`);
    ctx.restore(() => run(`await ${actorExpr}.update({ "system.traits.armorProf.value": ${JSON.stringify(profs0)} });`).catch(() => {}));
    if ( profs0.includes("hvy") ) await run(`await ${actorExpr}.update({ "system.traits.armorProf.value": [] });`);

    const lent = [];
    ctx.restore(async () => { for ( const id of lent ) await ctx.call("remove-embedded-item", { documentType: "Actor", id: mage.actorId, itemId: id }).catch(() => {}); });
    const ours = [];
    ctx.restore(() => run(`const a = ${actorExpr}; const ids = ${JSON.stringify(ours)}.filter(id => a.effects.get(id));
      if ( ids.length ) await a.deleteEmbeddedDocuments("ActiveEffect", ids);`).catch(() => {}));

    const { data } = await ctx.call("get-compendium-entry", { uuid: `${SRD}phbarmChainMail0` });
    const { _id, folder, ownership, _stats, ...mailData } = data;
    mailData.system = { ...mailData.system, equipped: true };
    mailData.flags = { ...(mailData.flags ?? {}), [MODULE_ID]: { scenarioArmor: "mail" } };
    const worn = await ctx.call("upsert-actor-item", { actorId: mage.actorId, itemData: mailData, match: { path: `flags.${MODULE_ID}.scenarioArmor`, value: "mail" } });
    lent.push(worn.id);
    await pause(1000);

    const items = (await ctx.call("get-actor", { actorId: mage.actorId })).items ?? [];
    const spell = items.find(i => (i.type === "spell") && ((i.system?.level ?? 0) >= 1));
    if ( !spell ) { ctx.log("no level 1+ spell on the Wizard: not applicable"); return; }

    /** What dnd5e says (armor multiplier, prepared training) and whether the engine refuses the spell. */
    const state = async () => {
      await pause(600);
      const dnd5e = await run(`const a = ${actorExpr}; const armor = a.system.attributes.ac.equippedArmor;
        return { armor: armor?.name ?? null, multiplier: armor?.system.proficiencyMultiplier ?? null, profs: Array.from(a.system.traits.armorProf.value ?? []) };`);
      const lines = await ctx.engine("issues", { tokenId: mage.id, itemId: spell._id });
      const refused = lines.some(l => /formation|training/i.test(l));
      return { ...dnd5e, refused, text: `dnd5e multiplier ${dnd5e.multiplier}, training [${dnd5e.profs.join(", ")}], engine ${refused ? "refuses" : "allows"}` };
    };
    const addEffect = async effect => {
      const id = await run(`const [e] = await ${actorExpr}.createEmbeddedDocuments("ActiveEffect", [${JSON.stringify(effect)}]); return e.id;`);
      ours.push(id);
      return id;
    };
    const removeEffect = id => run(`await ${actorExpr}.effects.get(${JSON.stringify(id)})?.delete();`);
    const change = { key: "system.traits.armorProf.value", type: "add", value: "hvy", priority: null };

    // 0. Opposite: untrained.
    let s = await state();
    ctx.expect(s.armor && (s.multiplier === 0), `untrained: dnd5e says untrained (${s.text})`);
    ctx.expect(s.refused, `untrained: casting ${spell.name} is refused (${s.text})`);

    // 1. Control: training in the actor's source (what the advancement writes).
    await run(`await ${actorExpr}.update({ "system.traits.armorProf.value": ["hvy"] });`);
    s = await state();
    ctx.expect((s.multiplier === 1) && !s.refused, `control, training in the source: trained and allowed (${s.text})`);
    await run(`await ${actorExpr}.update({ "system.traits.armorProf.value": [] });`);
    s = await state();
    ctx.expect(s.refused, `control removed: refused again (${s.text})`);

    // 2. An effect on the actor, applied while the armor is worn, then removed.
    let id = await addEffect({ name: "Armor training (scenario)", img: "icons/svg/aura.svg", system: { changes: [change] } });
    s = await state();
    ctx.expect(s.profs.includes("hvy"), `actor effect: dnd5e's prepared training holds hvy (${s.text})`);
    ctx.expect((s.multiplier === 1) && !s.refused, `actor effect: trained and allowed (${s.text})`);
    await removeEffect(id);
    s = await state();
    ctx.expect(s.refused, `actor effect removed: refused again (${s.text})`);

    // 3. Temporary effects (1 round as the sheet's « Temporary » section makes it, then 1 minute).
    for ( const duration of [{ rounds: 1 }, { seconds: 60 }] ) {
      id = await addEffect({ name: "Armor training (temporary)", img: "icons/svg/aura.svg", duration, system: { changes: [change] } });
      s = await state();
      ctx.expect((s.multiplier === 1) && !s.refused, `temporary effect ${JSON.stringify(duration)}: trained and allowed (${s.text})`);
      await removeEffect(id);
    }

    // Diagnosis only (logged, not checked): other change types, values and keys a user may type in the effect sheet.
    const variants = [
      ["override", "hvy"], ["upgrade", "hvy"], ["custom", "hvy"], ["add", "heavy"], ["add", "Heavy Armor"], ["add", "med, hvy"],
      ["add", "med hvy"], ["add", "hvy", "system.traits.armorProf"], ["add", "hvy", "system.traits.armorProf.custom"]
    ];
    for ( const [type, value, key=change.key] of variants ) {
      id = await addEffect({ name: "Armor training (variant)", img: "icons/svg/aura.svg", system: { changes: [{ key, type, value, priority: null }] } });
      s = await state();
      ctx.log(`variant ${key} ${type} « ${value} »: ${s.text}`);
      await removeEffect(id);
    }

    // 4 and 5. A feat carrying the effect, transferred then not.
    for ( const transfer of [true, false] ) {
      const feat = await ctx.call("upsert-actor-item", { actorId: mage.actorId, match: { path: `flags.${MODULE_ID}.scenarioFeat`, value: String(transfer) },
        itemData: { name: `Armor training feat (${transfer ? "passive" : "not transferred"})`, type: "feat", img: "icons/svg/aura.svg",
          flags: { [MODULE_ID]: { scenarioFeat: String(transfer) } },
          effects: [{ name: "Armor training", img: "icons/svg/aura.svg", transfer, system: { changes: [change] } }] } });
      lent.push(feat.id);
      s = await state();
      if ( transfer ) ctx.expect((s.multiplier === 1) && !s.refused, `feat with a transferred effect: trained and allowed (${s.text})`);
      else ctx.expect((s.multiplier === 0) && s.refused, `feat with a non-transferred effect: dnd5e says untrained, refusal kept (${s.text})`);
      await ctx.call("remove-embedded-item", { documentType: "Actor", id: mage.actorId, itemId: feat.id }).catch(() => {});
      lent.splice(lent.indexOf(feat.id), 1);
      s = await state();
      ctx.expect(s.refused, `feat removed: refused (${s.text})`);
    }
  }
};
