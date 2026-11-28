/**
 * Combat UI §72 (on Core §554 / §560): Flame Blade and Produce Flame in the hands of DAS · Combat UI's weapon sets — on the « Arène de
 * test » of `dnd-6`, Sylaene. Played only when Combat UI is active. The GM is the decider (no player connected on the bench).
 *  1. A free hand: Produce Flame takes it without asking.
 *  2. Both hands full (the flame and a dagger): Flame Blade asks which hand; the off hand chosen, the blade replaces the dagger and
 *     stays there beside the flame (before: the two evicted each other, the blade ended in no hand).
 *  3. The blade's favorite on the sheet wears the spell's icon (§560).
 *  4. Concentration lost: the blade goes, the dagger comes back.
 *  5. « Not in hand »: nothing placed; the attack left in a classic cell of the Bar leaves it when the spell ends.
 *  6. The blade over the flame, the flame ends first: it does not come back when the blade ends.
 */
const MODULE_ID = "dnd5e-combat";
const UI_ID = "darsh-dnd-ui";
const FLAME_BLADE = "Compendium.dnd-players-handbook.spells.Item.phbsplFlameBlade";
const PRODUCE_FLAME = "Compendium.dnd-players-handbook.spells.Item.phbsplProduceFla";
const EVOKE = "OIU1htXAoSF0cU3U";
const BLADE_ATTACK = "dnd5eactivity000";
const KINDLE = "MModRd17Oi6hhztj";
const FLAME_ATTACK = "tqKlIEdglRYdqHrp";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Flame Blade in Combat UI's hands: which hand, no eviction, spell icon, nothing left behind (Combat UI §72, Core §560)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Sylaene") ) { ctx.log("Sylaene missing: not applicable"); return; }
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `const A = ${JSON.stringify(args)};\n${code}` }))?.result;
    if ( !(await script(`return !!game.modules.get("${UI_ID}")?.active;`)) ) { ctx.log("Combat UI not active: not applicable"); return; }
    const druid = await ctx.token("Sylaene");
    const bladeId = await ctx.ensureItem(druid, FLAME_BLADE);
    const flameId = await ctx.ensureItem(druid, PRODUCE_FLAME);
    const BLADE = `Item.${bladeId}.Activity.${BLADE_ATTACK}`;
    const FLAME = `Item.${flameId}.Activity.${FLAME_ATTACK}`;
    const actorJs = `const actor = canvas.tokens.get(${JSON.stringify(druid.id)})?.actor;`;

    // A dagger of our own, and the Bar's layout as it was.
    const setup = await script(`${actorJs}
      const [dagger] = await actor.createEmbeddedDocuments("Item", [{ name: "Bench dagger (§72)", type: "weapon",
        system: { type: { value: "simpleM", baseItem: "dagger" }, properties: ["fin", "lgt", "thr"], equipped: false } }]);
      return { dagger: dagger.id, layout: actor.getFlag("${UI_ID}", "layout") ?? null };`);
    const DAGGER = `Item.${setup.dagger}`;
    const dropConcentration = () => script(`${actorJs}
      const ids = actor.effects.filter(e => e.statuses.has("concentrating")).map(e => e.id);
      if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids); return ids.length;`);
    const endFlame = () => script(`${actorJs}
      const item = actor.items.get(A.flameId);
      const ids = actor.effects.filter(e => e.getFlag("${MODULE_ID}", "trace") === item.uuid).map(e => e.id);
      if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids); return ids.length;`, { flameId });
    const clearTraces = () => script(`${actorJs}
      const ids = actor.effects.filter(e => e.getFlag("${MODULE_ID}", "trace")).map(e => e.id);
      if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids); return ids.length;`);
    ctx.restore(async () => {
      await dropConcentration();
      await pause(2500);
      await clearTraces();
      await pause(1500);
      await script(`${actorJs}
        if ( window.__dduHandHook ) Hooks.off("renderDialogV2", window.__dduHandHook);
        delete window.__dduHandHook; delete window.__dduHand;
        if ( actor.items.get(A.dagger) ) await actor.deleteEmbeddedDocuments("Item", [A.dagger]);
        if ( A.layout ) await actor.setFlag("${UI_ID}", "layout", A.layout); else await actor.unsetFlag("${UI_ID}", "layout");`, setup);
    });
    await dropConcentration();
    await pause(2500);
    await clearTraces();
    await pause(1500);

    // The hand window, answered by the scenario: `action` « hand-0 », « hand-1 » or « none ».
    const answer = action => script(`window.__dduHand = { action: A.action, seen: [] };
      if ( !window.__dduHandHook ) window.__dduHandHook = Hooks.on("renderDialogV2", app => {
        const el = app.element;
        if ( !el?.classList?.contains("ddu-spell-weapon-hand") ) return;
        window.__dduHand.seen.push([...el.querySelectorAll("button[data-action]")].map(b => b.dataset.action).filter(a => (a === "none") || a.startsWith("hand-")));
        setTimeout(() => el.querySelector(\`button[data-action="\${window.__dduHand.action}"]\`)?.click(), 200);
      });`, { action });
    const seen = () => script(`return window.__dduHand?.seen ?? [];`);
    const layout = () => script(`${actorJs}
      const l = actor.getFlag("${UI_ID}", "layout") ?? {};
      const w = l.weapons ?? {};
      return { hands: w.sets?.[w.active ?? 0] ?? [], summoned: w.summoned ?? [], common: l.cells?.common ?? [] };`);
    const setHands = (main, off) => script(`${actorJs}
      const l = foundry.utils.deepClone(actor.getFlag("${UI_ID}", "layout") ?? {});
      l.weapons ??= {};
      l.weapons.sets = foundry.utils.deepClone(l.weapons.sets ?? [[null, null], [null, null]]);
      l.weapons.active = 0;
      l.weapons.sets[0] = [A.main, A.off];
      l.weapons.summoned = [];
      await actor.setFlag("${UI_ID}", "layout", l);`, { main, off });
    const kindle = () => ctx.use({ tokenId: druid.id, identifier: "produce-flame", activityId: KINDLE, consume: false });
    const evoke = () => ctx.use({ tokenId: druid.id, identifier: "flame-blade", activityId: EVOKE, consume: false,
      usageConfig: { spell: { slot: "spell2" } } });

    // ---- 1. A free hand: no question ----
    await setHands(null, DAGGER);
    await answer("none");
    await kindle();
    await pause(3000);
    let l = await layout();
    ctx.expect((l.hands[0] === FLAME) && (l.hands[1] === DAGGER), `Produce Flame takes the free main hand: ${JSON.stringify(l.hands)}`);
    ctx.expect(!(await seen()).length, "… without asking");

    // ---- 2. Both hands full: the window, the off hand chosen ----
    await answer("hand-1");
    await evoke();
    await pause(4000);
    const asked = await seen();
    ctx.expect(asked.length === 1, `Flame Blade with both hands full: the hand window opens once (${asked.length})`);
    ctx.expect(JSON.stringify(asked[0]) === JSON.stringify(["hand-0", "hand-1", "none"]), `… offering both hands and « not in hand »: ${JSON.stringify(asked[0])}`);
    l = await layout();
    ctx.expect((l.hands[0] === FLAME) && (l.hands[1] === BLADE), `the blade lands in the off hand, beside the flame: ${JSON.stringify(l.hands)}`);
    ctx.expect(l.summoned.some(e => (e.ref === BLADE) && (e.previous === DAGGER)), `the dagger is noted to come back: ${JSON.stringify(l.summoned)}`);
    await pause(2000);
    l = await layout();
    ctx.expect((l.hands[0] === FLAME) && (l.hands[1] === BLADE), `… and both stay (no eviction): ${JSON.stringify(l.hands)}`);

    // ---- 3. The favorite's icon ----
    const icon = await script(`${actorJs}
      const item = actor.items.get(A.bladeId);
      await actor.sheet.render({ force: true });
      for ( let n = 0; (n < 20) && !actor.sheet.element?.querySelector?.(\`[data-favorite-id=".Item.\${item.id}.Activity.${BLADE_ATTACK}"]\`); n++ ) await new Promise(r => setTimeout(r, 200));
      const img = actor.sheet.element?.querySelector?.(\`[data-favorite-id=".Item.\${item.id}.Activity.${BLADE_ATTACK}"] figure img\`);
      const out = { src: img?.getAttribute("src") ?? null, spell: item.img };
      await actor.sheet.close();
      return out;`, { bladeId });
    ctx.expect(!!icon.src && (icon.src === icon.spell), `the blade's favorite wears the spell's icon: ${icon.src} (spell ${icon.spell})`);

    // ---- 4. Concentration lost: the dagger comes back ----
    await dropConcentration();
    await pause(3500);
    l = await layout();
    ctx.expect((l.hands[0] === FLAME) && (l.hands[1] === DAGGER), `the blade ends: the dagger is back in the off hand: ${JSON.stringify(l.hands)}`);
    ctx.expect(!l.summoned.some(e => e.ref === BLADE), "… and the note is gone");

    // ---- 5. « Not in hand », and a blade left in a classic cell ----
    await answer("none");
    await evoke();
    await pause(4000);
    l = await layout();
    ctx.expect(((await seen()).length === 1) && !l.hands.includes(BLADE), `« not in hand »: the blade is in no hand: ${JSON.stringify(l.hands)}`);
    await script(`${actorJs}
      const l = foundry.utils.deepClone(actor.getFlag("${UI_ID}", "layout"));
      l.cells ??= {}; l.cells.common = [...(l.cells.common ?? [])]; l.cells.common[0] = A.blade;
      await actor.setFlag("${UI_ID}", "layout", l);`, { blade: BLADE });
    await dropConcentration();
    await pause(3500);
    l = await layout();
    ctx.expect(!l.common.includes(BLADE), `the spell ended: the attack left in a classic cell is gone (${JSON.stringify(l.common.slice(0, 3))})`);

    // ---- 6. The blade over the flame, the flame ends first ----
    await answer("hand-0");
    await evoke();
    await pause(4000);
    l = await layout();
    ctx.expect((l.hands[0] === BLADE) && (l.hands[1] === DAGGER), `the blade replaces the flame in the main hand: ${JSON.stringify(l.hands)}`);
    await endFlame();
    await pause(3500);
    l = await layout();
    ctx.expect((l.hands[0] === BLADE) && (l.hands[1] === DAGGER), `the flame ends: the blade stays: ${JSON.stringify(l.hands)}`);
    await dropConcentration();
    await pause(3500);
    l = await layout();
    ctx.expect(!l.hands.includes(FLAME) && !l.hands.includes(BLADE), `then the blade ends: the ended flame does not come back: ${JSON.stringify(l.hands)}`);
  }
};
