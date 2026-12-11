/**
 * Vision spec (prive/specs/VISION.md) — the engine's light judgement and who sees, in the « Arène de la vision » (`node tools/arene-vision.mjs`
 * first). Read through `api.mcp.visionMatrix` (rules only: `sees`, and `light.level`, the light at the target as the observer perceives it:
 * 0 dark, 1 dim, 2 bright).
 *  1. VIS-05, §16.48 — twilight: with `twilightDarkness` at 0 the arena's bright global light counts as dim for the engine (light level 1 at
 *     the Cible au loin), yet the Humain still sees it; at 1 (never twilight) the level is bright again.
 *  2. VIS-11, §184 — a game « Adjust darkness » region around the Cible dans le noir: before it, bright there; inside it, dark (the Humain
 *     no longer sees it, the Rôdeur elfe does with Darkvision); the Cible au loin, outside, stays bright.
 *  3. VIS-29 — the Rôdeur elfe's token with its own vision switched off still sees: the Cible au loin, and the Cible dans le noir within its
 *     Darkvision.
 *  4. VIS-40 — the scene's padding: the Humain moved into it (column 1) sees nothing of the map on screen (the core leaves the padding out,
 *     canvas/groups/visibility.mjs), while the engine's rules still say it sees (logged: the sentence of VIS-40 is to be corrected);
 *     back on the map, it sees again.
 * Settings, region, token vision and position restored.
 */
import { ARENE_VISION } from "../lib/stages.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const LIGHT = { DARK: 0, DIM: 1, BRIGHT: 2 };

export default {
  name: "vision-lumiere-regles — twilight, Adjust darkness regions, a token without its own vision, the scene padding (Vision spec)",
  scene: ARENE_VISION.name,

  async run(ctx) {
    const names = ["Humain", "Rôdeur elfe", "Cible au loin", "Cible dans le noir"];
    const t = {};
    for ( const name of names ) t[name] = await ctx.token(name);
    const grid = await ctx.gridSize();
    const { sceneId } = await ctx.scene();
    /** The rules row for one observer and one target. */
    const row = async (observer, target) => (await ctx.engine("visionMatrix", { observerIds: [t[observer].id], targetIds: [t[target].id], screen: false })).rows[0];
    const twilight = (await ctx.engine("setting", { key: "twilightDarkness" })).now;
    ctx.restore(() => ctx.engine("setting", { key: "twilightDarkness", value: twilight }));

    // 1. Twilight.
    await ctx.engine("setting", { key: "twilightDarkness", value: 1 });
    await pause(500);
    let r = await row("Humain", "Cible au loin");
    ctx.expect(r?.rules.light.level === LIGHT.BRIGHT, `no twilight (threshold 1): bright light at the Cible au loin (level ${r?.rules.light.level})`);
    await ctx.engine("setting", { key: "twilightDarkness", value: 0 });
    await pause(500);
    r = await row("Humain", "Cible au loin");
    ctx.expect(r?.rules.light.level === LIGHT.DIM, `twilight (threshold 0): the same global light counts as dim for the engine (level ${r?.rules.light.level})`);
    ctx.expect(r?.rules.sees === true, "twilight: the Humain still sees the Cible au loin (sight follows the lights the game draws)");
    await ctx.engine("setting", { key: "twilightDarkness", value: 1 });
    await pause(500);

    // 2. An « Adjust darkness » region (no spell), as `vision-tenebres` places it.
    const before = await row("Humain", "Cible dans le noir");
    ctx.expect(before?.rules.light.level === LIGHT.BRIGHT && before.rules.sees, `before the region: bright at the Cible dans le noir, seen (level ${before?.rules.light.level})`);
    const [dx, dy, dw, dh] = ARENE_VISION.dark;
    const night = await ctx.call("create-region", { sceneId, name: "Darkness (vision-lumiere-regles)", color: "#000000",
      shapes: [{ type: "rectangle", x: dx * grid, y: dy * grid, width: dw * grid, height: dh * grid }],
      behaviors: [{ type: "adjustDarknessLevel", name: "Darkness", system: { mode: 0, modifier: 1 } }] });
    const nightId = night?.id ?? night?.regionId ?? night?.region?.id;
    ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: nightId }).catch(() => {}));
    if ( !ctx.expect(!!nightId, "Adjust darkness region placed") ) return;
    await pause(2000);
    const inside = await row("Humain", "Cible dans le noir");
    ctx.expect(inside?.rules.light.level === LIGHT.DARK, `inside the region: dark at the Cible dans le noir (level ${inside?.rules.light.level})`);
    ctx.expect(inside?.rules.sees === false, "inside the region: the Humain (no Darkvision) does not see the Cible dans le noir");
    const elf = await row("Rôdeur elfe", "Cible dans le noir");
    ctx.expect(elf?.rules.sees === true, "inside the region: the Rôdeur elfe sees it with Darkvision");
    const outside = await row("Humain", "Cible au loin");
    ctx.expect(outside?.rules.light.level === LIGHT.BRIGHT, `outside the region: still bright at the Cible au loin (level ${outside?.rules.light.level})`);

    // 3. The Rôdeur elfe's token vision switched off.
    const ranger = t["Rôdeur elfe"];
    const { data: tok } = await ctx.call("get-scene-object", { type: "Token", objectId: ranger.id });
    const sight = tok?.sight?.enabled ?? true;
    ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: ranger.id, data: { "sight.enabled": sight } }).catch(() => {}));
    await ctx.call("update-scene-object", { type: "Token", objectId: ranger.id, data: { "sight.enabled": false } });
    await pause(1500);
    const far = await row("Rôdeur elfe", "Cible au loin");
    ctx.expect(far?.rules.sees === true, "token vision off: the Rôdeur elfe still sees the Cible au loin");
    const dark = await row("Rôdeur elfe", "Cible dans le noir");
    ctx.expect(dark?.rules.sees === true, `token vision off: the Rôdeur elfe still sees the Cible dans le noir, Darkvision from its sheet (${dark?.rules.distance} ft)`);
    await ctx.call("update-scene-object", { type: "Token", objectId: ranger.id, data: { "sight.enabled": sight } });
    await ctx.call("delete-scene-object", { type: "Region", objectId: nightId }).catch(() => {});
    await pause(1500);

    // 4. The padding.
    const human = t["Humain"];
    const [hx, hy] = ARENE_VISION.tokens["Humain"];
    ctx.restore(() => ctx.call("move-token", { tokenId: human.id, x: hx * grid, y: hy * grid, elevation: 0 }).catch(() => {}));
    await ctx.call("move-token", { tokenId: human.id, x: 1 * grid, y: hy * grid, elevation: 0 });
    await pause(1500);
    const padded = (await ctx.engine("visionMatrix", { observerIds: [human.id], targetIds: [t["Cible au loin"].id], screen: true })).rows[0];
    ctx.log(`  in the padding: rules ${padded?.rules.sees ? "see" : "do not see"} the Cible au loin (${padded?.rules.distance} ft), screen ${padded?.screen}`);
    ctx.expect(padded?.screen === "hidden", `in the padding: on screen the Humain sees nothing of the map (screen: ${padded?.screen})`);
    await ctx.call("move-token", { tokenId: human.id, x: hx * grid, y: hy * grid, elevation: 0 });
    await pause(1500);
    const back = await row("Humain", "Cible au loin");
    ctx.expect(back?.rules.sees === true, "back on the map: the Humain sees the Cible au loin again");
  }
};
