/**
 * Issue #297: the World diagnostic « Player's Handbook 3.0.0 » (`phb3-items`) damaged spells cast by an item or a feature. dnd5e caches
 * such a spell on the sheet (`flags.dnd5e.cachedFor`) with a "Spell Changes" enchantment (cast.mjs:118-145: no concentration, no
 * components, the item's ability): the check saw that effect as a difference from the Handbook, and the repair dropped it, so the
 * spell asked again for concentration and components.
 * A sheet gets a feature with a cast activity (Hunter's Mark, concentration and verbal ignored, Wisdom). Checks:
 *  - dnd5e caches the spell with its enchantment; the analysis does not list the sheet;
 *  - the cached spell given an old identifier (a real Handbook difference) is listed, and the repair keeps the same id, the
 *    `cachedFor` flag, the enchantment — the spell has no concentration after it; a new analysis finds nothing.
 * Actor and backups removed. Plays nothing without the Handbook 3.0.0.
 */
const MODULE_ID = "dnd5e-combat";
const PHB = "Compendium.dnd-players-handbook";
const VENGEANCE = `${PHB}.classes.Item.phbpdnOathOfVeng`;
const MARK = `${PHB}.spells.Item.phbsplHuntersMar`;
const ENCHANTMENT = "dnd5espellchange";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "issue-297 — the Handbook 3.0.0 diagnostic keeps the Spell Changes of a spell cast by a feature",

  async run(ctx) {
    const api = (fn, args={}) => ctx.engine(fn, args, { timeoutMs: 180000 });
    const probe = await ctx.call("get-compendium-entry", { uuid: VENGEANCE }).catch(() => null);
    if ( probe?.data?.system?.identifier !== "oath-vengeance" ) { ctx.log("Player's Handbook 3.0.0 absent: not applicable"); return; }
    const actors = [];
    const backups = [];
    const hadPack = JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => [])) ?? "").includes("world.das-backups");
    ctx.restore(() => api("diagnosticForget", { uuids: backups, dropPack: !hadPack, actors }));

    const created = await ctx.call("create-actor", { actorData: { name: "Cast spell sheet (issue 297)", type: "character",
      flags: { [MODULE_ID]: { scenario: "issue-297-phb3-sort-lance" } } } });
    const actorId = created.id ?? created.actorId ?? created.actor?._id;
    if ( actorId ) actors.push(actorId);
    if ( !ctx.expect(!!actorId, "actor created") ) return;
    await ctx.call("upsert-embedded-item", { documentType: "Actor", id: actorId, itemData: {
      name: "Marking Gift (issue 297)", type: "feat",
      system: { activities: { cast297activity0: { _id: "cast297activity0", type: "cast", activation: { type: "bonus" },
        spell: { uuid: MARK, properties: ["concentration", "vocal"], ability: "wis", spellbook: true } } } } } });

    const sheet = async () => (await ctx.call("get-actor", { actorId })).items ?? [];
    let cached = null;
    for ( let i = 0; (i < 20) && !cached; i++ ) {
      cached = (await sheet()).find(i => (i.type === "spell") && i.flags?.dnd5e?.cachedFor) ?? null;
      if ( !cached ) await pause(250);
    }
    if ( !ctx.expect(!!cached, "dnd5e caches Hunter's Mark for the cast activity") ) return;
    const enchantmentOf = item => (item?.effects ?? []).find(e => e._id === ENCHANTMENT) ?? null;
    ctx.expect(!!enchantmentOf(cached), `the cached spell carries its Spell Changes (${(cached.effects ?? []).map(e => e._id).join(", ")})`);
    const concentration = async () => (await ctx.call("run-script", { code:
      `return game.actors.get(args.actorId)?.items.get(args.id)?.system.properties.has("concentration") ?? null;`,
      args: { actorId, id: cached._id } }))?.result;
    ctx.expect((await concentration()) === false, "the cached spell has no concentration (the feature's change)");

    const root = `Actor.${actorId}`;
    const mine = scan => (scan["phb3-items"] ?? []).filter(t => t.root?.uuid === root);
    let scan = await api("diagnosticScan", { checks: ["phb3-items"] });
    ctx.expect(!mine(scan).length, `analysis: the cached spell is not « different from the Handbook » (${mine(scan).map(t => t.text).join(" | ") || "nothing"})`);

    // A real difference (an old identifier): the sheet is listed, the repair must keep the enchantment.
    await ctx.call("upsert-embedded-item", { documentType: "Actor", id: actorId, match: { path: "_id", value: cached._id },
      itemData: { "system.identifier": "hunters-mark-old" } });
    scan = await api("diagnosticScan", { checks: ["phb3-items"] });
    const task = mine(scan)[0];
    ctx.expect(!!task?.fixable && /Hunter|Marque/i.test(task.text ?? ""), `analysis: the old identifier is listed (${task?.text ?? "nothing"})`);
    if ( !task?.fixable ) return;
    const r = await api("diagnosticRepair", { checks: ["phb3-items"], roots: [root] });
    if ( r.backup?.uuid ) backups.push(r.backup.uuid);
    ctx.expect(!!r.backup?.uuid && r.results.every(x => x.ok), `repair: ${r.results.map(x => x.line).join(" | ") || "none"}`);
    const after = (await sheet()).find(i => i._id === cached._id);
    ctx.expect(after?.system?.identifier === "hunters-mark", `same id, the Handbook's identifier (${after?.system?.identifier})`);
    ctx.expect(after?.flags?.dnd5e?.cachedFor === cached.flags.dnd5e.cachedFor, "still the spell cached for the activity");
    const kept = enchantmentOf(after);
    ctx.expect(!!kept && JSON.stringify(kept.system?.changes ?? []).includes("-concentration"),
      `the Spell Changes are kept (${JSON.stringify(kept?.system?.changes ?? null)})`);
    ctx.expect((await concentration()) === false, "after the repair: still no concentration");
    ctx.expect((await sheet()).filter(i => i.type === "spell").length === 1, "no second cached copy");

    scan = await api("diagnosticScan", { checks: ["phb3-items"] });
    ctx.expect(!mine(scan).length, `a new analysis finds nothing (${mine(scan).map(t => t.text).join(" | ") || "nothing"})`);
  }
};
