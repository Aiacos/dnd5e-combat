/**
 * An unlinked caster (every NPC made from a sheet) that changes scene: the core makes another token of it there, so another actor. What it
 * summoned follows: still its own, still held by its concentration.
 *  1. The caster and Spiritual Weapon go to another scene: the weapon names the caster's concentration and spell there.
 *  2. The caster comes back alone, the weapon left behind: the same; the concentration ended, the weapon goes.
 *  3. The weapon goes with it again, then is deleted by the GM: the concentration ends.
 *  4. Mage Hand, tied to its spell's range and without concentration: it goes with its caster and stays its own.
 * Restored: the unlinked twin of the Clerc, its objects, the temporary scene, the lent spells.
 */
import { TELEPORT } from "../lib/summon-cast.mjs";

const PHB = id => `Compendium.dnd-players-handbook.spells.Item.${id}`;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** What `args.token`, on `args.scene`, says of its caster `args.caster` (its token, on `args.at`). */
const LINKS = `const token = game.scenes.get(args.scene)?.tokens.get(args.token), actor = game.scenes.get(args.at)?.tokens.get(args.caster)?.actor;
const find = uuid => (uuid ? fromUuidSync(uuid, { strict: false }) : null);
return { there: !!token, held: actor?.concentration.effects.size ?? null, by: !!actor && (find(token?.getFlag("dnd5e-combat", "summonedBy"))?.parent === actor),
  spell: !!actor && (find(token?.actor?.getFlag("dnd5e", "summon.origin"))?.parent === actor) };`;

export default {
  name: "an unlinked caster changes scene: what it summoned stays its own and ends with its concentration",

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
    let other = null;
    ctx.restore(async () => {
      if ( other ) await gm(`await game.scenes.get(args.id)?.delete(); return true;`, { id: other }).catch(() => {});
      for ( const t of await ctx.liveTokens() ) if ( !known.has(t.id) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
    });
    const spells = { weapon: await ctx.ensureItem(cleric, PHB("phbsplSpiritualW")), hand: await ctx.ensureItem(cleric, PHB("phbsplMageHand00")) };
    let caster = await gm(`const data = canvas.scene.tokens.get(args.id).toObject(); delete data._id;
      return (await canvas.scene.createEmbeddedDocuments("Token", [{ ...data, actorLink: false, name: "Twin", x: args.x, y: args.y }]))[0].id;`, { id: cleric.id, ...place });
    other = await gm(`return (await Scene.create({ name: "DAS test - other scene", width: 2000, height: 2000, grid: { size: 100 } })).id;`);
    await pause(1000);

    const summon = async itemId => {
      const s = await ctx.engine("summonAt", { tokenId: caster, itemId, x: place.x + grid, y: place.y });
      await pause(3000);
      return s?.tokens?.[0]?.id ?? null;
    };
    const go = async (ids, from, to) => {
      const at = to === arena ? { ...place, size: 3 * grid } : { x: 400, y: 400, size: 600 };
      const map = await gm(TELEPORT, { from, to, ids, ...at });
      await pause(2500);
      return ids.map(id => map?.[id]);
    };
    const links = (token, scene, at) => gm(LINKS, { token, scene, caster, at });
    const own = l => l.there && l.by && l.spell && (l.held === 1);

    let weapon = await summon(spells.weapon);
    let l = await links(weapon, arena, arena);
    if ( !ctx.expect(!!weapon && own(l), `Spiritual Weapon is placed, its unlinked caster concentrates (${JSON.stringify(l)})`) ) return;

    [caster, weapon] = await go([caster, weapon], arena, other);
    l = await links(weapon, other, other);
    ctx.expect(own(l), `1. both on the other scene: the weapon names its caster's concentration and spell (${JSON.stringify(l)})`);

    [caster] = await go([caster], other, arena);
    l = await links(weapon, other, arena);
    ctx.expect(own(l), `2. the caster back alone: the weapon left behind is still its own (${JSON.stringify(l)})`);
    await gm(`await canvas.scene.tokens.get(args.id).actor.endConcentration(); return true;`, { id: caster });
    await pause(2000);
    l = await links(weapon, other, arena);
    ctx.expect((l.held === 0) && !l.there, `2. the concentration ended, the weapon goes (${JSON.stringify(l)})`);

    weapon = await summon(spells.weapon);
    [caster, weapon] = await go([caster, weapon], arena, other);
    await gm(`await game.scenes.get(args.scene).tokens.get(args.id).delete(); return true;`, { scene: other, id: weapon });
    await pause(2000);
    l = await links(weapon, other, other);
    ctx.expect(!l.there && (l.held === 0), `3. on the other scene, the weapon deleted by the GM: the concentration ends (${JSON.stringify(l)})`);

    [caster] = await go([caster], other, arena);
    let hand = await summon(spells.hand);
    [caster, hand] = await go([caster, hand], arena, other);
    l = await links(hand, other, other);
    ctx.expect(l.there && l.spell, `4. Mage Hand goes with its caster and stays its own (${JSON.stringify(l)})`);
  }
};
