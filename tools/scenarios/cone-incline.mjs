/**
 * Areas as volumes, step 5 (issue #380; draft rows AOE-V11 to AOE-V13): a Cone of range Self tilts toward a higher or lower aimed
 * height, up to 60°, and its drawing on the map is widened. No mouse yet (step 6): the engine is given the aimed point (`aimCone`).
 * In the "Arène des sorts", out of combat, the climbing system off (no fall). The Lanceur, on the ground, casts Burning Hands (a 15-ft
 * Cone) to its right; its point is on the edge of its space, at its mid-height (2.5 ft).
 *  1. Bare ground three squares away, on the Lanceur's floor: the Cone stays level — no tilt flag, the level band (-5 to 10 ft).
 *  2. The Cible in a pit two squares away (7.5 ft down): the Cone tilts down 45° and takes it (a level Cone passes over it).
 *  3. The Cible straight below, next to the Lanceur, 10 ft down: aimed at 76° down, the Cone is held at 60° and still takes it.
 *  4. The Cible flying 10 ft up two squares away: the Cone tilts up 53°. Its drawing is widened to 96°; the Cible voisine stands on the
 *     ground inside that drawing, but outside the true cone: it is in the region, and spared. The flyer is taken.
 * Positions, elevations, hit points, regions, the climbing setting and the lent spell are put back.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const SPELLS = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const REGION = `const r = canvas.scene.regions.get(args.region); if ( !r ) return null;
const t = canvas.scene.tokens.get(args.token);
return { bottom: r._source.elevation.bottom, top: r._source.elevation.top, angle: r.shapes[0]?.angle ?? null,
  flag: r.getFlag("dnd5e-combat", "cone") ?? null, holds: t ? t.testInsideRegion(r) : null };`;

export default {
  name: "cone-incline — a Cone tilts toward a lower or higher aimed point, held at 60°, its drawing widened (#380 step 5)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Lanceur", "Cible", "Cible voisine"];
    const { tokens } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    const [caster, target, other] = await Promise.all(names.map(n => ctx.token(n)));
    const g = await ctx.gridSize();
    const script = (code, args) => ctx.call("run-script", { code, ...(args ? { args } : {}) }).then(r => r?.result);
    const climb = await ctx.engine("setting", { key: "climbSystem", value: false });
    ctx.restore(() => ctx.engine("setting", { key: "climbSystem", value: climb.before }).catch(() => {}));
    const volumes = await ctx.engine("setting", { key: "volumes", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "volumes", value: volumes.before }).catch(() => {}));
    const regions = [];
    const drop = id => ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});
    ctx.restore(async () => { for ( const id of regions.splice(0) ) await drop(id); });
    const place = (token, x, y, elevation) => ctx.call("move-token", { tokenId: token.id, x, y, elevation });
    const start = {};
    for ( const t of [caster, target, other] ) {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: t.id });
      start[t.id] = data;
      ctx.restore(() => place(t, data.x, data.y, data.elevation ?? 0));
      const hp = await ctx.hp(t);
      ctx.restore(() => ctx.setHp(t, hp));
    }
    const c0 = start[caster.id];
    await place(caster, c0.x, c0.y, 0);
    const hands = await ctx.ensureItem(caster, `${SPELLS}phbsplBurningHan`);
    const away = (t, n) => place(t, c0.x - (n * g), c0.y, 0);
    const centre = (col, row=0) => ({ x: c0.x + ((col + 0.5) * g), y: c0.y + ((row + 0.5) * g) });

    /** Aims the Cone at a point, waits for its resolution, and reads its region (with whether `token` stands in it). */
    const aim = async (label, point, token=target) => {
      for ( const t of [target, other] ) await ctx.setHp(t, 200);
      await pause(400);
      let cast;
      try { cast = await ctx.engine("aimCone", { tokenId: caster.id, itemId: hands, ...point }); }
      catch ( err ) { ctx.expect(false, `${label}: the engine aims a Cone at a point (${err.message ?? err})`); return null; }
      if ( cast?.regionId ) regions.push(cast.regionId);
      if ( !ctx.expect(!!cast?.message && !!cast?.regionId, `${label}: Burning Hands cast, its Cone created`) ) return null;
      await pause(2500);
      const r = await ctx.resolution(cast.message);
      const region = await script(REGION, { region: cast.regionId, token: token.id });
      const taken = (r?.targets ?? []).map(t => t.name);
      ctx.log(`${label}: tilt ${cast.tilt.toFixed(1)}°${cast.held ? " (held)" : ""}, drawn ${cast.drawAngle.toFixed(1)}°, region ${JSON.stringify(region)}, targets ${taken.join(", ") || "none"}`);
      await drop(cast.regionId);
      regions.splice(regions.indexOf(cast.regionId), 1);
      return { ...cast, region, taken };
    };

    ctx.log("1. Bare ground three squares away, on the Lanceur's floor");
    await away(target, 3);
    await away(other, 5);
    const level = await aim("1", centre(3));
    if ( level ) {
      ctx.expect((level.tilt === 0) && !level.held, `the Cone stays level (tilt ${level.tilt})`);
      ctx.expect(!level.region?.flag, "no tilt flag: the region is the level Cone it always was");
      ctx.expect((level.region?.bottom === -5) && (level.region?.top === 10), `the level band, -5 to 10 ft (${level.region?.bottom} to ${level.region?.top})`);
    }

    ctx.log("2. The Cible in a pit two squares away, 7.5 ft down");
    await place(target, c0.x + (2 * g), c0.y, -7.5);
    const pit = await aim("2", centre(2));
    if ( pit ) {
      ctx.expect(Math.abs(pit.tilt + 45) < 0.5, `the Cone tilts down 45° (${pit.tilt.toFixed(1)}°)`);
      ctx.expect(Math.abs((pit.region?.flag?.tilt ?? 0) - pit.tilt) < 1e-6, "its tilt is kept on the region");
      ctx.expect(pit.taken.includes("Cible"), `the Cible in the pit is taken (${pit.taken.join(", ") || "none"})`);
    }

    ctx.log("3. The Cible straight below, next to the Lanceur, 10 ft down");
    await place(target, c0.x + g, c0.y, -10);
    const below = await aim("3", centre(1));
    if ( below ) {
      ctx.expect(below.held && (below.tilt === -60), `aimed 76° down, the Cone is held at 60° (${below.tilt}°, held ${below.held})`);
      ctx.expect(below.taken.includes("Cible"), `the Cible below is still taken (${below.taken.join(", ") || "none"})`);
    }

    ctx.log("4. The Cible flying 10 ft up two squares away; the Cible voisine on the ground, in the widened drawing");
    await place(target, c0.x + (2 * g), c0.y, 10);
    await place(other, c0.x + (2 * g), c0.y + g, 0);
    const up = await aim("4", centre(2), other);
    if ( up ) {
      ctx.expect(Math.abs(up.tilt - 53.13) < 0.5, `the Cone tilts up 53° (${up.tilt.toFixed(1)}°)`);
      ctx.expect(Math.abs((up.region?.angle ?? 0) - 96.38) < 0.5, `its drawing is widened to 96° (${up.region?.angle})`);
      ctx.expect(Math.abs((up.region?.flag?.angle ?? 0) - 53.13) < 0.1, "its true opening (53°) is kept on the region");
      ctx.expect(up.taken.includes("Cible"), `the flyer is taken (${up.taken.join(", ") || "none"})`);
      ctx.expect(up.region?.holds === true, "the Cible voisine stands inside the widened drawing and the band");
      ctx.expect(!up.taken.includes("Cible voisine"), "outside the true cone, the Cible voisine is spared");
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
