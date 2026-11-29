/**
 * Core §567 / Combat UI §75, §76 (on §554, §560, Combat UI §72): Flame Blade needs a free hand — on the « Arène de test » of `dnd-6`,
 * Sylaene. Played only when Combat UI is active. The GM casts (no player connected on the bench): the engine's window opens on its
 * client and is answered from the GM queue, as a GM would from its panel.
 *  1. Sword and shield in hand: BEFORE the cast, a window with a countdown and a line in the GM queue — put away the sword, the
 *     shield, or do not cast. The shield put away: a summoned set (sword + blade) in hand, apart from the numbered sets (none used or
 *     changed), the shield unequipped. §76: the summoned set is locked — in the Bar and in the weapon sets window (its own row, no
 *     trash), nothing is dragged out of it or into it, and the blade goes into no numbered set; taking set 1 and back works.
 *  2. The blade's favorite on the sheet wears the spell's icon (§560).
 *  3. Concentration lost: the summoned set goes, set 1 is back in hand as it was, the shield equipped again.
 *  4. « Do not cast »: nothing cast, the Bar unchanged.
 *  5. The countdown runs out: not cast.
 *  6. A two-handed weapon: only it can be put away; the summoned set holds the blade alone; it comes back at the end.
 *  7. A free hand: no question; the player takes another set during the spell — that set stays in hand at the end.
 */
const MODULE_ID = "dnd5e-combat";
const UI_ID = "darsh-dnd-ui";
const FLAME_BLADE = "Compendium.dnd-players-handbook.spells.Item.phbsplFlameBlade";
const EVOKE = "OIU1htXAoSF0cU3U";
const BLADE_ATTACK = "dnd5eactivity000";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Flame Blade needs a free hand: asked before the cast (countdown, GM queue), a locked summoned set apart from the numbered sets (Core §567, Combat UI §75, §76)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Sylaene") ) { ctx.log("Sylaene missing: not applicable"); return; }
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `const A = ${JSON.stringify(args)};\n${code}` }))?.result;
    if ( !(await script(`return !!game.modules.get("${UI_ID}")?.active;`)) ) { ctx.log("Combat UI not active: not applicable"); return; }
    const druid = await ctx.token("Sylaene");
    const bladeId = await ctx.ensureItem(druid, FLAME_BLADE);
    const BLADE = `Item.${bladeId}.Activity.${BLADE_ATTACK}`;
    const actorJs = `const actor = canvas.tokens.get(${JSON.stringify(druid.id)})?.actor;`;

    // The rules this scenario checks: windows with a delay (30 s), the hands rule for every creature.
    for ( const [key, value] of [["combatWindowUnlimited", false], ["combatWindowSeconds", 30], ["somaticHands", "all"]] ) {
      const before = await ctx.engine("setting", { key }).catch(() => null);
      if ( before ) ctx.restore(() => ctx.engine("setting", { key, value: before.before }));
      await ctx.engine("setting", { key, value });
    }

    // Our own sword, shield and greatsword; what Sylaene had equipped and her Bar's layout, as they were.
    const setup = await script(`${actorJs}
      const made = await actor.createEmbeddedDocuments("Item", [
        { name: "Bench sword (§567)", type: "weapon", system: { type: { value: "martialM", baseItem: "longsword" }, properties: ["ver"], equipped: false } },
        { name: "Bench shield (§567)", type: "equipment", system: { type: { value: "shield" }, armor: { value: 2 }, equipped: false } },
        { name: "Bench greatsword (§567)", type: "weapon", system: { type: { value: "martialM", baseItem: "greatsword" }, properties: ["hvy", "two"], equipped: false } }
      ]);
      const held = actor.items.filter(i => i.system?.equipped && (["weapon", "equipment"].includes(i.type))
        && ((i.type === "weapon") || (i.system.type?.value === "shield"))).map(i => i.id);
      // By name: the order of the created documents is not guaranteed (seen on the bench: the sword and the greatsword swapped).
      const id = name => made.find(i => i.name.startsWith(name))?.id;
      return { sword: id("Bench sword"), shield: id("Bench shield"), great: id("Bench greatsword"), held,
        layout: actor.getFlag("${UI_ID}", "layout") ?? null };`);
    const SWORD = `Item.${setup.sword}`;
    const SHIELD = `Item.${setup.shield}`;
    const GREAT = `Item.${setup.great}`;
    const dropConcentration = () => script(`${actorJs}
      const ids = actor.effects.filter(e => e.statuses.has("concentrating")).map(e => e.id);
      if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids); return ids.length;`);
    const clearTraces = () => script(`${actorJs}
      const ids = actor.effects.filter(e => e.getFlag("${MODULE_ID}", "trace")).map(e => e.id);
      if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids); return ids.length;`);
    ctx.restore(async () => {
      await dropConcentration();
      await pause(2500);
      await clearTraces();
      await pause(1500);
      await script(`${actorJs}
        await actor.deleteEmbeddedDocuments("Item", [A.sword, A.shield, A.great].filter(id => actor.items.get(id)));
        const back = A.held.filter(id => actor.items.get(id)).map(_id => ({ _id, "system.equipped": true }));
        if ( back.length ) await actor.updateEmbeddedDocuments("Item", back);
        if ( A.layout ) await actor.setFlag("${UI_ID}", "layout", A.layout); else await actor.unsetFlag("${UI_ID}", "layout");`, setup);
    });
    await dropConcentration();
    await pause(2500);
    await clearTraces();
    await pause(1500);

    /** Hands: only the given objects equipped (of the held kinds), and the Bar's set 1 = [main, off] in hand, no temporary set. */
    const setHands = (main, off) => script(`${actorJs}
      const keep = [A.main, A.off].filter(Boolean).map(r => r.split(".")[1]);
      const updates = actor.items.filter(i => ((i.type === "weapon") && (i.system.type?.value !== "natural"))
        || ((i.type === "equipment") && (i.system.type?.value === "shield")))
        .filter(i => !!i.system.equipped !== keep.includes(i.id)).map(i => ({ _id: i.id, "system.equipped": keep.includes(i.id) }));
      if ( updates.length ) await actor.updateEmbeddedDocuments("Item", updates);
      const l = foundry.utils.deepClone(actor.getFlag("${UI_ID}", "layout") ?? {});
      l.weapons = { sets: [[A.main, A.off], [null, null]], active: 0, lost: [], summoned: [], temp: [], wield: null };
      await actor.setFlag("${UI_ID}", "layout", l);`, { main, off });
    const state = () => script(`${actorJs}
      const w = actor.getFlag("${UI_ID}", "layout")?.weapons ?? {};
      const trace = actor.effects.find(e => e.getFlag("${MODULE_ID}", "trace") && e.getFlag("${MODULE_ID}", "trace").endsWith(A.bladeId));
      return { sets: w.sets ?? [], active: w.active ?? 0, temp: w.temp ?? [], wield: w.wield ?? null,
        equipped: Object.fromEntries([A.sword, A.shield, A.great].map(id => [id, !!actor.items.get(id)?.system?.equipped])),
        concentrating: actor.effects.some(e => e.statuses.has("concentrating")),
        trace: trace ? { setAside: trace.getFlag("${MODULE_ID}", "traceSetAside") ?? null } : null,
        published: game.modules.get("${MODULE_ID}").api.ui.spellWeapons(actor).map(w => w.setAside) };`, { ...setup, bladeId });
    /** The GM queue's line for Sylaene's hand question (« À moi de décider »), with its window's buttons and countdown. */
    const queueLine = () => script(`const q = game.modules.get("${MODULE_ID}").api.queue.list();
      const line = (q.mine ?? []).find(l => l.prompt && (l.label ?? "").includes("Sylaene")
        && (l.prompt.buttons ?? []).some(b => b.action === "cancel") && (l.prompt.buttons ?? []).some(b => b.action.startsWith("aside-")));
      if ( !line ) return null;
      const countdown = [...document.querySelectorAll(".application.dialog")].some(d => d.querySelector(".dnd5e-combat-countdown")
        && d.querySelector('button[data-action="cancel"]') && [...d.querySelectorAll("button[data-action]")].some(b => b.dataset.action.startsWith("aside-")));
      return { id: line.id, seconds: line.seconds ?? null, buttons: line.prompt.buttons.map(b => b.action), countdown };`);
    /** What Sylaene has equipped (to read a failure). */
    const equipped = () => script(`${actorJs}
      return actor.items.filter(i => i.system?.equipped).map(i => \`\${i.name} [\${i.type}/\${i.system.type?.value ?? ""}\${i.system.properties?.has?.("two") ? ", two" : ""}]\`);`);
    const waitLine = async (ms=8000) => {
      for ( let t = 0; t < ms; t += 400 ) { const l = await queueLine(); if ( l ) return l; await pause(400); }
      return null;
    };
    const answerLine = (id, action) => script(`return game.modules.get("${MODULE_ID}").api.queue.answer(A.id, A.action);`, { id, action });
    // The cast: the engine stops dnd5e's use to ask, then starts it again with the answer — the connector's call is not waited on.
    const evoke = () => ctx.use({ tokenId: druid.id, identifier: "flame-blade", activityId: EVOKE, consume: false,
      usageConfig: { spell: { slot: "spell2" } } }).catch(err => ({ error: String(err?.message ?? err) }));

    // ---- 1. Sword and shield: asked before the cast, from the GM queue ----
    await setHands(SWORD, SHIELD);
    await pause(1000);
    let casting = evoke();
    let line = await waitLine();
    ctx.expect(!!line, "sword and shield in hand: the hand question has its line in the GM queue (« À moi de décider »)");
    if ( !line ) { await casting; return; }
    // The objects come in the sheet's order (not guaranteed): compared as a set, « do not cast » last.
    ctx.expect((JSON.stringify(line.buttons.slice(0, -1).sort()) === JSON.stringify([`aside-${setup.sword}`, `aside-${setup.shield}`].sort()))
      && (line.buttons.at(-1) === "cancel"),
      `… offering the sword, the shield, or not casting: ${JSON.stringify(line.buttons)} (equipped: ${JSON.stringify(await equipped())})`);
    ctx.expect(line.countdown, "… and its window shows the countdown");
    let s = await state();
    ctx.expect(!s.concentrating && !s.trace, "… asked BEFORE the cast: nothing cast yet");
    ctx.expect(await answerLine(line.id, `aside-${setup.shield}`), "the shield put away, answered from the GM queue");
    await casting;
    await pause(4500);
    s = await state();
    ctx.expect(s.concentrating && !!s.trace, "the spell is cast");
    ctx.expect(s.trace?.setAside === setup.shield, `the trace remembers the shield (${s.trace?.setAside})`);
    ctx.expect(JSON.stringify(s.published) === JSON.stringify([setup.shield]), `api.ui.spellWeapons publishes it: ${JSON.stringify(s.published)}`);
    const numbered = JSON.stringify([[SWORD, SHIELD], [null, null]]);
    ctx.expect((JSON.stringify(s.sets) === numbered) && (s.active === 0), `the numbered sets are untouched: ${JSON.stringify(s.sets)}, set ${s.active + 1}`);
    ctx.expect((s.wield === BLADE) && (JSON.stringify(s.temp) === JSON.stringify([{ ref: BLADE, hands: [SWORD, BLADE] }])),
      `a summoned set (sword + blade) is in hand, apart from them: ${JSON.stringify(s.temp)} (in hand: ${s.wield})`);
    ctx.expect(s.equipped[setup.sword] && !s.equipped[setup.shield], `the shield leaves the hand: ${JSON.stringify(s.equipped)}`);

    // ---- 1b. §76: the summoned set is locked, in the Bar and in the weapon sets window ----
    const bar = args => script(`return await game.modules.get("${UI_ID}").api.mcp.weapons(A);`, { tokenId: druid.id, ...args });
    let b = await bar({});
    ctx.expect(b.big.every(x => (x.set === "summon") && !x.draggable && x.classes.includes("ddu-weapon--summoned")),
      `the Bar shows the summoned set in hand, locked: ${JSON.stringify(b.big.map(x => [x.set, x.draggable]))}`);
    b = await bar({ drop: { itemId: setup.shield, set: "summon", hand: 1, from: "sheet" } });
    ctx.expect(JSON.stringify(b.weapons.temp) === JSON.stringify([{ ref: BLADE, hands: [SWORD, BLADE] }]), `the shield dropped on the summoned set: refused (${JSON.stringify(b.weapons.temp)})`);
    b = await bar({ remove: { set: "summon", hand: 1 } });
    ctx.expect(JSON.stringify(b.weapons.temp) === JSON.stringify([{ ref: BLADE, hands: [SWORD, BLADE] }]), `the blade dragged out of the Bar: it stays (${JSON.stringify(b.weapons.temp)})`);
    const prevSet = b.column.prev ?? b.column.next;
    b = await bar({ drop: { itemId: bladeId, set: prevSet, hand: 0, from: "sheet" } });
    ctx.expect(JSON.stringify(b.weapons.sets) === numbered, `the Flame Blade spell dropped on numbered set ${prevSet + 1}: refused (${JSON.stringify(b.weapons.sets)})`);
    b = await bar({ config: { set: "summon", hand: 1, itemId: setup.shield } });
    const w = b.window;
    ctx.expect(!!w && (w.summoned >= 0) && w.rows[w.summoned].every(t => t.locked && !t.draggable) && !w.summonedClear,
      `the weapon sets window: the summoned set on its own row, locked, no trash (${JSON.stringify(w && { row: w.summoned, tiles: w.rows[w.summoned], clear: w.summonedClear })})`);
    ctx.expect(!!w && (w.held === w.summoned) && w.rows.every((r, i) => (i === w.summoned) || r.every(t => !t.locked)),
      `… it is the set in hand, the numbered rows are ordinary (${w?.held})`);
    ctx.expect(JSON.stringify(b.weapons.temp) === JSON.stringify([{ ref: BLADE, hands: [SWORD, BLADE] }]) && (JSON.stringify(b.weapons.sets) === numbered),
      `the shield dropped from the window's pool on the summoned set: refused (${JSON.stringify(b.weapons.temp)})`);
    b = await bar({ config: { hold: 0 } });
    ctx.expect((b.weapons.wield === null) && (b.weapons.active === 0) && (b.window?.held === 0), `« Hold » on set 1: set 1 in hand, the summoned set kept (${JSON.stringify(b.weapons.temp.map(e => e.ref))})`);
    b = await bar({ config: { hold: "summon" } });
    ctx.expect(b.weapons.wield === BLADE, `« Hold » on the summoned set: back in hand (${b.weapons.wield})`);
    await pause(1500);

    // ---- 2. The favorite's icon ----
    const icon = await script(`${actorJs}
      const item = actor.items.get(A.bladeId);
      await actor.sheet.render({ force: true });
      for ( let n = 0; (n < 20) && !actor.sheet.element?.querySelector?.(\`[data-favorite-id=".Item.\${item.id}.Activity.${BLADE_ATTACK}"]\`); n++ ) await new Promise(r => setTimeout(r, 200));
      const img = actor.sheet.element?.querySelector?.(\`[data-favorite-id=".Item.\${item.id}.Activity.${BLADE_ATTACK}"] figure img\`);
      const out = { src: img?.getAttribute("src") ?? null, spell: item.img };
      await actor.sheet.close();
      return out;`, { bladeId });
    ctx.expect(!!icon.src && (icon.src === icon.spell), `the blade's favorite wears the spell's icon: ${icon.src} (spell ${icon.spell})`);

    // ---- 3. Concentration lost: the original set back in hand ----
    await dropConcentration();
    await pause(4000);
    s = await state();
    ctx.expect((s.active === 0) && !s.temp.length && (s.wield === null), `the spell ends: the summoned set is gone, set 1 in hand (${s.active + 1})`);
    ctx.expect(JSON.stringify(s.sets) === numbered, `… the numbered sets exactly as they were: ${JSON.stringify(s.sets)}`);
    ctx.expect(s.equipped[setup.sword] && s.equipped[setup.shield], `… the shield back in hand: ${JSON.stringify(s.equipped)}`);

    // ---- 4. « Do not cast » ----
    casting = evoke();
    line = await waitLine();
    ctx.expect(!!line && await answerLine(line.id, "cancel"), "asked again: « do not cast » chosen");
    await casting;
    await pause(3000);
    s = await state();
    ctx.expect(!s.concentrating && !s.trace, "not cast: no concentration, no blade");
    ctx.expect((s.active === 0) && !s.temp.length && (JSON.stringify(s.sets) === numbered) && s.equipped[setup.shield], "… the Bar and the hands unchanged");

    // ---- 5. The countdown runs out: not cast ----
    await ctx.engine("setting", { key: "combatWindowSeconds", value: 3 });
    casting = evoke();
    line = await waitLine();
    ctx.expect(!!line && (line.seconds === 3), `a 3 s delay: the line shows it (${line?.seconds})`);
    await casting;
    await pause(6500);
    s = await state();
    ctx.expect(!(await queueLine()) && !s.concentrating && !s.trace, "the delay ran out: the window closed, nothing cast");
    await ctx.engine("setting", { key: "combatWindowSeconds", value: 30 });

    // ---- 6. A two-handed weapon ----
    await setHands(GREAT, null);
    await pause(1000);
    casting = evoke();
    line = await waitLine();
    ctx.expect(!!line && (JSON.stringify(line.buttons) === JSON.stringify([`aside-${setup.great}`, "cancel"])),
      `a greatsword in hand (the other hand empty): only it can be put away: ${JSON.stringify(line?.buttons)} (equipped: ${JSON.stringify(await equipped())})`);
    if ( line ) await answerLine(line.id, `aside-${setup.great}`);
    await casting;
    await pause(4500);
    s = await state();
    ctx.expect((s.wield === BLADE) && (JSON.stringify(s.temp[0]?.hands) === JSON.stringify([BLADE, null])) && !s.equipped[setup.great],
      `the blade alone in the summoned set, the greatsword away: ${JSON.stringify(s.temp)}`);
    await dropConcentration();
    await pause(4000);
    s = await state();
    ctx.expect((s.active === 0) && (s.wield === null) && (JSON.stringify(s.sets[0]) === JSON.stringify([GREAT, null])) && s.equipped[setup.great],
      `the spell ends: the greatsword back in hand: ${JSON.stringify(s.sets[s.active])}`);

    // ---- 7. A free hand, then the player switches sets ----
    await setHands(SWORD, null);
    await pause(1000);
    casting = evoke();
    await casting;
    await pause(4500);
    ctx.expect(!(await queueLine()), "the sword alone: no question");
    s = await state();
    ctx.expect(s.concentrating && (s.wield === BLADE) && (JSON.stringify(s.temp[0]?.hands) === JSON.stringify([SWORD, BLADE])),
      `the blade in the free hand of a summoned set: ${JSON.stringify(s.temp)}`);
    await bar({ config: { hold: 1 } });
    await pause(1000);
    await dropConcentration();
    await pause(4000);
    s = await state();
    ctx.expect((s.active === 1) && (s.wield === null) && (s.sets.length === 2) && !s.temp.length,
      `set 2 taken during the spell: set 2 stays in hand at the end, the summoned set gone (set ${s.active + 1}, ${s.sets.length} sets)`);
  }
};
