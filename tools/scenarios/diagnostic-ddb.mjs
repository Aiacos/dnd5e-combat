/**
 * §245, §257 (issue #21), §597, §603: the « D&D Beyond » check of the world diagnostic, on an actor made for the test, four copies of the
 * Player's Handbook's Armor of Agathys (its rule cites the riposte's damage activity, whose role fallback is `@damage`, content/roles.mjs):
 *  - « DAS DDB renamed »: marked as imported from DDB (`flags.ddbimporter`), activities under other ids. Since §597 the role fallback
 *    finds its own damage activity (the verdict says `via: "selector"`): the rule works on it, so the diagnostic has nothing to report.
 *  - « DAS DDB split »: the same, plus a second damage activity (DDB Importer splits some activities in two): the fallback finds two
 *    damage activities (`several`), the rule reads as written and misses — reported, with the pack of the official item, and repairable.
 *  - « DAS DDB intact »: marked DDB with the Handbook's ids: nothing to report.
 *  - « DAS not DDB »: ids changed, no DDB mark: not this check's business.
 * The scan writes nothing; the repair puts the official item in place of the split copy, without then with DDB Importer's lock.
 */
const MODULE_ID = "dnd5e-combat";
const PACK = "dnd-players-handbook.spells";

export default {
  name: "diagnostic-ddb — a DDB copy the role fallback reads is left alone; one it cannot read is reported, then replaced by the official item, with and without the lock",

  async run(ctx) {
    const api = (fn, args={}) => ctx.engine(fn, args, { timeoutMs: 120000 });
    const index = await ctx.call("list-compendium-entries", { packId: PACK, search: "Agathys" }).catch(() => []);
    const uuid = (Array.isArray(index) ? index : []).find(e => /Agathys/i.test(e.name))?.uuid;
    const ref = uuid ? await ctx.call("get-compendium-entry", { uuid }).catch(() => null) : null;
    const activities = ref?.data?.system?.activities ?? {};
    if ( !Object.keys(activities).length ) { ctx.log(`Armor of Agathys not found in ${PACK}: not applicable`); return; }

    const { _id, folder, ownership, _stats, ...base } = ref.data;
    const rekeyed = {};
    Object.values(activities).forEach((activity, i) => {
      const id = `ddbTestActivit${String(i).padStart(2, "0")}`;
      rekeyed[id] = { ...activity, _id: id };
    });
    // The split copy: one more damage activity, so that `@damage` designates two of them.
    const damage = Object.values(rekeyed).find(a => a.type === "damage");
    if ( !ctx.expect(!!damage, "the Handbook's Armor of Agathys has a damage activity (the riposte)") ) return;
    const split = { ...rekeyed, ddbTestActivitSp: { ...damage, _id: "ddbTestActivitSp", name: `${damage.name || "Damage"} (split)` } };
    const ddbFlag = { ddbimporter: { id: 123456, dndbeyond: { test: true } } };
    const items = [
      { ...base, name: "DAS DDB split", system: { ...base.system, activities: split }, flags: { ...(base.flags ?? {}), ...ddbFlag } },
      { ...base, name: "DAS DDB renamed", system: { ...base.system, activities: rekeyed }, flags: { ...(base.flags ?? {}), ...ddbFlag } },
      { ...base, name: "DAS DDB intact", flags: { ...(base.flags ?? {}), ...ddbFlag } },
      { ...base, name: "DAS not DDB", system: { ...base.system, activities: rekeyed } }
    ];
    const actors = [];
    ctx.restore(() => api("diagnosticForget", { uuids: [], dropPack: false, actors }));
    const created = await ctx.call("create-actor", { actorData: {
      name: "DAS diagnostic DDB (test)", type: "npc", flags: { [MODULE_ID]: { scenario: "diagnostic-ddb" } }, items
    } });
    const actorId = created.id ?? created.actorId ?? created.actor?._id;
    if ( actorId ) actors.push(actorId);
    if ( !ctx.expect(!!actorId, "test actor created, with four copies of Armor of Agathys") ) return;
    const root = `Actor.${actorId}`;
    const snapshot = async () => JSON.stringify((await ctx.call("get-actor", { actorId })).items?.map(i => [i.name, i.flags, Object.keys(i.system?.activities ?? {})]));
    const before = await snapshot();

    // What the engine reads on each copy: the role fallback of the cited damage activity.
    const roles = (await ctx.call("run-script", { args: { actorId }, code: `
      const api = game.modules.get("${MODULE_ID}").api;
      const actor = game.actors.get(args.actorId);
      return Object.fromEntries(actor.items.map(i => [i.name, (api.content.verdict(i)?.roles ?? []).map(r => ({ id: r.id, via: r.via, to: r.to ?? null, reason: r.reason ?? null }))]));` }))?.result ?? {};
    const show = name => JSON.stringify(roles[name] ?? []);
    ctx.expect((roles["DAS DDB renamed"] ?? []).some(r => (r.via === "selector") && (r.to === damage._id)),
      `renamed copy: the role fallback designates its own damage activity (${show("DAS DDB renamed")})`);
    ctx.expect((roles["DAS DDB split"] ?? []).length && roles["DAS DDB split"].every(r => r.via === "none"),
      `split copy: no fallback holds, the rule reads as written (${show("DAS DDB split")})`);

    const scan = await api("diagnosticScan", { checks: ["ddb"] });
    const mine = (scan.ddb ?? []).filter(t => t.root?.uuid === root);
    ctx.expect(mine.length === 1, `one line for the test actor (${mine.map(t => t.text).join(" | ") || "none"})`);
    ctx.expect(/DAS DDB split/.test(mine[0]?.text ?? ""), `the split DDB copy is reported: ${mine[0]?.text ?? "—"}`);
    ctx.expect((mine[0]?.text ?? "").includes(PACK), `the line points to the official item (${PACK})`);
    ctx.expect(!mine.some(t => /DAS DDB renamed|DAS DDB intact|DAS not DDB/.test(t.text)),
      "neither the copy the fallback reads, nor the intact DDB copy, nor the copy without a DDB mark");
    ctx.expect(mine[0]?.fixable === true, "the split DDB copy is repairable");
    ctx.expect(mine[0]?.preselect === false, "without loss: the replacement is not ticked by default");
    ctx.expect(await snapshot() === before, "the scan wrote nothing");

    // The repair: the official item in its place, same id, DDB flags kept; with the lock, `ignoreItemImport` and the DDB name
    // (no `definitionId` on the test copy: DDB Importer would then match it by its name only).
    const packBefore = (await ctx.call("list-compendiums", {}).catch(() => [])) ?? [];
    const hadPack = JSON.stringify(packBefore).includes("world.das-backups");
    const backups = [];
    ctx.restore(() => api("diagnosticForget", { uuids: backups, dropPack: !hadPack, actors: [] }));
    const officialIds = Object.keys(activities).sort().join(",");
    const itemsOf = async () => (await ctx.call("get-actor", { actorId })).items ?? [];
    const splitId = (await itemsOf()).find(i => i.name === "DAS DDB split")?._id;
    for ( const lock of [false, true] ) {
      const how = lock ? "with the lock" : "without the lock";
      if ( lock ) {
        // Put the split DDB copy back, under the same id, for the second run.
        await ctx.call("remove-embedded-item", { documentType: "Actor", id: actorId, itemId: splitId });
        await ctx.engine("restoreItem", { actorId, itemData: { ...items[0], _id: splitId } });
      }
      const repaired = await api("diagnosticRepair", { checks: ["ddb"], roots: [root], options: { ddb: { lock } } });
      if ( repaired.backup?.uuid ) backups.push(repaired.backup.uuid);
      ctx.expect(repaired.results?.length === 1 && repaired.results[0].ok, `${how}: one successful repair (${repaired.results?.map(r => r.line).join(" | ")})`);
      const item = (await itemsOf()).find(i => i._id === splitId);
      ctx.expect(!!item, `${how}: the item keeps its id`);
      ctx.expect(Object.keys(item?.system?.activities ?? {}).sort().join(",") === officialIds, `${how}: the Handbook's activity ids`);
      ctx.expect(item?.flags?.ddbimporter?.id === 123456, `${how}: DDB Importer's flags kept`);
      ctx.expect(!!item?.flags?.ddbimporter?.ignoreItemImport === lock, `${how}: ignoreItemImport ${lock ? "set" : "absent"}`);
      if ( lock ) ctx.expect(item?.name === "DAS DDB split", `with the lock: DDB name kept (${item?.name})`);
      else ctx.expect(item?.name === ref.data.name, `without the lock: name of the official item (${item?.name})`);
      const rescan = await api("diagnosticScan", { checks: ["ddb"] });
      ctx.expect(!(rescan.ddb ?? []).some(t => t.root?.uuid === root), `${how}: nothing reported for the test actor any more`);
    }
  }
};
