/**
 * Heroes of Faerun F8, Holy Star of Mystra, the cover, « Arène des sorts »: the Cible shoots Fire Bolt at the Lanceur (the bearer).
 * The mote gives "at least Three-Quarters Cover" (`coverFloor`): the stronger of that and the calculated cover.
 *  1. no mote: no cover, the AC of the sheet;
 *  2. mote, nothing in the way: Three-Quarters Cover, the AC +5 counted ONCE (dnd5e already holds it in the sheet's AC);
 *  3. mote, a creature between them (the calculation says Half Cover): Three-Quarters, not Half (a cover LOWER than the floor is raised);
 *  4. mote, a solid wall between them (the calculation says Total Cover): Total Cover wins, the attack cannot be made;
 *  5. mote, then Half or Total Cover put by hand on the bearer: the strongest cover status is the one used (Three-Quarters, Total);
 *  6. the mote gone (concentration ended): no cover again.
 * Puts back: slots, lent items, effects, positions, hit points, walls, statuses.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { setSlots } from "../lib/arcana.mjs";
import { hasHeroes, pause } from "../lib/faerun-f3.mjs";
import { script } from "../lib/faerun-f8.mjs";
import { lendStar, clearStar, castStar } from "../lib/faerun-f8-star.mjs";

const MODULE_ID = "dnd5e-combat";
const PHB = "Compendium.dnd-players-handbook.spells.Item.";

export default {
  name: "faerun F8 — Holy Star of Mystra: Three-Quarters Cover is a floor, a creature or a wall can only raise it",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const bearer = await ctx.token("Lanceur");
    const foe = await ctx.token("Cible");
    const between = await ctx.token("Cible voisine");
    const g = await ctx.gridSize();
    const setting = await ctx.engine("setting", { key: "cover", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "cover", value: setting.before }).catch(() => {}));
    const hp0 = await ctx.hp(bearer);
    ctx.restore(() => ctx.setHp(bearer, hp0));
    const home = await ctx.position(between);
    ctx.restore(() => ctx.call("move-token", { tokenId: between.id, x: home.x, y: home.y, elevation: home.elevation }).catch(() => {}));
    const b = await ctx.position(bearer);
    await setSlots(ctx, bearer, { spell8: 6 });
    const star = await lendStar(ctx, bearer);
    ctx.restore(() => clearStar(ctx, bearer, star).catch(() => {}));
    const bolt = await ctx.ensureItem(foe, `${PHB}phbsplFireBolt00`, { system: { method: "atwill" } });
    const sheetAc = () => script(ctx, `return canvas.tokens.get(args.t).actor.system.attributes.ac.value;`, { t: bearer.id });
    const status = (statusId, active) => ctx.call("set-status", { tokenId: bearer.id, statusId, active }).then(() => pause(600));
    ctx.restore(async () => { for ( const s of ["coverHalf", "coverTotal"] ) await status(s, false).catch(() => {}); });
    const computed = () => ctx.engine("cover", { attackerId: foe.id, targetId: bearer.id, itemId: bolt });
    const park = (token, dx) => ctx.call("move-token", { tokenId: token.id, x: b.x + (dx * g), y: b.y, elevation: b.elevation ?? 0 }).then(() => pause(800));
    async function shoot(label) {
      await ctx.setHp(bearer, hp0);
      await ctx.engine("rigD20", { face: 10, count: 2 });
      const used = await ctx.use({ tokenId: foe.id, itemId: bolt, activityType: "attack", targetTokenIds: [bearer.id] });
      const r = await ctx.settle(used.usageMessageId, { timeoutMs: 40000 }).catch(() => null);
      const t = r?.targets?.[0] ?? {};
      ctx.log(`${label}: verdict AC ${t.ac}, cover ${t.cover?.degree ?? "none"}${t.cover?.manual ? " (condition)" : ""}, ${t.hit ? "hit" : `miss (${t.reason ?? "roll"})`}`);
      await ctx.setHp(bearer, hp0);
      return t;
    }

    // 1. No mote.
    const baseAc = await sheetAc();
    let c = await computed();
    ctx.expect(!c || c.degree === "none", `no mote, nothing in the way: no cover (${JSON.stringify(c)})`);
    let shot = await shoot("no mote");
    ctx.expect(shot.ac === baseAc, `... the attack is judged against the sheet's AC (${baseAc}, ${shot.ac})`);

    // 1 bis. Without the mote, a creature between them is Half Cover (the baseline the floor will raise).
    await park(between, 2);
    c = await computed();
    ctx.expect(c?.degree === "half", `no mote, a creature between them: Half Cover calculated (${JSON.stringify(c)})`);
    await park(between, 20);

    // 2. The mote, nothing in the way.
    await castStar(ctx, bearer, star, { target: null });
    await pause(1500);
    // dnd5e does not put the effect's cover status in the sheet's AC here: the Core adds the bonus itself (`inAc` 0, checked below).
    ctx.log(`sheet AC with the mote: ${await sheetAc()} (base ${baseAc})`);
    c = await computed();
    ctx.expect(c?.degree === "threeQuarters", `with the mote, no obstacle: Three-Quarters Cover (${JSON.stringify(c)})`);
    shot = await shoot("mote");
    ctx.expect(shot.cover?.degree === "threeQuarters" && shot.ac === baseAc + 5, `... the AC is ${baseAc} + 5 = ${baseAc + 5}, counted once (${shot.ac})`);

    // 3. A creature between them: the calculation says Half Cover, the floor raises it.
    await park(between, 2);
    c = await computed();
    ctx.expect(c?.degree === "threeQuarters", `a creature between them (Half Cover calculated): Three-Quarters, the floor raises it (${JSON.stringify(c)})`);
    shot = await shoot("creature between");
    ctx.expect(shot.ac === baseAc + 5, `... the AC is ${baseAc + 5} (${shot.ac})`);

    // 4. A solid wall between them: Total Cover is stronger than the floor.
    const x = b.x + (3 * g);
    const created = await ctx.call("create-walls", { walls: [{ c: [x, b.y - (4 * g), x, b.y + (5 * g)].map(Math.round), sight: 0, light: 0, sound: 0 }] });
    const wallId = (created?.walls ?? []).map(w => w.id ?? w._id).find(Boolean);
    if ( !wallId ) throw new Error(`wall not created (${JSON.stringify(created).slice(0, 200)})`);
    let walled = true;
    const unwall = async () => { if ( walled ) { walled = false; await ctx.call("delete-scene-object", { type: "Wall", objectId: wallId }).catch(() => {}); await pause(800); } };
    ctx.restore(unwall);
    await pause(800);
    await ctx.call("update-scene-object", { type: "Wall", objectId: wallId, data: { [`flags.${MODULE_ID}.grateMode`]: "solid" } });
    await pause(600);
    c = await computed();
    ctx.expect(c?.degree === "total", `a solid wall between them: Total Cover wins over the floor (${JSON.stringify(c)})`);
    shot = await shoot("wall");
    ctx.expect(shot.hit === false && shot.reason === "cover", `... the attack cannot be made (${shot.reason})`);
    await unwall();

    // 5. Conditions set by hand next to the mote: the mote stays a floor, a stronger hand-set cover is the one used.
    await park(between, 20);
    await status("coverHalf", true);
    c = await computed();
    ctx.expect(c?.degree === "threeQuarters", `Half Cover by hand beside the mote: the stronger of the two statuses, Three-Quarters (${JSON.stringify(c)})`);
    await status("coverHalf", false);
    await status("coverTotal", true);
    c = await computed();
    ctx.expect(c?.degree === "total", `Total Cover put by hand beside the mote: Total Cover (${JSON.stringify(c)})`);
    await status("coverTotal", false);

    // 6. The mote gone.
    await clearStar(ctx, bearer, star);
    await pause(1500);
    c = await computed();
    ctx.expect(!c || c.degree === "none", `the concentration ended: no cover left (${JSON.stringify(c)})`);
    ctx.expect((await sheetAc()) === baseAc, `... and the sheet's AC is back (${await sheetAc()})`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
