/**
 * Core §567 / Combat UI §75, player side: from a real player client (« claude player », opened by the test bench: `players: true`),
 * the player's own character (token « Magicien » on the « Arène de test ») casts Flame Blade with a sword and a shield in hand.
 *  1. The « what do you put away? » window opens on the PLAYER's client, with its countdown, before the cast; the GM sees the player's
 *     line in the GM queue (« J'attends un joueur ») and forces it: the window closes on the player's side, nothing is cast.
 *  2. Cast again, the player puts the shield away from the window: cast; the player's client (the actor's decider) puts the blade in a
 *     summoned set, apart from the numbered sets and locked in the player's Bar (§76); the shield leaves the hand. Concentration lost:
 *     set 1 is back in hand, the shield equipped.
 * Played only when Combat UI is active; off the bench (no player client), not applicable.
 */
const MODULE_ID = "dnd5e-combat";
const UI_ID = "darsh-dnd-ui";
const FLAME_BLADE = "Compendium.dnd-players-handbook.spells.Item.phbsplFlameBlade";
const EVOKE = "OIU1htXAoSF0cU3U";
const BLADE_ATTACK = "dnd5eactivity000";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Flame Blade cast by a player with both hands full: window and countdown at the player, line in the GM queue, locked summoned set (Core §567, Combat UI §75, §76)",
  players: true,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Magicien") ) { ctx.log("Magicien missing: not applicable"); return; }
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `const A = ${JSON.stringify(args)};\n${code}` }))?.result;
    if ( !(await script(`return !!game.modules.get("${UI_ID}")?.active;`)) ) { ctx.log("Combat UI not active: not applicable"); return; }
    const wizard = await ctx.token("Magicien");
    const itemId = await ctx.ensureItem(wizard, FLAME_BLADE);
    const BLADE = `Item.${itemId}.Activity.${BLADE_ATTACK}`;
    const actorJs = `const actor = game.actors.get(${JSON.stringify(wizard.actorId)});`;

    for ( const [key, value] of [["combatWindowUnlimited", false], ["combatWindowSeconds", 30], ["somaticHands", "all"]] ) {
      const before = await ctx.engine("setting", { key }).catch(() => null);
      if ( before ) ctx.restore(() => ctx.engine("setting", { key, value: before.before }));
      await ctx.engine("setting", { key, value });
    }

    // A sword and a shield of our own in hand, level 2 slots full; what was equipped and the Bar's layout, as they were.
    const setup = await script(`${actorJs}
      const made = await actor.createEmbeddedDocuments("Item", [
        { name: "Bench sword (§567)", type: "weapon", system: { type: { value: "martialM", baseItem: "longsword" }, properties: ["ver"], equipped: false } },
        { name: "Bench shield (§567)", type: "equipment", system: { type: { value: "shield" }, armor: { value: 2 }, equipped: false } }
      ]);
      const id = name => made.find(i => i.name.startsWith(name))?.id;
      const held = actor.items.filter(i => i.system?.equipped && (((i.type === "weapon") && (i.system.type?.value !== "natural"))
        || ((i.type === "equipment") && (i.system.type?.value === "shield")))).map(i => i.id);
      if ( held.length ) await actor.updateEmbeddedDocuments("Item", held.map(_id => ({ _id, "system.equipped": false })));
      const sword = id("Bench sword"), shield = id("Bench shield");
      await actor.updateEmbeddedDocuments("Item", [sword, shield].map(_id => ({ _id, "system.equipped": true })));
      const layout = actor.getFlag("${UI_ID}", "layout") ?? null;
      const l = foundry.utils.deepClone(layout ?? {});
      l.weapons = { sets: [["Item." + sword, "Item." + shield], [null, null]], active: 0, lost: [], summoned: [], temp: [] };
      await actor.setFlag("${UI_ID}", "layout", l);
      const s2 = actor.system.spells.spell2?.value ?? 0;
      await actor.update({ "system.spells.spell2.value": actor.system.spells.spell2?.max ?? 0 });
      return { sword, shield, held, layout, s2, max2: actor.system.spells.spell2?.max ?? 0, name: actor.name };`);
    const dropConcentration = () => script(`${actorJs}
      const ids = actor.effects.filter(e => e.statuses.has("concentrating")).map(e => e.id);
      if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids); return ids.length;`);
    ctx.restore(async () => {
      await dropConcentration();
      await pause(2500);
      await script(`${actorJs}
        const traces = actor.effects.filter(e => e.getFlag("${MODULE_ID}", "trace")).map(e => e.id);
        if ( traces.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", traces);
        await actor.deleteEmbeddedDocuments("Item", [A.sword, A.shield].filter(id => actor.items.get(id)));
        const back = A.held.filter(id => actor.items.get(id)).map(_id => ({ _id, "system.equipped": true }));
        if ( back.length ) await actor.updateEmbeddedDocuments("Item", back);
        await actor.update({ "system.spells.spell2.value": A.s2 });
        if ( A.layout ) await actor.setFlag("${UI_ID}", "layout", A.layout); else await actor.unsetFlag("${UI_ID}", "layout");`, setup);
    });
    if ( !(setup.max2 > 0) ) { ctx.log("the Magicien has no level 2 slot: not applicable"); return; }

    const state = () => script(`${actorJs}
      const w = actor.getFlag("${UI_ID}", "layout")?.weapons ?? {};
      const trace = actor.effects.find(e => (e.getFlag("${MODULE_ID}", "trace") ?? "").endsWith(A.itemId));
      return { sets: w.sets ?? [], active: w.active ?? 0, temp: w.temp ?? [], wield: w.wield ?? null,
        shield: !!actor.items.get(A.shield)?.system?.equipped, concentrating: actor.effects.some(e => e.statuses.has("concentrating")),
        setAside: trace ? (trace.getFlag("${MODULE_ID}", "traceSetAside") ?? null) : undefined };`, { ...setup, itemId });
    /** On the player's client: casts (not waited on), then reports the hand window once it is open. */
    const castAsPlayer = () => ctx.asPlayer(`
      const actor = game.actors.get(args.actorId);
      if ( !actor?.isOwner ) return { owner: false };
      for ( let n = 0; (n < 50) && !actor.items.get(args.itemId); n++ ) await new Promise(r => setTimeout(r, 100));
      const activity = actor.items.get(args.itemId)?.system.activities?.get(args.evoke);
      if ( !activity ) return { owner: true, open: false, missing: true };
      activity.use({}, { configure: false });
      const find = () => [...document.querySelectorAll(".application.dialog")]
        .find(d => [...d.querySelectorAll("button[data-action]")].some(b => b.dataset.action.startsWith("aside-")));
      for ( let n = 0; (n < 60) && !find(); n++ ) await new Promise(r => setTimeout(r, 100));
      const d = find();
      return { owner: true, user: game.user.name, open: !!d, countdown: !!d?.querySelector(".dnd5e-combat-countdown"),
        buttons: d ? [...d.querySelectorAll("button[data-action]")].map(b => b.dataset.action).filter(a => a.startsWith("aside-") || (a === "cancel")) : [] };`,
      { actorId: wizard.actorId, itemId, evoke: EVOKE });
    const playerWindowOpen = () => ctx.asPlayer(`return [...document.querySelectorAll(".application.dialog")]
      .some(d => [...d.querySelectorAll("button[data-action]")].some(b => b.dataset.action.startsWith("aside-")));`, {});
    const playerLine = () => script(`const q = game.modules.get("${MODULE_ID}").api.queue.list();
      const line = (q.players ?? []).find(l => (l.userName === "claude player") && (l.label ?? "").includes(A.name));
      return line ? { id: line.id, label: line.label, seconds: line.seconds ?? null } : null;`, { name: setup.name });

    // ---- 1. The window at the player, its line in the GM queue, forced by the GM ----
    let r = await castAsPlayer();
    if ( !r?.owner ) { ctx.log("the player does not own the Magicien: not applicable"); return; }
    ctx.expect(r.open, `${r.user} casts with sword and shield: the hand window opens on the player's client`);
    ctx.expect((JSON.stringify(r.buttons.slice(0, -1).sort()) === JSON.stringify([`aside-${setup.sword}`, `aside-${setup.shield}`].sort()))
      && (r.buttons.at(-1) === "cancel"),
      `… offering the sword, the shield, or not casting: ${JSON.stringify(r.buttons)}`);
    ctx.expect(r.countdown, "… with its countdown");
    let line = null;
    for ( let t = 0; (t < 6000) && !line; t += 400 ) { line = await playerLine(); if ( !line ) await pause(400); }
    ctx.expect(!!line && (line.seconds === 30), `the GM queue shows the player's line (« J'attends un joueur »): ${JSON.stringify(line)}`
      + (line ? "" : ` — queue: ${JSON.stringify(await script(`return game.modules.get("${MODULE_ID}").api.queue.list().players;`))}`));
    let s = await state();
    ctx.expect(!s.concentrating && (s.setAside === undefined), "nothing cast while the player chooses");
    if ( line ) await script(`return game.modules.get("${MODULE_ID}").api.queue.force(A.id);`, { id: line.id });
    await pause(5000);
    ctx.expect(!(await playerWindowOpen()), "forced by the GM: the window closes on the player's side");
    s = await state();
    ctx.expect(!s.concentrating && (s.setAside === undefined) && s.shield && (s.active === 0), "… and nothing is cast, the hands unchanged");

    // ---- 2. The player puts the shield away ----
    r = await castAsPlayer();
    ctx.expect(r.open, "cast again: the window opens again");
    const clicked = await ctx.asPlayer(`const b = [...document.querySelectorAll(".application.dialog button[data-action]")]
      .find(b => b.dataset.action === "aside-" + args.shield); b?.click(); return !!b;`, { shield: setup.shield });
    ctx.expect(clicked, "the player clicks « Put away » on the shield");
    await pause(6000);
    s = await state();
    const windows = s.concentrating ? "" : ` — player windows: ${JSON.stringify(await ctx.asPlayer(`return [...document.querySelectorAll(".application")]
      .map(a => (a.querySelector(".window-title")?.textContent ?? "") + " | " + (a.querySelector(".window-content")?.textContent ?? "").replace(/\s+/g, " ").slice(0, 160));`, {}))}`;
    ctx.expect(s.concentrating && (s.setAside === setup.shield), `cast, the shield noted as put away (${s.setAside})${windows}`);
    ctx.expect((s.wield === BLADE) && (JSON.stringify(s.temp) === JSON.stringify([{ ref: BLADE, hands: [`Item.${setup.sword}`, BLADE] }]))
      && (JSON.stringify(s.sets) === JSON.stringify([[`Item.${setup.sword}`, `Item.${setup.shield}`], [null, null]])) && !s.shield,
      `the player's client puts the blade in a summoned set (${JSON.stringify(s.temp)}), the numbered sets untouched, the shield away`);
    // §76: in the player's own Bar, the summoned set is in hand and locked; dragging the blade out changes nothing.
    const seen = await ctx.asPlayer(`const api = game.modules.get("${UI_ID}")?.api?.mcp;
      if ( !api?.weapons ) return null;
      try { return await api.weapons({ tokenId: args.tokenId, remove: { set: "summon", hand: 1 } }); } catch(err) { return { error: String(err) }; }`,
      { tokenId: wizard.id });
    ctx.expect(!!seen?.big?.length && seen.big.every(x => (x.set === "summon") && !x.draggable)
      && (JSON.stringify(seen.weapons?.temp) === JSON.stringify(s.temp)),
      `the player's Bar: the summoned set in hand, locked, the blade stays when dragged out (${JSON.stringify(seen?.error ?? seen?.big?.map(x => [x.set, x.draggable]))})`);
    await dropConcentration();
    await pause(5000);
    s = await state();
    ctx.expect((s.active === 0) && (s.wield === null) && (s.sets.length === 2) && !s.temp.length && s.shield,
      `concentration lost: the original set back in hand (set ${s.active + 1}, ${s.sets.length} sets), the shield equipped`);
  }
};
