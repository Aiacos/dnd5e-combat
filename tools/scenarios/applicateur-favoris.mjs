/**
 * §629 — The effect applier's favourites and recents (lot 2), driven through its real window (engine function `effectApplier`):
 *  1. with nothing remembered, the list has no section and no star is lit;
 *  2. the star of an SRD spell's effect makes it a favourite, kept per user with its name and icon;
 *  3. the star of a status writes the quick-conditions drawer's favourites: it is the same favourite;
 *  4. nothing typed: the list opens on « Favourites » (statuses, then effects), then everything;
 *  5. in a search, the favourites come first;
 *  6. a row applied joins « Recently applied », unless it is a favourite;
 *  7. a favourite whose source is gone (a disabled compendium) is still shown, greyed, and can only be unstarred;
 *  8. unstarring a status in the window removes it from the drawer's favourites.
 * Restored: the three memories (effect favourites, recents, the drawer's favourites), the window closed, what was applied.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const PACK = "dnd5e.spells24";
const GONE = { key: "Compendium.gone.pack.Item.aaaaaaaaaaaaaaaa.ActiveEffect.bbbbbbbbbbbbbbbb", name: "Gone effect", img: "icons/svg/aura.svg", itemName: "Lost spell" };

export default {
  name: "effect applier — favourites (effects per user, statuses shared with the drawer), recents, a favourite whose source is gone",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const target = tokens.find(t => t.name === "Zombi") ?? tokens[0];
    if ( !target ) { ctx.log("no token on the scene: not applicable"); return; }
    const script = code => ctx.call("run-script", { code }).then(r => r?.result);
    const applier = (args={}) => ctx.engine("effectApplier", args);
    const setting = (key, value) => ctx.engine("setting", { key, value });
    const clean = () => script(`
      const actor = canvas.scene.tokens.get("${target.id}").actor;
      const placed = actor.effects.filter(e => e.getFlag("${MODULE_ID}", "applied")).map(e => e.id);
      if ( placed.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", placed);
      for ( const status of ["blinded", "prone"] ) if ( actor.effects.some(e => e.statuses.has(status)) ) await actor.toggleStatusEffect(status, { active: false });
      return true;`);

    const KEYS = ["effectApplierFavourites", "effectApplierRecent", "quickConditionFavourites"];
    const before = {};
    for ( const key of KEYS ) before[key] = (await setting(key)).now;
    ctx.restore(async () => {
      await applier({ close: true }).catch(() => {});
      await clean().catch(() => {});
      for ( const key of KEYS ) await setting(key, before[key]).catch(() => {});
    });
    for ( const key of KEYS ) await setting(key, []);
    await clean();

    // 1. Nothing remembered.
    let r = await applier({ open: true, tokenIds: [target.id] });
    ctx.expect(r.window && !r.sections.length && r.rows.length && r.rows.every(x => !x.star), `nothing remembered: one plain list, no star lit (${r.rows.length} rows shown)`);

    // 2. An effect favourite.
    r = await applier({ search: "bless", kind: "spell" });
    const row = r.rows.find(x => x.key.startsWith(`Compendium.${PACK}.`)) ?? r.rows.find(x => x.key.startsWith("Compendium.dnd5e."));
    if ( !row ) { ctx.log("no SRD effect named « bless »: not applicable"); return; }
    ctx.expect(!!row.starLabel && !row.star, `its star says what it does (« ${row.starLabel} »)`);
    r = await applier({ star: row.key });
    const kept = r.stored.favourites;
    ctx.expect((kept.length === 1) && (kept[0].key === row.key) && (kept[0].name === row.name) && !!kept[0].img, `« ${row.name} » is a favourite, kept with its name and icon (${JSON.stringify(kept[0])})`);
    ctx.expect(r.rows.find(x => x.key === row.key)?.star === true, "its star is lit");

    // 3. A status favourite is the drawer's.
    r = await applier({ search: "", kind: "status" });
    r = await applier({ star: "status:prone" });
    ctx.expect(r.stored.statuses.includes("prone") && (r.stored.favourites.length === 1), `Prone starred: written in the drawer's favourites (${r.stored.statuses.join(", ")}), not among the effects`);

    // 4. The opening list.
    r = await applier({ kind: null });
    const favourites = r.rows.filter(x => x.section === "favourites");
    ctx.expect(r.sections.map(s => s.id).join() === "favourites,all", `nothing typed: ${r.sections.map(s => `« ${s.title} »`).join(", ")}`);
    ctx.expect((favourites.map(x => x.key).join() === `status:prone,${row.key}`) && favourites.every(x => x.star), `favourites: ${favourites.map(x => x.name).join(", ")} — statuses first`);

    // 5. Favourites first in a search.
    r = await applier({ search: "b" });
    ctx.expect(!r.sections.length && (r.rows[0]?.key === row.key) && (r.total > 1), `« b »: ${r.total} rows, the favourite « ${r.rows[0]?.name} » first`);

    // 6. Recents.
    r = await applier({ search: "", kind: "status", pick: "status:blinded", preset: "own", apply: true });
    await pause(300);
    r = await applier({ kind: null });
    ctx.expect(r.sections.map(s => s.id).join() === "favourites,recents,all", `after an application: ${r.sections.map(s => `« ${s.title} »`).join(", ")}`);
    ctx.expect((r.rows.filter(x => x.section === "recents").map(x => x.key).join() === "status:blinded") && (r.stored.recents[0]?.key === "status:blinded"), "Blinded, just applied, is the recent one");
    r = await applier({ pick: row.key, preset: "own", apply: true });
    await pause(300);
    r = await applier({});
    ctx.expect((r.stored.recents.map(x => x.key).join() === `${row.key},status:blinded`) && (r.rows.filter(x => x.section === "recents").map(x => x.key).join() === "status:blinded"),
      "a favourite applied is remembered, but stays listed among the favourites only");

    // 7. A favourite whose source is gone.
    await setting("effectApplierFavourites", [...kept, GONE]);
    r = await applier({ open: true, tokenIds: [target.id] });
    const gone = r.rows.find(x => x.key === GONE.key);
    ctx.expect(gone?.missing && (gone.section === "favourites") && gone.star && gone.from.includes(GONE.itemName), `a favourite whose compendium is gone is shown greyed (« ${gone?.name} — ${gone?.from} »)`);
    ctx.expect(r.rows.find(x => x.key === row.key)?.section === "favourites", "a new window finds the favourites again");
    r = await applier({ star: GONE.key }).catch(err => ({ error: err.message }));
    r = await applier({});
    ctx.expect(!r.rows.some(x => x.key === GONE.key) && (r.stored.favourites.length === 1), "its star removes it");

    // 8. Unstarring a status.
    r = await applier({ star: "status:prone" });
    ctx.expect(!r.stored.statuses.includes("prone") && !r.rows.some(x => (x.section === "favourites") && (x.key === "status:prone")), "Prone unstarred: gone from the drawer's favourites too");
    await applier({ close: true });
  }
};
