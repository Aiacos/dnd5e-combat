/**
 * Issue #416, and plan 2 of issue #380: while the "Show area heights" key is held, each area placed from an activity shows its name
 * above its drawing and two numbers in each square of its drawing: the top and the bottom of its true column at the square's centre,
 * counted from the floor of the level shown, in whole feet. The key itself is a manual step; this scenario reads what the drawing
 * uses (`areaHeightLabels()` of ui/area-heights.mjs, imported in the GM's client). In the "Arène des sorts", far from every token, the
 * Lanceur's areas are created as regions of its spells (the engine gives them their height band, as for an area made by the
 * connector):
 *  1. Fireball (a Sphere, the Lanceur on the ground): its centre square +20 / −20; three squares off (15 ft), +13 / −13 (13.23 exact).
 *  2. Burning Hands (a Cone, its point at 2.5 ft): the square right after its point, +5 / 0.
 *  3. Moonbeam (a Cylinder as high as its activity says): every square from 0 to that height.
 *  4. Fireball created and read with the `volumes` setting off: no height band, the name says "no height limit".
 *  5. A Moonbeam hidden by the GM: its name label says it is hidden.
 *  6. A region drawn by the GM (no activity): nothing.
 *  7. The key is not consumed. 8. The name sits above the drawing, and says nothing more (no pointer, no band sentence).
 * Reading the labels writes nothing. Regions and the `volumes` setting are put back.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const SPELLS = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Creates one region of the Lanceur's spell (or a bare GM region without `item`), centred on a square. Returns its id. */
const CREATE = `
const token = canvas.scene.tokens.get(args.token);
const grid = canvas.scene.grid;
const px = grid.size / grid.distance;
const cx = (args.col + 0.5) * grid.size, cy = (args.row + 0.5) * grid.size;
let flags = {}, name = "GM region", shape = { type: "rectangle", x: cx - grid.size, y: cy - grid.size, width: 2 * grid.size, height: 2 * grid.size };
if ( args.item ) {
  const item = token.actor.items.get(args.item);
  const activity = item.system.activities.find(a => a.target?.template?.type);
  const t = activity.target.template;
  name = item.name + " [" + game.user.name + "]";
  flags = { dnd5e: { activity: activity.uuid, item: item.uuid, origin: token.uuid } };
  const size = Number(t.size) * px;
  shape = t.type === "cone"
    ? { type: "cone", x: cx, y: cy, rotation: 0, radius: size, angle: CONFIG.MeasuredTemplate.defaults.angle }
    : { type: "circle", x: cx, y: cy, radius: size };
}
const [region] = await canvas.scene.createEmbeddedDocuments("Region", [{ name, color: game.user.color, shapes: [shape],
  hidden: !!args.hidden, levels: canvas.level ? [canvas.level.id] : [], visibility: CONST.REGION_VISIBILITY.ALWAYS,
  highlightMode: "coverage", flags }]);
return region.id;
`;

/** The labels as the drawing would show them, the localized fixed texts, and whether reading them changed any region. */
const READ = `
const mod = await import(foundry.utils.getRoute("modules/dnd5e-combat/scripts/ui/area-heights.mjs"));
const stamp = () => JSON.stringify(canvas.scene.regions.map(r => [r.id, r._stats?.modifiedTime ?? null]));
const before = stamp();
const labels = mod.areaHeightLabels();
const binding = game.keybindings.actions.get("dnd5e-combat.areaHeights");
const consumed = { down: binding?.onDown?.({}) ?? null, up: binding?.onUp?.({}) ?? null };
const bands = Object.fromEntries(canvas.scene.regions.map(r => [r.id, { bottom: r._source.elevation.bottom, top: r._source.elevation.top }]));
return { labels, bands, consumed, unchanged: stamp() === before, size: canvas.scene.grid.size,
  noLimit: game.i18n.localize("DND5ECOMBAT.HauteurZones.NoLimit"),
  sphereSuffix: game.i18n.localize("DND5ECOMBAT.HauteurZones.Sphere").split("{top}").pop().trim(), hidden: game.i18n.localize("DND5ECOMBAT.HauteurZones.Hidden") };
`;

export default {
  name: "zone-hauteur-etiquettes — while a key is held, each area shows how high and how low it reaches (#416)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Lanceur") ) { ctx.log("Lanceur required (tools/arene-sorts.mjs): not applicable"); return; }
    const caster = await ctx.token("Lanceur");
    const script = (code, args) => ctx.call("run-script", { code, ...(args ? { args } : {}) }).then(r => r?.result);
    const regions = [];
    ctx.restore(async () => { for ( const id of regions.splice(0) ) await ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {}); });
    const volumes = await ctx.engine("setting", { key: "volumes", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "volumes", value: volumes.before }).catch(() => {}));
    const { data: c0 } = await ctx.call("get-scene-object", { type: "Token", objectId: caster.id });
    ctx.restore(() => ctx.call("move-token", { tokenId: caster.id, x: c0.x, y: c0.y, elevation: c0.elevation ?? 0 }));
    if ( (c0.elevation ?? 0) !== 0 ) await ctx.call("move-token", { tokenId: caster.id, elevation: 0 });

    const fireball = await ctx.ensureItem(caster, `${SPELLS}phbsplFireball00`);
    const hands = await ctx.ensureItem(caster, `${SPELLS}phbsplBurningHan`);
    const moonbeam = await ctx.ensureItem(caster, `${SPELLS}phbsplMoonbeam00`);
    const create = async args => { const id = await script(CREATE, { token: caster.id, ...args }); if ( id ) regions.push(id); return id; };

    // Far from the tokens (columns 2–14 and 35): nobody stands in these areas.
    const ball = await create({ item: fireball, col: 22, row: 5 });
    const cone = await create({ item: hands, col: 20, row: 12 });
    const beam = await create({ item: moonbeam, col: 28, row: 5 });
    const hidden = await create({ item: moonbeam, col: 17, row: 17, hidden: true });
    const gm = await create({ col: 33, row: 3 });
    await pause(1500);
    // The Moonbeam's height is its activity's (the installed data), not a number written here.
    const beamHeight = await script("return canvas.scene.tokens.get(args.token).actor.items.get(args.item).system.activities"
      + ".find(a => a.target?.template?.type).target.template.height;", { token: caster.id, item: moonbeam });
    if ( !ctx.expect([ball, cone, beam, hidden, gm].every(Boolean), "the five regions are created") ) return;

    let read;
    try { read = await script(READ); }
    catch ( err ) { ctx.expect(false, `the label hook answers (ui/area-heights.mjs: ${err.message ?? err})`); return; }
    // 4. With the `volumes` setting off, an area gets no band and the engine judges it with no height limit: so does its label.
    await ctx.engine("setting", { key: "volumes", value: false });
    await pause(300);
    const open = await create({ item: fireball, col: 28, row: 14 });
    await pause(2000);
    const off = await script(READ);
    await ctx.engine("setting", { key: "volumes", value: true });

    const labelOf = (id, from=read) => from?.labels?.find(l => l.id === id) ?? null;
    const of = (id, from=read) => labelOf(id, from)?.lines?.join(" | ") ?? null;
    const size = read?.size ?? 0;
    const num = t => ((t === null) || (t === undefined) ? NaN : Number(String(t).replace("−", "-").replace(",", ".")));
    const square = (id, col, row, from=read) => (labelOf(id, from)?.cells ?? [])
      .find(c => (Math.abs(c.x - ((col + 0.5) * size)) < 1) && (Math.abs(c.y - ((row + 0.5) * size)) < 1)) ?? null;
    const pair = c => (c ? `${c.top} / ${c.bottom}` : "no square");
    for ( const [label, id] of [["Fireball", ball], ["Burning Hands", cone], ["Moonbeam", beam], ["hidden Moonbeam", hidden], ["GM region", gm]] ) {
      ctx.log(`${label}: ${of(id)}, ${labelOf(id)?.cells?.length ?? 0} squares`);
    }
    const centre = square(ball, 22, 5), off3 = square(ball, 25, 5), after = square(cone, 21, 12);
    ctx.log(`Fireball centre ${pair(centre)}, 15 ft off ${pair(off3)}; Burning Hands after its point ${pair(after)}`);
    ctx.expect(num(centre?.top) === 20 && num(centre?.bottom) === -20, `1. Fireball: its centre square +20 / −20 (${pair(centre)})`);
    ctx.expect(num(off3?.top) === 13 && num(off3?.bottom) === -13, `1. Fireball: 15 ft off its centre, +13 / −13, whole feet (${pair(off3)})`);
    ctx.expect(num(after?.top) === 5 && after?.bottom === "0", `2. Burning Hands: the square after its point, +5 / 0 (${pair(after)})`);
    const beams = labelOf(beam)?.cells ?? [];
    ctx.expect(beams.length > 0 && beams.every(c => (num(c.top) === Math.round(beamHeight)) && (c.bottom === "0")),
      `3. Moonbeam: every square from 0 to +${beamHeight}, its activity's height (${beams.length} squares, e.g. ${pair(beams[0])})`);
    // Foundry may still give the region a floor (its bottom) without a top: then its squares give that bottom only; never a ball.
    const band = off?.bands?.[open] ?? {};
    const openCells = labelOf(open, off)?.cells ?? [];
    const expected = ((band.bottom ?? null) === null) && ((band.top ?? null) === null) ? (of(open, off) ?? "").includes(read.noLimit)
      : ((band.top ?? null) === null) ? openCells.every(c => (c.top === null) && (num(c.bottom) === Math.round(band.bottom))) : false;
    ctx.log(`no band, volumes off: ${of(open, off)}, ${pair(openCells[0])}`);
    ctx.expect(!!open && expected, `4. an area without a height band of its own, volumes off: the band as stored ${JSON.stringify(band)}`);
    ctx.expect(!!of(hidden)?.includes(read.hidden), `5. a hidden area, for the GM: "${read.hidden}" (${of(hidden)})`);
    ctx.expect(labelOf(gm) === null, `6. a region drawn by the GM gets nothing (${of(gm)})`);
    ctx.expect(read.unchanged === true, "reading the labels changes no region");
    ctx.expect(read.consumed.down === false && read.consumed.up === false,
      `7. the key is not consumed: the other bindings on H still get it (onDown ${read.consumed.down}, onUp ${read.consumed.up})`);
    const ballLabel = labelOf(ball);
    ctx.expect(!!ballLabel && (ballLabel.y < ((5 + 0.5) * size) - (3 * size)), `8. the name sits above the drawing (y ${ballLabel?.y})`);
    ctx.expect(!!ballLabel && (ballLabel.lines.length === 1) && !/\d/.test(ballLabel.lines[0]), `8. the name says nothing more (${of(ball)})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
