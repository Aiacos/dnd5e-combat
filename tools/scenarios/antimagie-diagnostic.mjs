/**
 * §436: the "Unmarked magical effects" diagnostic. An actor created in one block (its items do not go through `preCreateItem`,
 * like a sheet from before migration 6.1) carries the Player's Handbook's Bless, whose effect lacks the `system.magical` mark: the
 * analysis finds it, the repair (backup first) marks it, a new analysis finds nothing more. Actor and backup removed.
 */
const MODULE_ID = "dnd5e-combat";
const BLESS = "Compendium.dnd-players-handbook.spells.Item.phbsplBless00000";

export default {
  name: "antimagie — diagnostic des effets magiques non marqués",

  async run(ctx) {
    const api = (fn, args={}) => ctx.engine(fn, args, { timeoutMs: 120000 });
    const actors = [];
    const backups = [];
    const hadPack = JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => [])) ?? "").includes("world.das-backups");
    ctx.restore(() => api("diagnosticForget", { uuids: backups, dropPack: !hadPack, actors }));
    const { data } = await ctx.call("get-compendium-entry", { uuid: BLESS });
    const { _id, folder, ownership, _stats, ...bless } = JSON.parse(JSON.stringify(data));
    for ( const e of bless.effects ?? [] ) if ( e.system ) e.system.magical = false;
    const created = await ctx.call("create-actor", { actorData: { name: "Antimagie (diagnostic)", type: "character",
      flags: { [MODULE_ID]: { scenario: "antimagie-diagnostic" } }, items: [bless] } });
    const actorId = created.id ?? created.actorId ?? created.actor?._id;
    if ( actorId ) actors.push(actorId);
    if ( !ctx.expect(!!actorId, "actor created with Bénédiction") ) return;
    const effectOf = async () => ((await ctx.call("get-actor", { actorId })).items ?? [])[0]?.effects?.[0] ?? null;
    ctx.expect((await effectOf())?.system?.magical !== true, "the Bénédiction effect is not marked (sheet from before the migration)");

    const root = `Actor.${actorId}`;
    const scan = await api("diagnosticScan", { checks: ["magical-effects"] });
    const mine = (scan["magical-effects"] ?? []).filter(t => t.root?.uuid === root);
    ctx.expect((mine.length === 1) && mine[0].fixable, `analysis: the effect is found (${mine.map(t => t.text).join(" | ") || "nothing"})`);
    const repaired = await api("diagnosticRepair", { checks: ["magical-effects"], roots: [root] });
    if ( repaired.backup?.uuid ) backups.push(repaired.backup.uuid);
    ctx.expect(!!repaired.backup?.uuid, "a backup is made before the repair");
    ctx.expect((repaired.results.length === 1) && repaired.results.every(r => r.ok), `repair: ${repaired.results.map(r => r.line).join(" | ") || "none"}`);
    ctx.expect((await effectOf())?.system?.magical === true, "after the repair: the effect is marked magical");
    const again = await api("diagnosticScan", { checks: ["magical-effects"] });
    ctx.expect(!(again["magical-effects"] ?? []).some(t => t.root?.uuid === root), "a new analysis finds nothing more");
  }
};
