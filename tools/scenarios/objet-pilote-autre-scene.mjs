/**
 * An object whose removal ends its spell (Spiritual Weapon) taken to another scene by a region teleport: the spell goes on. The core
 * creates its token there and deletes the first one, which is not a dismissal.
 *  1. The Clerc and the weapon go to another scene: concentration kept, the weapon is there.
 *  2. The weapon alone comes back: the same.
 *  3. Opposite: the weapon deleted by the GM ends the concentration.
 * Restored: concentration, the Clerc's token, the temporary scene, the lent spell.
 */
const SPELL = "Compendium.dnd-players-handbook.spells.Item.phbsplSpiritualW";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** The core's own region teleport (`RegionDocument#teleportTokens`), on a region made for it; the region is removed. */
const TELEPORT = `const from = game.scenes.get(args.from), to = game.scenes.get(args.to);
const [region] = await to.createEmbeddedDocuments("Region", [{ name: "DAS test - arrival", shapes: [{ type: "rectangle", x: args.x, y: args.y, width: args.size, height: args.size }] }]);
const map = await region.teleportTokens(args.ids.map(id => from.tokens.get(id)), { pan: false });
await region.delete();
return Object.fromEntries(Array.from(map, ([a, b]) => [a.id, b.id]));`;

export default {
  name: "Spiritual Weapon taken to another scene (region teleport): the concentration goes on; deleted by hand, it ends",

  async run(ctx) {
    const { tokens, sceneId: arena } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Clerc") ) { ctx.log("Clerc required: not applicable"); return; }
    await ctx.closeWindowsAfter();
    const cleric = await ctx.token("Clerc");
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 })).result;
    const grid = await ctx.gridSize();
    const home = await ctx.position(cleric);
    const tokens0 = new Set(tokens.map(t => t.id));
    const before = await gm(`const t = canvas.scene.tokens.get(args.id); return { linked: t.actorLink, data: t.toObject() };`, { id: cleric.id });
    if ( !ctx.expect(before?.linked, "the Clerc's token is linked to its actor (needed for the change of scene)") ) return;
    const actor = before.data.actorId;
    let other = null;
    ctx.restore(async () => {
      await gm(`const a = game.actors.get(args.actor); if ( a?.concentration?.effects?.size ) await a.endConcentration(); return true;`, { actor }).catch(() => {});
      await gm(`if ( !canvas.scene.tokens.has(args.data._id) ) await canvas.scene.createEmbeddedDocuments("Token", [args.data], { keepId: true }); return true;`, before);
      if ( other ) await gm(`await game.scenes.get(args.id)?.delete(); return true;`, { id: other }).catch(() => {});
      for ( const t of await ctx.liveTokens() ) if ( !tokens0.has(t.id) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
    });
    const held = () => gm(`return game.actors.get(args.actor).concentration.effects.size;`, { actor });
    const on = (scene, id) => gm(`return !!game.scenes.get(args.scene)?.tokens.has(args.id);`, { scene, id });

    const spell = await ctx.ensureItem(cleric, SPELL);
    const s = await ctx.engine("summonAt", { tokenId: cleric.id, itemId: spell, x: home.x + grid, y: home.y });
    const weapon = s?.tokens?.[0]?.id ?? null;
    await pause(3000);
    if ( !ctx.expect(!!weapon && ((await held()) === 1), `the weapon is placed, its caster concentrates (${weapon}, ${await held()})`) ) return;

    // 1. Both go.
    other = await gm(`return (await Scene.create({ name: "DAS test - other scene", width: 2000, height: 2000, grid: { size: 100 } })).id;`);
    await pause(1000);
    const moved = await gm(TELEPORT, { from: arena, to: other, ids: [cleric.id, weapon], x: 400, y: 400, size: 600 });
    await pause(2500);
    ctx.expect((await held()) === 1, "1. the Clerc and the weapon on the other scene: the concentration goes on");
    if ( !ctx.expect((await on(other, moved?.[weapon])) && !(await on(arena, weapon)), "1. the weapon is there, no longer here") ) return;

    // 2. The weapon alone comes back.
    const back = await gm(TELEPORT, { from: other, to: arena, ids: [moved[weapon]], x: home.x, y: home.y, size: 3 * grid });
    await pause(2500);
    ctx.expect(((await held()) === 1) && (await on(arena, back?.[moved[weapon]])), "2. the weapon alone comes back: the same");

    // 3. Deleted by hand.
    await gm(`await canvas.scene.tokens.get(args.id).delete(); return true;`, { id: back[moved[weapon]] });
    await pause(2500);
    ctx.expect((await held()) === 0, "3. deleted by the GM: the concentration ends");
  }
};
