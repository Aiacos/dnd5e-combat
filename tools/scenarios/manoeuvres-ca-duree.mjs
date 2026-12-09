/**
 * §89, §90, §669 — Battle Master maneuvers that add a rolled die to AC (Evasive Footwork, Bait and Switch) must end "until the start of
 * your next turn" (Discord report, 2026-12-09: the bonus stayed forever). The Fighter becomes level 3 and borrows, from the Player's
 * Handbook compendium, the Battle Master, Combat Superiority and both maneuvers; combat Fighter (20), Bandit (10), Cleric (5).
 * Checks, for each maneuver used on the Fighter's turn:
 *  - the AC bonus is there, and its effect carries an expiry (the activity's `sourceStart`);
 *  - it is still there on the Bandit's and the Cleric's turns;
 *  - it is gone at the start of the Fighter's next turn.
 */
const PHB = "Compendium.dnd-players-handbook.classes.Item";
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "Battle Master — rolled AC bonus ends at the start of the Fighter's next turn",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Guerrier", "Bandit", "Clerc"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Guerrier, Bandit or Clerc missing: not applicable"); return; }
    const fighter = await ctx.token("Guerrier");
    const bandit = await ctx.token("Bandit");
    const cleric = await ctx.token("Clerc");
    const grid = await ctx.gridSize();
    const g = await ctx.position(fighter);
    for ( const t of [fighter, bandit, cleric] ) {
      const p = await ctx.position(t);
      ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: p.x, y: p.y, elevation: p.elevation }));
    }
    await ctx.call("move-token", { tokenId: bandit.id, x: g.x + (3 * grid), y: g.y, elevation: 0 });
    await ctx.call("move-token", { tokenId: cleric.id, x: g.x + grid, y: g.y, elevation: 0 });
    await pause(800);

    // Fighter level 3 for the scenario.
    const actor = await ctx.call("get-actor", { actorId: fighter.actorId });
    const cls = (actor.items ?? []).find(i => (i.type === "class") && (i.system?.identifier === "fighter"));
    if ( !ctx.expect(!!cls, "the Fighter has its fighter class") ) return;
    const levels0 = cls.system.levels;
    ctx.restore(() => ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData: { "system.levels": levels0 }, match: { path: "_id", value: cls._id } }).catch(() => {}));
    await ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData: { "system.levels": Math.max(3, levels0) }, match: { path: "_id", value: cls._id } });
    const lend = async id => {
      const uuid = `${PHB}.${id}`;
      const { data } = await ctx.call("get-compendium-entry", { uuid });
      const { _id, folder, ownership, _stats, ...itemData } = data;
      itemData.flags = { ...(itemData.flags ?? {}), dnd5e: { ...(itemData.flags?.dnd5e ?? {}), sourceId: uuid } };
      const r = await ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: uuid } });
      ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: fighter.actorId, itemId: r.id }).catch(() => {}));
      return r.id;
    };
    await lend("phbftrBattleMast");
    const superiority = await lend("phbftrCombatSupe");
    await lend("phbmnvEvasiveFoo");
    await lend("phbmnvBaitandSwi");
    await pause(1500);
    const refill = () => ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData: { "system.uses.spent": 0 }, match: { path: "_id", value: superiority } });
    const acOf = async t => (await ctx.engine("stats", { tokenId: t.id }))?.ac ?? null;
    const acEffects = async t => (await ctx.effects(t)).filter(e => (e.changes ?? e.system?.changes ?? []).some(c => c.key === "system.attributes.ac.bonus")
      && /AC \+|CA \+|Evasive|Bait|évasif|Chassé/i.test(e.name ?? ""));
    for ( const t of [fighter, cleric] ) ctx.restore(async () => {
      for ( const e of await acEffects(t) ) await ctx.call("remove-embedded-effect", { documentType: "Actor", id: t.actorId, effectId: e._id ?? e.id }).catch(() => {});
    });

    const known = async () => (await ctx.call("list-dialogs", {})).windows.map(w => w.id);
    const answer = async (ids, re, ms=9000) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: ids, waitMs: 1500, details: true }).catch(() => null);
        for ( const d of r?.windows ?? [] ) {
          const b = (d.buttons ?? []).find(x => re.test(x.label ?? ""));
          if ( b ) { await ctx.call("answer-dialog", { id: d.id, button: b.action ?? b.label }); return true; }
        }
      }
      return false;
    };

    await ctx.startCombat([fighter, bandit, cleric]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const combat = await state();
    for ( const [tok, init] of [[fighter, 20], [bandit, 10], [cleric, 5]] ) {
      const c = combat.combatants.find(x => x.tokenId === tok.id);
      if ( c ) await ctx.call("set-initiative", { combatantId: c.id, value: init, combatId: ctx.ownCombat });
    }
    await pause(1500);
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const turnOf = async token => { for ( let i = 0; (i < 5) && ((await current()) !== token.id); i++ ) { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1500); } return (await current()) === token.id; };
    const nextTurn = async () => { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(2500); };

    /** Uses a maneuver on the Fighter's turn, then follows the bonus on `holder` through one full round. */
    const follow = async (label, holder, use) => {
      if ( !ctx.expect(await turnOf(fighter), `${label}: Fighter's turn`) ) return;
      await refill();
      const ac0 = await acOf(holder);
      await use();
      await pause(4000);
      const ac1 = await acOf(holder);
      if ( !ctx.expect((ac0 !== null) && (ac1 > ac0) && (ac1 - ac0 <= 8), `${label}: AC ${ac0} → ${ac1}`) ) return;
      const placed = await acEffects(holder);
      const expiry = placed.map(e => e.duration?.expiry ?? null);
      ctx.expect(placed.length > 0 && expiry.every(Boolean), `${label}: the AC effect has an expiry (${JSON.stringify(expiry)})`);
      await nextTurn();
      ctx.expect((await acOf(holder)) === ac1, `${label}: bonus still there on the Bandit's turn`);
      await nextTurn();
      ctx.expect((await acOf(holder)) === ac1, `${label}: bonus still there on the Cleric's turn`);
      await nextTurn();
      ctx.expect((await current()) === fighter.id, `${label}: back to the Fighter's turn`);
      await pause(1500);
      const ac2 = await acOf(holder);
      ctx.expect(ac2 === ac0, `${label}: bonus gone at the start of the Fighter's next turn (AC ${ac2}, expected ${ac0})`);
    };

    // 1. Evasive Footwork: the die to the Fighter's AC.
    const footwork = await ctx.itemId(fighter.id, "evasive-footwork");
    await follow("Evasive Footwork", fighter, () => ctx.use({ tokenId: fighter.id, itemId: footwork, consume: true }));

    // 2. Bait and Switch: places swapped with the Cleric, the die to the Cleric's AC (the source's turn still ends it).
    await ctx.call("move-token", { tokenId: fighter.id, x: g.x, y: g.y, elevation: 0 });
    await ctx.call("move-token", { tokenId: cleric.id, x: g.x + grid, y: g.y, elevation: 0 });
    await pause(800);
    const bait = await ctx.itemId(fighter.id, "bait-and-switch");
    await follow("Bait and Switch", cleric, async () => {
      const ids = await known();
      await ctx.use({ tokenId: fighter.id, itemId: bait, targetTokenIds: [cleric.id], consume: true });
      ctx.expect(await answer(ids, /^Clerc/i, 10000), "Bait and Switch: the question offers the Cleric");
    });
  }
};
