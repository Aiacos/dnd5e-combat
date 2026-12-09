/**
 * World diagnostic loop on an Arcane Trickster (Discord report, Core 0.301.0): the line on Mage Hand came back after every repair.
 * Two checks undo each other on the same spell:
 *  - `modify-item` puts the Mage Hand Legerdemain enchantment (ModifyItem advancement, dnd5e 6.1) on the Mage Hand spell;
 *  - `phb3-items` then sees that enchantment as an effect the Handbook's Mage Hand does not have ("effects changed"), and its
 *    repair replaces the spell with the Handbook's copy, which drops the enchantment — so `modify-item` lists it again.
 * A sheet gets the Handbook's Mage Hand Legerdemain and Mage Hand, put directly (no advancement, as after a replacement or a spell
 * learned later). Expected: once the enchantment is on, `phb3-items` does not list the spell, and a new analysis finds nothing.
 * Actor and backups removed. Plays nothing without the Player's Handbook 3.0.0.
 */
const MODULE_ID = "dnd5e-combat";
const PHB = "Compendium.dnd-players-handbook";
const MAGE_HAND = `${PHB}.spells.Item.phbsplMageHand00`;
const CHECKS = ["modify-item", "phb3-items"];

export default {
  name: "diagnostic — Mage Hand Legerdemain: modify-item and phb3-items do not undo each other",

  async run(ctx) {
    const api = (fn, args={}) => ctx.engine(fn, args, { timeoutMs: 180000 });
    const script = (code, args={}) => ctx.call("run-script", { code, args }).then(r => r?.result);
    const legerdemainUuid = await script(`
      const pack = game.packs.get("dnd-players-handbook.classes");
      if ( !pack ) return null;
      for ( const doc of await pack.getDocuments({ type: "feat" }) ) {
        if ( Object.values(doc._source.system?.advancement ?? {}).some(a => (a.type === "ModifyItem")
          && JSON.stringify(a.configuration ?? {}).includes("mage-hand")) ) return doc.uuid;
      }
      return null;`);
    const entry = async uuid => {
      const res = await ctx.call("get-compendium-entry", { uuid }).catch(() => null);
      if ( !res?.data ) return null;
      const { _id, folder, ownership, _stats, ...d } = JSON.parse(JSON.stringify(res.data));
      d._stats = { compendiumSource: uuid };
      return d;
    };
    const feature = legerdemainUuid ? await entry(legerdemainUuid) : null;
    const spell = await entry(MAGE_HAND);
    if ( !feature || !spell ) { ctx.log("Player's Handbook 3.0.0 absent (Mage Hand Legerdemain not found): not applicable"); return; }
    ctx.log(`feature: ${feature.name} (${legerdemainUuid}); spell: ${spell.name}`);

    const actors = [];
    const backups = [];
    const hadPack = JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => [])) ?? "").includes("world.das-backups");
    ctx.restore(() => api("diagnosticForget", { uuids: backups, dropPack: !hadPack, actors }));

    const created = await ctx.call("create-actor", { actorData: { name: "Legerdemain loop (diagnostic)", type: "character",
      flags: { [MODULE_ID]: { scenario: "diagnostic-legerdemain-loop" } }, items: [feature, spell] } });
    const actorId = created.id ?? created.actorId ?? created.actor?._id;
    if ( actorId ) actors.push(actorId);
    if ( !ctx.expect(!!actorId, "actor created with Mage Hand Legerdemain and Mage Hand") ) return;

    const root = `Actor.${actorId}`;
    const mine = (scan, check) => (scan[check] ?? []).filter(t => t.root?.uuid === root);
    const text = (scan, check) => mine(scan, check).map(t => t.text).join(" | ") || "nothing";
    const repair = async check => {
      const r = await api("diagnosticRepair", { checks: [check], roots: [root] });
      if ( r.backup?.uuid ) backups.push(r.backup.uuid);
      ctx.log(`repair ${check}: ${r.results.map(x => x.line ?? x.error).join(" | ") || "none"}`);
      return r;
    };
    const spellEffects = async () => script(`
      const item = game.actors.get(args.actorId)?.items.find(i => i.type === "spell");
      return (item?.effects ?? []).map(e => \`\${e.name}/\${e.type}/\${e.flags?.dnd5e?.advancementOrigin ?? "-"}\`);`, { actorId });

    // 1. Fresh sheet: the enchantment is missing, the spell is the Handbook's.
    let scan = await api("diagnosticScan", { checks: CHECKS });
    ctx.log(`analysis 1 — modify-item: ${text(scan, "modify-item")}; phb3-items: ${text(scan, "phb3-items")}`);
    ctx.expect(mine(scan, "modify-item").length === 1, "analysis 1: modify-item lists the missing Legerdemain enchantment");
    ctx.expect(!mine(scan, "phb3-items").length, "analysis 1: phb3-items finds nothing (the spell is the Handbook's)");

    // 2. Repair modify-item: the enchantment goes on Mage Hand.
    await repair("modify-item");
    ctx.log(`Mage Hand effects after modify-item: ${(await spellEffects()).join(", ") || "none"}`);
    scan = await api("diagnosticScan", { checks: CHECKS });
    ctx.log(`analysis 2 — modify-item: ${text(scan, "modify-item")}; phb3-items: ${text(scan, "phb3-items")}`);
    ctx.expect(!mine(scan, "modify-item").length, "analysis 2: modify-item finds nothing");
    ctx.expect(!mine(scan, "phb3-items").length,
      `analysis 2: phb3-items does not see the Legerdemain enchantment as a difference from the Handbook (${text(scan, "phb3-items")})`);

    // 3. If phb3-items still lists it, play the GM's next click to show the loop.
    if ( mine(scan, "phb3-items").length ) {
      await repair("phb3-items");
      ctx.log(`Mage Hand effects after phb3-items: ${(await spellEffects()).join(", ") || "none"}`);
      scan = await api("diagnosticScan", { checks: CHECKS });
      ctx.log(`analysis 3 — modify-item: ${text(scan, "modify-item")}; phb3-items: ${text(scan, "phb3-items")}`);
      ctx.expect(!mine(scan, "modify-item").length,
        `analysis 3: the phb3-items repair did not drop the Legerdemain enchantment (${text(scan, "modify-item")})`);
    }
  }
};
