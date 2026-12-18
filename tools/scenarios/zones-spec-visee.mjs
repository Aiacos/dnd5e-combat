/**
 * Areas spec (prive/specs/AREAS.md): giving up an aimed area, and using again a spell whose area can be moved, in the "Arène des
 * sorts", out of combat. The core's region placement waits for a mouse click; the scenario only reads that it is open, then closes it
 * the way Escape does (`canvas.regions._onDismissKey`).
 *  1. AOE-17: the Lanceur uses Burning Hands (a cone of range Self) asking for its area: the engine's aiming opens; Escape gives up:
 *     no usage card, no 1st-level slot spent, no area left on the scene.
 *  2. AOE-100: Moonbeam is cast; used again while its area is on the scene, the engine opens the placement that moves the area instead
 *     of casting: no usage card, no 2nd-level slot spent; Escape gives up and the area stays where it was.
 * Regions, concentration, spell slots and the lent spells are put back.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const SPELLS = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Casts Moonbeam with no placement, then creates its region as dnd5e's placement does. */
const CAST = `
const token = canvas.scene.tokens.get(args.token);
const activity = token.actor.items.get(args.item).system.activities.find(a => a.target?.template?.type);
const results = await activity.use({ consume: false, create: { measuredTemplate: false }, subsequentActions: false,
  "dnd5e-combat": { confirmed: true, autoReact: "none", areaPlaced: true } }, { configure: false }, {});
const [region] = await canvas.scene.createEmbeddedDocuments("Region", [{ name: activity.item.name + " [" + game.user.name + "]",
  color: game.user.color, shapes: [{ type: "circle", x: args.x, y: args.y, radius: args.radius }], restriction: { enabled: true, type: "move" },
  levels: canvas.level ? [canvas.level.id] : [], visibility: CONST.REGION_VISIBILITY.ALWAYS, highlightMode: "coverage",
  flags: { dnd5e: { activity: activity.uuid, item: activity.item.uuid, origin: token.uuid } } }]);
return { message: results?.message?.id ?? null, region: region.id };
`;
/** Uses the activity as the sheet does (the area asked for, not confirmed), without the usage window; does not wait for the mouse. */
const USE = `
const activity = canvas.scene.tokens.get(args.token).actor.items.get(args.item).system.activities.find(a => a.target?.template?.type);
activity.use({ create: { measuredTemplate: true } }, { configure: false }, {});
for ( let i = 0; i < 20 && !canvas.regions._placementContext; i++ ) await new Promise(r => setTimeout(r, 150));
return !!canvas.regions._placementContext;
`;
const ESCAPE = `
canvas.regions._onDismissKey(new KeyboardEvent("keydown", { key: "Escape" }));
await new Promise(r => setTimeout(r, 500));
return !canvas.regions._placementContext;
`;
const SLOTS = "return foundry.utils.deepClone(canvas.scene.tokens.get(args.token).actor.system.spells);";
const CENTRE = "const s = canvas.scene.regions.get(args.region)?.shapes?.[0]; return s ? { x: Math.round(s.x), y: Math.round(s.y) } : null;";
const REGIONS = "return canvas.scene.regions.filter(r => r.getFlag('dnd5e', 'item') === args.item).map(r => r.id);";

export default {
  name: "areas spec — Escape gives up an aimed area; using Moonbeam again moves its area",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Lanceur", "Cible"];
    const { tokens } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    const [caster, target] = await Promise.all(names.map(n => ctx.token(n)));
    const g = await ctx.gridSize();
    const script = (code, args) => ctx.call("run-script", { code, ...(args ? { args } : {}) }).then(r => r?.result);
    const regions = [];
    const slots0 = await script(SLOTS, { token: caster.id });
    ctx.restore(async () => {
      await script(ESCAPE).catch(() => {});
      for ( const id of regions.splice(0) ) await ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});
      await ctx.removeEffectsNamed(caster, /concentr/i).catch(() => {});
      const back = Object.fromEntries(Object.entries(slots0 ?? {}).filter(([, s]) => s && ("value" in s)).map(([k, s]) => [`system.spells.${k}.value`, s.value]));
      await script("await canvas.scene.tokens.get(args.token).actor.update(args.data); return true;", { token: caster.id, data: back }).catch(() => {});
    });
    const hands = await ctx.ensureItem(caster, `${SPELLS}phbsplBurningHan`);
    const moonbeam = await ctx.ensureItem(caster, `${SPELLS}phbsplMoonbeam00`);

    // 1. AOE-17: Burning Hands aimed, then Escape.
    let since = await ctx.lastMessageId();
    const handsUuid = await script("return canvas.scene.tokens.get(args.token).actor.items.get(args.item).uuid;", { token: caster.id, item: hands });
    const opened = await script(USE, { token: caster.id, item: hands });
    if ( !opened ) await script(ESCAPE).catch(() => {});
    if ( !ctx.expect(opened === true, "Burning Hands used with its area: the aiming opens") ) return;
    ctx.expect(await script(ESCAPE), "Escape closes the aiming");
    await pause(1500);
    let cards = (await ctx.messagesSince(since)).filter(m => m.flags?.dnd5e?.activity || m.flags?.dnd5e?.item);
    ctx.expect(cards.length === 0, `given up: no usage card (${cards.length})`);
    let slots = await script(SLOTS, { token: caster.id });
    ctx.expect(slots?.spell1?.value === slots0?.spell1?.value, `given up: no 1st-level slot spent (${slots0?.spell1?.value} → ${slots?.spell1?.value})`);
    const left = await script(REGIONS, { item: handsUuid });
    ctx.expect((left ?? []).length === 0, `given up: no Burning Hands area on the scene (${(left ?? []).length})`);

    // 2. AOE-100: Moonbeam cast, then used again.
    const box = await ctx.box(target);
    const at = { x: box.x + (g / 2), y: box.y + (g / 2) };
    const cast = await script(CAST, { token: caster.id, item: moonbeam, x: at.x, y: at.y, radius: g });
    if ( cast?.region ) regions.push(cast.region);
    if ( !ctx.expect(!!cast?.message && !!cast?.region, `Moonbeam cast over the Cible (${JSON.stringify(cast)})`) ) return;
    await ctx.settle(cast.message).catch(() => null);
    await pause(800);
    const before = await script(SLOTS, { token: caster.id });
    since = await ctx.lastMessageId();
    const again = await script(USE, { token: caster.id, item: moonbeam });
    if ( !again ) await script(ESCAPE).catch(() => {});
    ctx.expect(again === true, "Moonbeam used again while its area is there: the placement that moves the area opens");
    await pause(1000);
    cards = (await ctx.messagesSince(since)).filter(m => m.flags?.dnd5e?.activity || m.flags?.dnd5e?.item);
    ctx.expect(cards.length === 0, `no new casting: no usage card (${cards.length})`);
    slots = await script(SLOTS, { token: caster.id });
    ctx.expect(slots?.spell2?.value === before?.spell2?.value, `no 2nd-level slot spent (${before?.spell2?.value} → ${slots?.spell2?.value})`);
    if ( again ) ctx.expect(await script(ESCAPE), "Escape closes the placement");
    await pause(800);
    const centre = await script(CENTRE, { region: cast.region });
    ctx.expect(centre?.x === Math.round(at.x) && centre?.y === Math.round(at.y), `given up: the area stays (${JSON.stringify(centre)})`);
  }
};
