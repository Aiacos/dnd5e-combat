/**
 * What a caster leaves behind when it goes to another scene. An unlinked one (every NPC made from a sheet) becomes another actor there.
 *  1. Hold Person on the Guerrier, its unlinked caster gone: the paralysis names the concentration and the spell there, and ends with it.
 *  2. The same in a fight: the Guerrier still repeats its save at the end of its turn.
 *  3. Stinking Cloud on the Guerrier, its unlinked caster gone: the Guerrier still makes its save at the start of its turn.
 *  4. A linked caster (the Clerc) and its cloud: the cloud does not take a token of another scene for its origin.
 * Restored: the fight, the unlinked twin of the Clerc, the Clerc's place, the areas, the conditions, the temporary scene, the lent spells.
 */
import { TELEPORT } from "../lib/summon-cast.mjs";

const PHB = id => `Compendium.dnd-players-handbook.spells.Item.${id}`;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** What the paralysis of the token `args.id` says of the caster `args.caster`, on `args.at`. */
const HELD = `const actor = game.scenes.get(args.at)?.tokens.get(args.caster)?.actor, victim = canvas.scene.tokens.get(args.id).actor;
const effect = victim.effects.find(e => e.statuses.has("paralyzed")), find = uuid => (uuid ? fromUuidSync(uuid, { strict: false }) : null);
return { held: actor?.concentration.effects.size ?? null, effect: effect ? { by: find(effect.getFlag("dnd5e", "dependentOn"))?.parent === actor,
  spell: find(effect._source.system?.origin?.activity ?? effect._source.origin)?.item?.actor === actor } : null };`;

export default {
  name: "a caster gone to another scene: its effects on other creatures and its area still act, and end with its concentration",

  async run(ctx) {
    const { tokens, sceneId: arena } = await ctx.scene();
    if ( !["Clerc", "Guerrier"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Clerc and Guerrier required: not applicable"); return; }
    await ctx.closeWindowsAfter();
    const [cleric, fighter] = await Promise.all(["Clerc", "Guerrier"].map(n => ctx.token(n)));
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 })).result;
    const grid = await ctx.gridSize();
    const home = await ctx.position(cleric);
    const place = { x: home.x, y: home.y + (2 * grid) };
    const known = new Set(tokens.map(t => t.id));
    const areas = [];
    let other = null;
    const clean = () => gm(`const ids = args.ids.filter(id => canvas.scene.regions.has(id)); if ( ids.length ) await canvas.scene.deleteEmbeddedDocuments("Region", ids);
      const actor = canvas.scene.tokens.get(args.fighter).actor, held = actor.effects.filter(e => ["paralyzed", "poisoned"].some(s => e.statuses.has(s))).map(e => e.id);
      if ( held.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", held); return true;`, { ids: areas, fighter: fighter.id });
    ctx.restore(async () => {
      await ctx.endCombat();
      if ( other ) await gm(`const back = game.scenes.get(args.other)?.tokens.find(t => t.actorId === args.actor && t.actorLink); if ( !back ) return true;
        const data = back.toObject(); await canvas.scene.createEmbeddedDocuments("Token", [{ ...data, x: args.x, y: args.y, _id: args.id }], { keepId: true }); return true;`,
        { other, actor: cleric.actorId, id: cleric.id, ...home }).catch(() => {});
      await gm(`const a = game.actors.get(args.id); if ( a.concentration?.effects?.size ) await a.endConcentration(); return true;`, { id: cleric.actorId }).catch(() => {});
      await clean().catch(() => {});
      if ( other ) await gm(`await game.scenes.get(args.id)?.delete(); return true;`, { id: other }).catch(() => {});
      for ( const t of await ctx.liveTokens() ) if ( !known.has(t.id) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
    });
    await ctx.ensureItem(cleric, PHB("phbsplHoldPerson"));
    await ctx.ensureItem(cleric, PHB("phbsplStinkingCl"));
    let caster = await gm(`const data = canvas.scene.tokens.get(args.id).toObject(); delete data._id;
      return (await canvas.scene.createEmbeddedDocuments("Token", [{ ...data, actorLink: false, name: "Twin", x: args.x, y: args.y }]))[0].id;`, { id: cleric.id, ...place });
    other = await gm(`return (await Scene.create({ name: "DAS test - other scene", width: 2000, height: 2000, grid: { size: 100 } })).id;`);
    await pause(1000);

    const go = async (id, from, to, at=place) => {
      const map = await gm(TELEPORT, { from, to, ids: [id], ...(to === arena ? { ...at, size: 3 * grid } : { x: 400, y: 400, size: 600 }) });
      await pause(2500);
      return map?.[id];
    };
    const held = at => gm(HELD, { at, caster, id: fighter.id });
    const end = async (at, id=caster) => { await gm(`await game.scenes.get(args.at).tokens.get(args.id).actor.endConcentration(); return true;`, { at, id }); await pause(2500); };
    /** Hold Person until the Guerrier fails its save. */
    const hold = async () => {
      for ( let i = 0; i < 20; i++ ) {
        const used = await ctx.use({ tokenId: caster, identifier: "hold-person", activityType: "save", consume: false, targetTokenIds: [fighter.id] });
        const r = await ctx.settle(used.usageMessageId);
        if ( r.targets.find(t => t.name === "Guerrier")?.save?.success === false ) { await pause(1000); return used.usageMessageId; }
      }
      return null;
    };
    const cloud = async id => {
      const box = await ctx.box(fighter);
      const used = await ctx.use({ tokenId: id, identifier: "stinking-cloud", activityType: "utility", consume: false,
        area: { shape: "circle", x: box.x + (box.width / 2), y: box.y + (box.height / 2), radius: box.width } });
      await pause(2500);
      if ( used?.regionId ) areas.push(used.regionId);
      return used;
    };
    /** Turns of the fight until a usage card with this mark comes after `since`: the Guerrier's save, or null (no card, or never resolved). */
    const asked = async (since, mark) => {
      for ( let i = 0; i < 4; i++ ) {
        await ctx.nextTurn();
        await pause(2500);
        const card = (await ctx.messagesSince(since)).find(m => (m.type === "usage") && (m.flags?.["dnd5e-combat"]?.[mark] ?? m.flags?.[mark]));
        if ( !card ) continue;
        const r = await ctx.settle(card.id).catch(err => ctx.log(`${mark}: the card is there, ${err.message}`));
        return r?.targets.find(t => t.name === "Guerrier")?.save?.total ?? null;
      }
      return null;
    };

    // 1. An effect on another creature.
    if ( !ctx.expect(!!(await hold()), "Hold Person: the Guerrier fails a save") ) return;
    let h = await held(arena);
    if ( !ctx.expect((h.held === 1) && h.effect?.by && h.effect.spell, `Paralyzed, held by the unlinked caster (${JSON.stringify(h)})`) ) return;
    caster = await go(caster, arena, other);
    h = await held(other);
    ctx.expect((h.held === 1) && h.effect?.by, `1. the caster on another scene: the paralysis names its concentration there (${JSON.stringify(h)})`);
    ctx.expect(!!h.effect?.spell, "1. and its spell there");
    await end(other);
    h = await held(other);
    ctx.expect((h.held === 0) && !h.effect, `1. the concentration ended there: the Guerrier is no longer Paralyzed (${JSON.stringify(h)})`);
    await clean();

    // 2. The repeated save.
    caster = await go(caster, other, arena);
    let usage = await hold();
    if ( !ctx.expect(!!usage, "2. Hold Person again: the Guerrier fails a save") ) return;
    caster = await go(caster, arena, other);
    await ctx.startCombat([fighter, cleric]);
    let save = await asked(usage, "resave");
    ctx.expect(Number.isFinite(save), `2. the caster gone: the Guerrier still repeats its save (${save})`);
    await ctx.endCombat();
    await end(other);
    await clean();

    // 3. An area.
    caster = await go(caster, other, arena);
    usage = (await cloud(caster))?.usageMessageId;
    caster = await go(caster, arena, other);
    await ctx.startCombat([cleric, fighter]);
    save = await asked(usage, "areaTick");
    ctx.expect(Number.isFinite(save), `3. the caster gone: the cloud still asks the Guerrier for its save (${save})`);
    await ctx.endCombat();
    await end(other);
    await clean();

    // 4. A linked caster.
    const region = (await cloud(cleric.id))?.regionId;
    const there = await go(cleric.id, arena, other);
    const origin = await gm(`const region = canvas.scene.regions.get(args.region), token = fromUuidSync(region?.getFlag("dnd5e", "origin") ?? "", { strict: false });
      return { region: !!region, scene: token?.parent?.id ?? null };`, { region });
    ctx.expect(origin.region && (origin.scene !== other), `4. a linked caster gone: its cloud stays, its origin is no token of the other scene (${JSON.stringify(origin)})`);
    await end(other, there);
    const left = await gm(`return canvas.scene.regions.has(args.region);`, { region });
    ctx.expect(!left, "4. its concentration ended there: the cloud is gone");
  }
};
