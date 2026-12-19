/**
 * Draft check C (Discord reply, 2026-12-18): "a wall set to Grate in its DAS · Grate section gives half or three-quarters cover without
 * blocking sight". The section only writes `flags.dnd5e-combat.grateMode` (ui/wall-grate.mjs); sight is the wall's own Foundry setting.
 * Arena: the Sorcerer, the Zombie 4 squares east, a north-south wall between them.
 *  1. Full-length wall left at Foundry's defaults, set to "grate": does it still block sight (Foundry's sight collision test, the
 *     engine's line of sight)? Cover from the engine;
 *  2. the same wall with Sight "None": sight clear, cover still three-quarters, and a Fire Bolt through it is resolved with that cover;
 *  3. a shorter grate wall that cuts only part of the lines: half cover (the same as a solid wall there).
 * Put back: the Zombie's place and HP, the wall removed.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "draft check C — a grate wall: cover degrees, and whether it blocks sight",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( ["Ensorceleur", "Zombi"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Ensorceleur and Zombi required: not applicable"); return; }
    const sorc = await ctx.token("Ensorceleur");
    const zombi = await ctx.token("Zombi");
    const show = x => JSON.stringify(x);
    const g = await ctx.gridSize();
    const zHome = await ctx.position(zombi);
    const hp0 = await ctx.hp(zombi);
    ctx.restore(() => ctx.setHp(zombi, hp0));
    const s = await ctx.position(sorc);
    ctx.restore(() => ctx.call("move-token", { tokenId: zombi.id, x: zHome.x, y: zHome.y, elevation: zHome.elevation }).catch(() => {}));
    await ctx.call("move-token", { tokenId: zombi.id, x: s.x + (4 * g), y: s.y, elevation: s.elevation ?? 0 });
    await pause(800);

    const x = s.x + (2.5 * g);
    const made = await ctx.call("create-walls", { walls: [{ c: [x, s.y - (4 * g), x, s.y + (5 * g)].map(Math.round) }] });
    const wallId = (made?.walls ?? []).map(w => w.id ?? w._id).find(Boolean);
    if ( !wallId ) throw new Error(`wall not created (${show(made).slice(0, 200)})`);
    ctx.restore(() => ctx.call("delete-scene-object", { type: "Wall", objectId: wallId }).catch(() => {}));
    await ctx.call("update-scene-object", { type: "Wall", objectId: wallId, data: { "flags.dnd5e-combat.grateMode": "grate" } });
    await pause(800);

    const cover = () => ctx.engine("cover", { attackerId: sorc.id, targetId: zombi.id });
    const sight = async () => (await ctx.call("run-script", { code: `
      const a = canvas.tokens.get(args.a), b = canvas.tokens.get(args.b), w = canvas.scene.walls.get(args.w);
      const blocked = CONFIG.Canvas.polygonBackends.sight.testCollision(a.center, b.center, { type: "sight", mode: "any", source: a.vision ?? undefined });
      return { wallSight: w.sight, wallMove: w.move, wallLight: w.light, sightBlocked: !!blocked };`, args: { a: sorc.id, b: zombi.id, w: wallId } }))?.result;

    // 1. Foundry's default wall, set to grate.
    const d = await sight();
    const dc = await cover();
    ctx.log(`default wall + grate: ${show(d)}, cover ${show(dc)}`);
    ctx.expect(d?.sightBlocked === true, `a grate wall left at Foundry's default Sight still blocks sight (wall sight ${d?.wallSight}, blocked ${d?.sightBlocked})`);
    ctx.expect(dc?.degree === "threeQuarters", `default wall + grate: three-quarters cover (${dc?.degree})`);

    // 2. Sight "None" set on the wall itself.
    await ctx.call("update-scene-object", { type: "Wall", objectId: wallId, data: { sight: 0, light: 0 } });
    await pause(800);
    const n = await sight();
    const nc = await cover();
    ctx.log(`grate + Sight None: ${show(n)}, cover ${show(nc)}`);
    ctx.expect(n?.sightBlocked === false, `with the wall's Sight set to None, sight passes (blocked ${n?.sightBlocked})`);
    ctx.expect(nc?.degree === "threeQuarters", `grate + Sight None: three-quarters cover (${nc?.degree})`);
    const used = await ctx.use({ tokenId: sorc.id, identifier: "fire-bolt", activityType: "attack", targetTokenIds: [zombi.id] }).catch(err => ({ error: err.message }));
    const r = used?.usageMessageId ? await ctx.settle(used.usageMessageId).catch(() => null) : null;
    const t = r?.targets?.[0];
    ctx.log(`Fire Bolt through the grate: ${show({ step: r?.step, cover: t?.cover, ac: t?.ac, hit: t?.hit })}`);
    ctx.expect(t?.cover?.degree === "threeQuarters", `a Fire Bolt through the grate is resolved with three-quarters cover (${show(t?.cover)})`);

    // 3. A shorter grate wall: it ends 0.7 square below the top of the targets' row, so part of the lines go under it.
    const top = s.y + (0.7 * g);
    await ctx.call("update-scene-object", { type: "Wall", objectId: wallId, data: { c: [x, s.y - (4 * g), x, top].map(Math.round) } });
    await pause(800);
    const pc = await cover();
    await ctx.call("update-scene-object", { type: "Wall", objectId: wallId, data: { "flags.dnd5e-combat.grateMode": "solid" } });
    await pause(800);
    const ps = await cover();
    ctx.log(`partial wall: grate ${show(pc)}, solid ${show(ps)}`);
    ctx.expect(pc?.degree === "half", `a grate that cuts only part of the lines gives half cover (${pc?.degree}; solid wall there: ${ps?.degree})`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
