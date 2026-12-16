/**
 * §729: what the before/after guard costs. 40 sheets of 30 items each carry Midi traces; « clean-midi » repairs them all once
 * per round, with the guard on and off in turn (traces put back each time; the first round only warms up). The scenario logs the times and
 * holds the guard's share under a generous bound (the bench is shared, timings vary): it must stay small next to the writes.
 * The guard must never fire on these legitimate repairs. Actors and backups are removed.
 */
const MODULE_ID = "dnd5e-combat";
const SHEETS = 40;

const BUILD = `
const pack = game.packs.get("dnd-players-handbook.equipment") ?? game.packs.get("dnd5e.equipment24");
const docs = (await pack.getDocuments()).filter(d => d.type !== "container").slice(0, 30).map(d => {
  const o = d.toObject(); delete o._id; return o; });
const made = await Actor.implementation.createDocuments(Array.from({ length: args.count }, (_, i) => ({ name: "DAS guard timing " + i + " (test)",
  type: "character", items: docs, flags: { "midi-qol": { test: true }, "${MODULE_ID}": { scenario: "diagnostic-guard-timing" } } })));
return made.map(a => a.id);`;

const MARK = `
for ( const id of args.ids ) await game.actors.get(id)?.update({ "flags.midi-qol.test": true });
return true;`;

export default {
  name: "diagnostic-guard-timing — the before/after guard's cost on a pass of 40 sheets",

  async run(ctx) {
    const api = (fn, args={}) => ctx.engine(fn, args, { timeoutMs: 600000 });
    const script = async (code, args) => { const r = await ctx.call("run-script", { code, args, waitMs: 30000 }); return r?.result ?? r; };
    const actors = [], backups = [];
    const hadPack = JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => [])) ?? "").includes("world.das-backups");
    ctx.restore(() => api("diagnosticForget", { uuids: backups, dropPack: !hadPack, actors }));
    const ids = await script(BUILD, { count: SHEETS });
    if ( !ctx.expect(Array.isArray(ids) && ids.length === SHEETS, `${SHEETS} sheets made`) ) return;
    actors.push(...ids);
    const roots = ids.map(id => `Actor.${id}`);
    const times = { on: [], off: [] };
    // A first round warms the caches and is not counted; then off and on alternate.
    for ( const [round, guard] of [false, false, true, false, true, false, true].entries() ) {
      await script(MARK, { ids });
      const r = await api("diagnosticRepair", { checks: ["clean-midi"], roots, guard });
      if ( r.backup?.uuid ) backups.push(r.backup.uuid);
      ctx.expect(r.results.length === SHEETS && r.results.every(x => x.ok && !x.guard), `guard ${guard ? "on" : "off"}: ${SHEETS} sheets repaired, guard silent`);
      if ( round ) times[guard ? "on" : "off"].push(r.ms);
    }
    const mean = list => Math.round(list.reduce((a, b) => a + b, 0) / list.length);
    const on = mean(times.on), off = mean(times.off);
    ctx.log(`clean-midi on ${SHEETS} sheets: without the guard ${times.off.join(" / ")} ms, with it ${times.on.join(" / ")} ms — `
      + `extra ${on - off} ms (${Math.round((100 * (on - off)) / Math.max(off, 1))} %), ${Math.round((on - off) / SHEETS)} ms per sheet`);
    ctx.expect((on - off) / SHEETS < 100, `the guard adds less than 100 ms per sheet (${Math.round((on - off) / SHEETS)} ms)`);
  }
};
