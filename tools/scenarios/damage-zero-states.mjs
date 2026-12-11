/**
 * Damage spec DAM-72, DAM-62, DAM-81 (journal §17.1): the states at 0 Hit Points, in the Arène de test (Zombi, Guerrier).
 *  1. In combat, dnd5e's "apply downed" setting switched off: the Zombi at 0 HP is Dead, the Guerrier Unconscious, both marked by
 *     the engine. Opposite: with dnd5e's setting on "all", the state is there once, not twice.
 *  2. Healing above 0: the engine's Dead and any Stable fall, dnd5e clears the death saving throws. Opposite: a Dead the GM set by
 *     hand on a creature that has Hit Points stays when it is healed.
 *  3. Death saving throws (dice forced): a 20 brings the Guerrier back with 1 HP, a 1 counts two failures; opposite: a 12 counts
 *     one success and the Guerrier stays at 0.
 * Put back: Hit Points, death saving throws, states, dnd5e's setting, the combat.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const DOWNED = ["unconscious", "incapacitated", "prone", "dead", "stable", "bloodied"];

export default {
  name: "damage — states at 0 HP whatever dnd5e's setting, healing clears them, death saves on 20 and 1",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( ["Zombi", "Guerrier"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Zombi and Guerrier needed: not applicable"); return; }
    const zombi = await ctx.token("Zombi");
    const guerrier = await ctx.token("Guerrier");
    const script = async (code, args) => (await ctx.call("run-script", { code, args }))?.result;
    /** Statuses, engine-marked statuses and death saving throws of a token's actor. */
    const stateOf = token => script(`
      const actor = canvas.tokens.get(args.t)?.actor;
      const live = actor.effects.filter(e => !e.disabled);
      return { hp: actor.system.attributes.hp.value, statuses: [...actor.statuses],
        marked: live.filter(e => e.getFlag("dnd5e-combat", "death")).flatMap(e => [...e.statuses]),
        dead: live.filter(e => e.statuses.has("dead")).length,
        death: { success: actor.system.attributes.death?.success ?? 0, failure: actor.system.attributes.death?.failure ?? 0 } };`,
    { t: token.id });
    const waitState = async (token, test) => {
      let s = await stateOf(token);
      for ( let i = 0; (i < 20) && !test(s); i++ ) { await pause(250); s = await stateOf(token); }
      return s;
    };
    const clear = async token => {
      for ( const s of DOWNED ) await ctx.removeStatusEffects(token, s);
    };
    const resetDeath = token => ctx.call("update-actor", { actorId: token.actorId, actorData: {
      "system.attributes.death.success": 0, "system.attributes.death.failure": 0 } });

    for ( const token of [zombi, guerrier] ) {
      const hp0 = await ctx.hp(token);
      ctx.restore(async () => {
        await ctx.setHp(token, hp0);
        await pause(500);
        await clear(token);
      });
    }
    ctx.restore(() => resetDeath(guerrier));
    const downed = await ctx.engine("foreignSetting", { namespace: "dnd5e", key: "autoApplyDowned" });
    if ( !ctx.expect(!downed.absent, "dnd5e's « apply downed » setting exists") ) return;
    ctx.restore(() => ctx.engine("foreignSetting", { namespace: "dnd5e", key: "autoApplyDowned", value: downed.before }));
    ctx.restore(() => script("CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;"));

    // 1. In combat, dnd5e's setting off, then on.
    await ctx.startCombat([guerrier, zombi]);
    const combat = await ctx.combat();
    const c = combat.combat ?? combat.combats?.[0] ?? combat;
    for ( const [t, v] of [[guerrier, 20], [zombi, 10]] ) {
      const id = c.combatants?.find(x => x.tokenId === t.id)?.id;
      if ( id ) await ctx.call("set-initiative", { combatantId: id, value: v, combatId: ctx.ownCombat });
    }
    const dropToZero = async token => {
      const hp = await ctx.hp(token);
      await ctx.engine("hurt", { tokenId: token.id, amount: hp, type: "radiant" });   // radiant: no Undead Fortitude
    };
    for ( const mode of ["none", "all"] ) {
      await ctx.engine("foreignSetting", { namespace: "dnd5e", key: "autoApplyDowned", value: mode });
      for ( const [token, status] of [[zombi, "dead"], [guerrier, "unconscious"]] ) {
        await dropToZero(token);
        const s = await waitState(token, x => x.statuses.includes(status));
        await pause(800);
        const after = await stateOf(token);
        if ( mode === "none" ) {
          ctx.expect(after.hp === 0 && after.statuses.includes(status) && after.marked.includes(status),
            `in combat, dnd5e's setting « none »: ${token.name} at 0 HP is ${status}, set by the engine (${JSON.stringify(s)})`);
        } else {
          const count = after.statuses.includes("dead") ? after.dead : (after.statuses.includes(status) ? 1 : 0);
          ctx.expect(after.statuses.includes(status) && (count === 1),
            `opposite, dnd5e's setting « all »: ${token.name} is ${status} once, not twice (${JSON.stringify(after)})`);
        }
        // Healed: the engine (and dnd5e) take their own marks off; clearing at the same time raced them (« does not exist »).
        await ctx.engine("heal", { tokenId: token.id, amount: 10 });
        await waitState(token, x => !x.statuses.includes("dead") && !x.statuses.includes("unconscious"));
        await pause(500);
        await clear(token);
        await resetDeath(token).catch(err => ctx.log(`death saves of ${token.name}: ${err.message}`));
      }
    }
    await ctx.engine("foreignSetting", { namespace: "dnd5e", key: "autoApplyDowned", value: downed.before });
    if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }); ctx.ownCombat = null; }
    await pause(800);

    // 2. Healing above 0 clears the engine's marks and the death saving throws.
    await dropToZero(zombi);
    await waitState(zombi, x => x.statuses.includes("dead"));
    await ctx.engine("heal", { tokenId: zombi.id, amount: 5 });
    const zHealed = await waitState(zombi, x => !x.statuses.includes("dead"));
    ctx.expect((zHealed.hp > 0) && !zHealed.statuses.includes("dead"),
      `healed, the Zombi loses the Dead the engine had set (${JSON.stringify(zHealed)})`);

    await dropToZero(guerrier);
    await waitState(guerrier, x => x.statuses.includes("unconscious"));
    await ctx.call("set-status", { tokenId: guerrier.id, statusId: "stable", active: true });
    await ctx.call("update-actor", { actorId: guerrier.actorId, actorData: {
      "system.attributes.death.success": 1, "system.attributes.death.failure": 1 } });
    await pause(500);
    const before = await stateOf(guerrier);
    ctx.expect(before.statuses.includes("stable") && (before.death.failure === 1),
      `the Guerrier at 0 HP is Stable with one success and one failure (${JSON.stringify(before)})`);
    await ctx.engine("heal", { tokenId: guerrier.id, amount: 5 });
    const gHealed = await waitState(guerrier, x => !x.statuses.includes("stable") && !x.statuses.includes("unconscious"));
    ctx.expect((gHealed.hp > 0) && !gHealed.statuses.includes("stable") && !gHealed.statuses.includes("unconscious"),
      `healed, the Guerrier is neither Stable nor Unconscious (${JSON.stringify(gHealed.statuses)})`);
    ctx.expect((gHealed.death.success === 0) && (gHealed.death.failure === 0),
      `dnd5e cleared its death saving throws (${JSON.stringify(gHealed.death)})`);

    // Opposite: a Dead the GM set by hand on a creature with Hit Points is not the engine's: healing leaves it.
    await ctx.setHp(zombi, 3);
    await ctx.call("set-status", { tokenId: zombi.id, statusId: "dead", active: true });
    await pause(500);
    await ctx.engine("heal", { tokenId: zombi.id, amount: 2 });
    await pause(1200);
    const byHand = await stateOf(zombi);
    ctx.expect(byHand.statuses.includes("dead") && !byHand.marked.includes("dead"),
      `opposite: the Dead the GM set by hand stays after healing (${JSON.stringify(byHand)})`);
    await clear(zombi);

    // 3. Death saving throws with forced dice.
    const deathSave = async face => {
      await ctx.setHp(guerrier, 0);
      await resetDeath(guerrier);
      await pause(600);
      await ctx.engine("rigD20", { face, count: 1 });
      await script(`await canvas.tokens.get(args.t)?.actor?.rollDeathSave({}, { configure: false }); return true;`, { t: guerrier.id });
      await script("CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;");
      await pause(1500);
      return stateOf(guerrier);
    };
    const twenty = await deathSave(20);
    ctx.expect(twenty.hp === 1, `a 20 on the death saving throw brings the Guerrier back with 1 HP (${JSON.stringify(twenty)})`);
    const one = await deathSave(1);
    ctx.expect((one.hp === 0) && (one.death.failure === 2), `a 1 counts as two failures (${JSON.stringify(one.death)})`);
    const twelve = await deathSave(12);
    ctx.expect((twelve.hp === 0) && (twelve.death.success === 1) && (twelve.death.failure === 0),
      `opposite: a 12 counts one success, the Guerrier stays at 0 HP (${JSON.stringify(twelve)})`);
  }
};
