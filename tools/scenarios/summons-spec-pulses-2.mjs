/**
 * Summons spec (prive/specs/SUMMONS.md), more pulses, GM side, Arène de test. Spells lent from the Player's Handbook to the Magicien;
 * summons placed by `summonAt`. Each pulse is read on the summon's memory (`flags.dnd5e-combat.pulse`: the turn and who was hit).
 * Combat: Magicien 20, Zombi 15, Bandit 10 (both the Magicien's enemies), Guerrier 5 (his ally).
 *  1. Guardian of Faith, the Magicien's turn: the Zombi, 20 ft away, comes within 10 ft — it must save (SUM-57, "enters").
 *  2. Conjure Animals, the Magicien's turn: the Zombi comes within 10 ft of the pack — hit (SUM-55, "enters"); on its own turn it
 *     stays there and ends its turn — hit again (SUM-55, "ends its turn").
 *  3. Mordenkainen's Faithful Hound: the Zombi and the Bandit both within 5 ft, the Guerrier too, the Bandit 10 ft away first: at the
 *     start of the Magicien's turn the hound bites one enemy only, never the ally (SUM-59).
 *  4. Find Familiar: the familiar dropped to 0 Hit Points — what happens is logged (a gap of the spec, not asserted).
 * Fixed: initiative, NPC saves ("best"), Legendary Resistance ("never"). Restored: combat, HP, statuses, positions, summoned tokens,
 * concentration, the familiar, lent items.
 */
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "summons spec — more pulses: Guardian of Faith on entering, the pack on entering and on ending a turn, the hound's one bite (SUM-55, 57, 59)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const names = ["Magicien", "Zombi", "Bandit", "Guerrier"];
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required: not applicable`); return; }
    const [mage, zombi, bandit, fighter] = await Promise.all(names.map(n => ctx.token(n)));
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 })).result;
    const grid = await ctx.gridSize();
    const tokens0 = new Set(tokens.map(t => t.id));
    const hp0 = new Map();
    for ( const t of [zombi, bandit, fighter] ) hp0.set(t, await ctx.hp(t));
    for ( const [key, value] of [["npcSaveChoice", "best"], ["legendaryResistance", "never"], ["automationLevel", "full"]] ) {
      const was = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: was?.before ?? value }));
    }
    const endConcentration = () => gm(`const a = canvas.scene.tokens.get(args.id)?.actor; if ( a?.concentration?.effects?.size ) await a.endConcentration(); return true;`, { id: mage.id });
    ctx.restore(async () => {
      if ( ctx.ownCombat ) await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
      ctx.ownCombat = null;
      await endConcentration().catch(() => {});
      await ctx.engine("familiar", { tokenId: mage.id, clear: true }).catch(() => {});
      await pause(1500);
      for ( const t of await ctx.liveTokens() ) if ( !tokens0.has(t.id) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
      for ( const t of [zombi, bandit, fighter] ) for ( const s of ["restrained", "prone", "frightened"] ) await ctx.call("set-status", { tokenId: t.id, statusId: s, active: false }).catch(() => {});
      for ( const [t, hp] of hp0 ) await ctx.setHp(t, hp).catch(() => {});
    });
    const summon = async (id, x, y, actorUuid=null) => {
      const s = await ctx.engine("summonAt", { tokenId: mage.id, itemId: await ctx.ensureItem(mage, PHB + id), x, y, ...(actorUuid ? { actorUuid } : {}) });
      await pause(2500);
      return s?.tokens?.[0] ?? null;
    };
    const memory = id => gm(`return canvas.scene.tokens.get(args.id)?.getFlag("dnd5e-combat", "pulse") ?? null;`, { id });
    const put = async (t, x, y) => { await ctx.call("move-token", { tokenId: t.id, x, y, elevation: 0 }); await pause(2500); };
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const s = await state(); return s.combatants?.find(x => x.id === s.currentCombatantId)?.tokenId; };
    const advanceTo = async t => { for ( let i = 0; (i < 6) && ((await current()) !== t.id); i++ ) { await ctx.nextTurn(); await pause(2500); } return (await current()) === t.id; };
    const remove = async t => { if ( t ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {}); await pause(1000); };

    for ( const t of [zombi, bandit] ) await ctx.setHp(t, 300);
    const m = await ctx.position(mage);
    const Z = { x: m.x, y: m.y + (4 * grid) };
    await ctx.stage({ tokens: { Zombi: [Z.x, Z.y], Bandit: [Z.x, Z.y + (6 * grid)], Guerrier: [m.x - (6 * grid), m.y] } });
    await pause(1500);
    const order = [mage, zombi, bandit, fighter];
    await ctx.startCombat(order);
    for ( const [i, t] of order.entries() ) {
      const c = (await state()).combatants.find(x => x.tokenId === t.id);
      await ctx.call("set-initiative", { combatId: ctx.ownCombat, combatantId: c.id, value: 20 - (5 * i) });
    }
    for ( let i = 0; (i < 6) && ((await current()) !== mage.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1200); }
    if ( !ctx.expect((await current()) === mage.id, "the Magicien's turn") ) return;

    // 1. SUM-57: Guardian of Faith, entering within 10 ft.
    const guardian = await summon("phbsplGuardianof", Z.x + (4 * grid), Z.y);
    if ( ctx.expect(!!guardian, `Guardian of Faith is placed (${guardian?.name ?? "nothing"})`) ) {
      ctx.expect(!((await memory(guardian.id))?.hit ?? []).includes(zombi.id), "the Zombi, 20 ft away, is not affected");
      await put(zombi, Z.x + (2 * grid), Z.y);
      await pause(2000);
      const entered = await memory(guardian.id);
      ctx.expect((entered?.hit ?? []).includes(zombi.id), `SUM-57: the Zombi comes within 10 ft — it must save (${JSON.stringify(entered)})`);
    }
    await remove(guardian);
    await put(zombi, Z.x, Z.y);

    // 2. SUM-55: the pack, entering and ending a turn.
    const pack = await summon("phbsplConjureAni", Z.x + (5 * grid), Z.y);
    if ( ctx.expect(!!pack, `the pack is placed (${pack?.name ?? "nothing"})`) ) {
      await put(zombi, Z.x + (3 * grid), Z.y);
      await pause(2000);
      const entered = await memory(pack.id);
      ctx.expect((entered?.hit ?? []).includes(zombi.id), `SUM-55: the Zombi comes within 10 ft of the pack — hit (${JSON.stringify(entered)})`);
      if ( ctx.expect(await advanceTo(zombi), "the Zombi's turn") ) {
        await ctx.nextTurn();
        await pause(4000);
        const ended = await memory(pack.id);
        ctx.expect((ended?.turn !== entered?.turn) && (ended?.hit ?? []).includes(zombi.id),
          `SUM-55: the Zombi ends its own turn there — hit again (${JSON.stringify(ended)})`);
      }
    }
    await endConcentration();
    await pause(1500);
    await remove(pack);

    // 3. SUM-59: the hound bites one enemy.
    if ( ctx.expect(await advanceTo(fighter), "the Guerrier's turn, before the Magicien's") ) {
      const H = { x: Z.x + (4 * grid), y: Z.y + (2 * grid) };
      const hound = await summon("phbFaithfulHound", H.x, H.y);
      if ( ctx.expect(!!hound, `the hound is placed (${hound?.name ?? "nothing"})`) ) {
        const size = Math.max(1, Number((await ctx.call("get-scene-object", { type: "Token", objectId: hound.id })).data?.width) || 1);
        await put(zombi, H.x - grid, H.y);
        await put(bandit, H.x + (size * grid), H.y);
        await put(fighter, H.x, H.y - grid);
        await ctx.nextTurn();
        await pause(4000);
        const bite = await memory(hound.id);
        const hit = bite?.hit ?? [];
        ctx.expect(((await current()) === mage.id) && (hit.length === 1) && [zombi.id, bandit.id].includes(hit[0]),
          `SUM-59: at the start of the Magicien's turn, one enemy within 5 ft is bitten, not the ally (${JSON.stringify(bite)})`);
      }
    }

    // 4. Spec gap (Find Familiar at 0 HP): what happens today when a familiar drops to 0 Hit Points — logged, not asserted.
    const familiar = await summon("phbsplFindFamili", m.x - (2 * grid), m.y, "Actor.mmStirge00000000");
    if ( ctx.expect(!!familiar, `the familiar is placed (${familiar?.name ?? "nothing"})`) ) {
      const blow = (await ctx.hp(familiar)) + 10;
      await ctx.engine("hurt", { tokenId: familiar.id, amount: blow, type: "force" });
      await pause(4000);
      const still = (await ctx.liveTokens()).find(t => t.id === familiar.id);
      const facts = still ? await gm(`const t = canvas.scene.tokens.get(args.id); return { hp: t.actor?.system.attributes.hp.value ?? null,
        statuses: Array.from(t.actor?.statuses ?? []), inCombat: !!game.combat?.combatants.find(c => c.tokenId === t.id),
        pocket: canvas.scene.tokens.get(args.mage)?.actor?.getFlag("dnd5e-combat", "familiar") ?? null };`, { id: familiar.id, mage: mage.id }) : null;
      ctx.log(`Find Familiar at 0 HP today: ${still ? `the token stays — ${JSON.stringify(facts)}` : "the token is gone"}`);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
