/**
 * Turn spec TRN-110 (Decision §15.2, issue #396): going back to the previous turn gives a fresh budget again, but plays no start of
 * turn effect again. Guerrier (0 HP, no player: the engine rolls his Death Saving Throw, §17), Ours brun (the Troll's Regeneration from
 * the Monster Manual, declared at 7 HP, §18.13) and Zombi (Burning, 1d4 fire at the start of its turn, §212; 300 HP for the test).
 * Fixed initiative: Guerrier, Ours, Zombi. "Previous turn" goes through `Combat#previousTurn`, the tracker's own call.
 *  1. Forward (opposite case): the Guerrier rolls once, the Ours regains 7 HP once, the Zombi burns once.
 *  2. Back to the Ours from the Zombi's turn: no Hit Points regained again.
 *  3. Forward again to the Zombi (opposite case): it burns once, as usual; its Action is spent.
 *  4. Back to the Guerrier from the Ours's turn: no new Death Saving Throw.
 *  5. Back across the round, from the Guerrier (round 3) to the Zombi (round 2): no fire damage again, and a fresh budget.
 * Everything is put back: Hit Points, death counters, statuses, the borrowed item, the Zombi's maximum.
 */
const TROLL = "Compendium.dnd-monster-manual.actors.Actor.mmTroll000000000";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "previous turn — fresh budget, no Death Saving Throw, Regeneration or Burning played again (TRN-110)",

  async run(ctx) {
    await ctx.cast({ "Ours brun": "mmBrownBear00000" }, { near: "Zombi" });
    const { tokens } = await ctx.scene();
    const need = ["Guerrier", "Ours brun", "Zombi"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} needed: not applicable`); return; }
    const [fighter, bear, zombie] = await Promise.all(need.map(n => ctx.token(n)));
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 15000 }))?.result;

    // Put back.
    const hp0 = new Map();
    for ( const t of [fighter, bear] ) hp0.set(t.id, await ctx.hp(t));
    const resetDeath = () => ctx.call("update-actor", { actorId: fighter.actorId, actorData: {
      "system.attributes.death.success": 0, "system.attributes.death.failure": 0 } });
    ctx.restore(async () => {
      for ( const t of [fighter, bear] ) await ctx.setHp(t, hp0.get(t.id));
      await resetDeath();
      for ( const t of [fighter, bear, zombie] ) {
        for ( const s of ["burning", "unconscious", "incapacitated", "prone", "dead", "stable", "bloodied"] ) await ctx.removeStatusEffects(t, s);
      }
    });
    const { data: zdata } = await ctx.call("get-scene-object", { type: "Token", objectId: zombie.id });
    const max0 = zdata.delta?.system?.attributes?.hp?.max ?? null;
    ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: zombie.id, data: { "delta.system.attributes.hp.max": max0 } }).catch(() => {}));
    ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: bear.id,
      data: { "delta.flags.dnd5e-combat.-=regenerationStopped": null } }).catch(() => {}));

    // The Troll's Regeneration lent to the Ours, declared: 7 HP, stopped by radiant only.
    const { data: btok } = await ctx.call("get-scene-object", { type: "Token", objectId: bear.id });
    const { data: troll } = await ctx.call("get-compendium-entry", { uuid: TROLL });
    const { _id, folder, ownership, _stats, ...itemData } = troll.items.find(i => i.system?.identifier === "regeneration");
    itemData.flags = { ...(itemData.flags ?? {}), "dnd5e-combat": { regeneration: { amount: 7, stoppedBy: ["radiant"] } } };
    const up = await ctx.call("upsert-actor-item", { actorId: btok.actorId, itemData, match: { path: "system.identifier", value: "regeneration" } });
    const regenId = up.itemId ?? up.id ?? up.item?._id ?? (await ctx.itemId(bear.id, "regeneration"));
    ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: btok.actorId, itemId: regenId }).catch(() => {}));

    // The combat, fixed initiative.
    await ctx.startCombat([fighter, bear, zombie]);
    const cid = ctx.ownCombat;
    const ids = await script(`return Object.fromEntries(game.combats.get(args.cid).combatants.map(x => [x.tokenId, x.id]));`, { cid });
    for ( const [t, value] of [[fighter, 20], [bear, 15], [zombie, 10]] ) await ctx.call("set-initiative", { combatantId: ids[t.id], value, combatId: cid });
    const state = () => script(`const c = game.combats.get(args.cid); return { round: c.round, turn: c.turn, current: c.combatant?.tokenId ?? null };`, { cid });
    const next = async () => { await ctx.nextTurn(); await pause(4000); return state(); };
    const previous = async () => { await script(`await game.combats.get(args.cid).previousTurn(); return true;`, { cid }); await pause(4000); return state(); };
    for ( let i = 0; (i < 4) && ((await state()).current !== zombie.id); i++ ) await next();
    if ( !ctx.expect((await state()).current === zombie.id, "the Zombi's turn") ) return;

    // The three states, set on the Zombi's turn (round 1), so that each comes into play at the next turn start.
    const deathOf = async () => {
      const actor = await ctx.call("get-actor", { actorId: fighter.actorId });
      const d = (actor.system ?? actor.actor?.system ?? {}).attributes?.death ?? {};
      return { success: d.success ?? 0, failure: d.failure ?? 0, hp: await ctx.hp(fighter) };
    };
    const atZero = async () => { await ctx.setHp(fighter, 0); await resetDeath(); await pause(1500); };
    const untouched = d => (d.success === 0) && (d.failure === 0) && (d.hp === 0);
    const show = d => `${d.success} success / ${d.failure} failure, ${d.hp} HP`;
    await atZero();
    await ctx.setHp(bear, 10);
    await ctx.call("update-scene-object", { type: "Token", objectId: zombie.id, data: { "delta.system.attributes.hp.max": 300, "delta.system.attributes.hp.value": 300 } });
    await ctx.call("set-status", { tokenId: zombie.id, statusId: "burning", active: true });
    await pause(1000);
    const burnt = (before, after) => (before - after >= 1) && (before - after <= 4);

    // 1. Forward: each plays once.
    let s = await next();
    if ( !ctx.expect((s.current === fighter.id) && (s.round === 2), `round 2, the Guerrier (${JSON.stringify(s)})`) ) return;
    const d1 = await deathOf();
    ctx.expect(!untouched(d1), `forward: the Guerrier's Death Saving Throw is rolled at the start of his turn (${show(d1)})`);
    s = await next();
    if ( !ctx.expect(s.current === bear.id, `the Ours (${JSON.stringify(s)})`) ) return;
    const b1 = await ctx.hp(bear);
    ctx.expect(b1 === 17, `forward: the Ours regains 7 HP at the start of its turn (10 → ${b1})`);
    const z0 = await ctx.hp(zombie);
    s = await next();
    if ( !ctx.expect(s.current === zombie.id, `the Zombi (${JSON.stringify(s)})`) ) return;
    const z1 = await ctx.hp(zombie);
    ctx.expect(burnt(z0, z1), `forward: the burning Zombi takes 1d4 fire at the start of its turn (${z0} → ${z1})`);

    // 2. Back to the Ours.
    s = await previous();
    if ( !ctx.expect((s.current === bear.id) && (s.round === 2), `previous turn: back to the Ours, round 2 (${JSON.stringify(s)})`) ) return;
    const b2 = await ctx.hp(bear);
    ctx.expect(b2 === b1, `going back: the Ours regains no Hit Points again (${b1} → ${b2})`);
    ctx.expect((await ctx.hp(zombie)) === z1, `going back: the Zombi's Hit Points do not move (${z1} → ${await ctx.hp(zombie)})`);

    // 3. Forward again to the Zombi: it burns once, as usual.
    s = await next();
    if ( !ctx.expect(s.current === zombie.id, `next turn: the Zombi again (${JSON.stringify(s)})`) ) return;
    const z3 = await ctx.hp(zombie);
    ctx.expect(burnt(z1, z3), `forward again: the Zombi burns once (${z1} → ${z3})`);
    ctx.expect((await ctx.hp(bear)) === b1, `the Ours's Hit Points do not move on the Zombi's turn (${await ctx.hp(bear)})`);
    // Only characters carry the engine's base action items: the Zombi's Action is spent through the public budget API.
    await script(`return game.modules.get("dnd5e-combat").api.budget.spend(canvas.tokens.get(args.id).actor, "action");`, { id: zombie.id });
    await pause(1000);
    const spent = await ctx.engine("budget", { tokenId: zombie.id });
    ctx.expect(spent?.action === 0, `the Zombi spends its Action (action ${spent?.action})`);

    // 4. Back to the Guerrier: round 3, his turn (rolled forward), the Ours's turn, then back.
    await atZero();
    s = await next();
    if ( !ctx.expect((s.current === fighter.id) && (s.round === 3), `round 3, the Guerrier (${JSON.stringify(s)})`) ) return;
    const d4 = await deathOf();
    ctx.expect(!untouched(d4), `forward: a Death Saving Throw again at the start of his next turn (${show(d4)})`);
    s = await next();
    if ( !ctx.expect(s.current === bear.id, `the Ours (${JSON.stringify(s)})`) ) return;
    await atZero();
    s = await previous();
    if ( !ctx.expect((s.current === fighter.id) && (s.round === 3), `previous turn: back to the Guerrier, round 3 (${JSON.stringify(s)})`) ) return;
    const d5 = await deathOf();
    ctx.expect(untouched(d5), `going back: no Death Saving Throw asked again (${show(d5)})`);

    // 5. Back across the round, to the Zombi.
    const z5 = await ctx.hp(zombie);
    s = await previous();
    if ( !ctx.expect((s.current === zombie.id) && (s.round === 2), `previous turn: back to the Zombi, round 2 (${JSON.stringify(s)})`) ) return;
    const z6 = await ctx.hp(zombie);
    ctx.expect(z6 === z5, `going back across the round: the Zombi takes no fire again (${z5} → ${z6})`);
    const fresh = await ctx.engine("budget", { tokenId: zombie.id });
    ctx.expect((fresh?.action === 1) && (fresh?.bonus === 1), `going back: the Zombi's budget is fresh (action ${fresh?.action}, bonus ${fresh?.bonus})`);
    ctx.expect(untouched(await deathOf()), "going back: the Guerrier's counters do not move");

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
