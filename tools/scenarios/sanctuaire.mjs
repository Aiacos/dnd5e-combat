/**
 * "isAttacked" gate (SPEC §16, B5 bis): Sanctuary (PHB module, given to the Wizard for the scenario)
 * cast on himself; the Zombie attacks him → on the attacker's client, a Wisdom saving throw against the Wizard's
 * DC; failed → the attack does not happen; succeeded → it goes ahead. We replay until both outcomes are seen.
 */
export default {
  name: "sanctuaire — le Zombi doit réussir une sauvegarde pour attaquer le Magicien",

  async run(ctx) {
    const mage = await ctx.token("Magicien");
    const zombi = await ctx.token("Zombi");
    const hp0 = await ctx.hp(mage);
    ctx.restore(() => ctx.setHp(mage, hp0));
    // The Zombie in contact with the Wizard: a melee hit at 20 ft is not an attack, it is a range dialog.
    const grid = await ctx.gridSize();
    const zHome = await ctx.position(zombi);
    const magePos = await ctx.position(mage);
    ctx.restore(() => ctx.call("move-token", { tokenId: zombi.id, x: zHome.x, y: zHome.y, elevation: zHome.elevation }).catch(() => {}));
    await ctx.call("move-token", { tokenId: zombi.id, x: magePos.x - grid, y: magePos.y, elevation: zHome.elevation });
    await new Promise(r => setTimeout(r, 800));
    await ctx.ensureItem(mage, "Compendium.dnd-players-handbook.spells.Item.phbSanctuary0000");
    const cast = await ctx.use({ tokenId: mage.id, identifier: "sanctuary", activityType: "utility", targetTokenIds: [mage.id] });
    await ctx.settle(cast.usageMessageId).catch(() => null);
    await new Promise(r => setTimeout(r, 1500));
    // The effect by the id of the spell that placed it, not by its name ("Protégé" / "Warded" depending on the GM's language).
    const shielded = (await ctx.effectsFrom(mage, "sanctuary")).length > 0;
    ctx.expect(shielded, `Sanctuaire effect placed on the Magicien (${(await ctx.effects(mage)).map(e => e.name).join(", ")})`);
    ctx.restore(async () => {
      for ( const e of await ctx.effectsFrom(mage, "sanctuary") ) {
        await ctx.call("remove-embedded-effect", { uuid: `Actor.${mage.actorId}`, effectId: e.id }).catch(() => {});
      }
    });
    if ( !shielded ) return;
    const items = (await ctx.call("get-actor", { actorId: zombi.actorId })).items ?? [];
    const weapon = items.find(i => (i.type === "weapon") && Object.values(i.system?.activities ?? {}).some(a => a.type === "attack"));
    ctx.expect(!!weapon, `the Zombi has an attack (${weapon?.system?.identifier})`);
    if ( !weapon ) return;

    const seen = { lost: false, passed: false };
    for ( let i = 0; i < 20 && !(seen.lost && seen.passed); i++ ) {
      await ctx.setHp(mage, hp0);
      const before = await ctx.lastMessageId();
      await ctx.use({ tokenId: zombi.id, itemId: weapon._id, activityType: "attack", targetTokenIds: [mage.id] });
      let gate = null;
      for ( const until = Date.now() + 30000; Date.now() < until && !gate; ) {
        await new Promise(r => setTimeout(r, 700));
        const messages = await ctx.messagesSince(before);
        gate = messages.map(m => m.flags?.["dnd5e-combat"]?.gate ?? m.flags?.gate).find(g => g?.kind === "ward") ?? null;
      }
      if ( !gate ) { ctx.expect(false, "no gate card: the attacker's save was not asked for"); return; }
      ctx.expect(gate.passed === (gate.total >= gate.dc), `Zombi's Wisdom save ${gate.total} against DC ${gate.dc}: ${gate.passed ? "succeeded" : "failed"}`);
      await new Promise(r => setTimeout(r, 2500));
      const attack = (await ctx.messagesSince(before)).find(m => m.type === "attack");
      if ( gate.passed ) { ctx.expect(!!attack, "succeeded: the attack took place"); seen.passed = true; }
      else { ctx.expect(!attack, "failed: no attack roll, the attack is lost"); seen.lost = true; }
    }
    ctx.expect(seen.lost && seen.passed, `both outcomes seen (lost: ${seen.lost}, held: ${seen.passed})`);
  }
};
