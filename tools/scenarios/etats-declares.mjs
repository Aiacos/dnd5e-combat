/**
 * Statuses declared by another module, in play (`api.statuses`, §625) — synthetic statuses, declared here under a made-up source.
 *
 *  1. Declared live (no reload): a real condition "scenarioGlued" that counts as Restrained and stops movement, and a marker
 *     "scenarioMark". dnd5e holds each where it belongs, Foundry's list has them with their effect id. A dnd5e id, an id with a
 *     dash and an unknown implied status would be refused (`validate`).
 *  2. Applied the way the token HUD does (`toggleStatusEffect`): the Zombi carries the condition and counts as Restrained; its
 *     speed is 0; the engine gives the Advantage to an attack against it, for the reason it gives against a Restrained target.
 *  3. Unregistered: dnd5e and Foundry no longer hold it, the effect stays on the Zombi, and the world diagnostic lists it
 *     ("unknown-statuses"). Registered again: the diagnostic no longer lists it.
 * Removes the effect and what it declared.
 */
const MODULE_ID = "dnd5e-combat";
const SOURCE = "scenario-statuses";
const GLUED = "scenarioGlued";
const MARK = "scenarioMark";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "statuses declared by a module — live on the HUD, counts as Restrained, unregistered, listed by the diagnostic",

  async run(ctx) {
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 8000, args, code }))?.result;
    const supported = await script(`return !!game.modules.get("${MODULE_ID}")?.api?.statuses;`);
    if ( !supported ) { ctx.log("this engine has no api.statuses: not applicable"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Ensorceleur", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Ensorceleur or Zombi missing: not applicable"); return; }
    const sorc = await ctx.token("Ensorceleur");
    const zombi = await ctx.token("Zombi");

    const definitions = [
      { id: GLUED, name: "Glued (scenario)", img: "icons/svg/net.svg", kind: "condition", statuses: ["restrained"], effects: ["noMovement"] },
      { id: MARK, name: "Mark (scenario)", kind: "marker" }
    ];
    const cleanup = async () => {
      await script(`const actor = canvas.tokens.get(args.id)?.actor;
        const ids = actor ? actor.effects.filter(e => e.statuses.has(args.glued) || e.statuses.has(args.mark)).map(e => e.id) : [];
        if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
        game.modules.get("${MODULE_ID}").api.statuses.unregister(args.source);
        return true;`, { id: zombi.id, glued: GLUED, mark: MARK, source: SOURCE });
    };
    await cleanup();
    ctx.restore(cleanup);

    // --- 1. Declared live ---------------------------------------------------------------------------------------------------------
    const declared = await script(`const api = game.modules.get("${MODULE_ID}").api.statuses;
      const r = api.register(args.source, args.definitions);
      // What would be refused, asked without registering (a refused registration is a console error, by design).
      const refused = [{ id: "prone", name: "Taken" }, { id: "with-dash", name: "Dash" }, { id: "scenarioLost", name: "Lost", statuses: ["scenarioNowhere"] }]
        .filter(d => api.validate(d, { source: args.source }).length).map(d => d.id);
      const inList = id => CONFIG.statusEffects.find(s => s.id === id) ?? null;
      return { accepted: r.accepted, rejected: [...Object.keys(r.rejected), ...refused],
        glued: { condition: args.glued in CONFIG.DND5E.conditionTypes, list: !!inList(args.glued), effectId: inList(args.glued)?._id ?? null,
          expected: api.effectId(args.glued), noMovement: CONFIG.DND5E.conditionEffects.noMovement.has(args.glued) },
        mark: { status: args.mark in CONFIG.DND5E.statusEffects, condition: args.mark in CONFIG.DND5E.conditionTypes, list: !!inList(args.mark) },
        proneKept: CONFIG.DND5E.conditionTypes.prone?.name !== "Taken",
        listed: api.list().filter(s => s.source === args.source).map(s => [s.id, s.placement, s.inForce]) };`,
    { source: SOURCE, definitions, glued: GLUED, mark: MARK });
    ctx.expect(JSON.stringify(declared.accepted) === JSON.stringify([GLUED, MARK]), `the two valid statuses are taken (${JSON.stringify(declared.accepted)})`);
    ctx.expect(["prone", "with-dash", "scenarioLost"].every(id => declared.rejected.includes(id)), `a dnd5e id, a dash, an unknown implied status are refused (${declared.rejected.join(", ")})`);
    ctx.expect(declared.proneKept, "dnd5e's own Prone is untouched");
    ctx.expect(declared.glued.condition && declared.glued.list && declared.glued.noMovement, `the condition is among dnd5e's conditions, in Foundry's list, and stops movement (${JSON.stringify(declared.glued)})`);
    ctx.expect(!!declared.glued.effectId && (declared.glued.effectId === declared.glued.expected) && (declared.glued.effectId.length === 16), `its effect id is dnd5e's static id (${declared.glued.effectId})`);
    ctx.expect(declared.mark.status && !declared.mark.condition && declared.mark.list, `the marker is a plain status, not a condition (${JSON.stringify(declared.mark)})`);

    // --- 2. Applied as the token HUD does ---------------------------------------------------------------------------------------
    const hud = await script(`const token = canvas.tokens.get(args.id);
      const choices = Object.values(CONFIG.statusEffects).filter(s => s.hud !== false).map(s => s.id);
      await token.actor.toggleStatusEffect(args.glued, { active: true });
      await new Promise(r => setTimeout(r, 400));
      const actor = token.actor;
      return { offered: choices.includes(args.glued), statuses: [...actor.statuses], effect: actor.effects.get(args.effectId)?.name ?? null,
        noMovement: actor.hasConditionEffect("noMovement"), walk: actor.system.attributes.movement.walk };`,
    { id: zombi.id, glued: GLUED, effectId: declared.glued.effectId });
    ctx.expect(hud.offered, "the token HUD offers the condition");
    ctx.expect(hud.statuses.includes(GLUED) && hud.statuses.includes("restrained"), `the Zombi carries it and counts as Restrained (${hud.statuses.join(", ")})`);
    ctx.expect(hud.effect === "Glued (scenario)", `the effect on the Zombi has the static id and the name (${hud.effect})`);
    ctx.expect(hud.noMovement && (hud.walk === 0), `its speed is 0 (walk ${hud.walk})`);

    const bolt = await ctx.itemId(sorc.id, "fire-bolt").catch(() => null);
    if ( bolt ) {
      const reasons = await ctx.engine("attackReasons", { attackerId: sorc.id, targetId: zombi.id, itemId: bolt });
      ctx.expect((reasons?.advantage ?? []).some(r => /restrained/i.test(r)), `an attack against it has the Advantage, as against a Restrained target (${JSON.stringify(reasons?.advantage)})`);
      await script(`await canvas.tokens.get(args.id).actor.toggleStatusEffect(args.glued, { active: false }); return true;`, { id: zombi.id, glued: GLUED });
      await pause(400);
      const without = await ctx.engine("attackReasons", { attackerId: sorc.id, targetId: zombi.id, itemId: bolt });
      ctx.expect(!(without?.advantage ?? []).some(r => /restrained/i.test(r)), `removed from the HUD: no more Advantage for that reason (${JSON.stringify(without?.advantage)})`);
      await script(`await canvas.tokens.get(args.id).actor.toggleStatusEffect(args.glued, { active: true }); return true;`, { id: zombi.id, glued: GLUED });
      await pause(400);
    } else ctx.log("the Sorcerer has no Fire Bolt: the attack is not checked");

    // --- 3. Unregistered ----------------------------------------------------------------------------------------------------------
    const gone = await script(`const api = game.modules.get("${MODULE_ID}").api.statuses;
      const had = api.unregister(args.source);
      await new Promise(r => setTimeout(r, 300));
      const actor = canvas.tokens.get(args.id).actor;
      return { had, list: CONFIG.statusEffects.some(s => s.id === args.glued), condition: args.glued in CONFIG.DND5E.conditionTypes,
        noMovement: CONFIG.DND5E.conditionEffects.noMovement.has(args.glued), mark: args.mark in CONFIG.DND5E.statusEffects,
        effect: actor.effects.some(e => e.statuses.has(args.glued)), walk: actor.system.attributes.movement.walk };`,
    { source: SOURCE, id: zombi.id, glued: GLUED, mark: MARK });
    ctx.expect(gone.had && !gone.list && !gone.condition && !gone.noMovement && !gone.mark, `unregistered: dnd5e and Foundry no longer hold them (${JSON.stringify(gone)})`);
    ctx.expect(gone.effect, "the effect stays on the Zombi (an ordinary effect)");
    const named = tasks => tasks.filter(t => t.text.includes(GLUED));
    const scan = await ctx.engine("diagnosticScan", { checks: ["unknown-statuses"] });
    const orphans = named(scan["unknown-statuses"] ?? []);
    ctx.expect(orphans.length === 1, `the world diagnostic lists the effect left behind (${orphans.map(t => `${t.where}: ${t.text}`).join(" ; ") || "none"})`);
    ctx.expect(orphans.every(t => t.fixable && !t.preselect), "it can be removed, and nothing is preselected");
    const others = (scan["unknown-statuses"] ?? []).filter(t => !t.text.includes(GLUED));
    ctx.expect(!others.some(t => /bloodied$/.test(t.text)), "dnd5e's own Bloodied effect is not listed as unknown");
    ctx.log(`unknown-statuses on this world besides it: ${others.length}${others.length ? ` (${others.map(t => `${t.where}: ${t.text}`).join(" ; ").slice(0, 600)})` : ""}`);

    await script(`game.modules.get("${MODULE_ID}").api.statuses.register(args.source, args.definitions); return true;`, { source: SOURCE, definitions });
    const again = await ctx.engine("diagnosticScan", { checks: ["unknown-statuses"] });
    ctx.expect(named(again["unknown-statuses"] ?? []).length === 0, "declared again: the diagnostic no longer lists it");
  }
};
