/**
 * Heroes of Faerun F2, Doomtide (`doomtide`) in the « Arène de la vision »: its Darkness against the senses the engine models.
 * The caster (the Occultiste du diable, lent the spell) casts it over the Cible dans les ténèbres, 15 ft of radius.
 *  - the Humain does not see the Cible inside, nor the one behind; sees the far witness (the Darkness blocks sight);
 *  - the Rôdeur elfe (darkvision, 60 ft) does not see through either: darkvision does not pierce magical Darkness;
 *  - the Occultiste du diable (Devil's Sight) sees inside and behind (the contrary: a sense that does pierce it);
 *  - once the Concentration ends the Darkness is gone: the Humain sees both again.
 */
import { ARENE_VISION } from "../lib/stages.mjs";
import { lend } from "../lib/arcana.mjs";

const HOF = id => `Compendium.dnd-heroes-faerun.options.Item.${id}`;
const pause = ms => new Promise(r => setTimeout(r, ms));
const OBSERVERS = ["Humain", "Rôdeur elfe", "Occultiste du diable"];
const TARGETS = ["Cible dans les ténèbres", "Cible derrière les ténèbres", "Cible au loin"];

export default {
  name: "faerun F2 — Doomtide: the Darkness blocks sight and darkvision, not Devil's Sight; gone with the Concentration",
  scene: ARENE_VISION.name,

  async run(ctx) {
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.options");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun absent: not applicable"); return; }
    const tokens = {};
    for ( const name of [...OBSERVERS, ...TARGETS] ) tokens[name] = await ctx.token(name);
    const warlock = tokens["Occultiste du diable"];
    const grid = await ctx.gridSize();
    ctx.restore(() => ctx.removeEffectsNamed(warlock, /concentr/i));
    const doom = (await lend(ctx, warlock, HOF("hofDoomtide00000"))).itemId;
    const matrix = async () => (await ctx.engine("visionMatrix", { observerIds: OBSERVERS.map(n => tokens[n].id), targetIds: TARGETS.map(n => tokens[n].id) })).rows;
    const sees = (rows, observer, target) => rows.find(r => (r.observer === observer) && (r.target === target))?.rules.sees;

    let rows = await matrix();
    ctx.expect(OBSERVERS.every(o => TARGETS.every(t => sees(rows, o, t) === true)), "before the spell: everyone sees every target");

    const box = await ctx.box(tokens[ARENE_VISION.darknessOn]);
    const centre = { x: box.x + (box.width / 2), y: box.y + (box.height / 2) };
    const used = await ctx.use({ tokenId: warlock.id, itemId: doom, activityType: "save", consume: false, area: { shape: "circle", ...centre, radius: 3 * grid } });
    ctx.expect(used.used && !!used.regionId, "Doomtide placed");
    if ( !used.regionId ) return;
    ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: used.regionId }).catch(() => {}));
    await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
    await pause(2500);
    rows = await matrix();
    for ( const r of rows ) ctx.log(`  ${r.observer} -> ${r.target}: ${r.rules.sees ? "sees" : "does not see"} (zones ${r.rules.blocked.join("+") || "none"}, ${r.rules.distance} ${r.rules.units ?? "ft"})`);
    for ( const o of ["Humain", "Rôdeur elfe"] ) {
      ctx.expect(sees(rows, o, "Cible dans les ténèbres") === false, `${o} does not see the Cible inside the Darkness`);
      ctx.expect(sees(rows, o, "Cible derrière les ténèbres") === false, `${o} does not see the Cible behind the Darkness`);
      ctx.expect(sees(rows, o, "Cible au loin") === true, `${o} still sees the far witness`);
    }
    ctx.expect(sees(rows, "Occultiste du diable", "Cible dans les ténèbres") === true && sees(rows, "Occultiste du diable", "Cible derrière les ténèbres") === true,
      "the Occultiste du diable (Devil's Sight) sees inside and behind");

    // The Concentration ends: the Darkness goes.
    await ctx.removeEffectsNamed(warlock, /concentr/i);
    await pause(4000);
    rows = await matrix();
    ctx.expect(sees(rows, "Humain", "Cible dans les ténèbres") === true && sees(rows, "Humain", "Cible derrière les ténèbres") === true,
      "the Concentration over: the Humain sees both targets again");
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
