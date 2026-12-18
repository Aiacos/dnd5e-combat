/**
 * Turn spec TRN-36 (§298): a spell that is countered loses its Action but uses no slot and does not count as the turn's slot spell.
 * In combat, on the Magicien's turn, he casts Ray of Sickness (1st level, lent for the scenario, two 1st-level slots set) at the Zombi
 * with `autoReact`: the hostile Mage (or the Zombi, given Counterspell at will when no Mage is on the scene) counters, the Magicien
 * saves. Repeated until both outcomes are seen.
 *  - Countered: the Action is spent, no slot is used, `slotCast` stays false.
 *  - Opposite, the spell goes: one slot is used and `slotCast` is true.
 * After each cast, two turns bring the Magicien a fresh budget. Slots, the Mage's level-3 slots and Protective Magic are put back.
 */
const sleep = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "countered spell — the Action is lost, no slot used, not the turn's slot spell",

  async run(ctx) {
    const mage = await ctx.token("Magicien");
    const zombi = await ctx.token("Zombi");
    const hp0 = await ctx.hp(zombi);
    ctx.restore(() => ctx.setHp(zombi, hp0));
    ctx.restore(() => ctx.removeEffectsNamed(zombi, /Poisoned|Empoisonn/i));
    const ray = await ctx.ensureItem(mage, "Compendium.dnd5e.spells24.Item.phbsplRayofSickn", { system: { method: "spell", prepared: 1 } });
    const slots = (await ctx.call("get-actor", { actorId: mage.actorId })).system?.spells?.spell1 ?? {};
    ctx.restore(() => ctx.call("update-actor", { actorId: mage.actorId, actorData: { "system.spells.spell1.value": slots.value ?? 0 } }).catch(() => {}));
    const slotsLeft = async () => (await ctx.call("get-actor", { actorId: mage.actorId })).system?.spells?.spell1?.value;

    // The counter-caster, as in `contresort`: the Mage (level-3 slots and Protective Magic refilled each time), else the Zombi.
    const { tokens, sceneId } = await ctx.scene();
    const mageNpc = tokens.find(t => (t.name === "Mage") && !t.hidden);
    let refill = async () => {};
    if ( mageNpc ) {
      const spell3 = (await ctx.call("get-actor", { actorId: mageNpc.actorId })).system?.spells?.spell3 ?? {};
      const before = { "system.spells.spell3.value": spell3.value ?? 0, "system.spells.spell3.override": spell3.override ?? null };
      ctx.restore(() => ctx.call("update-actor", { actorId: mageNpc.actorId, actorData: before }).catch(() => {}));
      const { data: mageToken } = await ctx.call("get-scene-object", { type: "Token", objectId: mageNpc.id });
      const uuid = `Scene.${sceneId}.Token.${mageNpc.id}.Actor.${mageNpc.actorId}`;
      const protective = (mageToken.delta?.items ?? []).find(i => i.system?.identifier === "protective-magic");
      if ( protective ) {
        const match = { path: "_id", value: protective._id };
        ctx.restore(() => ctx.call("upsert-embedded-item", { uuid, itemData: { "system.uses.spent": protective.system.uses.spent }, match }).catch(() => {}));
      }
      refill = async () => {
        await ctx.call("update-actor", { actorId: mageNpc.actorId, actorData: { "system.spells.spell3.override": 3, "system.spells.spell3.value": 3 } });
        if ( protective ) await ctx.call("upsert-embedded-item", { uuid, itemData: { "system.uses.spent": 0 }, match: { path: "_id", value: protective._id } });
      };
    } else {
      await ctx.ensureItem(zombi, "Compendium.dnd5e.spells24.Item.phbsplCounterspe", { system: { method: "atwill" } });
    }
    const counterer = mageNpc ? await ctx.token("Mage") : zombi;

    await ctx.startCombat([mage, counterer]);
    const s = await ctx.combat(); const c = s.combat ?? s.combats?.[0] ?? s;
    await ctx.call("set-initiative", { combatantId: c.combatants.find(x => x.tokenId === mage.id).id, value: 25, combatId: ctx.ownCombat });
    await ctx.call("set-initiative", { combatantId: c.combatants.find(x => x.tokenId === counterer.id).id, value: 5, combatId: ctx.ownCombat });
    const current = async () => { const now = (await ctx.combat()).combat ?? (await ctx.combat()); return now.combatants?.find(x => x.id === now.currentCombatantId)?.tokenId; };
    const toMage = async () => { for ( let i = 0; (i < 3) && ((await current()) !== mage.id); i++ ) { await ctx.nextTurn(); await sleep(2500); } };
    await toMage();

    const seen = { countered: false, passed: false };
    for ( let i = 0; (i < 20) && !(seen.countered && seen.passed); i++ ) {
      if ( (await current()) !== mage.id ) await toMage();
      await ctx.setHp(zombi, hp0);
      await refill();
      await ctx.call("update-actor", { actorId: mage.actorId, actorData: { "system.spells.spell1.value": 2 } });
      const budget0 = await ctx.engine("budget", { tokenId: mage.id });
      if ( !((budget0?.action === 1) && !budget0?.slotCast) ) { await ctx.nextTurn(); await sleep(2500); continue; }
      const before = await ctx.lastMessageId();
      await ctx.use({ tokenId: mage.id, itemId: ray, activityType: "attack", consume: true, targetTokenIds: [zombi.id],
        usageConfig: { "dnd5e-combat": { autoReact: true } } });
      let gate = null;
      for ( const until = Date.now() + 40000; (Date.now() < until) && !gate; ) {
        await sleep(700);
        gate = (await ctx.messagesSince(before)).map(m => m.flags?.["dnd5e-combat"]?.gate).find(g => g?.kind === "counterspell") ?? null;
      }
      if ( !gate ) { ctx.log("no counter this time (no card): cast again"); await ctx.nextTurn(); await sleep(2500); continue; }
      await ctx.settle(gate.message).catch(() => null);
      await sleep(3000);
      const after = await ctx.engine("budget", { tokenId: mage.id });
      const left = await slotsLeft();
      if ( gate.dissipated && !seen.countered ) {
        seen.countered = true;
        ctx.expect(after?.action === 0, `countered: the Action is lost (${budget0.action} → ${after?.action})`);
        ctx.expect(left === 2, `countered: no slot used (2 → ${left})`);
        ctx.expect(after?.slotCast === false, `countered: not the turn's slot spell (slotCast ${after?.slotCast})`);
      } else if ( !gate.dissipated && !seen.passed ) {
        seen.passed = true;
        ctx.expect(left === 1, `opposite, the spell goes: one slot used (2 → ${left})`);
        ctx.expect(after?.slotCast === true, `opposite: it is the turn's slot spell (slotCast ${after?.slotCast})`);
      }
      for ( let k = 0; k < 2; k++ ) { await ctx.nextTurn(); await sleep(2500); }
    }
    ctx.expect(seen.countered && seen.passed, `both outcomes seen (countered: ${seen.countered}, goes: ${seen.passed})`);
  }
};
