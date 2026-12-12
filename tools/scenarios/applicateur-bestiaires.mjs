/**
 * §631 — The effect applier and the bestiaries (user's request, 2026-12-04), driven through its real window:
 *  1. unticked (the default), no creature's effect is listed and there is no « Creatures » chip;
 *  2. « Bestiaries » ticked: the Actor compendiums are indexed, the chip appears, and the index of a sample of SRD creatures holds
 *     exactly the effects their documents hold;
 *  3. an SRD creature's effect is found by the creature's name, and applied as any other: a bare copy with the same changes;
 *  4. starred, it is found again among the favourites by a new window where the box is unticked — never shown as « unavailable ».
 * Restored: the memories, the box unticked, the window closed, what was applied.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const PACK = "dnd5e.actors24";

export default {
  name: "effect applier — bestiaries: off by default, creatures' effects indexed on demand, found by creature name, applied, kept as favourite",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const target = tokens.find(t => t.name === "Zombi") ?? tokens[0];
    if ( !target ) { ctx.log("no token on the scene: not applicable"); return; }
    const script = code => ctx.call("run-script", { code }).then(r => r?.result);
    const applier = (args={}) => ctx.engine("effectApplier", args);
    const setting = (key, value) => ctx.engine("setting", { key, value });
    const placed = () => script(`
      const actor = canvas.scene.tokens.get("${target.id}").actor;
      return actor.effects.filter(e => e.getFlag("${MODULE_ID}", "applied")).map(e => ({ from: e.getFlag("${MODULE_ID}", "applied").from, origin: e.origin ?? null,
        changes: (e._source.system?.changes ?? e._source.changes ?? []).length, statuses: Array.from(e.statuses) }));`);
    const clean = () => script(`
      const actor = canvas.scene.tokens.get("${target.id}").actor;
      const ids = actor.effects.filter(e => e.getFlag("${MODULE_ID}", "applied")).map(e => e.id);
      if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
      return true;`);

    // A sample of SRD creatures, and one of their items' effects the applier can place (not passive, not an enchantment).
    const sample = await script(`
      const pack = game.packs.get("${PACK}");
      if ( !pack ) return null;
      await pack.getIndex();
      const ids = Array.from(pack.index.keys()).slice(0, 15);
      const docs = await pack.getDocuments({ _id__in: ids });
      const real = docs.flatMap(d => [...d.effects.map(e => e.uuid), ...d.items.contents.flatMap(i => i.effects.map(e => e.uuid))]);
      let pick = null;
      for ( const d of docs ) for ( const i of d.items ) for ( const e of i.effects ) {
        if ( pick || e._source.transfer || (e._source.type === "enchantment") ) continue;
        pick = { uuid: e.uuid, name: e.name, item: i.name, actor: d.name, changes: (e._source.system?.changes ?? e._source.changes ?? []).length };
      }
      return { ids, real, pick };`);
    if ( !sample?.pick ) { ctx.log(`no applicable effect in the first creatures of ${PACK}: not applicable`); return; }
    const { pick } = sample;

    const KEYS = ["effectApplierFavourites", "effectApplierRecent"];
    const before = {};
    for ( const key of KEYS ) before[key] = (await setting(key)).now;
    ctx.restore(async () => {
      await applier({ creatures: false, close: true }).catch(() => {});
      await clean().catch(() => {});
      for ( const key of KEYS ) await setting(key, before[key]).catch(() => {});
    });
    for ( const key of KEYS ) await setting(key, []);
    await clean();

    // 1. Off by default.
    let r = await applier({ open: true, tokenIds: [target.id], creatures: false, search: `${pick.name} ${pick.actor}` });
    ctx.expect(!r.creatures && !r.chips.includes("creature") && !r.info?.creatures, "unticked: no « Creatures » chip, the bestiaries are not read");
    ctx.expect(!r.rows.some(x => x.key === pick.uuid), `« ${pick.name} » of ${pick.actor} is not listed (${r.total} rows)`);

    // 2. Ticked.
    r = await applier({ creatures: true });
    ctx.expect(r.creatures && r.chips.includes("creature") && (r.info?.creatures?.rows > 0),
      `ticked: ${r.info?.creatures?.rows} effects from ${r.info?.creatures?.packs} bestiaries in ${r.info?.creatures?.ms} ms, the « Creatures » chip is there`);
    const index = await script(`
      const { effectRows } = await import("/modules/${MODULE_ID}/scripts/adapter/effects/effect-applier.mjs");
      const ids = ${JSON.stringify(sample.ids)};
      const rows = (await effectRows({ creatures: true })).rows.filter(row => (row.pack === "${PACK}") && ids.some(id => row.uuid.startsWith("Compendium.${PACK}.Actor." + id + ".")));
      const real = ${JSON.stringify(sample.real)};
      return { rows: rows.length, real: real.length, missing: real.filter(uuid => !rows.some(row => row.uuid === uuid)).length, kinds: [...new Set(rows.map(row => row.kind))] };`);
    ctx.expect((index.rows === index.real) && !index.missing && (index.real > 0) && (index.kinds.join() === "creature"),
      `${sample.ids.length} creatures of ${PACK}: ${index.rows} rows for ${index.real} effects in their documents (${index.missing} missing)`);

    // 3. Found by the creature's name, applied.
    const row = r.rows.find(x => x.key === pick.uuid);
    ctx.expect(!!row && row.from.includes(pick.item) && row.from.includes(pick.actor), `« ${pick.name} » is found, with its item and its creature (« ${row?.from} »)`);
    r = await applier({ pick: pick.uuid, preset: "own", apply: true });
    await pause(300);
    const on = await placed();
    ctx.expect((on.length === 1) && (on[0].from === pick.uuid) && !on[0].origin && (on[0].changes === pick.changes), `applied to ${target.name}: a bare copy, ${pick.changes} change(s) as the original`);
    ctx.expect(r.warnings.length >= 1, `the GM is warned that the creature's item does not follow (« ${r.warnings.join(" / ")} »)`);

    // 4. A favourite from a bestiary, found again with the box unticked.
    r = await applier({ star: pick.uuid });
    ctx.expect(r.stored.favourites.some(x => x.key === pick.uuid), "starred");
    r = await applier({ creatures: false });
    r = await applier({ open: true, tokenIds: [target.id], search: "" });
    const favourite = r.rows.find(x => (x.key === pick.uuid) && (x.section === "favourites"));
    ctx.expect(!r.creatures && !!favourite && !favourite.missing, `a new window, box unticked: the favourite is there, available (« ${favourite?.name} — ${favourite?.from} »)`);
    r = await applier({ search: pick.actor });
    ctx.expect(r.rows.every(x => (x.key === pick.uuid) || !x.key.includes(".Actor.")), "and a search still lists no other creature's effect");
    await applier({ close: true });
  }
};
