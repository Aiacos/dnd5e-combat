/**
 * Frightened, "you can't willingly move closer to the source of fear", on the PLAYER side (the GM is never held): a real "claude player"
 * client, owner of the Magicien. Sylaene (a linked token) is the source; in a Wolf's form her token carries another actor, and she is still
 * the source: a step towards her opens the refusal window, a step away does not. Control: the same step before she changes shape.
 * The Frightened effect is placed by hand, from one of Sylaene's items. Off the bench (no player client), not applicable.
 * Restored: the form, the effect, both places, the pause.
 */
const MODULE_ID = "dnd5e-combat";
const LEGALITY = "dnd5e-combat-legality";
const WOLF = "Compendium.dnd-monster-manual.actors.mmWolf0000000000";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Frightened, its source in a Wild Shape: the player is held when moving closer to the Wolf, not when moving away",
  players: true,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Sylaene"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien and Sylaene required: not applicable"); return; }
    const [mage, druid] = await Promise.all(["Magicien", "Sylaene"].map(n => ctx.token(n)));
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 })).result;
    const homes = [[mage, await ctx.position(mage)], [druid, await ctx.position(druid)]];
    const grid = await ctx.gridSize();
    const original = druid.actorId;
    const who = await ctx.asPlayer(`return { owner: !!game.actors.get(args.id)?.isOwner, gm: game.user.isGM, paused: game.paused };`, { id: mage.actorId });
    if ( !ctx.expect(who?.owner && !who.gm, `a player client owning the Magicien (${JSON.stringify(who)})`) ) return;
    if ( who.paused ) {
      await gm("game.togglePause(false, { broadcast: true }); return true;");
      ctx.restore(() => gm("game.togglePause(true, { broadcast: true }); return true;"));
    }

    const put = (token, at) => gm(`await canvas.scene.tokens.get(args.id).move([{ x: args.x, y: args.y, action: "displace" }], { animate: false, constrainOptions: { ignoreWalls: true, ignoreCost: true } });
      return true;`, { id: token.id, ...at });
    const form = () => gm(`return canvas.scene.tokens.get(args.id).actor.id;`, { id: druid.id });
    const until = async test => { for ( let i = 0; i < 12; i++ ) { await pause(1000); if ( test(await form()) ) return true; } return false; };
    const calm = () => gm(`const actor = canvas.scene.tokens.get(args.id).actor, held = actor.effects.filter(e => e.statuses.has("frightened")).map(e => e.id);
      if ( held.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", held); return true;`, { id: mage.id });
    ctx.restore(async () => {
      await calm().catch(() => {});
      if ( (await form()) !== original ) {
        const itemId = await gm(`return canvas.scene.tokens.get(args.id).actor.items.find(i => i.flags?.["${MODULE_ID}"]?.revertForm)?.id ?? null;`, { id: druid.id });
        if ( itemId ) await ctx.use({ tokenId: druid.id, itemId, activityType: "utility" });
        await until(id => id === original);
      }
      for ( const [token, home] of homes ) await put(token, home).catch(() => {});
    });
    ctx.restorePlayer(`for ( const app of foundry.applications.instances.values() ) if ( app.element?.classList?.contains("${LEGALITY}") ) await app.close(); return true;`);

    // A straight line of free squares around the Magicien: one behind, four ahead, Sylaene on the last.
    const line = await gm(`const t = canvas.tokens.get(args.id), doc = t.document, g = args.grid;
      const free = (x, y) => !canvas.scene.tokens.some(o => (o !== doc) && (o.id !== args.druid) && (x < o.x + (o.width * g)) && (x + g > o.x) && (y < o.y + (o.height * g)) && (y + g > o.y))
        && !CONFIG.Canvas.polygonBackends.move.testCollision(t.center, { x: x + (g / 2), y: y + (g / 2) }, { type: "move", mode: "any", source: t.movement });
      return [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dy]) => [-1, 1, 2, 3, 4].every(n => free(doc.x + (n * dx * g), doc.y + (n * dy * g)))) ?? null;`,
      { id: mage.id, druid: druid.id, grid });
    if ( !ctx.expect(!!line, "a free line around the Magicien") ) return;
    const home = homes[0][1];
    const square = n => ({ x: home.x + (n * line[0] * grid), y: home.y + (n * line[1] * grid) });
    await put(druid, square(4));
    await gm(`await canvas.scene.tokens.get(args.mage).actor.createEmbeddedDocuments("ActiveEffect", [{ name: "DAS test - fear", type: "base", img: "icons/svg/terror.svg",
      statuses: ["frightened"], origin: args.item, system: { origin: { item: args.item } } }]); return true;`,
      { mage: mage.id, item: await gm(`return game.actors.get(args.id).items.contents[0].uuid;`, { id: original }) });
    await pause(1500);

    /** The player walks the Magicien to this square: the refusal window's text (given up), or null; and where the Magicien is then. */
    const step = async n => {
      const text = await ctx.asPlayer(`canvas.tokens.get(args.id).document.move([{ ...args.to, action: "walk" }]);
        for ( let i = 0; i < 12; i++ ) {
          await new Promise(r => setTimeout(r, 300));
          const app = [...foundry.applications.instances.values()].find(a => a.element?.classList?.contains("${LEGALITY}"));
          if ( !app ) continue;
          const text = app.element.innerText.replace(/\\s+/g, " ").slice(0, 200);
          app.element.querySelector('button[data-action="cancel"]')?.click();
          return text;
        }
        return null;`, { id: mage.id, to: square(n) });
      await pause(800);
      const at = await ctx.position(mage);
      const out = { text, moved: (at.x === square(n).x) && (at.y === square(n).y) };
      await put(mage, home);
      await pause(800);
      return out;
    };

    const near = await step(1);
    if ( !ctx.expect(!!near.text && !near.moved, `control, Sylaene in her own form: one step closer is refused (${JSON.stringify(near)})`) ) return;
    const used = await ctx.use({ tokenId: druid.id, identifier: "wild-shape", activityType: "transform",
      usageConfig: { transform: { profile: MODULE_ID }, [MODULE_ID]: { wildForm: WOLF } } });
    if ( !ctx.expect(used.used && await until(id => id !== original), "Sylaene takes a Wolf's form") ) return;
    await pause(1500);
    const closer = await step(1);
    ctx.expect(!!closer.text && !closer.moved, `in the Wolf's form: one step closer is refused (${JSON.stringify(closer)})`);
    const away = await step(-1);
    ctx.expect(!away.text && away.moved, `opposite: one step away is free (${JSON.stringify(away)})`);
  }
};
