/**
 * Core §641 (on §640, §567, Combat UI §76): two spell weapons chained with both hands full — on the « Arène de test » of `dnd-6`,
 * Sylaene with a sword (main hand) and a shield (off hand). Played only when Combat UI is active. The GM casts and answers the hand
 * question from the GM queue. Every state is checked for at most two hands held (equipped sword and shield, active spell weapons).
 *  A. Produce Flame, the sword put away (flame + shield); Flame Blade, the flame put away: the blade takes the flame's hand (the main
 *     hand), the shield stays, the sword stays away and is inherited by the blade; at the end of the blade, sword + shield again.
 *  B. The same with the shield put away for the flame (the off hand).
 *  C. The other way round: Flame Blade first (sword put away), then Produce Flame with the blade put away — concentration ends, the
 *     flame takes the blade's hand and inherits the sword.
 *  D. One object put away for each: the flame for the sword, the blade for the shield. The blade ends first: the shield comes back,
 *     then the flame ends: the sword comes back.
 *  E. The same, the flame ends first; at the end of both, sword + shield again.
 *  F. The flame chosen to be put away ends while the question is open: asked again with the hands as they are now.
 */
const MODULE_ID = "dnd5e-combat";
const UI_ID = "darsh-dnd-ui";
const FLAME_BLADE = "Compendium.dnd-players-handbook.spells.Item.phbsplFlameBlade";
const EVOKE = "OIU1htXAoSF0cU3U";
const BLADE_ATTACK = "dnd5eactivity000";
const FLAME_CAST = "MModRd17Oi6hhztj";
const FLAME_ATTACK = "tqKlIEdglRYdqHrp";
const SWORD_NAME = "Bench sword (§641)";
const SHIELD_NAME = "Bench shield (§641)";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export default {
  name: "Spell weapons chained with both hands full: the new one takes the hand of the one put away and inherits its object (Core §641, §640, §567, Combat UI §76)",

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

    // Our own sword and shield (found by name: created documents do not always come back in the order asked, §567).
    const setup = await script(`${actorJs}
      const held = actor.items.filter(i => i.system?.equipped && (["weapon", "equipment"].includes(i.type))
        && ((i.type === "weapon") || (i.system.type?.value === "shield"))).map(i => i.id);
      await actor.createEmbeddedDocuments("Item", [
        { name: A.SWORD_NAME, type: "weapon", system: { type: { value: "martialM", baseItem: "longsword" }, properties: ["ver"], equipped: false } },
        { name: A.SHIELD_NAME, type: "equipment", system: { type: { value: "shield", baseItem: "shield" }, armor: { value: 2 }, equipped: false } }]);
      return { sword: actor.items.find(i => i.name === A.SWORD_NAME)?.id ?? null, shield: actor.items.find(i => i.name === A.SHIELD_NAME)?.id ?? null,
        held, layout: actor.getFlag("${UI_ID}", "layout") ?? null };`, { SWORD_NAME, SHIELD_NAME });
    if ( !setup?.sword || !setup?.shield ) { ctx.expect(false, "the bench sword and shield are created"); return; }
    const SWORD = `Item.${setup.sword}`;
    const SHIELD = `Item.${setup.shield}`;
    const ids = { ...setup, SWORD, SHIELD, bladeId, flameId };
    const dropConcentration = () => script(`${actorJs}
      const ids = actor.effects.filter(e => e.statuses.has("concentrating")).map(e => e.id);
      if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids); return ids.length;`);
    /** Ends a spell weapon by hand: its trace deleted (Produce Flame has no concentration). */
    const endTrace = id => script(`${actorJs}
      const ids = actor.effects.filter(e => (e.getFlag("${MODULE_ID}", "trace") ?? "").endsWith(".Item." + A.id)).map(e => e.id);
      if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids); return ids.length;`, { id });
    const clearTraces = () => script(`${actorJs}
      const ids = actor.effects.filter(e => e.getFlag("${MODULE_ID}", "trace")).map(e => e.id);
      if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids); return ids.length;`);
    const reset = async () => { await dropConcentration(); await ctx.quiet("the concentration ended"); await clearTraces(); await ctx.quiet("the spell weapons ended"); };
    ctx.restore(async () => {
      await reset().catch(err => ctx.log(err.message));
      await script(`${actorJs}
        const gone = [A.sword, A.shield].filter(id => actor.items.get(id));
        if ( gone.length ) await actor.deleteEmbeddedDocuments("Item", gone);
        const back = A.held.filter(id => actor.items.get(id)).map(_id => ({ _id, "system.equipped": true }));
        if ( back.length ) await actor.updateEmbeddedDocuments("Item", back);
        if ( A.layout ) await actor.setFlag("${UI_ID}", "layout", A.layout); else await actor.unsetFlag("${UI_ID}", "layout");`, setup);
    });

    /** The sword and the shield alone equipped (of the held kinds), set 1 = [sword, shield] in hand, no summoned set. */
    const swordAndShield = () => script(`${actorJs}
      const mine = [A.sword, A.shield];
      const updates = actor.items.filter(i => ((i.type === "weapon") && (i.system.type?.value !== "natural"))
        || ((i.type === "equipment") && (i.system.type?.value === "shield")))
        .filter(i => !!i.system.equipped !== mine.includes(i.id)).map(i => ({ _id: i.id, "system.equipped": mine.includes(i.id) }));
      if ( updates.length ) await actor.updateEmbeddedDocuments("Item", updates);
      const l = foundry.utils.deepClone(actor.getFlag("${UI_ID}", "layout") ?? {});
      l.weapons = { sets: [[A.SWORD, A.SHIELD], [null, null]], active: 0, lost: [], summoned: [], temp: [], wield: null };
      await actor.setFlag("${UI_ID}", "layout", l);`, ids);
    const state = () => script(`${actorJs}
      const traceOf = id => actor.effects.find(e => (e.getFlag("${MODULE_ID}", "trace") ?? "").endsWith(".Item." + id) && !e.disabled);
      const aside = e => (e ? { setAside: e.getFlag("${MODULE_ID}", "traceSetAside") ?? null } : null);
      const w = actor.getFlag("${UI_ID}", "layout")?.weapons ?? {};
      const blade = traceOf(A.bladeId);
      const flame = traceOf(A.flameId);
      const sword = !!actor.items.get(A.sword)?.system?.equipped;
      const shield = !!actor.items.get(A.shield)?.system?.equipped;
      const wielded = w.wield ? (w.temp ?? []).find(e => e.ref === w.wield)?.hands : null;
      return { sword, shield, blade: aside(blade), flame: aside(flame),
        hands: [sword, shield, !!blade, !!flame].filter(Boolean).length,
        inHand: wielded ?? (w.sets ?? [])[w.active ?? 0] ?? [null, null], temp: w.temp ?? [], wield: w.wield ?? null,
        concentrating: actor.effects.some(e => e.statuses.has("concentrating")) };`, ids);
    const queueLine = () => script(`const q = game.modules.get("${MODULE_ID}").api.queue.list();
      const line = (q.mine ?? []).find(l => l.prompt && (l.label ?? "").includes("Sylaene")
        && (l.prompt.buttons ?? []).some(b => b.action === "cancel") && (l.prompt.buttons ?? []).some(b => b.action.startsWith("aside-")));
      return line ? { id: line.id, buttons: line.prompt.buttons.map(b => b.action) } : null;`);
    const waitLine = async (ms=8000, not=null) => {
      for ( let t = 0; t < ms; t += 400 ) { const l = await queueLine(); if ( l && (l.id !== not) ) return l; await pause(400); }
      return null;
    };
    const answerLine = (id, action) => script(`return game.modules.get("${MODULE_ID}").api.queue.answer(A.id, A.action);`, { id, action });
    const evoke = () => ctx.use({ tokenId: druid.id, identifier: "flame-blade", activityId: EVOKE, consume: false,
      usageConfig: { spell: { slot: "spell2" } } }).catch(err => ({ error: String(err?.message ?? err) }));
    const castFlame = () => ctx.use({ tokenId: druid.id, identifier: "produce-flame", activityId: FLAME_CAST })
      .catch(err => ({ error: String(err?.message ?? err) }));

    /**
     * Casts, expects the hand question with exactly `offered` (item ids), answers `aside`. Resolves to true when it was asked.
     */
    const castAside = async (label, cast, offered, aside) => {
      const casting = cast();
      const line = await waitLine();
      ctx.expect(!!line, `${label}: the hand question is asked`);
      if ( !line ) { await casting; return false; }
      ctx.expect(same(line.buttons.slice(0, -1).sort(), offered.map(id => `aside-${id}`).sort()) && (line.buttons.at(-1) === "cancel"),
        `${label}: … offering ${offered.length} choices and not casting: ${JSON.stringify(line.buttons)}`);
      await answerLine(line.id, `aside-${aside}`);
      await casting;
      await pause(4500);
      return true;
    };
    const twoHands = (label, s) => ctx.expect(s.hands <= 2, `${label}: at most two hands held (${s.hands}: sword ${s.sword}, shield ${s.shield}, blade ${!!s.blade}, flame ${!!s.flame})`);
    const start = async () => { await reset(); await swordAndShield(); await pause(1000); };
    /** Every spell weapon has ended: waits for the hands to be as they were at the start. */
    const back = async label => {
      const asBefore = s => !s.blade && !s.flame && s.sword && s.shield && (s.wield === null) && !s.temp.length && same(s.inHand, [SWORD, SHIELD]);
      const s = await ctx.until(`${label}: sword and shield in hand again`, async () => { const now = await state(); return asBefore(now) && now; });
      ctx.expect(asBefore(s),
        `${label}: sword and shield in hand again, no summoned set left (sword ${s.sword}, shield ${s.shield}, ${JSON.stringify(s.inHand)}, ${JSON.stringify(s.temp)})`);
    };

    // ---- A, B. Produce Flame with an object put away, then Flame Blade with the flame put away ----
    for ( const [label, object, kept, hand] of [["A", setup.sword, "shield", 0], ["B", setup.shield, "sword", 1]] ) {
      await start();
      if ( !(await castAside(`${label}1 Produce Flame, sword + shield`, castFlame, [setup.sword, setup.shield], object)) ) return;
      let s = await state();
      const flameHands = hand === 0 ? [FLAME, SHIELD] : [SWORD, FLAME];
      ctx.expect(s.flame?.setAside === object, `${label}1: the flame's trace remembers the object put away (${s.flame?.setAside})`);
      ctx.expect(s[kept] && !s[kept === "shield" ? "sword" : "shield"] && same(s.inHand, flameHands),
        `${label}1: the flame in the hand of the object put away: ${JSON.stringify(s.inHand)} (sword ${s.sword}, shield ${s.shield})`);
      twoHands(`${label}1`, s);
      const other = kept === "shield" ? setup.shield : setup.sword;
      if ( !(await castAside(`${label}2 Flame Blade, flame + ${kept}`, evoke, [other, flameId], flameId)) ) return;
      s = await state();
      const bladeHands = hand === 0 ? [BLADE, SHIELD] : [SWORD, BLADE];
      ctx.expect(s.concentrating && !!s.blade && !s.flame, `${label}2: the blade is cast, Produce Flame ended`);
      ctx.expect(s.blade?.setAside === object, `${label}2: the blade inherits the object the flame had put away (${s.blade?.setAside})`);
      ctx.expect(s[kept] && !s[kept === "shield" ? "sword" : "shield"],
        `${label}2: the ${kept} stays in hand, the other object stays away (sword ${s.sword}, shield ${s.shield})`);
      ctx.expect((s.wield === BLADE) && same(s.inHand, bladeHands) && (s.temp.length === 1),
        `${label}2: Combat UI: the blade in the flame's hand: ${JSON.stringify(s.inHand)} (${JSON.stringify(s.temp)})`);
      twoHands(`${label}2`, s);
      await dropConcentration();
      await back(`${label}3 the blade ends`);
    }

    // ---- C. Flame Blade first, then Produce Flame with the blade put away ----
    await start();
    if ( !(await castAside("C1 Flame Blade, sword + shield", evoke, [setup.sword, setup.shield], setup.sword)) ) return;
    let s = await state();
    ctx.expect(s.concentrating && (s.blade?.setAside === setup.sword) && !s.sword && s.shield && same(s.inHand, [BLADE, SHIELD]),
      `C1: the blade in the sword's hand: ${JSON.stringify(s.inHand)} (aside ${s.blade?.setAside})`);
    if ( !(await castAside("C2 Produce Flame, blade + shield", castFlame, [setup.shield, bladeId], bladeId)) ) return;
    s = await state();
    ctx.expect(!s.blade && !s.concentrating, `C2: Flame Blade ended with its concentration (blade ${!!s.blade}, concentrating ${s.concentrating})`);
    ctx.expect(s.flame?.setAside === setup.sword, `C2: the flame inherits the sword (${s.flame?.setAside})`);
    ctx.expect(!s.sword && s.shield && (s.wield === FLAME) && same(s.inHand, [FLAME, SHIELD]) && (s.temp.length === 1),
      `C2: the flame in the blade's hand, the shield kept, the sword away: ${JSON.stringify(s.inHand)} (sword ${s.sword}, shield ${s.shield}, ${JSON.stringify(s.temp)})`);
    twoHands("C2", s);
    await endTrace(flameId);
    await back("C3 the flame ends");

    // ---- D, E. One object put away for each spell weapon; they end in either order ----
    for ( const [label, first] of [["D", "blade"], ["E", "flame"]] ) {
      await start();
      if ( !(await castAside(`${label}1 Produce Flame`, castFlame, [setup.sword, setup.shield], setup.sword)) ) return;
      if ( !(await castAside(`${label}2 Flame Blade, flame + shield`, evoke, [setup.shield, flameId], setup.shield)) ) return;
      s = await state();
      ctx.expect(!!s.flame && !!s.blade && !s.sword && !s.shield && (s.flame.setAside === setup.sword) && (s.blade.setAside === setup.shield),
        `${label}2: flame and blade in hand, each remembers its object (flame ${s.flame?.setAside}, blade ${s.blade?.setAside}; sword ${s.sword}, shield ${s.shield})`);
      ctx.expect((s.wield === BLADE) && same(s.inHand, [FLAME, BLADE]), `${label}2: Combat UI: ${JSON.stringify(s.inHand)}`);
      twoHands(`${label}2`, s);
      if ( first === "blade" ) await dropConcentration(); else await endTrace(flameId);
      await pause(4000);
      s = await state();
      if ( first === "blade" ) {
        ctx.expect(!s.blade && !!s.flame && s.shield && !s.sword, `${label}3: the blade ends first: the shield back, the flame kept, the sword away (sword ${s.sword}, shield ${s.shield})`);
        ctx.expect(same(s.inHand, [FLAME, SHIELD]), `${label}3: Combat UI: ${JSON.stringify(s.inHand)}`);
      }
      else {
        ctx.expect(!s.flame && !!s.blade && s.sword && !s.shield, `${label}3: the flame ends first: the sword back, the blade kept, the shield away (sword ${s.sword}, shield ${s.shield})`);
        ctx.expect(same(s.inHand, [SWORD, BLADE]), `${label}3: Combat UI: ${JSON.stringify(s.inHand)}`);
      }
      twoHands(`${label}3`, s);
      if ( first === "blade" ) await endTrace(flameId); else await dropConcentration();
      await back(`${label}4 both ended`);
    }

    // ---- F. The flame chosen to be put away ends while the question is open ----
    await start();
    if ( !(await castAside("F1 Produce Flame", castFlame, [setup.sword, setup.shield], setup.sword)) ) return;
    const casting = evoke();
    const line = await waitLine();
    ctx.expect(!!line, "F2 Flame Blade, flame + shield: the hand question is asked");
    if ( !line ) { await casting; return; }
    await endTrace(flameId);
    await pause(3000);
    s = await state();
    ctx.expect(!s.flame && s.sword && s.shield, `F2: the flame ends while the question is open: the sword back beside the shield (sword ${s.sword}, shield ${s.shield})`);
    await answerLine(line.id, `aside-${flameId}`);
    const again = await waitLine(8000, line.id);
    ctx.expect(!!again && same(again.buttons.slice(0, -1).sort(), [`aside-${setup.sword}`, `aside-${setup.shield}`].sort()),
      `F3: the stale answer is asked again with the hands as they are: ${JSON.stringify(again?.buttons)}`);
    s = await state();
    ctx.expect(!s.blade, "F3: … nothing cast meanwhile");
    if ( again ) await answerLine(again.id, `aside-${setup.shield}`);
    await casting;
    await pause(4500);
    s = await state();
    ctx.expect(!!s.blade && (s.blade.setAside === setup.shield) && s.sword && !s.shield && same(s.inHand, [SWORD, BLADE]),
      `F4: the blade in the shield's hand: ${JSON.stringify(s.inHand)} (aside ${s.blade?.setAside}; sword ${s.sword}, shield ${s.shield})`);
    twoHands("F4", s);
    await dropConcentration();
    await back("F5 the blade ends");
  }
};
