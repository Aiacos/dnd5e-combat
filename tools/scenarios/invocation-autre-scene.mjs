/**
 * A caster and its summon change scene during a fight (region teleport: the combatants follow their tokens). The summon leaves there: no
 * row without a token stays in the initiative. The core removes the row of a deleted token, but skips a combat bound to another scene;
 * the server unbinds the combat (`scene: null`) as soon as a combatant is on another scene, which this scenario holds.
 *  1. Concentration dropped: the beast (Summon Beast) goes, its row too, the Clerc's stays.
 *  2. Opposite: before that, the change of scene alone neither ends the spell nor removes the row.
 * Restored: combat, concentration, the Clerc's token and position, the temporary scene, the lent spell.
 */
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** The core's own region teleport (`RegionDocument#teleportTokens`): the tokens keep their id on the other scene. */
const TELEPORT = `const from = canvas.scene, to = game.scenes.get(args.scene);
const [region] = await to.createEmbeddedDocuments("Region", [{ name: "DAS test - arrival", shapes: [{ type: "rectangle", x: 400, y: 400, width: 600, height: 600 }] }]);
const map = await region.teleportTokens(args.ids.map(id => from.tokens.get(id)), { pan: false });
return Object.fromEntries(Array.from(map, ([a, b]) => [a.id, b.id]));`;

export default {
  name: "a summon that leaves on another scene than the fight's first leaves no row in the initiative (region teleport)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Clerc", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Clerc and Zombi required: not applicable"); return; }
    await ctx.closeWindowsAfter();
    const [cleric, zombi] = await Promise.all(["Clerc", "Zombi"].map(n => ctx.token(n)));
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 })).result;
    const grid = await ctx.gridSize();
    const home = await ctx.position(cleric);
    const tokens0 = new Set(tokens.map(t => t.id));
    const before = await gm(`const t = canvas.scene.tokens.get(args.id); return { linked: t.actorLink, data: t.toObject() };`, { id: cleric.id });
    if ( !ctx.expect(before?.linked, "the Clerc's token is linked to its actor (needed for the change of scene)") ) return;
    let sceneId = null;
    ctx.restore(async () => {
      if ( ctx.ownCombat ) await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
      ctx.ownCombat = null;
      await gm(`const a = game.actors.get(args.actor); if ( a?.concentration?.effects?.size ) await a.endConcentration(); return true;`, { actor: before.data.actorId }).catch(() => {});
      await gm(`if ( !canvas.scene.tokens.has(args.data._id) ) await canvas.scene.createEmbeddedDocuments("Token", [args.data], { keepId: true }); return true;`, before);
      if ( sceneId ) await gm(`await game.scenes.get(args.id)?.delete(); return true;`, { id: sceneId }).catch(() => {});
      for ( const t of await ctx.liveTokens() ) if ( !tokens0.has(t.id) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
    });
    const spell = await ctx.ensureItem(cleric, `${PHB}phbsplSummonBeas`);
    await ctx.startCombat([cleric, zombi]);
    const s = await ctx.engine("summonAt", { tokenId: cleric.id, itemId: spell, x: home.x + grid, y: home.y });
    const beast = s?.tokens?.[0] ?? null;
    await pause(3000);
    /** The rows of the fight: the token each one leads to, and whether it exists. */
    const rows = () => gm(`return game.combats.get(args.id).combatants.map(c => ({ name: c.name, scene: c.sceneId, tokenId: c.tokenId, token: !!c.token }));`, { id: ctx.ownCombat });
    const bound = await gm(`return game.combats.get(args.id).scene?.id ?? null;`, { id: ctx.ownCombat });
    const first = await rows();
    if ( !ctx.expect(!!beast?.id && first.some(r => r.tokenId === beast.id), `the beast is placed and in the fight (${JSON.stringify(first)})`) ) return;

    sceneId = await gm(`return (await Scene.create({ name: "DAS test - other scene", width: 2000, height: 2000, grid: { size: 100 } })).id;`);
    await pause(1000);
    const moved = await gm(TELEPORT, { scene: sceneId, ids: [cleric.id, beast.id] });
    await pause(2500);
    const gone = await rows();
    const after = await gm(`return game.combats.get(args.id).scene?.id ?? null;`, { id: ctx.ownCombat });
    const there = gone.find(r => r.tokenId === moved?.[beast.id]);
    ctx.expect(!!there?.token && (there.scene === sceneId),
      `both on the other scene, the beast's row followed it (${JSON.stringify(gone)})`);

    ctx.expect(!!bound && (after === null), `the combat, bound to the first scene, is no longer bound to any (${bound} → ${after})`);
    const held = await gm(`return game.actors.get(args.actor).concentration.effects.size;`, { actor: before.data.actorId });
    ctx.expect(held > 0, `the change of scene does not end the spell (${held} concentration)`);
    await gm(`await game.actors.get(args.actor).endConcentration(); return true;`, { actor: before.data.actorId });
    await pause(2500);
    const left = await gm(`return game.scenes.get(args.s).tokens.has(args.id);`, { s: sceneId, id: moved[beast.id] });
    const last = await rows();
    ctx.expect(!left, "concentration dropped there: the beast goes");
    ctx.expect(last.every(r => r.token) && (last.length === gone.length - 1), `no row without a token, the others stay (${JSON.stringify(last)})`);
  }
};
