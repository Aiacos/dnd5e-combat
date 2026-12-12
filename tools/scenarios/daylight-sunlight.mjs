/**
 * Core#289 — Daylight sheds sunlight (SRD 5.2: "The sunlight's area is Bright Light and sheds Dim Light for an additional 60
 * feet"). A Vampire Spawn (Vampire Weakness: "While in sunlight, it has Disadvantage on attack rolls and ability checks") stands
 * in a region darkened to night, so the arena's global light is not sunlight there.
 *  0. Night: a Strength check without Disadvantage.
 *  1. Daylight centred on it: in the Bright Light, the check has Disadvantage.
 *  2. Moved 90 ft away, in the Daylight's Dim Light only: no Disadvantage.
 *  3. Back at 30 ft, a wall between it and the light's centre: no Disadvantage (walls stop the sunlight as they stop the light).
 *  4. Wall gone: Disadvantage again.
 */
const DAYLIGHT = "Compendium.dnd-players-handbook.spells.phbsplDaylight00";
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "daylight-sunlight — Daylight's Bright Light is sunlight for a vampire, its Dim Light is not, walls stop it (Core#289)",

  async run(ctx) {
    await ctx.cast({ "Vampirien": "mmVampireSpawn00" }, { near: "Bandit" });
    const { tokens, sceneId } = await ctx.scene();
    if ( !["Vampirien", "Sylaene"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Vampire Spawn or Sylaene missing: not applicable"); return; }
    const spawn = await ctx.token("Vampirien");
    const druid = await ctx.token("Sylaene");
    const grid = await ctx.gridSize();
    const p = await ctx.position(spawn);
    ctx.restore(() => ctx.call("move-token", { tokenId: spawn.id, x: p.x, y: p.y, elevation: p.elevation }).catch(() => {}));
    ctx.restore(() => ctx.removeEffectsNamed(druid, /concentr/i));
    const disadvantaged = async () => {
      const roll = await ctx.engine("rollCheck", { tokenId: spawn.id, ability: "str" });
      return { dis: /kl|dis/.test(roll?.formula ?? ""), formula: roll?.formula };
    };
    const moveTo = async x => { await ctx.call("move-token", { tokenId: spawn.id, x, y: p.y, elevation: p.elevation }); await pause(1500); };

    // 0. Night over the whole area: the global light no longer reaches the Spawn as sunlight.
    const dark = await ctx.call("create-region", { sceneId, name: "Night (test)", color: "#000000",
      shapes: [{ type: "rectangle", x: p.x - (30 * grid), y: p.y - (30 * grid), width: 60 * grid, height: 60 * grid }],
      behaviors: [{ type: "adjustDarknessLevel", name: "Night", system: { mode: 0, modifier: 1 } }] });
    const darkId = dark?.id ?? dark?.regionId ?? dark?.region?.id;
    ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: darkId }).catch(() => {}));
    await pause(1500);
    let r = await disadvantaged();
    ctx.expect(!r.dis, `night: Strength check without Disadvantage ("${r.formula}")`);

    // 1. Daylight centred on the Spawn.
    await ctx.ensureItem(druid, DAYLIGHT, { system: { method: "atwill" } });
    const centre = { x: p.x + (grid / 2), y: p.y + (grid / 2) };
    const day = await ctx.use({ tokenId: druid.id, identifier: "daylight", area: { shape: "circle", x: centre.x, y: centre.y, radius: 12 * grid } });
    if ( !ctx.expect(day.used && !!day.regionId, "Daylight placed") ) return;
    ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: day.regionId }).catch(() => {}));
    await pause(2500);
    r = await disadvantaged();
    ctx.expect(r.dis, `in Daylight's Bright Light: Strength check with Disadvantage ("${r.formula}")`);

    // 2. 90 ft away: Daylight's Dim Light only.
    await moveTo(p.x + (18 * grid));
    r = await disadvantaged();
    ctx.expect(!r.dis, `in Daylight's Dim Light (90 ft): no Disadvantage ("${r.formula}")`);

    // 3. 30 ft away, behind a wall.
    const wx = Math.round(centre.x + (3 * grid));
    const created = await ctx.call("create-walls", { walls: [{ c: [wx, p.y - (4 * grid), wx, p.y + (5 * grid)].map(Math.round) }] });
    const wallId = (created?.walls ?? []).map(w => w.id ?? w._id).find(Boolean);
    if ( !ctx.expect(!!wallId, "wall created") ) return;
    ctx.restore(() => ctx.call("delete-scene-object", { type: "Wall", objectId: wallId }).catch(() => {}));
    await moveTo(p.x + (6 * grid));
    r = await disadvantaged();
    ctx.expect(!r.dis, `behind a wall, 30 ft from the centre: no Disadvantage ("${r.formula}")`);

    // 4. The wall gone: in sunlight again.
    await ctx.call("delete-scene-object", { type: "Wall", objectId: wallId });
    await pause(1500);
    r = await disadvantaged();
    ctx.expect(r.dis, `wall gone, 30 ft from the centre: Disadvantage again ("${r.formula}")`);
  }
};
