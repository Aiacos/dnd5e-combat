/**
 * Areas as volumes, step 1 (issue #380; draft rows AOE-45 rewritten, AOE-V01, AOE-V02 in prive/specs/AREAS-volumes.draft.md): a Cone
 * is a true cone, its point at the caster's mid-height, aimed level. In the "Arène des sorts", out of combat, the climbing system off
 * (no fall, no landing). The Lanceur casts Burning Hands (a 15-ft Cone, range Self) to its right, the region created as the engine's
 * aim creates it (a core cone from the edge of the caster's space, the core's default angle); only the Cible is in front of it.
 *  1. The Cible flies 6 ft up in the square next to the caster, near the cone's point: above the cone, spared. (Before #380 the Cone
 *     was a flat band 7.5 ft above and below the caster's feet: it was taken.)
 *  2. The same flyer at the cone's far end (third square), where the cone is 15 ft wide: taken.
 *  3. The Cible on the ground in the second square: taken.
 *  4. The Lanceur flies 12 ft up, the Cible on the ground next to it: below the cone, spared (before #380: taken, the band reached
 *     down to 4.5 ft).
 * Positions, elevations, hit points, regions, the climbing setting and the lent spell are put back.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const SPELLS = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Casts the Cone with no placement, then creates its region as the engine's aim does (apex on the caster's right edge). */
const CAST = `
const token = canvas.scene.tokens.get(args.token);
const activity = token.actor.items.get(args.item).system.activities.find(a => a.target?.template?.type === "cone");
const results = await activity.use({ consume: false, create: { measuredTemplate: false }, subsequentActions: false,
  "dnd5e-combat": { confirmed: true, autoReact: "none", areaPlaced: true } }, { configure: false }, {});
const grid = canvas.scene.grid;
const length = Number(activity.target.template.size) * (grid.size / grid.distance);
const x = token.x + (token.width * grid.sizeX), y = token.y + ((token.height * grid.sizeY) / 2);
const [region] = await canvas.scene.createEmbeddedDocuments("Region", [{ name: activity.item.name + " [" + game.user.name + "]",
  color: game.user.color, shapes: [{ type: "cone", x, y, rotation: 0, radius: length, angle: CONFIG.MeasuredTemplate.defaults.angle }],
  restriction: { enabled: true, type: "move" }, levels: canvas.level ? [canvas.level.id] : [], visibility: CONST.REGION_VISIBILITY.ALWAYS,
  highlightMode: "coverage", flags: { dnd5e: { activity: activity.uuid, item: activity.item.uuid, origin: token.uuid } } }]);
return { message: results?.message?.id ?? null, region: region.id };
`;
const BAND = "const r = canvas.scene.regions.get(args.region); return r ? { bottom: r._source.elevation.bottom, top: r._source.elevation.top } : null;";

export default {
  name: "cone-volume — a Cone is a true cone: a flyer near its point is spared, the same flyer at its far end is taken (#380)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Lanceur", "Cible"];
    const { tokens } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    const [caster, target] = await Promise.all(names.map(n => ctx.token(n)));
    const g = await ctx.gridSize();
    const script = (code, args) => ctx.call("run-script", { code, ...(args ? { args } : {}) }).then(r => r?.result);
    const regions = [];
    ctx.restore(async () => { for ( const id of regions.splice(0) ) await ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {}); });

    const climb = await ctx.engine("setting", { key: "climbSystem", value: false });
    ctx.restore(() => ctx.engine("setting", { key: "climbSystem", value: climb.before }).catch(() => {}));
    const volumes = await ctx.engine("setting", { key: "volumes", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "volumes", value: volumes.before }).catch(() => {}));
    const hp0 = await ctx.hp(target);
    ctx.restore(() => ctx.setHp(target, hp0));
    const { data: c0 } = await ctx.call("get-scene-object", { type: "Token", objectId: caster.id });
    const { data: t0 } = await ctx.call("get-scene-object", { type: "Token", objectId: target.id });
    const place = (token, x, y, elevation) => ctx.call("move-token", { tokenId: token.id, x, y, elevation });
    ctx.restore(() => place(target, t0.x, t0.y, t0.elevation ?? 0));
    ctx.restore(() => place(caster, c0.x, c0.y, c0.elevation ?? 0));
    const hands = await ctx.ensureItem(caster, `${SPELLS}phbsplBurningHan`);

    /** Puts the Cible `square` squares to the right of the caster (1 = adjacent) at `elevation`, casts, and says whether it was taken. */
    const cast = async (label, { square, elevation, casterElevation=0 }) => {
      await place(caster, c0.x, c0.y, casterElevation);
      await place(target, c0.x + (square * g), c0.y, elevation);
      await ctx.setHp(target, 200);
      await pause(400);
      const used = await script(CAST, { token: caster.id, item: hands });
      if ( used?.region ) regions.push(used.region);
      if ( !ctx.expect(!!used?.message && !!used?.region, `${label}: Burning Hands cast, its Cone created`) ) return null;
      await pause(2500);
      const r = await ctx.resolution(used.message);
      const band = await script(BAND, { region: used.region });
      const taken = (r?.targets ?? []).some(t => t.name === "Cible");
      ctx.log(`${label}: band ${JSON.stringify(band)}, targets ${(r?.targets ?? []).map(t => t.name).join(", ") || "none"}`);
      await ctx.call("delete-scene-object", { type: "Region", objectId: used.region }).catch(() => {});
      regions.splice(regions.indexOf(used.region), 1);
      return taken;
    };

    // 1. Near the point, 6 ft up: above the cone (half its width there is under 2.5 ft around the caster's mid-height).
    const near = await cast("1. flyer at 6 ft, next to the caster", { square: 1, elevation: 6 });
    ctx.expect(near === false, `a flyer 6 ft up next to the caster is above the cone, spared (taken: ${near})`);
    // 2. The same flyer at the far end, where the cone reaches 7.5 ft around the caster's mid-height.
    const far = await cast("2. flyer at 6 ft, third square", { square: 3, elevation: 6 });
    ctx.expect(far === true, `the same flyer at the cone's far end is taken (taken: ${far})`);
    // 3. On the ground in the middle of the cone.
    const ground = await cast("3. on the ground, second square", { square: 2, elevation: 0 });
    ctx.expect(ground === true, `a creature on the ground in the cone is taken (taken: ${ground})`);
    // 4. The caster 12 ft up, the creature on the ground next to it: below the cone.
    const below = await cast("4. caster 12 ft up, creature on the ground next to it", { square: 1, elevation: 0, casterElevation: 12 });
    ctx.expect(below === false, `a creature on the ground below a flying caster's cone, near its point, is spared (taken: ${below})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
