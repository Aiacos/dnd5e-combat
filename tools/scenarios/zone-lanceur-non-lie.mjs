/**
 * An unlinked caster (every NPC made from a sheet) that changes scene: the core makes another token of it there, so another actor. Its
 * concentration areas, left behind, and the traces of its spells still end with its concentration.
 *  1. Stinking Cloud, the caster goes to another scene: the cloud names its concentration and its spell there, and takes no token of that
 *     scene for its origin; the concentration ended from there, the cloud goes.
 *  2. The same after a way out and back.
 *  3. Flame Blade: the blade it holds goes with it, names its concentration and its spell there, and goes with the concentration.
 * Restored: the unlinked twin of the Clerc, its areas, the temporary scene, the lent spells.
 */
import { TELEPORT } from "../lib/summon-cast.mjs";

const PHB = id => `Compendium.dnd-players-handbook.spells.Item.${id}`;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** What the area `args.region` of the scene `args.scene`, or the traces of the caster, say of the caster `args.caster` (on `args.at`). */
const LINKS = `const token = game.scenes.get(args.at)?.tokens.get(args.caster), actor = token?.actor, das = "dnd5e-combat";
const region = game.scenes.get(args.scene)?.regions.get(args.region), trace = actor?.effects.find(e => e.getFlag(das, "trace"));
const mine = uuid => { const doc = uuid ? fromUuidSync(uuid, { strict: false }) : null; return !!doc && ((doc === token) || (doc.actor === actor) || (doc.parent === actor)); };
return { held: actor?.concentration.effects.size ?? null,
  area: region ? { held: mine(region.getFlag(das, "concentration")), spell: mine(region.getFlag("dnd5e", "activity")),
    away: ![undefined, region.parent].includes(fromUuidSync(region.getFlag("dnd5e", "origin") ?? "", { strict: false })?.parent) } : null,
  trace: trace ? { held: mine(trace.getFlag(das, "traceConcentration")), spell: mine(trace.getFlag(das, "trace")) } : null };`;

export default {
  name: "an unlinked caster changes scene: its areas and its spells' traces end with its concentration",

  async run(ctx) {
    const { tokens, sceneId: arena } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Clerc") ) { ctx.log("Clerc required: not applicable"); return; }
    await ctx.closeWindowsAfter();
    const cleric = await ctx.token("Clerc");
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 })).result;
    const grid = await ctx.gridSize();
    const home = await ctx.position(cleric);
    const place = { x: home.x, y: home.y + (2 * grid) };
    const known = new Set(tokens.map(t => t.id));
    const areas = [];
    let other = null;
    ctx.restore(async () => {
      if ( other ) await gm(`await game.scenes.get(args.id)?.delete(); return true;`, { id: other }).catch(() => {});
      await gm(`const ids = args.ids.filter(id => canvas.scene.regions.has(id)); if ( ids.length ) await canvas.scene.deleteEmbeddedDocuments("Region", ids); return true;`, { ids: areas }).catch(() => {});
      for ( const t of await ctx.liveTokens() ) if ( !known.has(t.id) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
    });
    await ctx.freeHands(cleric);
    await ctx.ensureItem(cleric, PHB("phbsplStinkingCl"));
    await ctx.ensureItem(cleric, PHB("phbsplFlameBlade"));
    let caster = await gm(`const data = canvas.scene.tokens.get(args.id).toObject(); delete data._id;
      return (await canvas.scene.createEmbeddedDocuments("Token", [{ ...data, actorLink: false, name: "Twin", x: args.x, y: args.y }]))[0].id;`, { id: cleric.id, ...place });
    other = await gm(`return (await Scene.create({ name: "DAS test - other scene", width: 2000, height: 2000, grid: { size: 100 } })).id;`);
    await pause(1000);

    const go = async (from, to) => {
      const at = to === arena ? { ...place, size: 3 * grid } : { x: 400, y: 400, size: 600 };
      caster = (await gm(TELEPORT, { from, to, ids: [caster], ...at }))?.[caster];
      await pause(2500);
    };
    const links = (region, at) => gm(LINKS, { region, scene: arena, caster, at });
    const end = async at => { await gm(`await game.scenes.get(args.at).tokens.get(args.id).actor.endConcentration(); return true;`, { at, id: caster }); await pause(2000); };
    const cloud = async () => {
      const used = await ctx.use({ tokenId: caster, identifier: "stinking-cloud", activityType: "utility", consume: false,
        area: { shape: "circle", x: place.x + (6 * grid), y: place.y, radius: 2 * grid } });
      await pause(2500);
      if ( used?.regionId ) areas.push(used.regionId);
      return used?.regionId ?? null;
    };
    const own = l => (l.held === 1) && !!l.area && l.area.held && l.area.spell && !l.area.away;

    let area = await cloud();
    let l = await links(area, arena);
    if ( !ctx.expect(own(l), `Stinking Cloud is placed, held by its unlinked caster's concentration (${JSON.stringify(l)})`) ) return;
    await go(arena, other);
    l = await links(area, other);
    ctx.expect(own(l), `1. the caster on another scene: the cloud names its concentration and its spell there, its origin is no token there (${JSON.stringify(l)})`);
    await end(other);
    l = await links(area, other);
    ctx.expect((l.held === 0) && !l.area, `1. the concentration ended there: the cloud is gone (${JSON.stringify(l)})`);

    await go(other, arena);
    area = await cloud();
    await go(arena, other);
    await go(other, arena);
    l = await links(area, arena);
    ctx.expect(own(l), `2. out and back: the cloud is still its own (${JSON.stringify(l)})`);
    await end(arena);
    l = await links(area, arena);
    ctx.expect((l.held === 0) && !l.area, `2. the concentration ended: the cloud is gone (${JSON.stringify(l)})`);

    await ctx.use({ tokenId: caster, identifier: "flame-blade", activityId: "OIU1htXAoSF0cU3U", consume: false, usageConfig: { scaling: 0, spell: { slot: "spell2" } } });
    await pause(2500);
    l = await links(null, arena);
    if ( !ctx.expect((l.held === 1) && l.trace?.held && l.trace.spell, `Flame Blade: its trace is there (${JSON.stringify(l)})`) ) return;
    await go(arena, other);
    l = await links(null, other);
    ctx.expect((l.held === 1) && l.trace?.held && l.trace.spell, `3. on the other scene: the trace names its concentration and its spell there (${JSON.stringify(l)})`);
    await end(other);
    l = await links(null, other);
    ctx.expect((l.held === 0) && !l.trace, `3. the concentration ended there: the blade is gone (${JSON.stringify(l)})`);
  }
};
