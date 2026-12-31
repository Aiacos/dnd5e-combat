/**
 * Diagnostic without loss, every replacement path (follow-up of diagnostic-no-loss): an item the diagnostic deletes and creates again is
 * never lost, keeps its favourite, and a world item keeps its folder and ownership.
 *
 * Sheet 1, « refused »: another module refuses the creation (a temporary `preCreateItem` hook returning false, removed in
 * `ctx.restore`):
 *  - Walloping Ammunition without its enchantment (item-effects) and a Longsword with Midi traces (clean-midi, replace option): the
 *    first creation is refused; the original is put back under its id, every field and the favourite kept, the task reported failed;
 *  - Brutal Strike in its pre-3.0.0 form (phb3-items): every creation refused, so it cannot be put back either: the task is reported
 *    failed and names the backup, which brings it back; the before/after guard (§729) sees the loss and cannot put it back either;
 *  - Armor of Agathys split by D&D Beyond (ddb), with a concentration tied to it: the preview says the replacement loses it; the
 *    creation is not refused: it is replaced, same id, still a favourite (the other repairs of the pass are kept).
 * Sheet 2, « paths »: favourite items replaced through `ddb`, a declared importer (`registerImporter`) and `phb3-items` stay favourites;
 * a D&D Beyond world item keeps its folder and its ownership; Walloping Ammunition whose rebuild would end a concentration is left
 * as is by item-effects, and the concentration goes on.
 * On f705764f: the refused items are gone, the favourites of ddb, importer and phb3-items replacements are emptied, the world item
 * loses its ownership. Actors, world item, folder, importer and backups are removed.
 */
import { SNAPSHOT, STATE, CONTENT, BUILD_FIELDS } from "./diagnostic-no-loss.mjs";

const MODULE_ID = "dnd5e-combat";
const IMPORTER = { id: "das-no-loss-test", flag: "das-no-loss-test", name: "DAS no-loss test importer" };
const UUIDS = {
  agathys: "Compendium.dnd-players-handbook.spells.Item.phbsplArmorofAga",
  sword: "Compendium.dnd-players-handbook.equipment.Item.phbwepLongsword0",
  ammo: "Compendium.dnd-dungeon-masters-guide.equipment.Item.dmgWallopingAmmu",
  brutal: "Compendium.dnd-players-handbook.classes.Item.phbbrbBrutalStri"
};
const LEVEL13 = ["vcAdrcmUKQWA68QT", "MP1qQsApCj19F2M5"];   // Brutal Strike's level 13 options (Player's Handbook 3.0.0)

// Builds the items of one sheet in the GM's client: `args.kinds` lists what to put on it. Returns { ids, actorId } or { error }.
const BUILD = `
const get = async uuid => { const d = await fromUuid(uuid); if ( !d ) throw new Error("not found: " + uuid); return d; };
const data = (doc, name) => { const d = doc.toObject(); d._id = foundry.utils.randomID(); d._stats = { compendiumSource: doc.uuid }; if ( name ) d.name = name; return d; };
const agathys = await get(${JSON.stringify(UUIDS.agathys)}).catch(() => null);
const pack = game.packs.get("dnd-players-handbook.spells");
const agathysRef = agathys ?? (await pack?.getDocuments({ name: "Armor of Agathys" }))?.[0];
if ( !agathysRef ) return { error: "Armor of Agathys not found" };
// A copy split like D&D Beyond does: activities under other ids, one damage activity more (diagnostic-ddb).
const split = (name, flags) => {
  const d = data(agathysRef, name);
  const acts = {}; let damage = null;
  Object.values(d.system.activities).forEach((a, i) => { const id = "ddbTestActivit" + String(i).padStart(2, "0"); acts[id] = { ...a, _id: id }; if ( a.type === "damage" ) damage = acts[id]; });
  if ( damage ) acts.ddbTestActivitSp = { ...damage, _id: "ddbTestActivitSp", name: "Damage (split)" };
  d.system.activities = acts; Object.assign(d.flags, flags);
  return d;
};
const make = {
  ammo: async () => { const d = data(await get(${JSON.stringify(UUIDS.ammo)})); d.effects = []; Object.assign(d.system, { quantity: 13, equipped: true, attuned: true }); d.system.description.value = "<p>edited</p>"; return d; },
  sword: async () => { const d = data(await get(${JSON.stringify(UUIDS.sword)})); Object.assign(d.system, { magicalBonus: 1, equipped: true }); d.system.description.value = "<p>edited</p>"; d.flags["midi-qol"] = { onUseMacroName: "x" }; return d; },
  brutal: async () => { const d = data(await get(${JSON.stringify(UUIDS.brutal)})); for ( const id of ${JSON.stringify(LEVEL13)} ) delete d.system.activities[id]; return d; },
  ddb: async () => split("DAS DDB split", { ddbimporter: { id: 123456, dndbeyond: { test: true } } }),
  importer: async () => split("DAS imported split", { ${JSON.stringify(IMPORTER.flag)}: { id: 7 } })
};
const items = {}; for ( const k of args.kinds ) items[k] = await make[k]();
const actor = await Actor.implementation.create({ name: args.name, type: "character", items: Object.values(items),
  system: { favorites: Object.values(items).map((i, n) => ({ type: "item", id: ".Item." + i._id, sort: (n + 1) * 100000 })) },
  flags: { ...(args.midi ? { "midi-qol": { test: true } } : {}), "${MODULE_ID}": { scenario: "diagnostic-no-loss-paths" } } }, { keepEmbeddedIds: true });
// Concentrations tied to items (dnd5e reads them from the status and the flag dnd5e.item, Actor5e#concentration).
const status = CONFIG.specialStatusEffects.CONCENTRATING;
for ( const k of args.concentrate ?? [] ) {
  const item = actor.items.get(items[k]._id);
  await actor.createEmbeddedDocuments("ActiveEffect", [{ name: "Concentrating: " + item.name, img: "icons/svg/aura.svg", statuses: [status],
    flags: { dnd5e: { item: { type: item.type, id: item.id, uuid: item.uuid } } } }]);
}
if ( args.world ) {
  const folder = await Folder.implementation.create({ name: "DAS no-loss (test)", type: "Item" });
  const w = split("DAS DDB world (test)", { ddbimporter: { id: 654321 } });
  w.folder = folder.id; w.ownership = { default: 2 };
  const item = await Item.implementation.create(w, { keepId: true });
  return { actorId: actor.id, ids: Object.fromEntries(Object.entries(items).map(([k, v]) => [k, v._id])), worldId: item.id, folderId: folder.id };
}
return { actorId: actor.id, ids: Object.fromEntries(Object.entries(items).map(([k, v]) => [k, v._id])) };`;

// Refuses the creation of these item ids: `{ [id]: times }`, -1 for always. `args.on` false removes the hook.
const REFUSE = `
if ( globalThis.__dasNoLossHook ) { Hooks.off("preCreateItem", globalThis.__dasNoLossHook); delete globalThis.__dasNoLossHook; }
if ( !args.on ) return true;
const counts = {};
globalThis.__dasNoLossHook = Hooks.on("preCreateItem", doc => {
  const n = args.refuse[doc.id];
  if ( n === undefined ) return;
  counts[doc.id] = (counts[doc.id] ?? 0) + 1;
  if ( (n < 0) || (counts[doc.id] <= n) ) return false;
});
return true;`;

const ACTIVITIES = `const i = args.worldId ? game.items.get(args.worldId) : game.actors.get(args.actorId)?.items.get(args.itemId);
return i ? { activities: Object.keys(i._source.system.activities ?? {}), effects: i.effects.map(e => e.type), folder: i._source.folder ?? null,
  ownership: i._source.ownership, concentrations: (i.actor?.effects ?? []).filter(e => e.getFlag("dnd5e", "item")?.id === i.id).length } : null;`;

const CLEAN = `
if ( globalThis.__dasNoLossHook ) { Hooks.off("preCreateItem", globalThis.__dasNoLossHook); delete globalThis.__dasNoLossHook; }
game.modules.get("${MODULE_ID}").api.diagnostic.unregisterImporter(${JSON.stringify(IMPORTER.id)});
if ( args.worldId ) await game.items.get(args.worldId)?.delete();
if ( args.folderId ) await game.folders.get(args.folderId)?.delete();
return true;`;

export default {
  name: "diagnostic-no-loss-paths — a refused creation puts the item back; ddb, a declared importer and phb3-items keep favourites, folder and ownership",
  covers: ["module/scripts/runtime/diagnostic/", "module/scripts/core/diagnostic/"],

  async run(ctx) {
    const api = (fn, args={}) => ctx.engine(fn, args, { timeoutMs: 300000 });
    const script = async (code, args) => { const r = await ctx.call("run-script", { code, args, waitMs: 30000 }); return r?.result ?? r; };
    const probe = await ctx.call("get-compendium-entry", { uuid: UUIDS.brutal }).catch(() => null);
    if ( !probe?.data ) { ctx.log("Player's Handbook 3.0.0 absent: not applicable"); return; }
    const actors = [], backups = [], world = {};
    const hadPack = JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => [])) ?? "").includes("world.das-backups");
    ctx.restore(() => api("diagnosticForget", { uuids: backups, dropPack: !hadPack, actors }));
    ctx.restore(() => script(CLEAN, world));
    const registered = await script(`return game.modules.get("${MODULE_ID}").api.diagnostic.registerImporter(args.def);`, { def: IMPORTER });
    const importerCheck = `imported-${IMPORTER.id}`;
    ctx.expect(registered === importerCheck, `importer declared (${JSON.stringify(registered)})`);
    const snap = actorId => script(SNAPSHOT, { actorId });
    const item = (actorId, itemId) => script(ACTIVITIES, { actorId, itemId });
    const kept = (label, before, after, id, { replaced=false }={}) => {
      const old = before.items.find(i => i.id === id), now = after?.items.find(i => i.id === id);
      if ( !ctx.expect(!!now, `${label}: still on the sheet, same id`) ) return;
      const fields = [...BUILD_FIELDS, ...STATE, ...(replaced ? [] : [...CONTENT, "effects", "midi"])];
      const lost = fields.filter(k => JSON.stringify(old[k]) !== JSON.stringify(now[k]));
      ctx.expect(!lost.length, `${label}: ${fields.length} fields kept${lost.length ? `, lost: ${lost.join(", ")}` : ""}`);
      ctx.expect(after.favorites.includes(`.Item.${id}`), `${label}: still a favourite`);
    };
    const resultOf = (repair, check) => (repair.results ?? []).find(r => r.check === check);

    // 1. Refused creations.
    const one = await script(BUILD, { name: "DAS no loss refused (test)", kinds: ["ammo", "sword", "brutal", "ddb"], concentrate: ["ddb"], midi: true });
    if ( one?.actorId ) actors.push(one.actorId);
    if ( !ctx.expect(!!one?.ids, `sheet 1 built (${one?.error ?? "ok"})`) ) return;
    const root1 = `Actor.${one.actorId}`;
    const scan1 = await api("diagnosticScan", { checks: ["item-effects", "clean-midi", "phb3-items", "ddb"] });
    const ddbTask = (scan1.ddb ?? []).find(t => t.root?.uuid === root1);
    ctx.expect(!!ddbTask?.fixable && /⚠/.test(ddbTask.text ?? ""), `ddb: the replacement asked for says it loses the concentration (${ddbTask?.text ?? "—"})`);
    const before1 = await snap(one.actorId);
    await script(REFUSE, { on: true, refuse: { [one.ids.ammo]: 1, [one.ids.sword]: 1, [one.ids.brutal]: -1 } });
    const r1 = await api("diagnosticRepair", { checks: ["item-effects", "clean-midi", "phb3-items", "ddb"], roots: [root1],
      options: { "clean-midi": { replace: true } } });
    await script(REFUSE, { on: false });
    if ( r1.backup?.uuid ) backups.push(r1.backup.uuid);
    // The failed repairs are logged as errors on purpose (runtime/diagnostic/index.mjs): read here, so only those are allowed.
    const logged = (await ctx.clientErrors()) ?? [];
    const others = (Array.isArray(logged) ? logged : []).filter(e => !/repair (clean-midi|item-effects|phb3-items)|guard: (phb3-items|putting back)/.test(JSON.stringify(e)));
    ctx.expect(!others.length, `no console error but the three failed repairs (${JSON.stringify(others).slice(0, 400)})`);
    ctx.log(`sheet 1: repair — ${(r1.results ?? []).map(r => `${r.ok ? "ok" : "FAILED"} [${r.check}] ${r.line}`).join(" | ")}`);
    await new Promise(resolve => setTimeout(resolve, 1500));
    const after1 = await snap(one.actorId);
    for ( const check of ["item-effects", "clean-midi", "phb3-items"] ) {
      ctx.expect(resultOf(r1, check)?.ok === false, `${check}: refused creation reported as failed, not as repaired (${resultOf(r1, check)?.line ?? "no task"})`);
    }
    ctx.expect(/put back|remis/.test(resultOf(r1, "item-effects")?.line ?? ""), "item-effects: the failure says the item was put back");
    kept("refused item-effects, Walloping Ammunition", before1, after1, one.ids.ammo);
    kept("refused replacement, Longsword", before1, after1, one.ids.sword);
    const lostLine = resultOf(r1, "phb3-items")?.line ?? "";
    ctx.expect(!!r1.backup?.name && lostLine.includes(r1.backup.name), `phb3-items: an item neither created nor put back names the backup (${lostLine})`);
    // §729: the before/after guard sees Brutal Strike missing too; its put-back is refused like the rest, and it says so.
    ctx.expect(resultOf(r1, "phb3-items")?.guard?.restored === false, "phb3-items: the guard fired and says it could not put the sheet back");
    ctx.expect(r1.results.filter(r => r.guard).length === 1, "the guard fired on that task only");
    ctx.expect(resultOf(r1, "ddb")?.ok === true, "ddb: the other repair of the pass is kept");
    kept("ddb replacement next to the refusals", before1, after1, one.ids.ddb, { replaced: true });
    const ddb1 = await item(one.actorId, one.ids.ddb);
    ctx.expect(!(ddb1?.activities ?? []).includes("ddbTestActivitSp"), `ddb: replaced by the official item (${ddb1?.activities})`);
    if ( r1.backup?.uuid && !after1?.items.some(i => i.id === one.ids.brutal) ) {
      await api("diagnosticRestore", { uuid: r1.backup.uuid });
      const restored = await snap(one.actorId);
      ctx.expect(restored?.items.some(i => i.id === one.ids.brutal), "the backup named brings Brutal Strike back");
    }

    // 2. Every replacement path, favourites, a world item, a blocked rebuild.
    const two = await script(BUILD, { name: "DAS no loss paths (test)", kinds: ["ddb", "importer", "brutal", "ammo"], concentrate: ["ammo"], world: true });
    if ( two?.actorId ) actors.push(two.actorId);
    Object.assign(world, { worldId: two?.worldId, folderId: two?.folderId });
    if ( !ctx.expect(!!two?.ids && !!two.worldId, `sheet 2 and world item built (${two?.error ?? "ok"})`) ) return;
    const root2 = `Actor.${two.actorId}`, rootW = `Item.${two.worldId}`;
    const scan2 = await api("diagnosticScan", { checks: ["item-effects"] });
    const blocked = (scan2["item-effects"] ?? []).find(t => t.root?.uuid === root2);
    ctx.expect(!!blocked && !blocked.fixable, `item-effects: the ammunition holding a concentration is listed, not repairable (${blocked?.text ?? "—"})`);
    const before2 = await snap(two.actorId);
    const worldBefore = await script(ACTIVITIES, { worldId: two.worldId });
    const r2 = await api("diagnosticRepair", { checks: ["ddb", importerCheck, "phb3-items", "item-effects"], roots: [root2, rootW] });
    if ( r2.backup?.uuid ) backups.push(r2.backup.uuid);
    ctx.log(`sheet 2: repair — ${(r2.results ?? []).map(r => `${r.ok ? "ok" : "FAILED"} [${r.check}] ${r.line}`).join(" | ")}`);
    ctx.expect((r2.results ?? []).length >= 4 && r2.results.every(r => r.ok), "sheet 2: every repair succeeds (ddb on the sheet and in the world, importer, phb3-items)");
    await new Promise(resolve => setTimeout(resolve, 1500));
    const after2 = await snap(two.actorId);
    kept("ddb", before2, after2, two.ids.ddb, { replaced: true });
    kept("declared importer", before2, after2, two.ids.importer, { replaced: true });
    kept("phb3-items", before2, after2, two.ids.brutal, { replaced: true });
    for ( const k of ["ddb", "importer"] ) {
      const now = await item(two.actorId, two.ids[k]);
      ctx.expect(!(now?.activities ?? []).includes("ddbTestActivitSp"), `${k}: replaced by the official item (${now?.activities})`);
    }
    const worldAfter = await script(ACTIVITIES, { worldId: two.worldId });
    ctx.expect(!!worldAfter && !worldAfter.activities.includes("ddbTestActivitSp"), `world item: replaced, same id (${worldAfter?.activities ?? "gone"})`);
    ctx.expect(worldAfter?.folder === worldBefore?.folder, `world item: folder kept (${worldBefore?.folder} → ${worldAfter?.folder})`);
    ctx.expect(JSON.stringify(worldAfter?.ownership) === JSON.stringify(worldBefore?.ownership),
      `world item: ownership kept (${JSON.stringify(worldBefore?.ownership)} → ${JSON.stringify(worldAfter?.ownership)})`);
    const ammo = await item(two.actorId, two.ids.ammo);
    kept("blocked rebuild, Walloping Ammunition", before2, after2, two.ids.ammo);
    ctx.expect(ammo?.concentrations === 1, `blocked rebuild: the concentration goes on (${ammo?.concentrations})`);
  }
};
