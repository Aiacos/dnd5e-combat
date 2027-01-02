/**
 * Core §642 (on §409, §567, §584, §640): one list of what holds a hand — on the « Arène de test » of `dnd-6`, Sylaene with a sword and
 * a shield. Played only when Combat UI is active. Refusals are read from `api.ui.cell(activity).issues` (the legality window's lines).
 *  1. Shield + the flame of Produce Flame in hand: a spell with a Somatic component has no free hand, and the flame is named; the
 *     flame's own attack is not refused.
 *  2. War Caster: the same spell passes (a spell weapon is a weapon in hand).
 *  3. A holy symbol emblem on the sheet: the Shield bears it — a spell with S and M passes, a spell with S alone does not.
 *  4. Shield + flame: a torch cannot be lit (no free hand).
 *  5. The hands rule off: flame + sword, Flame Blade — nothing asked, the flame ends, the blade takes its hand.
 *  6. Sword + shield + dagger equipped, Flame Blade: nothing can free a hand — « cast anyway » or « do not cast »; not cast, then cast
 *     anyway: the blade is there and its usage card says the rule was overridden.
 */
const MODULE_ID = "dnd5e-combat";
const UI_ID = "darsh-dnd-ui";
const PHB = "Compendium.dnd-players-handbook.";
const FLAME_BLADE = `${PHB}spells.Item.phbsplFlameBlade`;
const TORCH = `${PHB}equipment.Item.gYKSyS7STTresmnS`;
const WAR_CASTER = `${PHB}feats.Item.phbftWarCaster00`;
const EVOKE = "OIU1htXAoSF0cU3U";
const BLADE_ATTACK = "dnd5eactivity000";
const FLAME_CAST = "MModRd17Oi6hhztj";
const FLAME_ATTACK = "tqKlIEdglRYdqHrp";
const NAMES = { sword: "Bench sword (§642)", shield: "Bench shield (§642)", dagger: "Bench dagger (§642)" };
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const FREE_HAND = /free hand|main libre/i;

export default {
  name: "One list of held hands: Somatic component with a spell weapon in hand, War Caster, emblem on the Shield, torch, hands rule off, cast anyway (Core §642)",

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

    const setting = async (key, value) => {
      const before = await ctx.engine("setting", { key }).catch(() => null);
      if ( before ) ctx.restore(() => ctx.engine("setting", { key, value: before.before }));
      await ctx.engine("setting", { key, value });
    };
    for ( const [key, value] of [["combatWindowUnlimited", false], ["combatWindowSeconds", 30], ["somaticHands", "all"]] ) await setting(key, value);

    const setup = await script(`${actorJs}
      const held = actor.items.filter(i => i.system?.equipped && (["weapon", "equipment"].includes(i.type))
        && ((i.type === "weapon") || (i.system.type?.value === "shield"))).map(i => i.id);
      // Her own War Caster, if she has it, is put aside for the scenario (step 2 lends one) and given back at the end.
      const feat = actor.items.find(i => i.system?.identifier === "war-caster");
      const warCaster = feat?.toObject() ?? null;
      if ( feat ) await feat.delete();
      const before = new Set(actor.items.map(i => i.id));
      await actor.createEmbeddedDocuments("Item", [
        { name: A.sword, type: "weapon", system: { type: { value: "martialM", baseItem: "longsword" }, properties: ["ver"], equipped: false } },
        { name: A.dagger, type: "weapon", system: { type: { value: "simpleM", baseItem: "dagger" }, properties: ["fin", "lgt"], equipped: false } },
        { name: A.shield, type: "equipment", system: { type: { value: "shield", baseItem: "shield" }, armor: { value: 2 }, equipped: false } }]);
      const id = name => actor.items.find(i => i.name === name)?.id ?? null;
      return { sword: id(A.sword), shield: id(A.shield), dagger: id(A.dagger), held, before: [...before], warCaster,
        layout: actor.getFlag("${UI_ID}", "layout") ?? null,
        emblem: Object.values(CONFIG.DND5E.focusTypes ?? {}).map(t => t.itemIds?.emblem).find(Boolean) ?? null };`, NAMES);
    if ( !setup?.sword || !setup?.shield || !setup?.dagger ) { ctx.expect(false, "the bench objects are created"); return; }
    const SWORD = `Item.${setup.sword}`;
    const SHIELD = `Item.${setup.shield}`;
    const ids = { ...setup, SWORD, SHIELD, bladeId, flameId };
    const dropConcentration = () => script(`${actorJs}
      const ids = actor.effects.filter(e => e.statuses.has("concentrating")).map(e => e.id);
      if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids); return ids.length;`);
    const clearTraces = () => script(`${actorJs}
      const ids = actor.effects.filter(e => e.getFlag("${MODULE_ID}", "trace")).map(e => e.id);
      if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids); return ids.length;`);
    const reset = async () => { await dropConcentration(); await ctx.quiet("the concentration ended"); await clearTraces(); await ctx.quiet("the spell weapons ended"); };
    ctx.restore(async () => {
      await reset().catch(err => ctx.log(err.message));
      // Everything this scenario added to the sheet goes (objects, lent spells, feat, emblem, torch); what was equipped comes back.
      await script(`${actorJs}
        const lights = actor.effects.filter(e => e.getFlag("${MODULE_ID}", "carriedLightOf")).map(e => e.id);
        if ( lights.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", lights);
        const gone = actor.items.filter(i => !A.before.includes(i.id) && (i.id !== A.bladeId)).map(i => i.id);
        if ( gone.length ) await actor.deleteEmbeddedDocuments("Item", gone);
        if ( A.warCaster && !actor.items.get(A.warCaster._id) ) await actor.createEmbeddedDocuments("Item", [A.warCaster], { keepId: true });
        const back = A.held.filter(id => actor.items.get(id)).map(_id => ({ _id, "system.equipped": true }));
        if ( back.length ) await actor.updateEmbeddedDocuments("Item", back);
        if ( A.layout ) await actor.setFlag("${UI_ID}", "layout", A.layout); else await actor.unsetFlag("${UI_ID}", "layout");`, ids);
    });

    /** `equipped` alone equipped (of the held kinds), set 1 = `hands` in hand, no summoned set. */
    const inHand = (equipped, hands) => script(`${actorJs}
      const updates = actor.items.filter(i => ((i.type === "weapon") && (i.system.type?.value !== "natural"))
        || ((i.type === "equipment") && (i.system.type?.value === "shield")))
        .filter(i => !!i.system.equipped !== A.equipped.includes(i.id)).map(i => ({ _id: i.id, "system.equipped": A.equipped.includes(i.id) }));
      if ( updates.length ) await actor.updateEmbeddedDocuments("Item", updates);
      const l = foundry.utils.deepClone(actor.getFlag("${UI_ID}", "layout") ?? {});
      l.weapons = { sets: [A.hands, [null, null]], active: 0, lost: [], summoned: [], temp: [], wield: null };
      await actor.setFlag("${UI_ID}", "layout", l);`, { equipped, hands });
    const state = () => script(`${actorJs}
      const traceOf = id => actor.effects.find(e => (e.getFlag("${MODULE_ID}", "trace") ?? "").endsWith(".Item." + id) && !e.disabled);
      const w = actor.getFlag("${UI_ID}", "layout")?.weapons ?? {};
      const wielded = w.wield ? (w.temp ?? []).find(e => e.ref === w.wield)?.hands : null;
      return { sword: !!actor.items.get(A.sword)?.system?.equipped, shield: !!actor.items.get(A.shield)?.system?.equipped,
        blade: !!traceOf(A.bladeId), flame: !!traceOf(A.flameId), wield: w.wield ?? null,
        inHand: wielded ?? (w.sets ?? [])[w.active ?? 0] ?? [null, null],
        concentrating: actor.effects.some(e => e.statuses.has("concentrating")) };`, ids);
    const queueLine = () => script(`const q = game.modules.get("${MODULE_ID}").api.queue.list();
      const line = (q.mine ?? []).find(l => l.prompt && (l.label ?? "").includes("Sylaene") && (l.prompt.buttons ?? []).some(b => b.action === "cancel")
        && (l.prompt.buttons ?? []).some(b => b.action.startsWith("aside-") || (b.action === "force")));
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
    /** The legality lines of an activity (`api.ui.cell`), `{ name, issues }` — `pick`: "S" (Somatic, no Material), "SM", or an item id. */
    const issuesOf = (pick, activityId=null) => script(`${actorJs}
      const mine = [A.bladeId, A.flameId];
      const has = (i, p) => !!i.system?.properties?.has?.(p);
      const spell = (A.pick === "S") ? actor.items.find(i => (i.type === "spell") && !mine.includes(i.id) && has(i, "somatic") && !has(i, "material"))
        : (A.pick === "SM") ? actor.items.find(i => (i.type === "spell") && !mine.includes(i.id) && has(i, "somatic") && has(i, "material"))
        : actor.items.get(A.pick);
      const activity = spell ? (A.activityId ? spell.system.activities.get(A.activityId) : spell.system.activities.contents[0]) : null;
      if ( !activity ) return null;
      return { name: spell.name, issues: game.modules.get("${MODULE_ID}").api.ui.cell(activity).issues ?? [] };`, { ...ids, pick, activityId });
    const noHand = r => (r?.issues ?? []).filter(l => FREE_HAND.test(l));

    // Lent for the checks: a spell with S alone, one with S and M, when Sylaene has none (not fatal: the step is then skipped).
    for ( const uuid of [`${PHB}spells.Item.phbsplDruidcraft`, `${PHB}spells.Item.phbsplBarkskin00`] ) await ctx.ensureItem(druid, uuid).catch(() => null);

    // ---- 1. Shield + flame: the Somatic component has no free hand ----
    await reset();
    await inHand([setup.sword, setup.shield], [SWORD, SHIELD]);
    await pause(1000);
    let casting = castFlame();
    let line = await waitLine();
    ctx.expect(!!line, "1. sword + shield, Produce Flame: the hand question is asked");
    if ( !line ) { await casting; return; }
    await answerLine(line.id, `aside-${setup.sword}`);
    await casting;
    await pause(4500);
    let s = await state();
    ctx.expect(s.flame && s.shield && !s.sword && same(s.inHand, [FLAME, SHIELD]), `1. flame + shield in hand: ${JSON.stringify(s.inHand)}`);
    const somatic = await issuesOf("S");
    if ( !somatic ) ctx.log("no spell with a Somatic component alone on the sheet: steps 1 to 3 skipped in part");
    else {
      const lines = noHand(somatic);
      ctx.expect(lines.length === 1, `1. ${somatic.name} (S): no free hand with shield + flame (${JSON.stringify(somatic.issues).slice(0, 240)})`);
      ctx.expect(/Produce Flame|Flammes/.test(lines[0] ?? "") && lines[0]?.includes(NAMES.shield), `1. … the flame and the shield are named: ${lines[0]}`);
    }
    const hurl = await issuesOf(flameId, FLAME_ATTACK);
    ctx.expect(!!hurl && !noHand(hurl).length, `1. the flame's own attack is not refused for its hand (${JSON.stringify(hurl?.issues).slice(0, 200)})`);

    // ---- 2. War Caster ----
    if ( somatic ) {
      const feat = await ctx.ensureItem(druid, WAR_CASTER).catch(() => null);
      if ( !feat ) ctx.log("War Caster not found: step 2 skipped");
      else {
        await pause(800);
        const r = await issuesOf("S");
        ctx.expect(!noHand(r).length, `2. War Caster: ${r?.name} passes with shield + flame (${JSON.stringify(r?.issues).slice(0, 200)})`);
        await script(`${actorJs} if ( actor.items.get(A.feat) ) await actor.deleteEmbeddedDocuments("Item", [A.feat]);`, { feat });
        await pause(800);
        ctx.expect(noHand(await issuesOf("S")).length === 1, "2. … and is refused again without the feat");
      }
    }

    // ---- 3. The emblem on the Shield ----
    const material = await issuesOf("SM");
    if ( !material || !setup.emblem ) ctx.log(`no spell with S and M (${!!material}) or no emblem in dnd5e's focus types (${setup.emblem}): step 3 skipped`);
    else {
      ctx.expect(noHand(material).length === 1, `3. ${material.name} (S, M) without an emblem: no free hand (${JSON.stringify(material.issues).slice(0, 200)})`);
      const emblem = await ctx.ensureItem(druid, setup.emblem).catch(() => null);
      ctx.expect(!!emblem, `3. the emblem is on the sheet (${setup.emblem})`);
      // Lent through the connector, the item has no compendium source (a drag from the compendium sets it): say where it comes from.
      if ( emblem ) await script(`${actorJs} await actor.items.get(A.emblem)?.update({ "flags.core.sourceId": A.uuid });`, { emblem, uuid: setup.emblem });
      await pause(800);
      const r = await issuesOf("SM");
      ctx.expect(!noHand(r).length, `3. the Shield bears the emblem: ${r?.name} (S, M) passes (${JSON.stringify(r?.issues).slice(0, 200)})`);
      if ( somatic ) ctx.expect(noHand(await issuesOf("S")).length === 1, "3. … a spell with S alone still has no free hand");
      if ( emblem ) await script(`${actorJs} if ( actor.items.get(A.emblem) ) await actor.deleteEmbeddedDocuments("Item", [A.emblem]);`, { emblem });
    }

    // ---- 4. Shield + flame: no hand for a torch ----
    const torch = await ctx.ensureItem(druid, TORCH).catch(() => null);
    if ( !torch ) ctx.log("torch not found: step 4 skipped");
    else {
      const lit = await script(`${actorJs} return await game.modules.get("${MODULE_ID}").api.ui.toggleLight(actor.items.get(A.torch), true, { force: false });`, { torch });
      ctx.expect((lit?.changed === false) && (lit?.reason === "noHand"), `4. shield + flame: the torch is not lit, no free hand (${JSON.stringify(lit)})`);
      ctx.expect((lit?.held ?? []).some(n => /Produce Flame|Flammes/.test(n)), `4. … the flame is among what is held: ${JSON.stringify(lit?.held)}`);
      // §643: asked like any refusal — given up, then lit anyway.
      // The torch's own question (its queue line labelled « <torch> — <bearer> », runtime/vision/lights.mjs), not any « use anyway » open on the GM's
      // client: a question left open by an earlier scenario (« Lamp — Guerrier », `lumieres`) was answered here instead (2026-12-15).
      const anywayLine = () => script(`${actorJs} const title = actor.items.get(A.torch)?.name + " — " + actor.name;
        const q = game.modules.get("${MODULE_ID}").api.queue.list();
        const line = (q.mine ?? []).find(l => l.prompt && (l.label === title) && (l.prompt.buttons ?? []).some(b => b.action === "go")
          && (l.prompt.buttons ?? []).some(b => b.action === "cancel"));
        return line ? { id: line.id, buttons: line.prompt.buttons.map(b => b.action) } : null;`, { torch });
      const waitAnyway = async (ms=8000) => {
        for ( let t = 0; t < ms; t += 400 ) { const l = await anywayLine(); if ( l ) return l; await pause(400); }
        return null;
      };
      const light = () => script(`${actorJs} return await game.modules.get("${MODULE_ID}").api.ui.toggleLight(actor.items.get(A.torch), true);`, { torch });
      const torchState = () => script(`${actorJs} const t = actor.items.get(A.torch);
        return { equipped: !!t?.system?.equipped, lit: actor.effects.some(e => e.getFlag("${MODULE_ID}", "carriedLightOf") === t?.uuid) };`, { torch });
      let asked = light();
      let anyway = await waitAnyway();
      ctx.expect(!!anyway, `4. the torch with no free hand: « use anyway » is offered (${JSON.stringify(anyway?.buttons)})`);
      if ( anyway ) {
        await answerLine(anyway.id, "cancel");
        const given = await asked;
        const t = await torchState();
        ctx.expect((given?.changed !== true) && !t.lit && !t.equipped, `4. given up: the torch is not lit (${JSON.stringify(given)} ${JSON.stringify(t)})`);
        // The first question must be gone before the same one is asked again (the same question open twice is ignored, §448).
        for ( let t0 = 0; (t0 < 6000) && (await anywayLine()); t0 += 400 ) await pause(400);
        await pause(600);
        asked = light();
        anyway = await waitAnyway();
        if ( ctx.expect(!!anyway, "4. asked again") ) {
          await answerLine(anyway.id, "go");
          const forced = await asked;
          await ctx.until("the torch lit and in hand", async () => { const t = await torchState(); return t.lit && t.equipped; });
          const lt = await torchState();
          ctx.expect((forced?.changed !== false) && lt.lit && lt.equipped, `4. lit anyway: the torch burns in hand (${JSON.stringify(forced)} ${JSON.stringify(lt)})`);
        }
        else await asked;
      }
      else await asked;
      // Out again: the next steps start with free hands.
      await script(`${actorJs} return await game.modules.get("${MODULE_ID}").api.ui.toggleLight(actor.items.get(A.torch), false);`, { torch });
    }

    // ---- 5. The hands rule off: the new spell weapon replaces the other ----
    await reset();
    await ctx.engine("setting", { key: "somaticHands", value: "off" });
    await inHand([setup.sword], [SWORD, null]);
    await pause(1000);
    await castFlame();
    s = await ctx.until("the flame in the free hand, beside the sword", async () => { const now = await state(); return now.flame && same(now.inHand, [SWORD, FLAME]) && now; });
    ctx.expect(s.flame && same(s.inHand, [SWORD, FLAME]), `5. rule off, sword + flame: ${JSON.stringify(s.inHand)}`);
    casting = evoke();
    await pause(2500);
    ctx.expect(!(await queueLine()), "5. Flame Blade with flame + sword, rule off: nothing asked");
    await casting;
    await pause(4500);
    s = await state();
    ctx.expect(s.blade && !s.flame, `5. the blade is cast, Produce Flame ended (blade ${s.blade}, flame ${s.flame})`);
    ctx.expect(s.sword && (s.wield === BLADE) && same(s.inHand, [SWORD, BLADE]), `5. Combat UI: the blade in the flame's hand: ${JSON.stringify(s.inHand)}`);
    await ctx.engine("setting", { key: "somaticHands", value: "all" });

    // ---- 6. Three objects equipped: cast anyway, or not ----
    await reset();
    await inHand([setup.sword, setup.shield, setup.dagger], [SWORD, SHIELD]);
    await pause(1000);
    casting = evoke();
    line = await waitLine();
    ctx.expect(!!line && same(line.buttons, ["force", "cancel"]), `6. sword + shield + dagger: only « cast anyway » and « do not cast »: ${JSON.stringify(line?.buttons)}`);
    if ( !line ) { await casting; return; }
    await answerLine(line.id, "cancel");
    await casting;
    await pause(2500);
    s = await state();
    ctx.expect(!s.blade && !s.concentrating, "6. not cast: no blade, no concentration");
    casting = evoke();
    line = await waitLine();
    ctx.expect(!!line, "6. asked again");
    if ( !line ) { await casting; return; }
    await answerLine(line.id, "force");
    await casting;
    s = await ctx.until("the blade cast, concentration on", async () => { const now = await state(); return now.blade && now.concentrating && now; });
    await ctx.quiet("the blade cast");
    ctx.expect(s.blade && s.concentrating, "6. cast anyway: the blade is there");
    const overridden = await script(`${actorJs}
      const m = game.messages.contents.findLast(m => (m.getAssociatedItem?.()?.id === A.bladeId) && m.getFlag("${MODULE_ID}", "overridden"));
      return m ? m.getFlag("${MODULE_ID}", "overridden") : null;`, ids);
    ctx.expect(Array.isArray(overridden) && overridden.some(l => FREE_HAND.test(l)), `6. … its usage card says the rule was overridden: ${JSON.stringify(overridden)}`);

    // ---- 7. §643: told to drop — the shield and the torch leave the hands, the flame disappears ----
    // Last: with a neighbour that makes a pile, the dropped objects leave the sheet.
    if ( torch ) {
      await reset();
      await inHand([setup.shield], [null, SHIELD]);
      await pause(1000);
      await castFlame();
      await ctx.until("the flame evoked", async () => (await state()).flame);
      await ctx.quiet("the flame in hand");
      const lit = await script(`${actorJs} return await game.modules.get("${MODULE_ID}").api.ui.toggleLight(actor.items.get(A.torch), true, { force: true });`, { torch });
      s = await state();
      ctx.expect(s.flame && s.shield && (lit?.changed === true), `7. shield + flame + torch lit anyway (${JSON.stringify(lit)})`);
      const dropped = await script(`${actorJs} const token = actor.getActiveTokens(false, true)[0];
        return await game.modules.get("${MODULE_ID}").api.drop(token);`);
      await pause(3000);
      s = await state();
      const after = await script(`${actorJs} const t = actor.items.get(A.torch);
        return { onSheet: !!t, equipped: !!t?.system?.equipped, lit: actor.effects.some(e => e.getFlag("${MODULE_ID}", "carriedLightOf")) };`, { torch });
      const fell = [...(dropped?.items ?? []), ...(dropped?.kept ?? [])];
      ctx.expect((dropped?.vanished ?? []).some(n => /Produce Flame|Flammes/.test(n)) && !s.flame, `7. dropped: the flame disappears (${JSON.stringify(dropped)})`);
      ctx.expect((fell.length >= 2) && !s.shield, `7. … the shield and the torch are let go (shield in hand: ${s.shield})`);
      ctx.expect(!after.lit && !after.equipped, `7. … no light left on the bearer (${JSON.stringify(after)})`);
    }

    // ---- 8. §644: the blade let go disappears, its spell goes on; evoked again, no slot and the same concentration ----
    await reset();
    await inHand([], [null, null]);
    await pause(1000);
    await evoke();
    await ctx.until("the blade evoked, concentration on", async () => { const now = await state(); return now.blade && now.concentrating; });
    await ctx.quiet("the blade in hand");
    const spellState = () => script(`${actorJs}
      const c = actor.effects.find(e => e.statuses.has("concentrating"));
      const last = game.messages.contents.findLast(m => (m.type === "usage") && (m.getAssociatedItem?.()?.id === A.bladeId));
      return { slots: actor.system.spells?.spell2?.value ?? null, concentration: c?.id ?? null, recast: !!last?.getFlag("${MODULE_ID}", "recast"),
        level: actor.effects.find(e => (e.getFlag("${MODULE_ID}", "trace") ?? "").endsWith(".Item." + A.bladeId))?.getFlag("dnd5e", "spellLevel") ?? null };`, ids);
    const cast = await spellState();
    s = await state();
    ctx.expect(s.blade && !!cast.concentration, `8. the blade is evoked, concentration on (${JSON.stringify(cast)})`);
    const letGo = await script(`${actorJs} return await game.modules.get("${MODULE_ID}").api.drop(actor.getActiveTokens(false, true)[0]);`);
    await pause(3000);
    s = await state();
    ctx.expect(!s.blade && s.concentrating && (letGo?.vanished ?? []).length === 1, `8. let go: the blade disappears, the spell goes on (${JSON.stringify(letGo)})`);
    // A real use this time (slots are spent): evoking again must not take one.
    await ctx.use({ tokenId: druid.id, identifier: "flame-blade", activityId: EVOKE }).catch(err => ({ error: String(err?.message ?? err) }));
    await pause(4500);
    s = await state();
    const again = await spellState();
    ctx.expect(s.blade && s.concentrating, "8. evoked again: the blade is back in hand");
    ctx.expect(again.recast && (again.slots === cast.slots) && (again.concentration === cast.concentration) && (again.level === cast.level),
      `8. … without a slot, same concentration, same level (${JSON.stringify(cast)} → ${JSON.stringify(again)})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
