/**
 * The player's side of `command-ends-without-item`: a player casts Command with its own character, answers the order window on its own
 * client, and the order ends at the end of the target's next turn whatever became of the item (journal §888). « Arène des refus », a real
 * player client (« claude player », owner of the Guerrier des refus), at the Mannequin des refus; in combat, the save forced.
 *  1. the spell of the sheet, removed by the player once the order is placed;
 *  2. the spell removed by the player while its order window is open;
 *  3. the last scroll of its stack, used up.
 * Put back: positions, effects, lent items, the fight.
 */
import { COMMAND, orderTools, pause } from "../lib/order-end.mjs";

const MODULE_ID = "dnd5e-combat";

export default {
  name: "command — cast by a player, the order ends at the end of the target's next turn, its spell or scroll gone",
  scene: "Arène des refus",
  players: true,

  async run(ctx) {
    const { sceneId } = await ctx.scene();
    const fighter = await ctx.token("Guerrier des refus");
    const dummy = await ctx.token("Mannequin des refus");
    const t = orderTools(ctx, fighter, dummy);
    const homes = [[fighter, await ctx.position(fighter)], [dummy, await ctx.position(dummy)]];
    ctx.restore(async () => { for ( const [x, h] of homes ) await ctx.call("move-token", { tokenId: x.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {}); });
    ctx.restore(t.clear);
    const before = await ctx.engine("setting", { key: "refusalMode", value: "off" });
    ctx.restore(() => ctx.engine("setting", { key: "refusalMode", value: before.before }));

    const who = await ctx.asPlayer(`
      const scene = game.scenes.get(args.scene);
      if ( canvas.scene?.id !== scene.id ) { await scene.view(); await new Promise(r => setTimeout(r, 4000)); }
      return { gm: game.user.isGM, owner: !!canvas.tokens.get(args.f)?.actor?.isOwner, active: !!game.modules.get("${MODULE_ID}")?.api?.active };`, { scene: sceneId, f: fighter.id });
    if ( !ctx.expect(!who.gm && who.owner && who.active, `a player client owning the Guerrier, the Core active (${JSON.stringify(who)})`) ) return;

    const grid = await ctx.gridSize();
    await ctx.call("move-token", { tokenId: dummy.id, x: homes[0][1].x + (3 * grid), y: homes[0][1].y, elevation: 0 });
    await pause(1000);
    await t.start();

    /** The player uses the item, answers dnd5e's window, then « Halt » in the order window (`remove`: its item deleted before the answer). */
    const castAtPlayer = async (itemId, { remove=false }={}) => {
      await ctx.engine("rigD20", { face: 1, count: 1 });
      await ctx.asPlayer(`const item = canvas.tokens.get(args.f).actor.items.get(args.i);
        canvas.tokens.setTargets([args.d]);
        const a = item.system.activities.find(x => x.type === "cast") ?? item.system.activities.find(x => x.type === "save") ?? item.system.activities.contents[0];
        a.use({ "${MODULE_ID}": { confirmed: true, autoReact: "none" } }, { configure: false }).catch(err => console.error(err));
        return true;`, { f: fighter.id, d: dummy.id, i: itemId });
      for ( let i = 0; i < 40; i++ ) {
        const answered = await ctx.asPlayer(`
          for ( const app of foundry.applications.instances.values() ) {
            if ( !app.rendered ) continue;
            const use = app.element.querySelector("button[data-action='use']");
            if ( use ) { use.click(); return null; }
            const halt = [...app.element.querySelectorAll("button")].find(b => /^\\s*(Halt|Halte)\\b/.test(b.textContent));
            if ( !halt ) continue;
            const actor = canvas.tokens.get(args.f).actor;
            if ( args.remove ) await actor.items.get(args.i)?.delete();
            const gone = !actor.items.has(args.i);
            halt.click();
            return { title: app.title, gone };
          }
          return null;`, { f: fighter.id, i: itemId, remove });
        if ( answered ) return answered;
        await pause(500);
      }
      return null;
    };
    const part = async (label, fn) => {
      try { await t.clear(); await t.turnOf(fighter); await fn(label); }
      catch ( err ) { ctx.expect(false, `${label}: ${err.message}`); }
      finally { await t.clear(); }
    };
    const lend = () => t.lend(COMMAND);

    await part("1. removed after the order is placed", async label => {
      const itemId = await lend();
      const answered = await castAtPlayer(itemId);
      ctx.expect(!!answered, `${label}: the order window opens at the player (${answered?.title ?? "none"})`);
      if ( !ctx.expect(!!(await t.waitOrder()), `${label}: the order is placed`) ) return;
      await ctx.asPlayer(`await canvas.tokens.get(args.f).actor.items.get(args.i)?.delete(); return true;`, { f: fighter.id, i: itemId });
      ctx.expect((await t.order())?.found === false, `${label}: the spell has left the sheet`);
      await t.endsWithTurn(label);
    });

    await part("2. removed while the order window is open", async label => {
      const answered = await castAtPlayer(await lend(), { remove: true });
      ctx.expect(answered?.gone === true, `${label}: the spell has left the sheet, the window still open (${JSON.stringify(answered)})`);
      const placed = await t.waitOrder();
      if ( !ctx.expect((placed?.order === "halt") && !placed.found, `${label}: the order chosen is placed (${JSON.stringify(placed)})`) ) return;
      await t.endsWithTurn(label);
    });

    await part("3. the last scroll", async label => {
      // A Fighter has no spell list: only Use Magic Device lets it read this scroll (§350).
      const device = await t.page(`const [made] = await canvas.scene.tokens.get(args.f).actor.createEmbeddedDocuments("Item",
        [{ name: "zz-use-magic-device", type: "feat", system: { identifier: "use-magic-device" } }]); return made.id;`, { f: fighter.id });
      ctx.restore(() => t.deleteItem(device).catch(() => {}));
      const scroll = await ctx.engine("makeScroll", { tokenId: fighter.id, spellUuid: COMMAND, quantity: 1 });
      ctx.restore(() => t.deleteItem(scroll.itemId).catch(() => {}));
      const reading = await ctx.engine("scrollReading", { tokenId: fighter.id, itemId: scroll.itemId });
      if ( !ctx.expect(reading.some(r => r.reading?.access === "free"), `${label}: the Guerrier can read it, without a check (${JSON.stringify(reading.map(r => r.reading?.access))})`) ) return;
      const answered = await castAtPlayer(scroll.itemId);
      ctx.expect(!!answered, `${label}: the order window opens at the player (${JSON.stringify(answered)})`);
      const placed = await t.waitOrder();
      if ( !ctx.expect(!!placed && !placed.found, `${label}: used up, the order is placed (${JSON.stringify(placed)})`) ) return;
      await t.endsWithTurn(label);
    });

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
