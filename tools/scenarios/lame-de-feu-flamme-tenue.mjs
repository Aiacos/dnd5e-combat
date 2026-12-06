/**
 * Core §640 (on §567, §554, Combat UI §75, §76): Flame Blade cast while Produce Flame's flame is in one hand and a sword in the other
 * — on the « Arène de test » of `dnd-6`, Sylaene. Played only when Combat UI is active. The GM casts (no player connected on the
 * bench): the engine's window opens on its client and is answered from the GM queue.
 *  1. The flame cast with the sword in hand: no question, the flame in the free hand of a summoned set.
 *  2. Produce Flame cast again (flame + sword): no question (§567, same spell).
 *  3. Flame Blade: asked BEFORE the cast — put away the sword, the flame, or do not cast.
 *  4. The flame put away: Produce Flame ends (its trace, its favorite), the blade takes its hand beside the sword; the blade's trace
 *     keeps nothing to bring back. At the end of the blade, the sword alone in hand, no flame.
 *  5. The sword put away: the flame stays, the blade takes the sword's hand (summoned set blade + flame), the sword unequipped. At the
 *     end of the blade, the sword back in hand beside the flame.
 */
const MODULE_ID = "dnd5e-combat";
const UI_ID = "darsh-dnd-ui";
const FLAME_BLADE = "Compendium.dnd-players-handbook.spells.Item.phbsplFlameBlade";
const EVOKE = "OIU1htXAoSF0cU3U";
const BLADE_ATTACK = "dnd5eactivity000";
const FLAME_CAST = "MModRd17Oi6hhztj";
const FLAME_ATTACK = "tqKlIEdglRYdqHrp";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Flame Blade with Produce Flame's flame and a sword in hand: the flame is one of the hand choices, put away it ends (Core §640, §567, Combat UI §76)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Sylaene") ) { ctx.log("Sylaene missing: not applicable"); return; }
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `const A = ${JSON.stringify(args)};\n${code}` }))?.result;
    if ( !(await script(`return !!game.modules.get("${UI_ID}")?.active;`)) ) { ctx.log("Combat UI not active: not applicable"); return; }
    const druid = await ctx.token("Sylaene");
    const actorJs = `const actor = canvas.tokens.get(${JSON.stringify(druid.id)})?.actor;`;
    const flameId = await script(`${actorJs} return actor.items.find(i => i.system?.identifier === "produce-flame")?.id ?? null;`);
    if ( !flameId ) { ctx.log("Sylaene has no Produce Flame: not applicable"); return; }
    const bladeId = await ctx.ensureItem(druid, FLAME_BLADE);
    const BLADE = `Item.${bladeId}.Activity.${BLADE_ATTACK}`;
    const FLAME = `Item.${flameId}.Activity.${FLAME_ATTACK}`;

    for ( const [key, value] of [["combatWindowUnlimited", false], ["combatWindowSeconds", 30], ["somaticHands", "all"]] ) {
      const before = await ctx.engine("setting", { key }).catch(() => null);
      if ( before ) ctx.restore(() => ctx.engine("setting", { key, value: before.before }));
      await ctx.engine("setting", { key, value });
    }

    // Our own sword; what Sylaene had equipped and her Bar's layout, as they were.
    const setup = await script(`${actorJs}
      const [sword] = await actor.createEmbeddedDocuments("Item", [
        { name: "Bench sword (§640)", type: "weapon", system: { type: { value: "martialM", baseItem: "longsword" }, properties: ["ver"], equipped: false } }]);
      const held = actor.items.filter(i => i.system?.equipped && (["weapon", "equipment"].includes(i.type))
        && ((i.type === "weapon") || (i.system.type?.value === "shield"))).map(i => i.id);
      return { sword: sword.id, held, layout: actor.getFlag("${UI_ID}", "layout") ?? null };`);
    const SWORD = `Item.${setup.sword}`;
    const dropConcentration = () => script(`${actorJs}
      const ids = actor.effects.filter(e => e.statuses.has("concentrating")).map(e => e.id);
      if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids); return ids.length;`);
    const clearTraces = () => script(`${actorJs}
      const ids = actor.effects.filter(e => e.getFlag("${MODULE_ID}", "trace")).map(e => e.id);
      if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids); return ids.length;`);
    const reset = async () => { await dropConcentration(); await pause(2500); await clearTraces(); await pause(1500); };
    ctx.restore(async () => {
      await reset();
      await script(`${actorJs}
        if ( actor.items.get(A.sword) ) await actor.deleteEmbeddedDocuments("Item", [A.sword]);
        const back = A.held.filter(id => actor.items.get(id)).map(_id => ({ _id, "system.equipped": true }));
        if ( back.length ) await actor.updateEmbeddedDocuments("Item", back);
        if ( A.layout ) await actor.setFlag("${UI_ID}", "layout", A.layout); else await actor.unsetFlag("${UI_ID}", "layout");`, setup);
    });

    /** The sword alone equipped (of the held kinds), set 1 = [sword, empty] in hand, no summoned set. */
    const swordInHand = () => script(`${actorJs}
      const updates = actor.items.filter(i => ((i.type === "weapon") && (i.system.type?.value !== "natural"))
        || ((i.type === "equipment") && (i.system.type?.value === "shield")))
        .filter(i => !!i.system.equipped !== (i.id === A.sword)).map(i => ({ _id: i.id, "system.equipped": i.id === A.sword }));
      if ( updates.length ) await actor.updateEmbeddedDocuments("Item", updates);
      const l = foundry.utils.deepClone(actor.getFlag("${UI_ID}", "layout") ?? {});
      l.weapons = { sets: [[A.SWORD, null], [null, null]], active: 0, lost: [], summoned: [], temp: [], wield: null };
      await actor.setFlag("${UI_ID}", "layout", l);`, { ...setup, SWORD });
    const traceOf = `const traceOf = id => actor.effects.find(e => (e.getFlag("${MODULE_ID}", "trace") ?? "").endsWith(".Item." + id) && !e.disabled);`;
    const state = () => script(`${actorJs} ${traceOf}
      const w = actor.getFlag("${UI_ID}", "layout")?.weapons ?? {};
      const blade = traceOf(A.bladeId);
      const flame = traceOf(A.flameId);
      return { sets: w.sets ?? [], active: w.active ?? 0, temp: w.temp ?? [], wield: w.wield ?? null,
        sword: !!actor.items.get(A.sword)?.system?.equipped,
        concentrating: actor.effects.some(e => e.statuses.has("concentrating")),
        blade: blade ? { setAside: blade.getFlag("${MODULE_ID}", "traceSetAside") ?? null } : null,
        flame: !!flame,
        favorites: (actor.system.favorites ?? []).map(f => f.id) };`, { ...setup, bladeId, flameId });
    /** The GM queue's line for Sylaene's hand question, with its buttons. */
    const queueLine = () => script(`const q = game.modules.get("${MODULE_ID}").api.queue.list();
      const line = (q.mine ?? []).find(l => l.prompt && (l.label ?? "").includes("Sylaene")
        && (l.prompt.buttons ?? []).some(b => b.action === "cancel") && (l.prompt.buttons ?? []).some(b => b.action.startsWith("aside-")));
      return line ? { id: line.id, buttons: line.prompt.buttons.map(b => b.action) } : null;`);
    const waitLine = async (ms=8000) => {
      for ( let t = 0; t < ms; t += 400 ) { const l = await queueLine(); if ( l ) return l; await pause(400); }
      return null;
    };
    const answerLine = (id, action) => script(`return game.modules.get("${MODULE_ID}").api.queue.answer(A.id, A.action);`, { id, action });
    const evoke = () => ctx.use({ tokenId: druid.id, identifier: "flame-blade", activityId: EVOKE, consume: false,
      usageConfig: { spell: { slot: "spell2" } } }).catch(err => ({ error: String(err?.message ?? err) }));
    const castFlame = () => ctx.use({ tokenId: druid.id, identifier: "produce-flame", activityId: FLAME_CAST })
      .catch(err => ({ error: String(err?.message ?? err) }));
    const flameFavorite = `.Item.${flameId}.Activity.${FLAME_ATTACK}`;

    /** Sword in hand, then the flame cast: its summoned set [sword, flame] in hand. */
    const flameAndSword = async label => {
      await reset();
      await swordInHand();
      await pause(1000);
      await castFlame();
      await pause(3500);
      ctx.expect(!(await queueLine()), `${label}: the flame cast with the sword in hand, no question`);
      const s = await state();
      ctx.expect(s.flame && (s.wield === FLAME) && (JSON.stringify(s.temp) === JSON.stringify([{ ref: FLAME, hands: [SWORD, FLAME] }])),
        `${label}: the flame in the free hand of a summoned set: ${JSON.stringify(s.temp)} (in hand: ${s.wield})`);
      return s;
    };

    // ---- 1, 2. The flame with the sword; cast again, nothing asked ----
    await flameAndSword("1");
    const again = castFlame();
    await pause(1500);
    ctx.expect(!(await queueLine()), "2. Produce Flame cast again with flame + sword: no question (same spell)");
    await again;
    await pause(2500);

    // ---- 3, 4. Flame Blade: the flame put away ----
    let s = await state();
    const favoriteBefore = s.favorites.includes(flameFavorite);
    let casting = evoke();
    let line = await waitLine();
    ctx.expect(!!line, "3. flame + sword, Flame Blade cast: the hand question has its line in the GM queue");
    if ( !line ) { await casting; return; }
    ctx.expect((JSON.stringify(line.buttons.slice(0, -1).sort()) === JSON.stringify([`aside-${setup.sword}`, `aside-${flameId}`].sort()))
      && (line.buttons.at(-1) === "cancel"), `… offering the sword, the flame, or not casting: ${JSON.stringify(line.buttons)}`);
    s = await state();
    ctx.expect(!s.blade && s.flame, "… asked BEFORE the cast: no blade yet, the flame still there");
    ctx.expect(await answerLine(line.id, `aside-${flameId}`), "4. the flame put away, answered from the GM queue");
    await casting;
    await pause(4500);
    s = await state();
    ctx.expect(s.concentrating && !!s.blade, "the blade is cast");
    ctx.expect(!s.flame, "Produce Flame ends: its trace is gone");
    if ( favoriteBefore ) ctx.expect(!s.favorites.includes(flameFavorite), `… and its favorite left the sheet: ${JSON.stringify(s.favorites)}`);
    ctx.expect(s.blade?.setAside === null, `the blade's trace keeps nothing to bring back (${s.blade?.setAside})`);
    ctx.expect(s.sword, "the sword stays in hand");
    ctx.expect((s.wield === BLADE) && (JSON.stringify(s.temp) === JSON.stringify([{ ref: BLADE, hands: [SWORD, BLADE] }])),
      `Combat UI: the blade in the flame's hand, beside the sword, no flame left: ${JSON.stringify(s.temp)} (in hand: ${s.wield})`);
    await dropConcentration();
    await pause(4000);
    s = await state();
    ctx.expect(!s.blade && !s.flame && s.sword && (s.wield === null) && !s.temp.length && (JSON.stringify(s.sets[0]) === JSON.stringify([SWORD, null])),
      `the blade ends: the sword alone in hand, the flame does not come back (${JSON.stringify(s.sets[s.active])}, ${JSON.stringify(s.temp)})`);

    // ---- 5. Flame Blade: the sword put away ----
    await flameAndSword("5");
    casting = evoke();
    line = await waitLine();
    ctx.expect(!!line, "5. asked again (flame + sword)");
    if ( !line ) { await casting; return; }
    await answerLine(line.id, `aside-${setup.sword}`);
    await casting;
    await pause(4500);
    s = await state();
    ctx.expect(s.concentrating && !!s.blade && s.flame, "the blade is cast, the flame stays");
    ctx.expect(s.blade?.setAside === setup.sword, `the blade's trace remembers the sword (${s.blade?.setAside})`);
    ctx.expect(!s.sword, "the sword leaves the hand");
    const summon = s.temp.find(e => e.ref === BLADE);
    ctx.expect((s.wield === BLADE) && (JSON.stringify(summon?.hands) === JSON.stringify([BLADE, FLAME])),
      `Combat UI: the blade in the sword's hand, the flame kept: ${JSON.stringify(s.temp)} (in hand: ${s.wield})`);
    await dropConcentration();
    await pause(4000);
    s = await state();
    ctx.expect(!s.blade && s.flame && s.sword, `the blade ends: the sword back in hand, the flame still there (sword ${s.sword}, flame ${s.flame})`);
    ctx.expect(!s.temp.some(e => e.ref === BLADE) && ((s.wield === FLAME) || (s.wield === null)),
      `… the blade's summoned set gone: ${JSON.stringify(s.temp)} (in hand: ${s.wield})`);
  }
};
