/**
 * The GM's quick-conditions drawer at the bottom of a token's context menu (user's request, 2026-12-04), driven through the real
 * menu (`api.ui.showTokenMenu`, then clicks on its buttons — engine function `quickConditions`):
 *  1. the drawer is the last element of another token's menu, closed by default; opening it is remembered on this client;
 *  2. the four cover conditions (no cover, half, three-quarters, total — §620): one button each, named, with its icon; a click sets it, a click on another replaces it (never two
 *     cover conditions at once), a click on the active one removes it;
 *  3. favourites: the star opens the picker (every other status of `CONFIG.statusEffects`), a click there adds the status to the
 *     GM's favourites (stored per user), its button then sets and removes the condition on the token;
 *  4. the menu closed and opened again: the drawer is still open, the favourite still there; a right-click removes the favourite;
 *  5. the GM's own token has the drawer too;
 *  6. a real PLAYER client (`players: true`) has no drawer: `api.ui.quickConditions` gives null, the menu carries none.
 * Restored: the two memories (drawer open, favourites), the conditions set on the token, the menu closed.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const COVER = ["coverNone", "coverHalf", "coverThreeQuarters", "coverTotal"];
const FAVOURITE = "prone";

export default {
  name: "quick-conditions drawer — GM token menu: cover conditions exclusive, favourites picked and remembered, none for a player",
  players: true,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const me = tokens.find(t => t.name === "Guerrier") ?? tokens[0];
    if ( !me ) { ctx.log("no token on the scene: not applicable"); return; }
    const drawer = (args={}) => ctx.engine("quickConditions", { tokenId: me.id, ...args });

    // A target with an actor: the first other token whose menu carries the drawer.
    let target = null;
    for ( const t of tokens.filter(t => t.id !== me.id) ) {
      const r = await drawer({ targetId: t.id, close: true });
      if ( r.drawer ) { target = t; break; }
    }
    if ( !target ) { ctx.log("no other token with an actor: not applicable"); return; }
    const on = (args={}) => drawer({ targetId: target.id, ...args });

    const open0 = (await ctx.engine("setting", { key: "quickConditionsOpen" })).now;
    const favourites0 = (await ctx.engine("setting", { key: "quickConditionFavourites" })).now;
    ctx.restore(async () => {
      await drawer({ close: true }).catch(() => {});
      await ctx.engine("setting", { key: "quickConditionsOpen", value: open0 });
      await ctx.engine("setting", { key: "quickConditionFavourites", value: favourites0 });
      for ( const status of [...COVER, FAVOURITE] ) await ctx.removeStatusEffects(target, status).catch(() => {});
    });
    await ctx.engine("setting", { key: "quickConditionsOpen", value: false });
    await ctx.engine("setting", { key: "quickConditionFavourites", value: [] });
    for ( const status of [...COVER, FAVOURITE] ) await ctx.removeStatusEffects(target, status).catch(() => {});
    await pause(300);

    // 1. Closed by default, under the entries.
    let r = await on();
    ctx.expect(r.drawer && r.last && (r.entries > 0), `${target.name}'s menu: ${r.entries} entries, the drawer last (${r.last})`);
    ctx.expect(!r.open && (r.expanded === "false") && !r.cover.length, `closed by default (« ${r.title} », aria-expanded ${r.expanded})`);
    ctx.expect(r.classes.includes("das-themed") && r.classes.includes("das-on-map"), "the menu wears the suite's theme");
    r = await on({ open: true });
    ctx.expect(r.open && (r.expanded === "true") && (r.stored.open === true), "opened: remembered on this client");
    ctx.expect(r.inside, `the open menu stays inside the window (${JSON.stringify(r.rect)})`);

    // 2. Cover conditions.
    const ids = r.cover.map(c => c.id);
    ctx.expect(ids.join() === COVER.join(), `the cover row, in order: ${r.cover.map(c => c.name).join(", ")}`);
    ctx.expect(r.cover.every(c => c.name && c.img && !c.pressed), "each cover button has a name and an icon, none is active");
    const coverOn = s => s.filter(id => ids.includes(id));
    r = await on({ click: "coverHalf" });
    ctx.expect(coverOn(r.statuses).join() === "coverHalf", `half cover set (${coverOn(r.statuses).join(", ") || "none"})`);
    ctx.expect(r.cover.filter(c => c.pressed).map(c => c.id).join() === "coverHalf", "its button is the active one");
    r = await on({ click: "coverTotal" });
    ctx.expect(coverOn(r.statuses).join() === "coverTotal", `total cover replaces it (${coverOn(r.statuses).join(", ") || "none"})`);
    ctx.expect(r.cover.filter(c => c.pressed).map(c => c.id).join() === "coverTotal", "only total cover is active in the drawer");
    r = await on({ click: "coverThreeQuarters" });
    ctx.expect(coverOn(r.statuses).join() === "coverThreeQuarters", `three-quarters replaces it (${coverOn(r.statuses).join(", ") || "none"})`);
    r = await on({ click: "coverNone" });
    ctx.expect(coverOn(r.statuses).join() === "coverNone", `« no cover » replaces it (${coverOn(r.statuses).join(", ") || "none"})`);
    r = await on({ click: "coverThreeQuarters" });
    ctx.expect(coverOn(r.statuses).join() === "coverThreeQuarters", `and three-quarters replaces « no cover » (${coverOn(r.statuses).join(", ") || "none"})`);
    r = await on({ click: "coverThreeQuarters" });
    ctx.expect(!coverOn(r.statuses).length && !r.cover.some(c => c.pressed), "a click on the active one removes it");

    // 3. Favourites.
    ctx.expect(!r.favourites.length && !r.picker && !!r.star, `no favourite yet; the star is there (« ${r.star} »)`);
    r = await on({ picker: true });
    ctx.expect(r.picker && (r.all.length >= 10), `the picker lists ${r.all.length} statuses`);
    ctx.expect(!r.all.some(s => ids.includes(s.id)), "no cover condition in the picker (always in the drawer)");
    ctx.expect(r.all.some(s => s.id === FAVOURITE), `« ${FAVOURITE} » can be picked`);
    r = await on({ pick: FAVOURITE });
    ctx.expect(r.favourites.map(f => f.id).join() === FAVOURITE, `picked: the favourites row shows ${r.favourites.map(f => f.name).join(", ") || "nothing"}`);
    ctx.expect(JSON.stringify(r.stored.favourites) === JSON.stringify([FAVOURITE]), `stored for this GM (${JSON.stringify(r.stored.favourites)})`);
    ctx.expect(r.all.find(s => s.id === FAVOURITE)?.pressed === true, "starred in the picker");
    ctx.expect(!r.statuses.includes(FAVOURITE), "picking a favourite does not set the condition");
    r = await on({ picker: false, click: FAVOURITE });
    ctx.expect(r.statuses.includes(FAVOURITE) && r.favourites[0]?.pressed, `the favourite's button sets the condition (${r.statuses.join(", ")})`);
    r = await on({ click: FAVOURITE });
    ctx.expect(!r.statuses.includes(FAVOURITE) && !r.favourites[0]?.pressed, "and removes it");

    // 4. Closed, opened again.
    r = await on({ close: true });
    ctx.expect(r.closed, "Escape closes the menu");
    r = await on();
    ctx.expect(r.open && (r.favourites.map(f => f.id).join() === FAVOURITE), "opened again: the drawer is open, the favourite is there");
    r = await on({ unfavourite: FAVOURITE });
    ctx.expect(!r.favourites.length && !r.stored.favourites.length, "a right-click takes it out of the favourites");
    await on({ close: true });

    // 5. The GM's own token.
    r = await drawer({});
    ctx.expect(r.drawer && r.last && r.open, `${me.name}'s own menu has the drawer too`);
    await drawer({ close: true });

    // 6. A player has none.
    const p = await ctx.asPlayer(`
      const api = game.modules.get("${MODULE_ID}").api.ui;
      const own = canvas.tokens.placeables.find(t => t.isOwner && t.actor) ?? null;
      const any = canvas.tokens.placeables.find(t => t.actor) ?? null;
      const out = { gm: game.user.isGM, model: any ? api.quickConditions(any) : null, own: own?.name ?? null, other: null, menu: false, drawer: false };
      if ( own ) {
        own.control({ releaseOthers: true });
        const other = canvas.tokens.placeables.find(t => (t !== own) && t.actor && t.visible) ?? own;
        out.other = other.name;
        const menu = api.showTokenMenu(other);
        out.menu = !!menu;
        out.drawer = !!document.querySelector(".dnd5e-combat-menu .quick-conditions");
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      }
      return out;`);
    ctx.log(`player: ${JSON.stringify(p)}`);
    ctx.expect((p.gm === false) && (p.model === null), "a player: api.ui.quickConditions gives null");
    if ( p.own ) ctx.expect(!p.drawer, `a player's menu (${p.own} on ${p.other}, menu ${p.menu}) carries no drawer`);
    else ctx.log("the player owns no token on this scene: menu not opened on their side");
  }
};
