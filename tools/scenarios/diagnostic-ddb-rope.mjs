/**
 * Discord « Rope fix » (Core 0.301.0): the world diagnostic's « fix all » on a sheet holding a Rope imported by DDB Importer, made
 * before the Rope got its data fix (no "Bound" effect). Two checks list the same item:
 *  - « ddb »: the Rope's activity is under another id than the official one → replaced by the official Rope, same id;
 *  - « data-fixes »: the "Bound" effect is missing → create it.
 * Repaired in one pass, in that order. The replacement is a new item: the active GM's creation hook (runtime/content/data-fixes.mjs)
 * already fixes it, without being awaited, while the « data-fixes » task re-reads the same id and creates the same effect id.
 * Expected: every repair succeeds, and the Rope ends with exactly one "Bound" effect, linked to its tie activity.
 */
const MODULE_ID = "dnd5e-combat";
const ROPE = "Compendium.dnd5e.equipment24.Item.phbagRope0000000";
const TIE = "Y0LvyxjfVHNbp4CG";
const BOUND = "dasRopeBound0000";

export default {
  name: "diagnostic-ddb-rope — « fix all » on a DDB Rope without its Bound effect: replaced, then fixed, without an error",

  async run(ctx) {
    const api = (fn, args={}) => ctx.engine(fn, args, { timeoutMs: 120000 });
    const ref = await ctx.call("get-compendium-entry", { uuid: ROPE }).catch(() => null);
    if ( !ref?.data?.system?.activities?.[TIE] ) { ctx.log("official Rope (dnd5e.equipment24) not found: not applicable"); return; }

    // A DDB-like copy: the tie activity under another id, DDB Importer's flag, no compendium source, no "Bound" effect.
    const { _id, folder, ownership, _stats, effects, ...base } = JSON.parse(JSON.stringify(ref.data));
    const ddbId = "ddbRopeActivit01";
    const activities = Object.fromEntries(Object.entries(base.system.activities).map(([id, a]) => (id === TIE)
      ? [ddbId, { ...a, _id: ddbId, effects: [] }] : [id, a]));
    const rope = { ...base, system: { ...base.system, activities }, effects: (effects ?? []).filter(e => e._id !== BOUND),
      flags: { ...(base.flags ?? {}), ddbimporter: { id: 987654, dndbeyond: { test: true } } } };

    const actors = [];
    const backups = [];
    const hadPack = JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => [])) ?? "").includes("world.das-backups");
    ctx.restore(() => api("diagnosticForget", { uuids: backups, dropPack: !hadPack, actors }));
    const created = await ctx.call("create-actor", { actorData: { name: "DAS DDB Rope (test)", type: "character",
      flags: { [MODULE_ID]: { scenario: "diagnostic-ddb-rope" } }, items: [rope] } });
    const actorId = created.id ?? created.actorId ?? created.actor?._id;
    if ( actorId ) actors.push(actorId);
    if ( !ctx.expect(!!actorId, "test actor created with a DDB Rope") ) return;

    // The engine fixes an item on creation (not awaited): let it land, then take the "Bound" effect off again, as on a sheet
    // imported before Core 0.301.0.
    await new Promise(resolve => setTimeout(resolve, 1500));
    const state = async () => (await ctx.call("run-script", { args: { actorId, bound: BOUND, tie: TIE }, code: `
      const actor = game.actors.get(args.actorId);
      const item = actor.items.find(i => i.system.identifier === "rope");
      return { id: item?.id ?? null, activities: [...(item?.system.activities?.keys() ?? [])],
        bound: item?.effects.filter(e => e.id === args.bound).length ?? 0,
        tieEffects: (item?.system.activities.get(args.tie)?.effects ?? []).map(e => e._id) };` }))?.result ?? {};
    await ctx.call("run-script", { args: { actorId, bound: BOUND }, code: `
      const item = game.actors.get(args.actorId).items.find(i => i.system.identifier === "rope");
      await item?.effects.get(args.bound)?.delete();
      return true;` });
    const before = await state();
    ctx.expect(!!before.id && !before.activities.includes(TIE) && (before.bound === 0),
      `the DDB Rope: no official tie activity, no "Bound" effect (${JSON.stringify(before)})`);

    const root = `Actor.${actorId}`;
    const checks = ["ddb", "data-fixes"];
    const scan = await api("diagnosticScan", { checks });
    const listed = Object.fromEntries(checks.map(c => [c, (scan[c] ?? []).filter(t => t.root?.uuid === root).length]));
    ctx.expect((listed.ddb === 1) && (listed["data-fixes"] === 1), `scan: the Rope listed by both checks (${JSON.stringify(listed)})`);

    // « Fix all »: both checks in one pass, « ddb » first (the order of the diagnostic window).
    const repaired = await api("diagnosticRepair", { checks, roots: [root] });
    if ( repaired.backup?.uuid ) backups.push(repaired.backup.uuid);
    const failed = (repaired.results ?? []).filter(r => !r.ok);
    ctx.expect(((repaired.results ?? []).length === 2) && !failed.length,
      `every repair succeeds (${(repaired.results ?? []).map(r => `${r.ok ? "ok" : "FAILED"}: ${r.line}`).join(" | ") || "none"})`);

    await new Promise(resolve => setTimeout(resolve, 1500));
    const after = await state();
    ctx.expect(after.id === before.id, `the Rope keeps its id (${before.id} → ${after.id})`);
    ctx.expect(after.activities.includes(TIE), "the Rope now has the official tie activity");
    ctx.expect(after.bound === 1, `exactly one "Bound" effect on the Rope (${after.bound})`);
    ctx.expect(after.tieEffects.includes(BOUND), `the tie activity places "Bound" (${JSON.stringify(after.tieEffects)})`);
  }
};
