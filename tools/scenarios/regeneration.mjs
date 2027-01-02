/**
 * M8 (SPEC §18.13) — Regeneration. World `ravenloft`: the Troll's Regeneration (Monster Manual) lent to the Brown Bear.
 *  1. At the start of its turn, the Bear regains HP.
 *  2. Kaalisti's Fire Bolt hits it: on the next turn, no regeneration.
 *  3. At 0 HP it is Unconscious, not Dead (dnd5e's automatic Death is removed); at the start of its turn it regenerates.
 *  4. At 0 HP and burned: at the start of its turn, it dies.
 * Initiative forced: Kaalisti, then the Bear.
 */
const TROLL = "Compendium.dnd-monster-manual.actors.Actor.mmTroll000000000";
/** The Bear's Hit Point maximum during the scenario. */
const TOUGH = 300;
const sleep = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "régénération — soin au début du tour, coupée par le feu, troll à 0 PV",

  async run(ctx) {
    // Absent from `dnd-6`: placed for the scenario from their sheet (Monster Manual 2024, otherwise dnd5e's SRD 2024).
    await ctx.cast({ "Ours brun": "mmBrownBear00000" }, { near: "Zombi" });
    const { tokens } = await ctx.scene();
    if ( !["Ours brun", "Kaalisti"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Ours brun or Kaalisti absent: not applicable"); return; }
    const bear = await ctx.token("Ours brun");
    const warlock = await ctx.token("Kaalisti");
    const hp0 = await ctx.hp(bear);
    ctx.restore(() => ctx.setHp(bear, hp0));
    for ( const s of ["dead", "unconscious", "prone", "incapacitated"] ) ctx.restore(() => ctx.removeStatusEffects(bear, s));
    const { data: tok } = await ctx.call("get-scene-object", { type: "Token", objectId: bear.id });
    ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: bear.id,
      data: { "delta.flags.dnd5e-combat.-=regenerationStopped": null } }).catch(() => {}));

    // 300 Hit Points for the time of the scenario: a Fire Bolt, even critical, must burn the Bear without dropping it to 0 (at 0 Hit
    // Points and burned it dies at the start of its turn: step 4, not step 2).
    const max0 = tok.delta?.system?.attributes?.hp?.max ?? null;
    ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: bear.id,
      data: max0 === null ? { "delta.system.attributes.hp.-=max": null } : { "delta.system.attributes.hp.max": max0 } }).catch(() => {}));
    await ctx.call("update-scene-object", { type: "Token", objectId: bear.id, data: { "delta.system.attributes.hp.max": TOUGH } });

    const { data: troll } = await ctx.call("get-compendium-entry", { uuid: TROLL });
    const { _id, folder, ownership, _stats, ...itemData } = troll.items.find(i => i.system?.identifier === "regeneration");
    const up = await ctx.call("upsert-actor-item", { actorId: tok.actorId, itemData, match: { path: "system.identifier", value: "regeneration" } });
    const itemId = up.itemId ?? up.id ?? up.item?._id ?? (await ctx.itemId(bear.id, "regeneration"));
    ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: tok.actorId, itemId }).catch(() => {}));

    await ctx.startCombat([warlock, bear]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const combat = await state();
    for ( const [token, value] of [[warlock, 20], [bear, 10]] ) {
      await ctx.call("set-initiative", { combatantId: combat.combatants.find(x => x.tokenId === token.id).id, value, combatId: ctx.ownCombat });
    }
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    /** Advances to the start of this token's turn. */
    const turnOf = async token => {
      for ( let i = 0; (i < 3) && ((await current()) !== token.id); i++ ) { await ctx.nextTurn(); await sleep(1500); }
      return (await current()) === token.id;
    };
    const statuses = async () => new Set((await ctx.effects(bear)).filter(e => !e.disabled).flatMap(e => e.statuses ?? []));
    if ( !ctx.expect(await turnOf(warlock), "Kaalisti's turn") ) return;

    // 1. Healing at the start of the turn.
    await ctx.setHp(bear, 10);
    await ctx.nextTurn(); await sleep(2500);
    ctx.expect((await ctx.hp(bear)) > 10, `start of the Ours's turn: regenerates (10 → ${await ctx.hp(bear)} HP)`);

    // 2. Burned: no regeneration on the next turn.
    const burn = async () => {
      for ( let i = 0; i < 20; i++ ) {
        const bolt = await ctx.use({ tokenId: warlock.id, identifier: "fire-bolt", activityType: "attack", targetTokenIds: [bear.id] });
        const r = await ctx.settle(bolt.usageMessageId).catch(() => null);
        if ( r?.targets?.[0]?.hit ) return true;
      }
      return false;
    };
    if ( !ctx.expect(await turnOf(warlock), "Kaalisti's turn") ) return;
    await ctx.setHp(bear, TOUGH);
    if ( !ctx.expect(await burn(), "Trait de feu: hit") ) return;
    await sleep(1000);
    const burnt = await ctx.hp(bear);
    await ctx.nextTurn(); await sleep(2500);
    ctx.expect((await ctx.hp(bear)) === burnt, `burnt: no regeneration this turn (${burnt} → ${await ctx.hp(bear)} HP)`);

    // 3. At 0 HP: Unconscious, then regenerates.
    if ( !ctx.expect(await turnOf(warlock), "Kaalisti's turn") ) return;
    await ctx.setHp(bear, 0);
    await sleep(2000);
    let st = await statuses();
    ctx.expect(st.has("unconscious") && !st.has("dead"), `0 HP: Inconscient, not Mort (${[...st].join(", ")})`);
    await ctx.nextTurn(); await sleep(2500);
    st = await statuses();
    ctx.expect(((await ctx.hp(bear)) > 0) && !st.has("dead") && !st.has("unconscious"), `start of its turn: regenerates and gets back up (${await ctx.hp(bear)} HP, ${[...st].join(", ")})`);

    // 4. At 0 HP and burned: dies at the start of its turn.
    if ( !ctx.expect(await turnOf(warlock), "Kaalisti's turn") ) return;
    await ctx.setHp(bear, 1);
    if ( !ctx.expect(await burn(), "Trait de feu: hit") ) return;
    await sleep(1000);
    await ctx.setHp(bear, 0);
    await sleep(1500);
    ctx.expect(!(await statuses()).has("dead"), "burnt at 0 HP: not Mort yet");
    await ctx.nextTurn(); await sleep(2500);
    st = await statuses();
    ctx.expect(st.has("dead") && ((await ctx.hp(bear)) === 0), `start of its turn at 0 HP without regenerating: Mort (${[...st].join(", ")})`);
  }
};
