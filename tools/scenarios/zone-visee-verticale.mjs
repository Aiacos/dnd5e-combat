/**
 * Areas spec (prive/specs/AREAS.md), "To check" V4 — a fact for the volumes study (issue #380), not a proof of what is wanted.
 * The Ensorceleur stands 30 ft up and throws a Fireball (20-ft Sphere) at the Zombi's square on the ground below. By the rules the
 * Sphere is centred on the point aimed at, so the Zombi is inside; today the area's height band starts from the caster's elevation
 * (10 to 50 ft) and the Zombi is left out. This scenario expects the Zombi taken: it fails until the study settles vertical aim (Q2).
 * Elevation, hit points, the region and the lent spell are put back.
 */
const SPELLS = "Compendium.dnd-players-handbook.spells.Item.";

export default {
  name: "to fix (#380) — a Fireball thrown 30 ft down is centred on the point aimed at",

  async run(ctx) {
    const sorc = await ctx.token("Ensorceleur");
    const zombi = await ctx.token("Zombi");
    const climb = await ctx.engine("setting", { key: "climbSystem", value: false });
    ctx.restore(() => ctx.engine("setting", { key: "climbSystem", value: climb.before }).catch(() => {}));
    const hp0 = await ctx.hp(zombi);
    ctx.restore(() => ctx.setHp(zombi, hp0));
    await ctx.setHp(zombi, 200);
    const elevation0 = sorc.elevation ?? 0;
    const up = async elevation => {
      const moved = await ctx.call("move-token", { tokenId: sorc.id, elevation });
      if ( !moved.moved ) throw new Error(`move-token: ${moved.warning ?? "elevation not applied"}`);
    };
    ctx.restore(() => up(elevation0));
    const fireball = await ctx.ensureItem(sorc, `${SPELLS}phbsplFireball00`);
    await up(elevation0 + 30);
    const box = await ctx.box(zombi);
    const used = await ctx.use({ tokenId: sorc.id, itemId: fireball, activityType: "save",
      area: { shape: "circle", x: box.x + (box.width / 2), y: box.y + (box.height / 2), radius: 4 * box.width } });
    if ( used.regionId ) ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: used.regionId }).catch(() => {}));
    if ( !ctx.expect(used.used && !!used.regionId, "Fireball thrown at the Zombi's square, the Ensorceleur 30 ft up") ) return;
    const slice = await ctx.call("run-script", { code: "return canvas.scene.regions.get(args.id)?.elevation ?? null;", args: { id: used.regionId } })
      .then(r => r?.result).catch(() => null);
    ctx.log(`area band: ${JSON.stringify(slice)}`);
    await new Promise(r => setTimeout(r, 2500));
    const r = await ctx.resolution(used.usageMessageId);
    const names = (r?.targets ?? []).map(t => t.name);
    ctx.expect(names.includes("Zombi"), `the Zombi, at the point aimed at, is in the Sphere (targets: ${names.join(", ") || "none"}; band ${JSON.stringify(slice)})`);
  }
};
