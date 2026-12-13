/**
 * Areas as volumes, step 4 (issue #380; draft rows AOE-30, AOE-40, AOE-41, AOE-43, AOE-44, AOE-47, AOE-V06, AOE-V07, AOE-V08 in
 * prive/specs/AREAS-volumes.draft.md): an area cast at a point takes its height from what is aimed at. In the "Arène des sorts", the
 * Lanceur casts Player's Handbook spells (at will, nothing spent) through dnd5e's own placement (`placeRegionAt`, as a click). The Cible
 * flies 30 ft up; the Cible voisine stands on the ground in the same square, under it.
 *  1. Fireball aimed at that square: the token on top (the flyer) is aimed at, the Sphere is centred on its middle — the flyer is taken,
 *     the creature on the ground under it, 27.5 ft below that centre, is spared.
 *  2. The same, with Foundry highlighting the creature on the ground: it is aimed at instead — taken, the flyer spared.
 *  3. Moonbeam aimed at the flyer, the Lanceur 20 ft up: the Cylinder stands on the ground under its point.
 *  4. Web aimed at the flyer: the Cube is centred on its middle; aimed at bare ground: it rests on the ground.
 *  5. Range counts the height: Web (60 ft) at a point 10 ft away on the map, the token there 100 ft up, is out of range; 30 ft up, in.
 * Before step 4 every band started from the Lanceur's elevation (a Sphere centred on its feet) and range was measured flat.
 * Positions, elevations, hit points, regions, the hover and the lent spells are put back.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const SPELLS = { fireball: "phbsplFireball00", moonbeam: "phbsplMoonbeam00", web: "phbsplWeb0000000" };
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "zone-visee-volant — an area cast at a point takes its height from the token or ground aimed at (#380 step 4)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Lanceur", "Cible", "Cible voisine"];
    const { tokens } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    const [caster, flyer, below] = await Promise.all(names.map(n => ctx.token(n)));
    const g = await ctx.gridSize();
    for ( const key of ["climbSystem"] ) {
      const s = await ctx.engine("setting", { key, value: false });
      ctx.restore(() => ctx.engine("setting", { key, value: s.before }).catch(() => {}));
    }
    const volumes = await ctx.engine("setting", { key: "volumes", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "volumes", value: volumes.before }).catch(() => {}));
    const homes = new Map();
    for ( const t of [caster, flyer, below] ) homes.set(t.id, (await ctx.call("get-scene-object", { type: "Token", objectId: t.id })).data);
    for ( const t of [caster, flyer, below] ) {
      const h = homes.get(t.id);
      ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation ?? 0, action: "displace" }).catch(() => {}));
    }
    for ( const t of [flyer, below] ) { const hp = await ctx.hp(t); ctx.restore(() => ctx.setHp(t, hp)); await ctx.setHp(t, 300); }
    const ids = {};
    for ( const [k, id] of Object.entries(SPELLS) ) ids[k] = await ctx.ensureItem(caster, PHB + id, { system: { method: "atwill" } });
    const run = async (code, args={}) => (await ctx.call("run-script", { code, args }))?.result;
    const hover = id => run(`canvas.tokens.hover = args.id ? canvas.scene.tokens.get(args.id)?.object ?? null : null; return !!canvas.tokens.hover;`, { id });
    ctx.restore(() => hover(null));
    const regionsNow = () => run(`return canvas.scene.regions.map(r => r.id);`);
    const regionInfo = id => run(`const r = canvas.scene.regions.get(args.id); return r ? { bottom: r.elevation.bottom, top: r.elevation.top, levels: [...r.levels] } : null;`, { id });
    const endConcentration = () => run(`const a = canvas.scene.tokens.get(args.id)?.actor;
      for ( const e of (a?.effects ?? []).filter(e => e.statuses.has("concentrating")) ) await e.delete();
      return true;`, { id: caster.id });
    ctx.restore(endConcentration);
    const drop = id => ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});

    const move = async (t, dx, dy, elevation) => {
      const h = homes.get(caster.id);
      const moved = await ctx.call("move-token", { tokenId: t.id, x: h.x + (dx * g), y: h.y + (dy * g), elevation, action: "displace" });
      if ( !moved.moved ) throw new Error(`move-token ${t.name}: ${moved.warning ?? "refused"}`);
    };
    // The caster at its home, the flyer 30 ft up 4 squares east, the other one on the ground in the same square.
    await move(caster, 0, 0, 0);
    await move(flyer, 4, 0, 30);
    await move(below, 4, 0, 0);
    await pause(600);
    const h = homes.get(caster.id);
    const point = { x: h.x + (4.5 * g), y: h.y + (0.5 * g) };

    /** Casts through dnd5e's placement at that point; the region and the creatures taken. */
    const castAt = async (key, at, { hovered=null }={}) => {
      for ( const t of [flyer, below] ) await ctx.setHp(t, 300);
      const before = new Set(await regionsNow());
      const start = await ctx.call("call-module-api", { moduleId: "dnd5e-combat", fn: "use", args: { tokenId: caster.id, itemId: ids[key] }, waitMs: 500 });
      await pause(1500);
      if ( hovered ) await hover(hovered.id);
      const placed = await ctx.engine("placeRegionAt", at);
      if ( !placed?.placed ) throw new Error(`area not placed at ${JSON.stringify(at)}`);
      let r = start;
      for ( let n = 0; !r.settled && (n < 20); n++ ) r = await ctx.call("call-module-api", { callId: r.callId, waitMs: 4000 });
      await hover(null);
      const made = (await regionsNow()).filter(id => !before.has(id));
      for ( const id of made ) ctx.restore(() => drop(id));
      const band = made.length ? await regionInfo(made[0]) : null;
      const used = r.result;
      const resolution = used?.messageId ? await ctx.settle(used.messageId, { timeoutMs: 60000 }).catch(() => null) : null;
      const taken = (resolution?.targets ?? []).map(t => t.name);
      for ( const id of made ) await drop(id);
      await endConcentration();
      return { band, taken };
    };

    ctx.log("1. Fireball at the flyer's square");
    {
      const { band, taken } = await castAt("fireball", point);
      ctx.expect(!!band && Math.abs(((band.bottom + band.top) / 2) - 32.5) < 0.01, `the Sphere is centred on the flyer's middle, 32.5 ft (band ${JSON.stringify(band)})`);
      ctx.expect(taken.includes("Cible"), `the flyer is taken (taken: ${taken.join(", ") || "none"})`);
      ctx.expect(!taken.includes("Cible voisine"), "the creature on the ground under it, 27.5 ft below the centre, is spared");
    }
    ctx.log("2. Fireball, Foundry highlighting the creature on the ground");
    {
      const { band, taken } = await castAt("fireball", point, { hovered: below });
      ctx.expect(!!band && Math.abs(((band.bottom + band.top) / 2) - 2.5) < 0.01, `the Sphere is centred on the highlighted creature's middle, 2.5 ft (band ${JSON.stringify(band)})`);
      ctx.expect(taken.includes("Cible voisine") && !taken.includes("Cible"), `the highlighted one is taken, the flyer spared (taken: ${taken.join(", ") || "none"})`);
    }
    ctx.log("3. Moonbeam at the flyer, the Lanceur 20 ft up");
    await move(caster, 0, 0, 20);
    {
      const { band } = await castAt("moonbeam", point);
      ctx.expect(!!band && Math.abs(band.bottom) < 0.01, `the Cylinder stands on the ground under its point (band ${JSON.stringify(band)})`);
    }
    ctx.log("4. Web at the flyer, then at bare ground");
    {
      const { band } = await castAt("web", point);
      ctx.expect(!!band && Math.abs(band.bottom - 22.5) < 0.01 && Math.abs(band.top - 42.5) < 0.01, `the Cube is centred on the flyer's middle (band ${JSON.stringify(band)})`);
      const bare = { x: point.x, y: point.y + (3 * g) };
      const { band: ground } = await castAt("web", bare);
      ctx.expect(!!ground && Math.abs(ground.bottom) < 0.01 && Math.abs(ground.top - 20) < 0.01, `on bare ground the Cube rests on the ground (band ${JSON.stringify(ground)})`);
    }
    ctx.log("5. Range counts the height");
    await move(caster, 0, 0, 0);
    await move(below, 2, 0, 100);
    await pause(400);
    const near = [{ type: "rectangle", x: h.x + (0.5 * g), y: h.y - (1.5 * g), width: 4 * g, height: 4 * g }];
    const high = await ctx.engine("rangedPlacement", { tokenId: caster.id, itemId: ids.web, shapes: near });
    ctx.expect(high?.problem === "far", `Web at a token 100 ft up, 10 ft away on the map, is out of range (${JSON.stringify(high)})`);
    await move(below, 2, 0, 30);
    await pause(400);
    const low = await ctx.engine("rangedPlacement", { tokenId: caster.id, itemId: ids.web, shapes: near });
    ctx.expect(low?.problem === null, `30 ft up, it is in range (${JSON.stringify(low)})`);
  }
};
