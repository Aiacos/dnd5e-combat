/**
 * §589: a creature buried in the ground (burrowing, 10 ft down) is behind total cover — the earth. Against the Sorcerer above:
 *  1. cover: total, from the earth; it is not seen;
 *  2. Fire Bolt shot at it anyway: total cover, missed with no roll against an AC;
 *  3. Burning Hands placed on its space: it is not in the area.
 * Back on the ground: no cover from the earth. The climbing and falling system is off (the Zombie has no Burrow Speed).
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "cible-enfouie — a burrowed creature is behind total cover: no attack, no area from above",

  async run(ctx) {
    const sorc = await ctx.token("Ensorceleur");
    const zombi = await ctx.token("Zombi");
    const hp0 = await ctx.hp(zombi);
    ctx.restore(() => ctx.setHp(zombi, hp0));
    const climb = await ctx.engine("setting", { key: "climbSystem", value: false });
    ctx.restore(() => ctx.engine("setting", { key: "climbSystem", value: climb.before }).catch(() => {}));
    const setting = await ctx.engine("setting", { key: "cover" }).catch(() => null);
    if ( setting ) ctx.restore(() => ctx.engine("setting", { key: "cover", value: setting.before }));
    await ctx.engine("setting", { key: "cover", value: true }).catch(() => null);

    const tok = JSON.stringify(zombi.id);
    const script = async code => (await ctx.call("run-script", { code: `const t = canvas.scene.tokens.get(${tok}); ${code}` }))?.result;
    const home = await script(`return { elevation: t.elevation, action: t.movementAction ?? null };`);
    const surface = async () => {
      await script(`await t.actor.toggleStatusEffect("burrowing", { active: false });
        await t.update({ elevation: ${home.elevation}, movementAction: ${JSON.stringify(home.action)} }, { animate: false }); return true;`);
      await pause(1000);
    };
    ctx.restore(() => surface().catch(() => {}));
    const cover = () => ctx.engine("cover", { attackerId: sorc.id, targetId: zombi.id });

    const before = await cover();
    ctx.expect(!(before?.sources ?? []).includes("earth"), `on the ground: no cover from the earth (${before?.degree ?? "none"})`);

    await script(`await t.actor.toggleStatusEffect("burrowing", { active: true });
      await t.update({ elevation: -10, movementAction: "burrow" }, { animate: false }); return true;`);
    await pause(1500);

    // 1. Cover and sight.
    const buried = await cover();
    ctx.log(`buried 10 ft down: cover ${buried?.degree ?? "none"} [${(buried?.sources ?? []).join(", ")}]`);
    ctx.expect((buried?.degree === "total") && (buried.sources ?? []).includes("earth"), "buried: total cover, from the earth");
    const seen = (await ctx.engine("sees", { observerId: sorc.id, targetId: zombi.id }))?.sees;
    ctx.expect(seen === false, `buried: not seen (${seen})`);

    // 2. Fire Bolt anyway.
    const shot = await ctx.use({ tokenId: sorc.id, identifier: "fire-bolt", activityType: "attack", targetTokenIds: [zombi.id] });
    const r = await ctx.settle(shot.usageMessageId);
    const target = r?.targets?.find(x => x.name === zombi.name) ?? r?.targets?.[0];
    ctx.log(`Fire Bolt: step ${r?.step}, cover ${target?.cover?.degree ?? "none"}, AC ${target?.ac}, hit ${target?.hit}`);
    ctx.expect((target?.cover?.degree === "total") && (target?.hit === false), "Fire Bolt: total cover, missed");
    ctx.expect((await ctx.hp(zombi)) === hp0, "HP untouched after the shot");

    // 3. Burning Hands on its space.
    const box = await ctx.box(zombi);
    const zone = await ctx.use({ tokenId: sorc.id, identifier: "burning-hands", activityType: "save", area: { shape: "rectangle", ...box }, collectMs: 3000 });
    if ( zone.regionId ) ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: zone.regionId }).catch(() => {}));
    await pause(2000);
    const z = await ctx.resolution(zone.usageMessageId);
    ctx.expect(!z?.targets?.some(x => x.name === zombi.name), `Burning Hands from above: the buried Zombie is not in it (${z?.targets?.map(x => x.name).join(", ") || "nobody"})`);
    ctx.expect((await ctx.hp(zombi)) === hp0, "HP untouched after the area");
    if ( zone.regionId ) await ctx.call("delete-scene-object", { type: "Region", objectId: zone.regionId }).catch(() => {});

    // Back on the ground.
    await surface();
    const after = await cover();
    ctx.expect(!(after?.sources ?? []).includes("earth"), `back on the ground: no cover from the earth (${after?.degree ?? "none"})`);
  }
};
