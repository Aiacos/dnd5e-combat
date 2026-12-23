/**
 * An unlinked caster (every NPC made from a sheet) that goes to another scene, and what its spells left on an unlinked creature and on
 * its own weapon (its effects on a linked one: `lanceur-parti-effets`).
 *  1. Elemental Weapon on its own weapon, taken along: the enchantment names its concentration and its spell there, and ends with it.
 *  2. Hold Person on an unlinked creature, the caster out and back: still held by its concentration, and ends with it.
 *  3. Blindness, which needs no concentration, on the same creature, the caster gone: the creature still repeats its save.
 * Restored: the fight, the unlinked twins of the Clerc and the Guerrier, the temporary scene, the lent spells.
 */
import { TELEPORT } from "../lib/summon-cast.mjs";

const PHB = id => `Compendium.dnd-players-handbook.spells.Item.${id}`;
const FIRE_PLUS_ONE = "JSh7FcMkMvrPuUze";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** What the enchantment on the caster's weapon `args.weapon`, or the effect of the token `args.on` with one of `args.statuses`, says of it. */
const HELD = `const actor = game.scenes.get(args.at)?.tokens.get(args.caster)?.actor, find = uuid => (uuid ? fromUuidSync(uuid, { strict: false }) : null);
const effects = args.weapon ? actor.items.get(args.weapon).effects : canvas.scene.tokens.get(args.on).actor.effects;
const effect = effects.find(e => (args.weapon ? e.getFlag("dnd5e", "enchantmentProfile") : args.statuses.some(s => e.statuses.has(s))));
const by = effect?.getFlag("dnd5e", "dependentOn");
return { held: actor.concentration.effects.size, effect: effect ? { by: by ? (find(by)?.parent === actor) : null,
  spell: find(effect._source.system?.origin?.activity ?? effect._source.origin)?.item?.actor === actor } : null };`;

export default {
  name: "an unlinked caster gone to another scene: the enchantment on its weapon, its effects on an unlinked creature",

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
    let other = null;
    ctx.restore(async () => {
      await ctx.endCombat();
      if ( other ) await gm(`await game.scenes.get(args.id)?.delete(); return true;`, { id: other }).catch(() => {});
      for ( const t of await ctx.liveTokens() ) if ( !known.has(t.id) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
    });
    for ( const id of ["phbsplElementalW", "phbsplHoldPerson", "phbsplBlindnessD"] ) await ctx.ensureItem(cleric, PHB(id));
    const twin = (id, name, at) => gm(`const data = canvas.scene.tokens.get(args.id).toObject(); delete data._id;
      return (await canvas.scene.createEmbeddedDocuments("Token", [{ ...data, actorLink: false, name: args.name, x: args.x, y: args.y }]))[0].id;`, { id, name, ...at });
    let caster = await twin(cleric.id, "Twin", place);
    const victim = await twin(fighter.id, "Victim", { x: place.x + (2 * grid), y: place.y });
    other = await gm(`return (await Scene.create({ name: "DAS test - other scene", width: 2000, height: 2000, grid: { size: 100 } })).id;`);
    await pause(1000);

    const go = async (from, to) => {
      caster = (await gm(TELEPORT, { from, to, ids: [caster], ...(to === arena ? { ...place, size: 3 * grid } : { x: 400, y: 400, size: 600 }) }))?.[caster];
      await pause(2500);
    };
    const held = (at, what) => gm(HELD, { at, caster, on: victim, ...what });
    const end = async at => { await gm(`await game.scenes.get(args.at).tokens.get(args.id).actor.endConcentration(); return true;`, { at, id: caster }); await pause(2500); };
    /** The spell until the Victim fails its save. */
    const cast = async (identifier, more={}) => {
      for ( let i = 0; i < 20; i++ ) {
        const used = await ctx.use({ tokenId: caster, identifier, activityType: "save", consume: false, targetTokenIds: [victim], ...more });
        const r = await ctx.settle(used.usageMessageId);
        if ( r.targets.find(t => t.name === "Victim")?.save?.success === false ) { await pause(1500); return used.usageMessageId; }
      }
      return null;
    };
    const own = h => (h.held === 1) && !!h.effect?.by && h.effect.spell;

    // 1. An enchantment on its own weapon.
    const weapon = await gm(`const w = canvas.scene.tokens.get(args.id).actor.items.find(i => (i.type === "weapon") && !i.system.properties.has("mgc")); return w ? { id: w.id, uuid: w.uuid } : null;`, { id: caster });
    if ( !ctx.expect(!!weapon, "the caster has a nonmagical weapon") ) return;
    await ctx.use({ tokenId: caster, identifier: "elemental-weapon", activityType: "enchant", consume: false,
      usageConfig: { enchantmentProfile: FIRE_PLUS_ONE, "dnd5e-combat": { enchantItem: weapon.uuid } } });
    await pause(3000);
    let h = await held(arena, { weapon: weapon.id });
    if ( !ctx.expect(own(h), `Elemental Weapon: the weapon is enchanted (${JSON.stringify(h)})`) ) return;
    await go(arena, other);
    h = await held(other, { weapon: weapon.id });
    ctx.expect(own(h), `1. on the other scene: the enchantment names its concentration and its spell there (${JSON.stringify(h)})`);
    await end(other);
    h = await held(other, { weapon: weapon.id });
    ctx.expect((h.held === 0) && !h.effect, `1. the concentration ended there: the weapon is no longer enchanted (${JSON.stringify(h)})`);

    // 2. An unlinked creature, out and back.
    const paralyzed = { statuses: ["paralyzed"] };
    await go(other, arena);
    if ( !ctx.expect(!!(await cast("hold-person")), "2. Hold Person: the Victim fails a save") ) return;
    await go(arena, other);
    h = await held(other, paralyzed);
    ctx.expect(own(h), `2. the caster gone: the paralysis names its concentration and its spell there (${JSON.stringify(h)})`);
    await go(other, arena);
    h = await held(arena, paralyzed);
    ctx.expect(own(h), `2. and back: the same (${JSON.stringify(h)})`);
    await end(arena);
    h = await held(arena, paralyzed);
    ctx.expect((h.held === 0) && !h.effect, `2. the concentration ended: the Victim is no longer Paralyzed (${JSON.stringify(h)})`);

    // 3. Without concentration.
    const blind = { statuses: ["blinded"] };
    const usage = await cast("blindness-deafness", { usageConfig: { "dnd5e-combat": { choice: "MIYqFloILx3luzwc" } } });
    if ( !ctx.expect(!!usage, "3. Blindness: the Victim fails a save") ) return;
    h = await held(arena, blind);
    if ( !ctx.expect((h.held === 0) && h.effect?.spell, `3. it lasts without concentration (${JSON.stringify(h)})`) ) return;
    await go(arena, other);
    h = await held(other, blind);
    ctx.expect(!!h.effect?.spell, `3. the caster gone: the effect names its spell there (${JSON.stringify(h)})`);
    await ctx.startCombat([{ ...fighter, id: victim, name: "Victim" }, cleric]);
    let save = null;
    for ( let i = 0; (i < 3) && (save === null); i++ ) {
      await ctx.nextTurn();
      await pause(2500);
      const card = (await ctx.messagesSince(usage)).find(m => (m.type === "usage") && (m.flags?.["dnd5e-combat"]?.resave ?? m.flags?.resave));
      if ( card ) save = (await ctx.settle(card.id)).targets.find(t => t.name === "Victim")?.save?.total ?? null;
    }
    ctx.expect(Number.isFinite(save), `3. and the Victim still repeats its save (${save})`);
  }
};
