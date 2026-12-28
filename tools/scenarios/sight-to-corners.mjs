/**
 * Core#493, the target's side (DMG 2024, line of sight on a grid): a clear line to any part of the target's space is enough, even when a
 * darkness or a fog covers its centre. Same temporary lit scene as `sight-from-corners`, squares of 100 px; Hunger of Hadar (20 ft) centred
 * on (2000, 2000), Fog Cloud (20 ft) on (2000, 3200). Tokens, by the top-left corner of their square:
 *  a. « Rim » (2300, 2100), centre inside the darkness, east corners outside, and « Lit », 65 ft away in the light: each sees the other;
 *     one Fire Bolt each way: neither Advantage nor Disadvantage;
 *  b. « Deep », fully inside: Lit does not see it;
 *  c. « Out », fully outside: seen, as before;
 *  d. « Large » (2 × 2 squares), centre inside, one corner of its space outside: Lit sees it;
 *  e. « FogRim », centre in the fog, east corners outside, and « FogDeep », fully in the fog, against « Watch », an enemy in the light: Hide
 *     is refused to FogRim only; Hidden, FogRim can be found by sight (Search, passive Perception), FogDeep cannot. Rim, Hidden on the rim
 *     of the darkness: found by sight too, its corner being in the light;
 *  f. « RimB », on another side of the same darkness: Rim and RimB, both centres covered and no clear line, do not see each other;
 *  g. a wall between Rim's centre and its east corners: those corners do not count, Lit does not see it;
 *  h. two short walls in front of FogRim's east corners, a gap in front of its centre: every line is stopped, by a wall or by the fog. Not
 *     seen, and the player's screen says so (the core, which knows no fog, would draw it through the gap).
 *  i. the player's screen follows at once a target that moves, a light that goes out and an area that ends: no answer is kept too long.
 * Player's client (« claude player », owner of the observers): the same verdicts, Rim and FogRim drawn without « Heard, not seen ».
 * The time of the sight tests is logged, not judged. Everything is put back by deleting the scene and the actors.
 */
import { HADAR, SETUP, CLEANUP, RULES, SEARCH, COST, SCREEN } from "./sight-from-corners.mjs";

const FOG = "Compendium.dnd-players-handbook.spells.Item.phbsplFogCloud00";
const FIRE_BOLT = "Compendium.dnd-players-handbook.spells.Item.phbsplFireBolt00";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const SQUARES = { Caster: [1200, 3000], Fogger: [1200, 3400], Rim: [2300, 2100], RimB: [2100, 1600], Deep: [2100, 2000], Out: [2600, 1500],
  Large: [2000, 2200], Lit: [3600, 2100], FogRim: [2300, 3300], FogDeep: [2100, 3200], Watch: [3600, 3300] };
const HOSTILE = ["Caster", "Fogger", "Lit", "Watch"];
const OWNED = ["Rim", "RimB", "Lit", "Watch"];

/** Can this creature Hide, and is it still Hidden? `dc`: give it the engine's Hide effect first; `clear`: take the effect away after. */
const HIDING = `
  const H = await import("/modules/dnd5e-combat/scripts/adapter/vision/hide.mjs");
  const doc = canvas.scene.tokens.get(args.id);
  if ( args.dc ) await doc.actor.createEmbeddedDocuments("ActiveEffect", [H.hiddenEffectData(args.dc, "Hidden (scenario)")]);
  await new Promise(r => setTimeout(r, args.dc ? 2500 : 0));
  const effects = H.hiddenEffectsOf(doc.actor).map(e => e.id);
  const seeing = (H.enemiesSeeing(doc) ?? []).map(t => t.name);
  if ( args.clear && effects.length ) await doc.actor.deleteEmbeddedDocuments("ActiveEffect", effects);
  return { hidden: effects.length > 0, seeing };`;

/** What the player's screen shows of a target, without asking for a refresh: up to 6 s for it to become one of `wanted`. */
const FOLLOW = `
  const target = canvas.tokens.get(args.target);
  let shown = null;
  for ( const stop = Date.now() + 6000; Date.now() < stop; await new Promise(r => setTimeout(r, 200)) ) {
    shown = (await game.modules.get("dnd5e-combat").api.mcp.screenHere({ targetIds: [args.target] })).tokens[0]?.shown ?? null;
    if ( target && args.wanted.includes(shown) ) break;
  }
  return shown;`;

export default {
  name: "a clear line to one corner of the target's space is enough to see it, on the rim of a darkness or a fog (GM and player)",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
    for ( const [key, value] of [["stealthRules", "2024"], ["passivePerception", "auto"], ["visionCones", false]] ) {
      const before = (await ctx.engine("setting", { key }))?.now;
      ctx.restore(() => ctx.engine("setting", { key, value: before }));
      await ctx.engine("setting", { key, value });
    }
    const setup = await gm(SETUP, { squares: SQUARES, owned: OWNED, hostile: HOSTILE });
    if ( !ctx.expect(setup?.tokens?.Lit, `temporary scene and its creatures ready (${setup?.error ?? "ok"})`) ) return;
    ctx.restore(() => gm(CLEANUP, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));
    const t = setup.tokens;
    const pair = (a, b) => [t[a].id, t[b].id];
    // [observer, target, seen once the areas are there]
    const EXPECTED = [["Rim", "Lit", true], ["Lit", "Rim", true], ["Lit", "Deep", false], ["Lit", "Out", true], ["Lit", "Large", true],
      ["Rim", "RimB", false], ["RimB", "Rim", false], ["Watch", "FogRim", true], ["Watch", "FogDeep", false]];
    const pairs = EXPECTED.map(([a, b]) => pair(a, b));
    const check = (rows, who) => rows.forEach((r, i) => {
      ctx.log(`  ${r.pair}: sees ${r.sees}, point ${r.point} [${r.blocked.join(", ")}]`);
      ctx.expect(r.sees === EXPECTED[i][2], `${who}: ${r.pair}: ${EXPECTED[i][2] ? "seen" : "not seen"}`);
    });

    const before = await gm(RULES, { pairs });
    ctx.expect(before.every(r => r.sees === true), "no area: every observer sees its target");
    ctx.log(`cost without any area (µs per call): ${JSON.stringify(await gm(COST, { pairs: [["none", ...pair("Lit", "Out")]] }))}`);

    const cast = async (caster, uuid, y, type, name) => {
      const itemId = await ctx.ensureItem(t[caster], uuid, { system: { method: "atwill" } });
      const used = await ctx.use({ tokenId: t[caster].id, itemId, activityType: type, area: { shape: "circle", x: 2000, y, radius: 400 } });
      return ctx.expect(used.used && !!used.regionId, `${name} placed`) && used.regionId;
    };
    const darkness = await cast("Caster", HADAR, 2000, "utility", "Hunger of Hadar");
    if ( !darkness ) return;
    await pause(1500);
    ctx.log(`cost with the darkness (µs per call): ${JSON.stringify(await gm(COST, { pairs: [["centre clear", ...pair("Lit", "Out")],
      ["observer on the rim", ...pair("Rim", "Lit")], ["target on the rim", ...pair("Lit", "Rim")], ["target fully inside", ...pair("Lit", "Deep")],
      ["observer fully inside", ...pair("Deep", "Lit")], ["both centres covered", ...pair("Rim", "RimB")]] }))}`);
    const fogType = "utility";
    if ( !(await cast("Fogger", FOG, 3200, fogType, "Fog Cloud")) ) return;
    await pause(1500);

    check(await gm(RULES, { pairs }), "GM");
    check(await ctx.asPlayer(RULES, { pairs }), "player");

    // The player's screen. « veiled »: drawn as seen, but its centre is under the core's own veil of the darkness, so only the part outside
    // it shows; a fog has no such veil.
    const drawn = ["seen", "veiled"];
    for ( const [a, b, sees] of [["Lit", "Rim", true], ["Watch", "FogRim", true], ["Lit", "Deep", false], ["Watch", "FogDeep", false]] ) {
      const told = await ctx.asPlayer(SCREEN, { observer: t[a].id, target: t[b].id });
      ctx.log(`  player's screen, ${a} → ${b}: ${JSON.stringify(told)}`);
      ctx.expect(sees ? (drawn.includes(told.shown) && !told.marks) : ((told.shown === "heard") && (told.marks === 1)),
        `player's screen, ${a} → ${b}: ${sees ? "drawn as seen, no mark" : "« Heard, not seen »"} (${told.shown})`);
    }

    // One attack each way: sight gives neither Advantage nor Disadvantage.
    for ( const [a, b] of [["Rim", "Lit"], ["Lit", "Rim"]] ) {
      const itemId = await ctx.ensureItem(t[a], FIRE_BOLT, { system: { method: "atwill" } });
      const since = await ctx.lastMessageId();
      await ctx.use({ tokenId: t[a].id, itemId, activityType: "attack", targetTokenIds: [t[b].id] });
      let card = null;
      for ( const stop = Date.now() + 15000; !card && (Date.now() < stop); await pause(500) ) card = (await ctx.messagesSince(since)).find(m => m.type === "attack");
      const roll = card && await gm(`const r = game.messages.get(args.id).rolls[0];
        return { advantage: !!r.hasAdvantage, disadvantage: !!r.hasDisadvantage };`, { id: card.id });
      ctx.log(`  attack ${a} → ${b}: ${JSON.stringify(roll)}`);
      ctx.expect(!!roll && !roll.advantage && !roll.disadvantage, `${a} attacks ${b}: neither Advantage nor Disadvantage`);
    }

    // e. Hiding on the rim of the fog.
    const rim = await gm(HIDING, { id: t.FogRim.id }), deep = await gm(HIDING, { id: t.FogDeep.id });
    ctx.log(`  enemies seeing: FogRim ${JSON.stringify(rim.seeing)}, FogDeep ${JSON.stringify(deep.seeing)}`);
    ctx.expect(rim.seeing.includes("Watch"), "FogRim: an enemy sees it, Hide is refused (forceable)");
    ctx.expect(!deep.seeing.length, "FogDeep: no enemy sees it, it may Hide");
    // DC out of reach of the passive Perceptions: the Hide holds, what sight alone would allow is read.
    for ( const [who, observer, can] of [["FogRim", "Watch", true], ["FogDeep", "Watch", false], ["Rim", "Lit", true], ["Deep", "Lit", false]] ) {
      const kept = await gm(HIDING, { id: t[who].id, dc: 40 });
      const [sighting] = await gm(SEARCH.replace(/for \( let i[^\n]*\n/, ""), { pairs: [pair(observer, who)] });
      const [seen] = await gm(RULES, { pairs: [pair(observer, who)] });
      ctx.log(`  ${who} Hidden (DC 40), ${observer}: ${JSON.stringify(sighting)}`);
      ctx.expect(kept.hidden && (seen.sees === false), `${who} Hidden, DC 40: not noticed, not seen by ${observer}`);
      ctx.expect((sighting.seeable === can) && !sighting.sensed, `${who} Hidden: ${observer} ${can ? "could" : "could not"} find it by sight (Search)`);
      await gm(HIDING, { id: t[who].id, clear: true });
    }
    // DC 5: passive Perception finds the one whose space shows.
    for ( const [who, stays] of [["FogRim", false], ["FogDeep", true]] ) {
      const state = await gm(HIDING, { id: t[who].id, dc: 5, clear: true });
      ctx.expect(state.hidden === stays, `${who} Hidden, DC 5: ${stays ? "stays Hidden" : "noticed by passive Perception"}`);
    }

    // g. A wall between Rim's centre and its east corners.
    const wall = await gm(`const [w] = await canvas.scene.createEmbeddedDocuments("Wall", [{ c: [2370, 1900, 2370, 2400] }]);
      await new Promise(r => setTimeout(r, 1000)); return w.id;`);
    const [walled] = await gm(RULES, { pairs: [pair("Lit", "Rim")] });
    ctx.expect(walled.sees === false, "a wall through the target's space: its corners beyond it do not count");
    await gm("await canvas.scene.deleteEmbeddedDocuments('Wall', [args.id]); return true;", { id: wall });

    // h. Walls in front of the corners that show, the fog behind the gap (they let sound through).
    await gm(`await canvas.scene.createEmbeddedDocuments("Wall", [[3280, 3335], [3365, 3420]].map(([a, b]) => ({ c: [2400, a, 2400, b], sound: 0 })));
      await new Promise(r => setTimeout(r, 1000)); return true;`);
    const [gap] = await ctx.asPlayer(RULES, { pairs: [pair("Watch", "FogRim")] });
    const told = await ctx.asPlayer(SCREEN, { observer: t.Watch.id, target: t.FogRim.id });
    ctx.log(`  walls in front of FogRim's corners: sees ${gap.sees}, screen ${JSON.stringify(told)}`);
    ctx.expect(gap.sees === false, "walls before the corners, fog before the centre: not seen");
    ctx.expect((told.shown === "heard") && (told.marks === 1), `the player's screen agrees: « Heard, not seen » (${told.shown})`);

    // i. The screen follows what changes.
    await ctx.asPlayer(SCREEN, { observer: t.Lit.id, target: t.Rim.id });
    const move = (x, y) => gm("await canvas.scene.tokens.get(args.id).update({ x: args.x, y: args.y }, { animate: false, teleport: true }); return true;",
      { id: t.Rim.id, x, y });
    const light = on => gm("await canvas.scene.update({ environment: { darknessLevel: args.on ? 0 : 1, globalLight: { enabled: args.on } } }); return true;", { on });
    for ( const [what, change, wanted] of [
      ["Rim moves inside the darkness", () => move(1900, 1900), ["heard"]],
      ["Rim comes back to the rim", () => move(...SQUARES.Rim), drawn],
      ["the scene goes dark", () => light(false), ["heard"]],
      ["the scene is lit again", () => light(true), drawn],
      ["Rim moves inside again", () => move(1900, 1900), ["heard"]],
      ["the darkness ends", () => gm("await canvas.scene.regions.get(args.id).delete(); return true;", { id: darkness }), ["seen"]]
    ] ) {
      await change();
      const shown = await ctx.asPlayer(FOLLOW, { target: t.Rim.id, wanted });
      ctx.expect(wanted.includes(shown), `player's screen, ${what}: ${wanted.join(" or ")} (${shown})`);
    }
  }
};
