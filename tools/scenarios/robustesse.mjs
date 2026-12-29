/**
 * §61 — Undead Fortitude. World `ravenloft`: the Zombie (its ability, or the Monster Manual Zombie's, lent), at 1 HP,
 * takes Fire Bolts from Kaalisti out of combat.
 *  - hit without a Critical Hit: a Constitution saving throw, DC 5 + damage taken; succeeded, it stays at 1 HP, neither Dead nor
 *    Unconscious; failed, it is Dead at 0 HP;
 *  - hit by a Critical Hit: no saving throw, it is Dead.
 * Replays until a hit without a Critical Hit has been seen (20 tries at most); the Zombie is put back to 1 HP between two tries.
 */
const ZOMBIE = "Compendium.dnd-monster-manual.actors.Actor.mmZombie00000000";
const sleep = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "robustesse de la non-vie — sauvegarde à 0 PV, DD 5 + dégâts, pas sur un critique",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Zombi", "Kaalisti"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Zombi or Kaalisti missing: not applicable"); return; }
    const zombie = await ctx.token("Zombi");
    const warlock = await ctx.token("Kaalisti");
    const hp0 = await ctx.hp(zombie);
    ctx.restore(() => ctx.setHp(zombie, hp0));
    for ( const s of ["dead", "unconscious", "prone", "incapacitated"] ) ctx.restore(() => ctx.removeStatusEffects(zombie, s));

    // The ability: the Zombie's, or the Monster Manual's lent for the duration of the scenario.
    const { data: tok } = await ctx.call("get-scene-object", { type: "Token", objectId: zombie.id });
    const items = (await ctx.call("get-actor", { actorId: tok.actorId })).items ?? [];
    if ( !items.some(i => i.system?.identifier === "undead-fortitude") ) {
      const { data: source } = await ctx.call("get-compendium-entry", { uuid: ZOMBIE });
      const { _id, folder, ownership, _stats, ...itemData } = source.items.find(i => i.system?.identifier === "undead-fortitude");
      const up = await ctx.call("upsert-actor-item", { actorId: tok.actorId, itemData, match: { path: "system.identifier", value: "undead-fortitude" } });
      const itemId = up.itemId ?? up.id ?? up.item?._id ?? (await ctx.itemId(zombie.id, "undead-fortitude"));
      ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: tok.actorId, itemId }).catch(() => {}));
      ctx.log("ability lent from the Monster Manual Zombi");
    }

    const statuses = async () => new Set((await ctx.effects(zombie)).filter(e => !e.disabled).flatMap(e => e.statuses ?? []));
    const reset = async () => {
      for ( const s of ["dead", "unconscious", "prone", "incapacitated"] ) await ctx.removeStatusEffects(zombie, s).catch(() => {});
      await ctx.setHp(zombie, 1);
      await sleep(800);
    };

    let seenPlain = false;
    let seenCritical = false;
    for ( let i = 0; (i < 20) && !seenPlain; i++ ) {
      await reset();
      const since = await ctx.lastMessageId();
      const bolt = await ctx.use({ tokenId: warlock.id, identifier: "fire-bolt", activityType: "attack", targetTokenIds: [zombie.id] });
      const r = await ctx.settle(bolt.usageMessageId).catch(() => null);
      const target = r?.targets?.[0];
      if ( !target?.hit ) continue;
      await sleep(3500);   // damage, then the saving throw played by the active GM
      const messages = await ctx.messagesSince(since);
      const save = messages.find(m => m.flags?.["dnd5e-combat"]?.fortitude);
      const hp = await ctx.hp(zombie);
      const st = await statuses();
      if ( target.critical ) {
        if ( seenCritical ) continue;
        seenCritical = true;
        ctx.expect(!save, "critical hit: no save");
        ctx.expect((hp === 0) && st.has("dead"), `critical hit: Mort at 0 HP (${hp} HP, ${[...st].join(", ") || "no status"})`);
        continue;
      }
      seenPlain = true;
      if ( !ctx.expect(!!save, "hit without a critical: one Robustesse de la non-vie save") ) return;
      const { dc } = save.flags["dnd5e-combat"].fortitude;
      const total = save.rolls?.[0]?.total;
      const damage = (messages.find(m => m.type === "damage")?.rolls ?? []).reduce((n, x) => n + (x.total ?? 0), 0);
      ctx.expect(/constitution|con/i.test(JSON.stringify(save)), "Constitution save");
      if ( damage ) ctx.expect(dc === 5 + damage, `DC 5 + damage taken (${dc}, ${damage} damage)`);
      if ( total >= dc ) ctx.expect((hp === 1) && !st.has("dead") && !st.has("unconscious"),
        `succeeded (${total} against DC ${dc}): stays at 1 HP, standing (${hp} HP, ${[...st].join(", ") || "no status"})`);
      else ctx.expect((hp === 0) && st.has("dead"), `failed (${total} against DC ${dc}): Mort at 0 HP (${hp} HP, ${[...st].join(", ") || "no status"})`);
    }
    ctx.expect(seenPlain, "a Trait de feu hits without a critical (20 tries at most)");
  }
};
