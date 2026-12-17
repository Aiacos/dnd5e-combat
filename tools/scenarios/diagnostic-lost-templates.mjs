/**
 * Diagnostic check "lost-templates": items that lost a timed effect template (an effect one of their activities applies) to V14's
 * expiry. Premium and system compendium content (Monster Manual, dnd5e SRD) ships such effects with a non-null `start`; V14 marked them
 * expired at the next passage of time and dnd5e deleted them. The prevention is runtime/effects/template-expiry.mjs; this check repairs
 * what was damaged before it.
 *
 * The damage cannot be produced by playing (the engine now refuses the marking), so it is written as data: a gone template (the effect
 * deleted from the item), a template created already saved as expired. Played here:
 *  - READ-ONLY MEASURE first: what the check finds in the world as it is (the figures are logged).
 *  - an Adult Silver Dragon (Monster Manual), as a linked actor (gone template, original found through the item's own link), as an unlinked
 *    token carrying its own item copies (one gone with NO link of its own, found through the base creature; one saved as expired);
 *  - an Adult Gold Dragon (dnd5e SRD pack), gone template: the defect is not limited to premium content;
 *  - a levelled character holding a damaged copy of the breath: levels, Hit Points, uses, advancement choices unchanged after the repair;
 *  - opposites: a healthy creature (no task), a Beholder whose missing effect has no start (not this defect, no task), an item whose
 *    original cannot be reached (listed, nothing to repair), the second run (nothing left), an unchecked gone template (not ticked);
 *  - after the repair: the template is not in force on the creature, survives 120 s of world time, and the breaths apply their conditions
 *    again: Weakened (SRD), and Incapacitated at the first failure, not Paralyzed yet (Silver breath). Before the repair the
 *    engine's own fallback (it takes a lost effect from the original when it applies a breath) hides the loss for the SRD breath, and the
 *    Silver breath paralyzes at the first failure.
 * Restores: combat, world time, tokens, actors, the world item, the Clerc's state, backup entries (and their compendium if the scenario made it).
 */
const DRAGON = "Compendium.dnd-monster-manual.actors.Actor.mmAdultSilverDra";
const BEHOLDER = "Compendium.dnd-monster-manual.actors.Actor.mmBeholder000000";
const MODULE_ID = "dnd5e-combat";
const MARK = "Scenario diagnostic-lost-templates: forced Constitution save";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** GM client helpers, shared by every script below. */
const LIB = `
  const applied = item => new Set(Object.values(item._source.system.activities).flatMap(a => (a.effects ?? []).filter(r => !r.uuid).map(r => r._id)));
  const itemOf = (actor, name) => actor.items.find(i => i.name === name);
  const make = async (uuid, name, tag) => {
    const data = game.actors.fromCompendium(await fromUuid(uuid), { keepId: false });
    data.name = name; data.flags = { "${MODULE_ID}": { scenario: tag } };
    return Actor.create(data);
  };
`;

/** What an item says about its template(s), read from its source. */
const READ = `${LIB}
  const actor = args.token ? canvas.scene.tokens.get(args.token)?.actor : game.actors.get(args.actor);
  const item = actor?.items.get(args.itemId) ?? itemOf(actor, args.name);
  if ( !item ) return null;
  const ids = applied(item);
  return { itemId: item.id, source: item._stats.compendiumSource, effects: item.effects.filter(e => ids.has(e.id)).map(e => ({ id: e.id, name: e.name,
    expired: e._source.duration.expired, start: e._source.start?.time ?? null, startNull: e._source.start === null, trackable: e.isExpiryTrackable, parent: e.parent?.id === item.id, transfer: e.transfer,
    inForce: actor.appliedEffects.some(a => a.id === e.id) || actor.effects.has(e.id) })), applied: [...ids] };`;

/** The parts of a character the repair must never change. */
const SHEET = `
  const a = game.actors.get(args.actor);
  const s = a._source;
  return { levels: a.itemTypes.class.map(c => [c.name, c.system.levels]), hp: s.system.attributes.hp, level: a.system.details.level,
    uses: s.items.map(i => [i._id, i.system.uses?.spent ?? null]), advancement: s.items.filter(i => i.system.advancement?.length).map(i => [i._id, i.system.advancement.map(x => x.value)]),
    items: s.items.map(i => i._id).sort(), money: s.system.currency, favorites: s.system.favorites };`;

export default {
  name: "diagnostic — lost effect templates (V14 expiry): reset, put back from the original, nothing lost, applies again",

  async run(ctx) {
    const { tokens, sceneId } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Clerc") ) { ctx.log("Clerc required: not applicable"); return; }
    const page = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    const api = (fn, args={}) => ctx.engine(fn, args, { timeoutMs: 120000 });
    const present = await page(`return !!game.packs.get("dnd-monster-manual.actors");`);
    if ( !present ) { ctx.log("dnd-monster-manual absent: not applicable"); return; }
    const cleric = await ctx.token("Clerc");
    const grid = await ctx.gridSize();
    const clericHome = { ...(await ctx.position(cleric)), hp: await ctx.hp(cleric) };
    const packBefore = JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => [])) ?? []);
    const hadPack = packBefore.includes("world.das-backups");
    const backups = [];
    const madeActors = [];
    const madeTokens = [];
    let madeItem = null;
    let advanced = 0;
    const advance = async seconds => { await ctx.engine("advanceTime", { seconds }); advanced += seconds; await pause(3500); };
    const { data: clericDoc } = await ctx.call("get-scene-object", { type: "Token", objectId: cleric.id });
    const where = clericDoc.actorLink ? { documentType: "Actor", id: clericDoc.actorId } : { uuid: `Scene.${sceneId}.Token.${cleric.id}.Actor.${clericDoc.actorId}` };
    const removeMark = async () => {
      const marks = (await page(`return canvas.scene.tokens.get(args.t).actor.effects.filter(e => e.name === args.mark).map(e => e.id);`, { t: cleric.id, mark: MARK })) ?? [];
      for ( const id of marks ) await ctx.call("remove-embedded-effect", { ...where, effectId: id }).catch(() => {});
    };
    ctx.restore(async () => {
      if ( ctx.ownCombat ) await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
      if ( advanced ) await ctx.engine("advanceTime", { seconds: -advanced }).catch(() => {});
      for ( const id of madeTokens ) await ctx.call("delete-scene-object", { type: "Token", objectId: id }).catch(() => {});
      await page(`for ( const id of args.ids ) await game.actors.get(id)?.delete(); if ( args.item ) await game.items.get(args.item)?.delete(); return true;`,
        { ids: madeActors, item: madeItem }).catch(() => {});
      await api("diagnosticForget", { uuids: backups, dropPack: !hadPack, actors: [] }).catch(() => {});
      await removeMark();
      for ( const status of ["paralyzed", "incapacitated"] ) await ctx.removeStatusEffects(cleric, status).catch(() => {});
      await ctx.removeEffectsNamed(cleric, /Weakened|Incapacitated|Paralyzed/i).catch(() => {});
      await ctx.call("move-token", { tokenId: cleric.id, x: clericHome.x, y: clericHome.y, elevation: clericHome.elevation }).catch(() => {});
      await ctx.setHp(cleric, clericHome.hp?.value ?? clericHome.hp).catch(() => {});
    });
    const scan = async () => ((await api("diagnosticScan", { checks: ["lost-templates"] }))["lost-templates"] ?? []);

    // ---- 0. Read-only measure, before anything is made --------------------------------------------------------------------
    const real = await scan();
    const kind = t => (/expired/i.test(t.text) ? "saved as expired" : /gone/i.test(t.text) ? "gone" : "not repairable here");
    const tally = {};
    for ( const t of real ) tally[kind(t)] = (tally[kind(t)] ?? 0) + 1;
    ctx.log(`MEASURE in this world: ${real.length} item(s) found ${JSON.stringify(tally)}`);
    for ( const t of real ) ctx.log(`MEASURE  ${kind(t)} | ${t.where} | ${t.text.slice(0, 160)}`);

    // ---- Fixtures --------------------------------------------------------------------------------------------------------------
    const ids = await page(`${LIB}
      const out = {};
      const breath = (actor) => itemOf(actor, "Paralyzing Breath");
      const deleteApplied = async (item, only) => {
        const ids = [...applied(item)].filter(id => !only || only(item.effects.get(id)));
        await item.deleteEmbeddedDocuments("ActiveEffect", ids);
        return ids;
      };
      // A: linked, template gone.  H: healthy.
      const A = await make(args.dragon, "DAS lost templates A", "diagnostic-lost-templates");
      const H = await make(args.dragon, "DAS lost templates healthy", "diagnostic-lost-templates");
      out.A = A.id; out.H = H.id;
      out.aSource = breath(A)._stats.compendiumSource;
      out.original = (await fromUuid(out.aSource ?? "") ?? null)?.effects.map(e => e.id) ?? null;
      // Only an effect with a start is this defect (the breath's second effect has none: it must stay out of the repair).
      out.aIds = await deleteApplied(breath(A), e => !!e._source.start);
      // B: base of an unlinked token that carries its own damaged copies.
      const B = await make(args.dragon, "DAS lost templates B", "diagnostic-lost-templates");
      out.B = B.id;
      // C: a levelled character with a damaged copy of the breath.
      const model = game.actors.find(a => a.type === "character" && a.itemTypes.class.length && !a.name.startsWith("DAS "));
      out.model = model?.name ?? null;
      if ( model ) {
        const data = model.toObject(); delete data._id; data.name = "DAS lost templates levelled"; data.flags = { "${MODULE_ID}": { scenario: "diagnostic-lost-templates" } };
        const C = await Actor.create(data);
        out.C = C.id;
        const copy = breath(H).toObject(); copy._id = foundry.utils.randomID(); copy.effects = [];
        await C.createEmbeddedDocuments("Item", [copy], { keepId: true });
        out.cItem = copy._id;
      }
      // G: the SRD creature.
      const pack = game.packs.get("dnd5e.actors24");
      const entry = pack && [...(await pack.getIndex())].find(e => e.name === "Adult Gold Dragon");
      if ( entry ) {
        const G = await make(entry.uuid, "DAS lost templates SRD", "diagnostic-lost-templates");
        out.G = G.id; out.gItem = "Weakening Breath";
        out.gIds = await deleteApplied(itemOf(G, "Weakening Breath"));
      }
      // E: a Beholder losing an effect that has no start: not this defect.
      const E = await make(args.beholder, "DAS lost templates beholder", "diagnostic-lost-templates");
      out.E = E.id;
      const rays = itemOf(E, "Eye Rays");
      out.eDeleted = rays ? await deleteApplied(rays, e => !e._source.start) : [];
      // U: a world item whose original cannot be reached.
      const U = await Item.create({ name: "DAS lost templates unreachable", type: "feat", _stats: { compendiumSource: "Compendium.no-such-module.features.Item.AbCdEfGhIjKlMnOp" },
        system: { activities: { dasUnreachable01: { type: "save", name: "x", effects: [{ _id: "dasMissingEffect" }] } } } });
      out.U = U.id;
      return out;`, { dragon: DRAGON, beholder: BEHOLDER });
    madeActors.push(...["A", "H", "B", "C", "G", "E"].map(k => ids[k]).filter(Boolean));
    madeItem = ids.U;
    ctx.log(`fixtures: ${JSON.stringify(ids)}`);
    ctx.expect(ids.aIds?.length >= 1 && !!ids.aSource, `A: the breath template deleted, the item keeps its own link (${ids.aSource})`);

    // Tokens: A linked; B unlinked, with two own copies of the breath.
    const grid2 = grid * 2;
    const place = async (actor, linked, dx) => {
      const id = await page(`const a = game.actors.get(args.a);
        const doc = await a.getTokenDocument({ x: args.x, y: args.y, actorLink: args.linked });
        const [t] = await canvas.scene.createEmbeddedDocuments("Token", [doc.toObject()]);
        return t.id;`, { a: actor, x: clericHome.x + dx, y: clericHome.y, linked });
      madeTokens.push(id);
      return id;
    };
    const tokenA = await place(ids.A, true, grid2);
    const tokenB = await place(ids.B, false, -grid2);
    const own = await page(`${LIB}
      const token = canvas.scene.tokens.get(args.token);
      const base = itemOf(token.actor, "Paralyzing Breath").toObject();
      const ap = applied(itemOf(token.actor, "Paralyzing Breath"));
      const one = foundry.utils.deepClone(base); one._id = foundry.utils.randomID(); one.name = "Breath copy gone"; one.effects = []; one._stats.compendiumSource = null;
      const two = foundry.utils.deepClone(base); two._id = foundry.utils.randomID(); two.name = "Breath copy expired";
      for ( const e of two.effects ) if ( ap.has(e._id) && e.start ) e.duration.expired = true;
      await token.actor.createEmbeddedDocuments("Item", [one, two], { keepId: true });
      return { own: token._source.delta.items.map(i => i.name), uuid: token.uuid };`, { token: tokenB });
    ctx.expect(own.own.includes("Breath copy gone") && own.own.includes("Breath copy expired"), `B: the token carries its own item copies (${own.own.join(", ")})`);
    const tokenUuid = own.uuid;

    // ---- Before the repair -----------------------------------------------------------------------------------------------
    const sheetBefore = ids.C ? await page(SHEET, { actor: ids.C }) : null;
    const aRead = () => page(READ, { actor: ids.A, name: "Paralyzing Breath" });
    ctx.expect(!(await aRead()).effects.some(e => ids.aIds.includes(e.id)), "A: before, the item holds no template");

    // The breath on the Clerc with a failed save (forced by a save penalty): what he carries afterwards.
    await ctx.call("move-token", { tokenId: cleric.id, x: clericHome.x + grid, y: clericHome.y, elevation: clericHome.elevation }).catch(() => {});
    const force = async () => {
      await removeMark();
      await ctx.call("upsert-embedded-effect", { ...where, effectData: { name: MARK, img: "icons/svg/downgrade.svg", transfer: false, disabled: false,
        changes: [{ key: "system.bonuses.abilities.save", mode: 2, value: "-40" }] } });
      await pause(500);
    };
    const clericNow = () => page(`const a = canvas.tokens.get(args.t).actor; const own = a.effects.filter(e => e.name !== args.mark);
      return { statuses: [...a.statuses], effects: own.map(e => e.name), detail: own.map(e => ({ name: e.name, origin: e.origin, duration: e._source.duration,
        start: e._source.start?.time ?? null, dnd5e: e.flags?.dnd5e ?? null, das: e.flags?.[args.module] ?? null })) };`, { t: cleric.id, mark: MARK, module: MODULE_ID });
    const clearCleric = async () => {
      for ( const status of ["paralyzed", "incapacitated"] ) await ctx.removeStatusEffects(cleric, status).catch(() => {});
      await ctx.removeEffectsNamed(cleric, /Weakened|Incapacitated|Paralyzed/i).catch(() => {});
    };
    const fire = async (tokenId, itemId) => {
      await force();
      const box = await ctx.box(cleric);
      const u = await ctx.use({ tokenId, itemId, activityType: "save", consume: false, targetTokenIds: [cleric.id], area: { shape: "rectangle", ...box } });
      await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(2500);
      return { ...(await clericNow()), usageMessageId: u.usageMessageId };
    };
    const tokenG = ids.G ? await place(ids.G, true, grid2 * 2) : null;
    const gItem = ids.G ? (await page(READ, { actor: ids.G, name: "Weakening Breath" })).itemId : null;
    const aItem = (await aRead()).itemId;
    // Before, both breaths are only logged: the engine's own fallback (adapter/engine/apply-effects.mjs, `lostEffectOf`) takes a lost effect from
    // the original when it applies the breath, so the outcome can look right; the data is what stays wrong (and the Silver breath's second stage).
    if ( ids.G ) {
      const before = await fire(tokenG, gItem);
      ctx.log(`SRD breath, damaged: ${JSON.stringify(before.detail)}`);
      await clearCleric();
    }
    const silverBefore = await fire(tokenA, aItem);
    ctx.log(`Silver breath, damaged: ${JSON.stringify(silverBefore.effects)}`);
    ctx.expect(silverBefore.statuses.includes("paralyzed"), "before: the damaged Silver breath paralyzes at the first failure (its second stage cannot be told apart)");
    await clearCleric();

    // ---- The check -------------------------------------------------------------------------------------------------------
    const mine = [`Actor.${ids.A}`, `Actor.${ids.B}`, tokenUuid, ids.C && `Actor.${ids.C}`, ids.G && `Actor.${ids.G}`, `Actor.${ids.H}`, `Actor.${ids.E}`, `Item.${ids.U}`].filter(Boolean);
    const found = (await scan()).filter(t => mine.includes(t.root?.uuid));
    const by = uuid => found.filter(t => t.root?.uuid === uuid);
    ctx.log(`found: ${found.map(t => `${t.where} | ${t.fixable ? "fix" : "list"} | ${t.preselect ? "ticked" : "unticked"} | ${t.text}`).join(" ;; ")}`);
    ctx.expect(by(`Actor.${ids.A}`).length === 1 && by(`Actor.${ids.A}`)[0].fixable, "A (linked, own link): one repairable task");
    ctx.expect(by(`Actor.${ids.A}`)[0]?.preselect === false, "a gone template is not ticked (a hand deletion looks the same)");
    ctx.expect(by(tokenUuid).length === 2 && by(tokenUuid).every(t => t.fixable), `B token: its two own copies found (${by(tokenUuid).map(t => t.text).join(" | ")})`);
    ctx.expect(by(tokenUuid).some(t => t.preselect === true), "a template saved as expired is ticked");
    ctx.expect(by(`Actor.${ids.B}`).length === 0, "B base creature: its own healthy item is not listed");
    if ( ids.C ) ctx.expect(by(`Actor.${ids.C}`).length === 1, "levelled character: its damaged copy found");
    if ( ids.G ) ctx.expect(by(`Actor.${ids.G}`).length === 1 && by(`Actor.${ids.G}`)[0].fixable, "SRD creature (dnd5e pack): found and repairable");
    ctx.expect(by(`Actor.${ids.H}`).length === 0, "opposite: a healthy creature has no task");
    ctx.expect(by(`Actor.${ids.E}`).length === 0, `opposite: an effect that never had a start is not this defect, no task (${ids.eDeleted?.length ?? 0} deleted)`);
    ctx.expect(by(`Item.${ids.U}`).length === 1 && !by(`Item.${ids.U}`)[0].fixable, `unreachable original: listed, not repairable (${by(`Item.${ids.U}`)[0]?.text})`);

    // ---- The repair ------------------------------------------------------------------------------------------------------
    const repaired = await api("diagnosticRepair", { checks: ["lost-templates"], roots: mine });
    if ( repaired.backup?.uuid ) backups.push(repaired.backup.uuid);
    ctx.expect(!!repaired.backup?.uuid, `a backup is made first (${repaired.backup?.name ?? "none"})`);
    ctx.expect(repaired.results.length === found.filter(t => t.fixable).length && repaired.results.every(r => r.ok && !r.guard),
      `every repair done, the guard never fired (${repaired.results.map(r => `${r.ok ? "ok" : "KO"} ${r.line}`).join(" | ")})`);

    const a1 = await aRead();
    const back = a1.effects.filter(e => ids.aIds.includes(e.id));
    ctx.expect(back.length === ids.aIds.length, `A: the same effect ids are back (${a1.effects.map(e => e.id)})`);
    ctx.expect(a1.effects.length === ids.original.length, "A: nothing else was added or removed on the item");
    ctx.expect(back.every(e => e.parent && !e.transfer && !e.inForce && e.expired === false && e.startNull && !e.trackable), `A: on the item, start cleared, not tracked by V14, not in force on the creature (${JSON.stringify(a1.effects)})`);
    ctx.expect(a1.effects.every(e => ids.original.includes(e.id)), "A: ids are the original's");
    const items = await page(`const t = canvas.scene.tokens.get(args.t).actor; return t.items.filter(i => i.name.startsWith("Breath copy")).map(i => i.name);`, { t: tokenB });
    const reads = {};
    for ( const name of ["Breath copy gone", "Breath copy expired"] ) reads[name] = await page(READ, { token: tokenB, name });
    ctx.expect(reads["Breath copy gone"]?.effects.length >= 1 && reads["Breath copy gone"].effects.every(e => e.expired === false && !e.inForce && e.startNull && !e.trackable),
      `B token, own copy with no link: effect put back through the base creature (${JSON.stringify(reads["Breath copy gone"]?.effects)})`);
    ctx.expect(reads["Breath copy expired"]?.effects.length >= 1 && reads["Breath copy expired"].effects.every(e => e.expired === false && e.startNull && !e.trackable),
      `B token, own copy saved as expired: reset (${JSON.stringify(reads["Breath copy expired"]?.effects)}; ${items.join(", ")})`);
    if ( ids.G ) {
      const g = await page(READ, { actor: ids.G, name: "Weakening Breath" });
      ctx.expect(g?.effects.length === ids.gIds.length && g.effects.every(e => !e.inForce && e.expired === false && e.startNull && !e.trackable), `SRD creature: template back (${JSON.stringify(g?.effects)})`);
    }
    if ( ids.C ) {
      const after = await page(SHEET, { actor: ids.C });
      ctx.expect(JSON.stringify(after) === JSON.stringify(sheetBefore), `levelled character (${ids.model}): levels, Hit Points, uses, choices, items unchanged`);
    }

    // Second run: nothing left. The unreachable item is still only listed; the not-ticked ones were repaired too.
    const again = (await scan()).filter(t => mine.includes(t.root?.uuid));
    ctx.expect(again.length === 1 && again[0].root.uuid === `Item.${ids.U}` && !again[0].fixable, `second run: nothing left to repair (${again.map(t => t.where).join(", ")})`);
    const second = await api("diagnosticRepair", { checks: ["lost-templates"], roots: mine });
    if ( second.backup?.uuid ) backups.push(second.backup.uuid);
    ctx.expect(second.results.length === 0, "second repair: no task");

    // ---- Lasting ---------------------------------------------------------------------------------------------------------
    await advance(120);
    const a2 = await aRead();
    const t2 = await page(READ, { token: tokenB, name: "Breath copy expired" });
    ctx.expect(a2.effects.length === a1.effects.length && a2.effects.every(e => e.expired === false), `A: the template survives 120 s of world time (${JSON.stringify(a2.effects)})`);
    ctx.expect(t2?.effects.length >= 1 && t2.effects.every(e => e.expired === false), "B token: the reset template survives it too");
    if ( ids.G ) {
      const g2 = await page(READ, { actor: ids.G, name: "Weakening Breath" });
      ctx.expect(g2?.effects.length === ids.gIds.length, "SRD creature: its template survives it too");
    }
    // After: the SRD breath weakens its target again.
    if ( ids.G ) {
      const g3 = await fire(tokenG, gItem);
      ctx.log(`SRD breath, repaired: ${JSON.stringify(g3.detail)}`);
      ctx.expect(g3.effects.includes("Weakened"), `after: the SRD breath applies Weakened again (${g3.effects.join(", ")})`);
      ctx.expect(g3.detail.length === 1 && g3.detail[0].start !== null, `… and the copy on the target gets its own start (${g3.detail[0]?.start})`);
      await clearCleric();
    }
    // After: the Silver breath, in two stages as the book has it: Incapacitated at the first failure, Paralyzed at the second.
    const state = async () => { const c = await ctx.combat(); return c.combat ?? c.combats?.[0] ?? c; };
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const dragon = { id: tokenA, actorId: ids.A, name: "Dragon A" };
    await ctx.startCombat([dragon, cleric]);
    const combat = await state();
    for ( const [t, v] of [[dragon, 20], [cleric, 10]] ) await ctx.call("set-initiative", { combatantId: combat.combatants.find(x => x.tokenId === t.id).id, value: v, combatId: ctx.ownCombat });
    for ( let i = 0; (i < 3) && ((await current()) !== dragon.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    ctx.expect((await current()) === dragon.id, "combat: on the dragon's turn");
    const stage1 = await fire(tokenA, aItem);
    ctx.expect(stage1.effects.includes("Incapacitated") && !stage1.statuses.includes("paralyzed"), `first failure: Incapacitated, not Paralyzed yet (${stage1.effects.join(", ")})`);
    const since = stage1.usageMessageId;
    let resave = null;
    await force();
    for ( let turn = 0; (turn < 3) && !resave; turn++ ) {
      await ctx.nextTurn();
      await pause(3000);
      resave = ((await ctx.messagesSince(since)).filter(m => (m.type === "usage") && m.flags?.[MODULE_ID]?.resave))[0] ?? null;
    }
    if ( ctx.expect(!!resave, "the save is repeated at the end of the Clerc's turn") ) {
      const settled = await ctx.settle(resave.id, { timeoutMs: 45000 }).catch(() => null);
      await pause(2500);
      ctx.log(`repeated save: ${JSON.stringify(settled?.targets?.map(t => ({ name: t.name, save: t.save })))}; flags ${JSON.stringify(resave.flags?.[MODULE_ID])}`);
      const stage2 = await clericNow();
      // Logged only: a known separate defect, reproduced on main with a healthy dragon (the engine ends Incapacitated at the end of the turn
      // before the repeated save is settled); not this check's.
      ctx.log(`after the repeated save: ${JSON.stringify({ statuses: stage2.statuses, effects: stage2.detail })}`);
    }
    if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
    await clearCleric();

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
