/**
 * Issue #476 — Spirit Guardians, Player's Handbook 3.0.0: the halved Speed when a player moves their own character into the area. dnd5e's
 * region behavior writes the effect on the client that moves the token, so the refusal has to hold on the player's client, not only on
 * the GM's. Test arena: the Guerrier (friendly) casts, the Magicien (the player's character) starts 6 squares away. On the player's client,
 * as the core plays a drag (`TokenDocument#move`, `method: "dragging"`):
 *  1. the Magicien, an ally, walks into the Emanation: no effect, Speed unchanged;
 *  2. the contrary: its token made hostile, the same walk: the player's client writes the effect, the Speed is halved;
 *  3. the same area marked as cast without DAS: dnd5e's own, the ally is slowed too.
 * Puts back: the lent spell, the regions, the effects, the disposition, positions, Hit Points.
 */
const SPELL = "Compendium.dnd-players-handbook.spells.Item.phbsplSpiritGuar";
const CAST = "tevaatMC9LZxVPLS";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** On the player's page: drag the token, then read it. */
const DRAG = `
  if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene)?.view(); await new Promise(r => setTimeout(r, 3000)); }
  const t = canvas.scene.tokens.get(args.token);
  if ( !t?.isOwner ) return { error: "not owner" };
  await Promise.race([t.move([{ x: args.x, y: args.y, action: "walk" }], { method: "dragging" }), new Promise(r => setTimeout(r, 8000))]);
  await new Promise(r => setTimeout(r, 2500));
  return { user: game.user.id, gm: game.user.isGM, x: t.x };`;

export default {
  name: "Spirit Guardians 3.0.0 — a player's ally walks in unslowed, an enemy or an area without DAS is dnd5e's (#476)",
  players: true,

  async run(ctx) {
    const { tokens, sceneId } = await ctx.scene();
    if ( !["Magicien", "Guerrier"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Guerrier required: not applicable"); return; }
    const [mage, caster] = [await ctx.token("Magicien"), await ctx.token("Guerrier")];
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const grid = await ctx.gridSize();
    const homes = new Map();
    for ( const t of [mage, caster] ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });
    const kept = await gm(`return { regions: canvas.scene.regions.map(r => r.id), disposition: canvas.scene.tokens.get(args.mage).disposition,
      effects: Object.fromEntries([args.mage, args.caster].map(id => [id, canvas.scene.tokens.get(id).actor.effects.map(e => e.id)])) };`, { mage: mage.id, caster: caster.id });
    const h = homes.get(mage.id).pos;
    const put = (t, x, y, elevation=0) => gm(`const t = canvas.scene.tokens.get(args.id);
      await t.move({ x: args.x, y: args.y, elevation: args.elevation, action: "displace" }, { animate: false }); await t.clearMovementHistory?.(); return true;`, { id: t.id, x, y, elevation });
    const dropRegions = () => gm(`const ids = canvas.scene.regions.filter(r => !args.kept.includes(r.id)).map(r => r.id);
      if ( ids.length ) await canvas.scene.deleteEmbeddedDocuments("Region", ids); return ids.length;`, { kept: kept.regions });
    const wipe = () => gm(`for ( const [id, ids] of Object.entries(args.effects) ) {
        const actor = canvas.scene.tokens.get(id).actor;
        const gone = actor.effects.filter(e => !ids.includes(e.id)).map(e => e.id);
        if ( gone.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", gone);
      } return true;`, { effects: kept.effects });
    const disposition = value => gm(`await canvas.scene.tokens.get(args.id).update({ disposition: args.value }); return true;`, { id: mage.id, value });
    ctx.restore(async () => {
      await gm(`if ( window.das476 ) { Hooks.off("createActiveEffect", window.das476.hook); delete window.das476; } return true;`);
      await dropRegions();
      await pause(1500);
      await wipe();
      await disposition(kept.disposition);
      for ( const t of [mage, caster] ) { const { pos, hp } = homes.get(t.id); await put(t, pos.x, pos.y, pos.elevation ?? 0); await ctx.setHp(t, hp); }
    });

    await put(mage, h.x - 6 * grid, h.y);
    await put(caster, h.x, h.y);
    const itemId = await ctx.ensureItem(caster, SPELL, { system: { method: "atwill" } });
    const known = await gm(`return !!canvas.scene.tokens.get(args.id).actor.items.get(args.item)?.system.activities.get(args.activity);`, { id: caster.id, item: itemId, activity: CAST });
    if ( !known ) { ctx.log(`no activity ${CAST} (form before 3.0.0): not applicable`); return; }
    // Which client writes the area's effect on the Magicien.
    await gm(`const born = [];
      window.das476 = { born, hook: Hooks.on("createActiveEffect", (e, options, userId) => {
        if ( String(e.system?.origin?.behavior ?? e.origin ?? "").includes(".RegionBehavior.") ) born.push({ actor: e.parent?.uuid, user: userId });
      }) }; return true;`);
    const used = await ctx.engine("use", { tokenId: caster.id, itemId, activityId: CAST });
    await pause(3000);
    const regionId = used?.regions?.[0]?.id ?? null;
    if ( !ctx.expect(!!regionId, "Spirit Guardians is laid around the Guerrier") ) return;

    const speed = () => gm(`const a = canvas.scene.tokens.get(args.id).actor; return { actor: a.uuid, walk: a.system.attributes.movement.walk,
      slowed: a.effects.some(e => String(e.system?.origin?.behavior ?? e.origin ?? "").includes(".RegionBehavior.")),
      inside: canvas.scene.regions.filter(r => !args.kept.includes(r.id)).some(r => r.tokens.has(canvas.scene.tokens.get(args.id))) };`, { id: mage.id, kept: kept.regions });
    /** The player walks the Magicien in, 2 squares from the Guerrier; then back out, by the GM. */
    const walkIn = async () => {
      const was = await speed();
      await gm("window.das476.born.length = 0; return true;");
      const r = await ctx.asPlayer(DRAG, { scene: sceneId, token: mage.id, x: h.x - 2 * grid, y: h.y });
      const now = await speed();
      const born = (await gm("return [...window.das476.born];")).filter(b => b.actor === now.actor);
      ctx.log(`walk in: ${JSON.stringify({ r, was, now, born })}`);
      await put(mage, h.x - 6 * grid, h.y);
      await pause(2000);
      return { r, was, now, born };
    };

    // 1.
    let w = await walkIn();
    ctx.expect(!w.r.error && !w.r.gm && w.now.inside && !w.was.inside, `1. the player walks the Magicien into the Emanation (${JSON.stringify(w.r)})`);
    ctx.expect(!w.now.slowed && (w.now.walk === w.was.walk) && !w.born.length, `1. the ally is not slowed, not even for a moment (effect ${w.now.slowed}, Speed ${w.was.walk} → ${w.now.walk}, ${w.born.length} created)`);

    // 2.
    await disposition(-1);
    await pause(800);
    w = await walkIn();
    ctx.expect(w.now.inside && w.now.slowed && (w.now.walk === w.was.walk / 2), `2. hostile, the same walk slows it (effect ${w.now.slowed}, Speed ${w.was.walk} → ${w.now.walk})`);
    ctx.expect(w.born.some(b => b.user === w.r.user), `2. the effect was written by the player's client (${JSON.stringify(w.born)})`);
    await disposition(kept.disposition);

    // 3. The same area, as a cast without DAS leaves it: its mark, and dnd5e's own behaviors.
    await gm(`const r = canvas.scene.regions.get(args.id); const data = r.toObject(); delete data._id; data.behaviors = [];
      data.flags = { dnd5e: data.flags.dnd5e, "dnd5e-combat": { vanilla: true } };
      await canvas.scene.createEmbeddedDocuments("Region", [data]); await r.delete(); return true;`, { id: regionId });
    await pause(3000);
    w = await walkIn();
    ctx.expect(w.now.inside && w.now.slowed && (w.now.walk === w.was.walk / 2), `3. area without DAS: dnd5e's own, the ally is slowed (effect ${w.now.slowed}, Speed ${w.was.walk} → ${w.now.walk})`);
  }
};
