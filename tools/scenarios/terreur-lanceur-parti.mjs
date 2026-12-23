/**
 * Fear: "a creature repeats the save when it ends its turn without seeing you". Its unlinked caster gone to another scene is not seen: the
 * Guerrier repeats its save at the end of its turn, though the caster keeps its concentration there. Nor is the source of its fear in
 * sight any more: no Disadvantage on its ability checks. First, the control: the caster there and seen, no save, Disadvantage.
 * Restored: the fight, the unlinked twin of the Clerc, the Guerrier's place and effects, the area, the temporary scene, the lent spell.
 */
import { TELEPORT } from "../lib/summon-cast.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Fear, its caster in sight, then gone to another scene: Disadvantage and no save, then the opposite",

  async run(ctx) {
    const { tokens, sceneId: arena } = await ctx.scene();
    if ( !["Clerc", "Guerrier"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Clerc and Guerrier required: not applicable"); return; }
    await ctx.closeWindowsAfter();
    const [cleric, fighter] = await Promise.all(["Clerc", "Guerrier"].map(n => ctx.token(n)));
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 })).result;
    const grid = await ctx.gridSize();
    const home = await ctx.position(cleric), stood = await ctx.position(fighter);
    const known = new Set(tokens.map(t => t.id));
    const areas = [];
    let other = null;
    const clean = () => gm(`const ids = args.ids.filter(id => canvas.scene.regions.has(id)); if ( ids.length ) await canvas.scene.deleteEmbeddedDocuments("Region", ids);
      const actor = canvas.scene.tokens.get(args.fighter).actor, held = actor.effects.filter(e => ["frightened", "restrained"].some(s => e.statuses.has(s))).map(e => e.id);
      if ( held.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", held); return true;`, { ids: areas, fighter: fighter.id });
    ctx.restore(async () => {
      await ctx.endCombat();
      await clean().catch(() => {});
      if ( other ) await gm(`await game.scenes.get(args.id)?.delete(); return true;`, { id: other }).catch(() => {});
      for ( const t of await ctx.liveTokens() ) if ( !known.has(t.id) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
      const now = await ctx.position(fighter);
      if ( (now.x !== stood.x) || (now.y !== stood.y) ) await ctx.call("move-token", { tokenId: fighter.id, ...stood }).catch(() => {});
    });
    await ctx.ensureItem(cleric, "Compendium.dnd-players-handbook.spells.Item.phbsplFear000000");
    let caster = await gm(`const data = canvas.scene.tokens.get(args.id).toObject(); delete data._id;
      return (await canvas.scene.createEmbeddedDocuments("Token", [{ ...data, actorLink: false, name: "Twin", x: args.x, y: args.y }]))[0].id;`,
      { id: cleric.id, x: home.x, y: home.y + (2 * grid) });
    other = await gm(`return (await Scene.create({ name: "DAS test - other scene", width: 2000, height: 2000, grid: { size: 100 } })).id;`);
    await pause(1000);

    let usage = null;
    for ( let i = 0; (i < 20) && !usage; i++ ) {
      const box = await ctx.box(fighter);
      const used = await ctx.use({ tokenId: caster, identifier: "fear", activityType: "save", consume: false,
        area: { shape: "circle", x: box.x + (box.width / 2), y: box.y + (box.height / 2), radius: grid / 2 } });
      if ( used.regionId ) areas.push(used.regionId);
      const r = await ctx.settle(used.usageMessageId, { timeoutMs: 45000 });
      if ( r.targets.find(t => t.name === "Guerrier")?.save?.success === false ) usage = used.usageMessageId;
    }
    if ( !ctx.expect(!!usage, "Fear: the Guerrier fails a save") ) return;
    await pause(1500);

    /** Of the Guerrier: its Disadvantage on a Strength check, and whether it sees the caster. */
    const facts = () => gm(`const bearer = canvas.scene.tokens.get(args.fighter), actor = bearer.actor, source = canvas.scene.tokens.get(args.caster);
      const rolls = await actor.rollAbilityCheck({ ability: "str" }, { configure: false }, { create: false });
      return { frightened: actor.statuses.has("frightened"), check: rolls[0].hasDisadvantage, sees: source ? game.modules.get("dnd5e-combat").api.vision.canSee(bearer, source) : null };`,
      { fighter: fighter.id, caster });
    /** Turns of the fight until the Guerrier's repeated save is asked: its save, or null when none is asked. */
    const asked = async since => {
      for ( let i = 0; i < 3; i++ ) {
        await ctx.nextTurn();
        await pause(2500);
        const card = (await ctx.messagesSince(since)).find(m => (m.type === "usage") && (m.flags?.["dnd5e-combat"]?.resave ?? m.flags?.resave));
        if ( card ) return (await ctx.settle(card.id)).targets.find(t => t.name === "Guerrier")?.save ?? {};
      }
      return null;
    };

    // The control. Restrained, the Guerrier cannot flee out of sight at the start of its turn.
    const restrain = active => gm(`await canvas.scene.tokens.get(args.id).actor.toggleStatusEffect("restrained", { active: args.active }); return true;`, { id: fighter.id, active });
    await restrain(true);
    const near = await facts();
    if ( !ctx.expect(near.frightened && (near.sees === true), `control: the Guerrier is Frightened and sees the caster (${JSON.stringify(near)})`) ) return;
    ctx.expect(near.check === true, "control: Disadvantage on its ability check");
    await ctx.startCombat([fighter, cleric]);
    ctx.expect(!(await asked(usage)), "control: no save at the end of its turns");
    await ctx.endCombat();
    await restrain(false);

    caster = (await gm(TELEPORT, { from: arena, to: other, ids: [caster], x: 400, y: 400, size: 600 }))?.[caster];
    await pause(2500);
    const state = await gm(`return { held: game.scenes.get(args.other).tokens.get(args.caster).actor.concentration.effects.size,
      frightened: canvas.scene.tokens.get(args.fighter).actor.statuses.has("frightened") };`, { other, caster, fighter: fighter.id });
    if ( !ctx.expect((state.held === 1) && state.frightened, `the caster gone keeps its concentration, the Guerrier is Frightened (${JSON.stringify(state)})`) ) return;

    const far = await facts();
    ctx.expect(far.frightened && (far.check === false), `the caster gone: no Disadvantage on its ability check (${JSON.stringify(far)})`);

    await ctx.startCombat([fighter, cleric]);
    const save = await asked(usage);
    if ( !ctx.expect(Number.isFinite(save?.total), `the Guerrier repeats its save at the end of its turn (${save?.total ?? "never asked"})`) ) return;
    await pause(1000);
    const still = await gm(`return canvas.scene.tokens.get(args.fighter).actor.statuses.has("frightened");`, { fighter: fighter.id });
    ctx.expect(still === !save.success, `${save.success ? "succeeded, it is no longer" : "failed, it is still"} Frightened`);
  }
};
