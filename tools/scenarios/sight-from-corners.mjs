/**
 * Line of sight from the corners of the observer's space (Vaen, Discord, 2026-12-28; DMG 2024, line of sight on a grid): one clear line
 * from a corner is enough, even when the darkness covers the centre of the token. A temporary lit scene of its own; an NPC casts Hunger
 * of Hadar (20 ft) centred on (2000, 2000), squares of 100 px. Observers and targets, by the top-left corner of their square:
 *  a. « Rim » (2300, 2100): centre inside the sphere, east corners outside — sees « Lit », 65 ft away, clear of the sphere;
 *  b. « Clear » (2400, 2100), one square further, same line — sees it, before and after the fix;
 *  c. « Deep » (2100, 2000), fully inside — blind;
 *  d. « Dark », a target inside, and « Rim » as a target, looked at from « Watcher », outside: « Dark » is not seen, « Rim » is,
 *     by its corner outside (the target's side has its own scenario: sight-to-corners);
 *  e. « Large » (2 × 2 squares, 2000, 2200): centre inside, the corners of the whole space outside — sees « Lit »;
 *  f. a wall between Rim's centre and its east corners: those corners are not usable, blind again;
 *  g. Rim Searches a creature it could see from its corner (`sightingOf`), and may see the ground there (`canSeePoint`).
 * Player's client (« claude player », owner of the observers): the same verdicts, and no « Heard, not seen » mark on a target seen.
 * The time of the sight tests is logged, not judged. Everything is put back by deleting the scene and the actors.
 */
export const HADAR = "Compendium.dnd-players-handbook.spells.Item.phbsplHungerofHa";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const SQUARES = { Caster: [1200, 3200], Rim: [2300, 2100], Clear: [2400, 2100], Deep: [2100, 2000], Large: [2000, 2200], Lit: [3600, 2100],
  Dark: [1900, 1900], Watcher: [3600, 1700] };
const OWNED = ["Rim", "Clear", "Deep", "Large"];

export const SETUP = `
  const TEST = { "dnd5e-combat": { test: true } };
  const previous = { viewed: canvas.scene?.id ?? null, active: game.scenes.active?.id ?? null };
  const player = game.users.getName("claude player");
  if ( !player ) return { error: "no « claude player » user" };
  const scene = await Scene.create({ name: "DAS sight from corners (test)", width: 5000, height: 4000, padding: 0,
    grid: { size: 100, distance: 5, units: "ft" }, tokenVision: true, fog: { exploration: false },
    environment: { darknessLevel: 0, globalLight: { enabled: true, bright: true } }, flags: TEST });
  const actors = {}, tokens = {};
  for ( const [name, [x, y]] of Object.entries(args.squares) ) {
    const owned = args.owned.includes(name);
    const actor = await Actor.implementation.create({ name: "DAS sight " + name, type: "npc", img: "icons/svg/mystery-man.svg", flags: TEST,
      system: { attributes: { hp: { value: 50, max: 50 } }, traits: { size: name === "Large" ? "lg" : "med" } },
      ownership: owned ? { default: 0, [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } : { default: 0 } });
    actors[name] = actor.id;
    const size = name === "Large" ? 2 : 1;
    const [token] = await scene.createEmbeddedDocuments("Token", [{ name, actorId: actor.id, actorLink: true, x, y, width: size, height: size,
      disposition: (args.hostile?.includes(name) ?? !owned) ? -1 : 1, sight: { enabled: true } }]);
    tokens[name] = { id: token.id, actorId: actor.id, name };
  }
  await scene.activate();
  await scene.view();
  for ( let i = 0; (i < 60) && !(canvas.ready && (canvas.scene?.id === scene.id)); i++ ) await new Promise(r => setTimeout(r, 150));
  return { previous, scene: scene.id, actors, tokens };`;

export const CLEANUP = `
  if ( args.previous.active ) await game.scenes.get(args.previous.active)?.activate();
  if ( args.previous.viewed ) await game.scenes.get(args.previous.viewed)?.view();
  await game.scenes.get(args.scene)?.delete();
  await Actor.implementation.deleteDocuments(Object.values(args.actors).filter(id => game.actors.get(id)));
  return true;`;

/** The rules' verdicts on this client: canSee of each pair, what Search perceives, a point of the ground. */
export const RULES = `
  const V = await import("/modules/dnd5e-combat/scripts/adapter/vision/vision.mjs");
  for ( let i = 0; (i < 60) && !(canvas.ready && canvas.tokens.get(args.pairs[0][0])); i++ ) await new Promise(r => setTimeout(r, 150));
  const doc = id => canvas.scene.tokens.get(id);
  return args.pairs.map(([a, b]) => {
    const blocked = V.blockedBetween(doc(a), doc(b));
    const { x, y } = doc(b).object.center;
    return { pair: doc(a).name + " → " + doc(b).name, sees: V.canSee(doc(a), doc(b)),
      point: V.canSeePoint(doc(a), { x, y, elevation: 0 }), blocked: Object.keys(blocked).filter(k => blocked[k]) };
  });`;

/** What a Search (and passive Perception) would allow against the target while it is Invisible, as a hidden creature is. */
export const SEARCH = `
  const S = await import("/modules/dnd5e-combat/scripts/adapter/vision/search.mjs");
  const doc = id => canvas.scene.tokens.get(id);
  for ( let i = 0; (i < 40) && !doc(args.pairs[0][1]).actor.statuses.has("invisible"); i++ ) await new Promise(r => setTimeout(r, 150));
  return args.pairs.map(([a, b]) => ({ name: doc(a).name, ...S.sightingOf(doc(a), doc(b)) }));`;

/** N sight tests of one pair, in microseconds per call (best of five runs). */
export const COST = `
  const V = await import("/modules/dnd5e-combat/scripts/adapter/vision/vision.mjs");
  const doc = id => canvas.scene.tokens.get(id);
  const N = 2000, out = {};
  for ( const [label, a, b] of args.pairs ) {
    for ( const fn of ["blockedBetween", "canSee"] ) {
      let best = Infinity;
      for ( let run = 0; run < 5; run++ ) {
        const t0 = performance.now();
        for ( let i = 0; i < N; i++ ) V[fn](doc(a), doc(b));
        best = Math.min(best, performance.now() - t0);
      }
      out[label + " " + fn] = Math.round((best / N) * 10000) / 10;
    }
  }
  return out;`;

/** What this client draws of the target for one selected observer, and the « Heard, not seen » marks near the target. */
export const SCREEN = `
  const [observer, target] = [canvas.tokens.get(args.observer), canvas.tokens.get(args.target)];
  observer.control({ releaseOthers: true });
  canvas.perception.update({ initializeVision: true, refreshVision: true }, true);
  await new Promise(r => setTimeout(r, 1500));
  const shown = await game.modules.get("dnd5e-combat").api.mcp.screenHere({ targetIds: [args.target] });
  const text = game.i18n.localize("DND5ECOMBAT.Vision.Entendu");
  let marks = 0;
  const walk = node => { for ( const child of node.children ?? [] ) {
    if ( (child.text === text) && (Math.hypot(child.parent.x - target.x, child.parent.y - target.y) < 60) ) marks++;
    walk(child);
  } };
  walk(canvas.interface);
  return { user: game.user.name, shown: shown.tokens[0]?.shown ?? null, marks };`;

export default {
  name: "a clear line from one corner of the observer's space is enough to see, on the rim of a darkness (GM and player)",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
    const setup = await gm(SETUP, { squares: SQUARES, owned: OWNED });
    if ( !ctx.expect(setup?.tokens?.Lit, `temporary scene and its creatures ready (${setup?.error ?? "ok"})`) ) return;
    ctx.restore(() => gm(CLEANUP, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));
    const t = setup.tokens;
    const pair = (a, b) => [t[a].id, t[b].id];
    const PAIRS = [pair("Rim", "Lit"), pair("Clear", "Lit"), pair("Deep", "Lit"), pair("Large", "Lit"), pair("Clear", "Dark"),
      pair("Watcher", "Dark"), pair("Watcher", "Rim")];
    const show = rows => rows.forEach(r => ctx.log(`  ${r.pair}: sees ${r.sees}, point ${r.point} [${r.blocked.join(", ")}]`));
    const byPair = rows => Object.fromEntries(rows.map(r => [r.pair, r]));

    // Without the sphere, everybody sees everybody: the witness.
    const before = await gm(RULES, { pairs: PAIRS });
    ctx.expect(before.every(r => r.sees === true), "no darkness: every observer sees its target");
    ctx.log(`cost without any area (µs per call): ${JSON.stringify(await gm(COST, { pairs: [["clear", ...pair("Clear", "Lit")]] }))}`);

    // Hunger of Hadar, cast by the NPC.
    const hadar = await ctx.ensureItem(t.Caster, HADAR, { system: { method: "atwill" } });
    const cast = await ctx.use({ tokenId: t.Caster.id, itemId: hadar, activityType: "utility", area: { shape: "circle", x: 2000, y: 2000, radius: 400 } });
    if ( !ctx.expect(cast.used && !!cast.regionId, "Hunger of Hadar placed") ) return;
    await pause(2000);

    const check = (rows, who) => {
      show(rows);
      const v = byPair(rows);
      for ( const [name, label] of [["Rim", "centre inside the rim, a corner outside"], ["Clear", "one square further"], ["Large", "Large, centre inside, a corner of its space outside"]] ) {
        const r = v[`${name} → Lit`];
        ctx.expect(r.sees === true, `${who}: ${label}: sees the lit target`);
        ctx.expect(r.point === true, `${who}: ${label}: sees the ground there`);
      }
      ctx.expect(v["Deep → Lit"].sees === false, `${who}: fully inside the darkness: blind`);
      ctx.expect((v["Clear → Dark"].sees === false) && (v["Watcher → Dark"].sees === false), `${who}: a target inside the darkness: not seen from outside`);
      ctx.expect(v["Watcher → Rim"].sees === true, `${who}: a target whose centre is in the darkness, a corner of its space outside: seen`);
    };
    check(await gm(RULES, { pairs: PAIRS }), "GM");
    ctx.log(`cost with the sphere (µs per call): ${JSON.stringify(await gm(COST, { pairs: [["clear", ...pair("Clear", "Lit")],
      ["rim", ...pair("Rim", "Lit")], ["deep", ...pair("Deep", "Lit")]] }))}`);

    // The player's client: the same rules, and what it is told about the target.
    check(await ctx.asPlayer(RULES, { pairs: PAIRS }), "player");
    const told = {};
    for ( const name of ["Rim", "Clear", "Deep"] ) {
      told[name] = await ctx.asPlayer(SCREEN, { observer: t[name].id, target: t.Lit.id });
      ctx.log(`  player's screen, ${name} → Lit: ${JSON.stringify(told[name])}`);
    }
    ctx.expect((told.Rim.shown !== "hidden") && !told.Rim.marks, `player, on the rim: the target is drawn, without « Heard, not seen » (${told.Rim.shown})`);
    ctx.expect((told.Clear.shown === "seen") && !told.Clear.marks, "player, one square further: the target is drawn plainly");
    ctx.expect((told.Deep.shown === "heard") && (told.Deep.marks === 1), "player, fully inside: « Heard, not seen » stays");

    // The target Invisible, as a hidden creature is: who could find it by sight?
    const invisible = on => gm("await game.actors.get(args.id).toggleStatusEffect('invisible', { active: args.on }); await new Promise(r => setTimeout(r, 700)); return true;",
      { id: t.Lit.actorId, on });
    await invisible(true);
    const searchPairs = { pairs: ["Rim", "Clear", "Large", "Deep"].map(name => pair(name, "Lit")) };
    for ( const [who, rows] of [["GM", await gm(SEARCH, searchPairs)], ["player", await ctx.asPlayer(SEARCH, searchPairs)]] ) {
      ctx.log(`  ${who}, Search: ${JSON.stringify(rows)}`);
      for ( const row of rows ) {
        const can = row.name !== "Deep";
        ctx.expect((row.sensed === false) && (row.seeable === can), `${who}: ${row.name} ${can ? "could" : "could not"} find the hidden target by sight`);
      }
    }
    await invisible(false);

    // A wall between the centre of Rim and its east corners: the creature's eyes cannot be beyond it.
    const wall = await gm(`const [w] = await canvas.scene.createEmbeddedDocuments("Wall", [{ c: [2370, 1500, 2370, 2700] }]);
      await new Promise(r => setTimeout(r, 1000)); return w.id;`);
    const walled = byPair(await gm(RULES, { pairs: [pair("Rim", "Lit")] }))["Rim → Lit"];
    ctx.expect((walled.sees === false) && (walled.point === false), "a wall through the space: the corners beyond it do not count, blind");
    await gm("await canvas.scene.deleteEmbeddedDocuments('Wall', [args.id]); return true;", { id: wall });
  }
};
