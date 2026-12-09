/**
 * Issue #361: World diagnostic loop on an Arcane Trickster (Discord report, Core 0.301.0): the line on Mage Hand came back after every
 * repair. Two checks undid each other on the same spell:
 *  - `modify-item` puts the Mage Hand Legerdemain enchantment (ModifyItem advancement, dnd5e 6.1) on the Mage Hand spell;
 *  - `phb3-items` then saw that enchantment as an effect the Handbook's Mage Hand does not have ("effects changed"), and its
 *    repair replaced the spell with the Handbook's copy, which dropped the enchantment — so `modify-item` listed it again.
 * Same family: Envenom Weapons puts an enchantment on Cunning Strike, and dnd5e adds its rider (a "Poison" activity).
 * A sheet gets the Handbook's Mage Hand Legerdemain, Mage Hand, Envenom Weapons and Cunning Strike, put directly (no advancement, as
 * after a replacement or a spell learned later). Checks:
 *  - `modify-item` lists both enchantments; once repaired, `phb3-items` lists nothing and a new analysis finds nothing;
 *  - with a real Handbook difference (an old identifier on Mage Hand and Cunning Strike), the `phb3-items` repair keeps both
 *    enchantments under the same ids and the rider activity once; `modify-item` then finds nothing.
 * Actor and backups removed. Plays nothing without the Player's Handbook 3.0.0.
 */
const MODULE_ID = "dnd5e-combat";
const PHB = "Compendium.dnd-players-handbook";
const MAGE_HAND = `${PHB}.spells.Item.phbsplMageHand00`;
const CUNNING = `${PHB}.classes.Item.phbrgeCunningStr`;
const ENVENOM = `${PHB}.classes.Item.phbrgeEnvenomWea`;
const CHECKS = ["modify-item", "phb3-items"];

export default {
  name: "diagnostic — ModifyItem enchantments: modify-item and phb3-items do not undo each other (issue #361)",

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
    const items = [legerdemainUuid ? await entry(legerdemainUuid) : null, await entry(MAGE_HAND), await entry(ENVENOM), await entry(CUNNING)];
    if ( items.some(i => !i) ) { ctx.log("Player's Handbook 3.0.0 absent (features not found): not applicable"); return; }
    ctx.log(`items: ${items.map(i => i.name).join(", ")} (${legerdemainUuid})`);

    const actors = [];
    const backups = [];
    const hadPack = JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => [])) ?? "").includes("world.das-backups");
    ctx.restore(() => api("diagnosticForget", { uuids: backups, dropPack: !hadPack, actors }));

    const created = await ctx.call("create-actor", { actorData: { name: "Legerdemain loop (diagnostic)", type: "character",
      flags: { [MODULE_ID]: { scenario: "diagnostic-legerdemain-loop" } }, items } });
    const actorId = created.id ?? created.actorId ?? created.actor?._id;
    if ( actorId ) actors.push(actorId);
    if ( !ctx.expect(!!actorId, "actor created with the four Handbook items") ) return;

    const root = `Actor.${actorId}`;
    const mine = (scan, check) => (scan[check] ?? []).filter(t => t.root?.uuid === root);
    const text = (scan, check) => mine(scan, check).map(t => t.text).join(" | ") || "nothing";
    const analyse = async label => {
      const scan = await api("diagnosticScan", { checks: CHECKS });
      ctx.log(`${label} — modify-item: ${text(scan, "modify-item")}; phb3-items: ${text(scan, "phb3-items")}`);
      return scan;
    };
    const repair = async check => {
      const r = await api("diagnosticRepair", { checks: [check], roots: [root] });
      if ( r.backup?.uuid ) backups.push(r.backup.uuid);
      ctx.log(`repair ${check}: ${r.results.map(x => x.line ?? x.error).join(" | ") || "none"}`);
      return r;
    };
    /** Per target (Mage Hand, Cunning Strike): its enchantment ids marked by an advancement, and its rider activities. */
    const targets = async () => script(`
      const actor = game.actors.get(args.actorId);
      const of = ident => {
        const item = actor?.items.find(i => i.system.identifier === ident || i.system.identifier === ident + "-old");
        const marked = (item?.effects ?? []).filter(e => e.flags?.dnd5e?.advancementOrigin).map(e => e.id).sort();
        const riders = (item?.system.activities ?? []).filter(a => a.flags?.dnd5e?.dependentOn).map(a => a.name);
        return { id: item?.id, ident: item?.system.identifier, marked, riders };
      };
      return { hand: of("mage-hand"), cunning: of("cunning-strike") };`, { actorId });

    // 1. Fresh sheet: both enchantments missing, the items are the Handbook's.
    let scan = await analyse("analysis 1");
    ctx.expect((mine(scan, "modify-item")[0]?.text.match(/✨/g) ?? []).length === 2,
      "analysis 1: modify-item lists the two missing enchantments (Mage Hand, Cunning Strike)");
    ctx.expect(!mine(scan, "phb3-items").length, "analysis 1: phb3-items finds nothing");

    // 2. Repair modify-item: the enchantments go on, with Envenom Weapons' rider.
    await repair("modify-item");
    const on = await targets();
    ctx.log(`after modify-item: ${JSON.stringify(on)}`);
    ctx.expect((on.hand.marked.length === 1) && (on.cunning.marked.length === 1), "Mage Hand and Cunning Strike carry their enchantment");
    ctx.expect(on.cunning.riders.length === 1, `Cunning Strike has the rider activity once (${on.cunning.riders.join(", ")})`);
    scan = await analyse("analysis 2");
    ctx.expect(!mine(scan, "modify-item").length, "analysis 2: modify-item finds nothing");
    ctx.expect(!mine(scan, "phb3-items").length,
      `analysis 2: phb3-items does not see the enchantments as differences from the Handbook (${text(scan, "phb3-items")})`);
    if ( mine(scan, "phb3-items").length ) {
      // Before the fix: the GM's next click shows the loop.
      await repair("phb3-items");
      scan = await analyse("analysis 3 (loop)");
      ctx.expect(!mine(scan, "modify-item").length, `the phb3-items repair did not drop the enchantments (${text(scan, "modify-item")})`);
      return;
    }

    // 3. A real Handbook difference: the replacement keeps the enchantments and the rider, under the same ids.
    for ( const t of [on.hand, on.cunning] ) {
      await ctx.call("upsert-embedded-item", { documentType: "Actor", id: actorId, match: { path: "_id", value: t.id },
        itemData: { "system.identifier": `${t.ident}-old` } });
    }
    scan = await analyse("analysis 3");
    ctx.expect((mine(scan, "phb3-items")[0]?.text.match(/♻/g) ?? []).length === 2, "analysis 3: phb3-items lists the two old identifiers");
    await repair("phb3-items");
    const after = await targets();
    ctx.log(`after phb3-items: ${JSON.stringify(after)}`);
    ctx.expect((after.hand.ident === "mage-hand") && (after.cunning.ident === "cunning-strike"), "the Handbook's identifiers are back");
    ctx.expect(JSON.stringify(after.hand.marked) === JSON.stringify(on.hand.marked)
      && JSON.stringify(after.cunning.marked) === JSON.stringify(on.cunning.marked), "both enchantments kept, same ids");
    ctx.expect(after.cunning.riders.length === 1, `the rider activity is kept once (${after.cunning.riders.join(", ") || "none"})`);
    scan = await analyse("analysis 4");
    ctx.expect(!mine(scan, "modify-item").length && !mine(scan, "phb3-items").length, "analysis 4: nothing listed any more");
  }
};
