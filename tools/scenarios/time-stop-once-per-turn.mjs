/**
 * Time Stop (`extraTurns`, issue #274, §664): each turn in a row is a new turn, so what is "once per turn" comes back on each of
 * them although the tracker does not move. Guerrier and Bandit (300 HP, next to him); the Guerrier gets Savage Attacker ("auto"
 * mode: the first weapon hit of the turn has it) and two extra turns (the flag the cast writes, checked by `time-stop`).
 *  1. His own turn: the first hit has Savage Attacker, the second does not (control).
 *  2. Each extra turn ("next turn" held on him): the turn key has the rank of the turn in a row (`…+1`, `…+2`), the first hit has
 *     Savage Attacker again, the second does not.
 *  3. After the last one, "next turn" gives the Bandit its turn (control).
 * Before the fix of §664 the keys of Savage Attacker, Sneak Attack, smites and "once per turn" bonus damage were built from the
 * tracker's round and turn only: spent on the first turn, they stayed spent for the whole Time Stop.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Time Stop — once per turn comes back on each turn in a row (Savage Attacker)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const need = ["Guerrier", "Bandit"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    const fighter = await ctx.token("Guerrier");
    const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 15000 }))?.result;
    const homes = new Map();
    for ( const t of [fighter, bandit] ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });
    const f0 = homes.get(fighter.id).pos;

    const { data: bdata } = await ctx.call("get-scene-object", { type: "Token", objectId: bandit.id });
    const max0 = bdata.delta?.system?.attributes?.hp?.max ?? null;
    ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id,
      data: max0 === null ? { "delta.system.attributes.hp.-=max": null } : { "delta.system.attributes.hp.max": max0 } }).catch(() => {}));
    ctx.restore(async () => {
      for ( const [id, h] of homes ) {
        await ctx.call("move-token", { tokenId: id, x: h.pos.x, y: h.pos.y, elevation: h.pos.elevation ?? 0 }).catch(() => {});
        if ( id !== bandit.id ) await ctx.setHp(tokens.find(x => x.id === id), h.hp);
      }
    });
    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before })); return r; };
    await setting("savageAttackerMode", "auto");

    const actor = await ctx.call("get-actor", { actorId: fighter.actorId });
    if ( !(actor.items ?? []).some(i => ["savage-attacker", "soldier-feature"].includes(i.system?.identifier)) ) {
      const made = await ctx.call("upsert-actor-item", { actorId: fighter.actorId,
        itemData: { name: "Savage Attacker (test)", type: "feat", system: { identifier: "savage-attacker" } }, match: { path: "name", value: "Savage Attacker (test)" } });
      const id = made?.item?._id ?? made?._id ?? made?.itemId ?? null;
      ctx.restore(() => (id ? ctx.call("remove-embedded-item", { documentType: "Actor", id: fighter.actorId, itemId: id }).catch(() => {}) : null));
    }
    const clearFlags = () => ctx.call("update-actor", { actorId: fighter.actorId,
      actorData: { [`flags.${MODULE_ID}.-=savageAttacker`]: null, [`flags.${MODULE_ID}.-=extraTurns`]: null } }).catch(() => {});
    await clearFlags();
    ctx.restore(clearFlags);
    const sword = await ctx.itemId(fighter.id, "greatsword");
    if ( !ctx.expect(!!sword, "the Guerrier has his greatsword") ) return;

    await ctx.call("update-scene-object", { type: "Token", objectId: bandit.id, data: { "delta.system.attributes.hp.max": 300, "delta.system.attributes.hp.value": 300 } });
    await ctx.call("move-token", { tokenId: bandit.id, x: f0.x + grid, y: f0.y, elevation: 0 });
    await pause(600);

    /** A greatsword swing: did it hit, and did its damage have Savage Attacker? */
    const attack = async () => {
      const since = await ctx.lastMessageId();
      const u = await ctx.use({ tokenId: fighter.id, itemId: sword, activityType: "attack", targetTokenIds: [bandit.id], usageConfig: { [MODULE_ID]: { confirmed: true } } });
      let hit = null;
      for ( const until = Date.now() + 20000; Date.now() < until; await pause(400) ) {
        const res = await ctx.resolution(u.usageMessageId);
        const t = res?.targets?.find(x => x.name === bandit.name);
        if ( (t?.hit === false) || ["missed", "undone"].includes(res?.step) ) { hit = false; break; }
        if ( t?.hit === true ) { hit = true; break; }
      }
      await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(1500);
      const damage = (await ctx.messagesSince(since)).find(m => m.type === "damage");
      return { hit, savage: damage?.flags?.[MODULE_ID]?.savageAttacker === true, formula: damage?.rolls?.[0]?.formula ?? damage?.formula ?? "" };
    };
    const hitUntil = async () => {
      for ( let n = 0; n < 20; n++ ) { const a = await attack(); if ( a.hit ) return a; }
      return null;
    };

    await ctx.startCombat([fighter, bandit]);
    const cid = ctx.ownCombat;
    const ids = await script(`const c = game.combats.get(args.cid); return Object.fromEntries(c.combatants.map(x => [x.tokenId, x.id]));`, { cid });
    for ( const [t, v] of [[fighter, 20], [bandit, 5]] ) await ctx.call("set-initiative", { combatantId: ids[t.id], value: v, combatId: cid });
    const state = () => script(`const c = game.combats.get(args.cid); return { round: c.round, turn: c.turn, current: c.combatant?.tokenId ?? null };`, { cid });
    for ( let i = 0; (i < 3) && ((await state()).current !== fighter.id); i++ ) { await ctx.nextTurn(); await pause(1500); }
    if ( !ctx.expect((await state()).current === fighter.id, "the Guerrier's turn") ) return;
    const round0 = (await state()).round;
    await script(`await canvas.tokens.get(args.id).actor.setFlag("${MODULE_ID}", "extraTurns", { combat: args.cid, left: 2, taken: 0, item: "Time Stop" }); return true;`,
      { id: fighter.id, cid });
    const turnKey = async () => (await ctx.engine("attacksThisTurn", {}))?.turn ?? null;
    const key0 = await turnKey();

    // 1 and 2: his own turn, then two turns in a row.
    for ( let n = 0; n <= 2; n++ ) {
      const label = n ? `extra turn ${n}` : "his own turn";
      if ( n ) {
        await ctx.nextTurn();
        await pause(2500);
        const s = await state();
        if ( !ctx.expect((s.current === fighter.id) && (s.round === round0), `${label}: the Guerrier again, round ${round0} (${JSON.stringify(s)})`) ) return;
        const key = await turnKey();
        ctx.expect(key === `${key0}+${n}`, `${label}: the turn key has its rank (${key0} → ${key})`);
      }
      const first = await hitUntil();
      if ( !ctx.expect(!!first, `${label}: a first hit (20 tries at most)`) ) return;
      ctx.expect(first.savage, `${label}: the first hit has Savage Attacker (${first.formula})`);
      const second = await hitUntil();
      if ( !ctx.expect(!!second, `${label}: a second hit (20 tries at most)`) ) return;
      ctx.expect(!second.savage, `${label}: the second hit of the turn does not (${second.formula})`);
    }

    // 3. Control: the Bandit plays.
    await ctx.nextTurn();
    await pause(2500);
    const s = await state();
    ctx.expect(s.current === bandit.id, `after the last extra turn: the Bandit plays (${JSON.stringify(s)})`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
