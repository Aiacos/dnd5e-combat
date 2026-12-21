/**
 * Issue #318 (Aiacos): Truesight (or Devil's Sight) shorter than Darkvision. The token keeps dnd5e's `darkvision` vision mode, grey for
 * its whole radius; the Core now keeps in colour the inner disc where the shorter colour sense reaches (core/vision/light.mjs `colourCore`,
 * the darkvision background shader of ui/perception.mjs). A temporary dark scene of red / green / blue stripes, made the active scene
 * so the player client shows it, and three NPCs owned by « claude player »: A (left), B (50 ft to its right, so B's 40 ft disc
 * covers the right edge of A's colour disc), C (far right, for Devil's Sight). Colour is read on screen (widest gap between the colour
 * channels; a grey pixel has none). GM client:
 *  1. A with Truesight 15 + Darkvision 40: mode `darkvision`, range 40; its vision source carries the colour core
 *     (15 ft + external radius) / (40 ft + external radius); colour at 5 ft, grey at 30 ft;
 *  2. B with Darkvision 40 alone: colour core 0, grey at 5 ft (the core's darkvision, unchanged);
 *  3. B with Truesight 30 alone: mode `dasTruesight`, colour at 5 ft; then back to Darkvision 40;
 * Player client (« claude player », owner of A, B, C):
 *  4. A selected: colour at 5 ft, grey at 30 ft;
 *  5. B selected: grey at 5 ft;
 *  6. A and B selected: colour at 5 ft left of A (outside B's disc), the same on its right (inside B's disc), grey at 5 ft from B;
 *  7. none selected (the player sees through every owned token): the same as 6;
 *  8. C (no sense until now) with Devil's Sight (120 ft) + Darkvision 150: colour at 60 ft, grey at 135 ft;
 * GM client again, while the player keeps A selected:
 *  9. the GM selects B: grey at 5 ft from B — the player's selection does not reach the GM's screen.
 * Put back: the active and viewed scene, the temporary scene and actors (player side: its selection, by the scene's deletion).
 */
const LOOK = `
  const { tokens: wanted, ranges, scale=0.5, focus, points, capture=false } = args;
  for ( const [id, senses] of Object.entries(ranges ?? {}) ) {
    const actor = canvas.tokens.get(id)?.actor;
    await actor.update({ "system.attributes.senses.ranges": { darkvision: null, blindsight: null, tremorsense: null, truesight: null,
      ...senses } });
  }
  for ( let i = 0; (i < 40) && !(canvas.ready && canvas.tokens.get(focus)); i++ ) await new Promise(r => setTimeout(r, 150));
  await new Promise(r => setTimeout(r, 600));
  canvas.tokens.releaseAll();
  for ( const id of wanted ) canvas.tokens.get(id)?.control({ releaseOthers: false });
  canvas.perception.update({ initializeVision: true, refreshVision: true, refreshLighting: true }, true);
  await new Promise(r => setTimeout(r, 1200));
  const centre = canvas.tokens.get(focus).center;
  canvas.pan({ x: centre.x, y: centre.y, scale });
  await new Promise(r => setTimeout(r, 700));
  const renderer = canvas.app.renderer;
  renderer.render(canvas.app.stage);
  const gl = renderer.gl;
  const res = renderer.resolution;
  const buf = new Uint8Array(4);
  const out = {};
  for ( const [label, { token, feet }] of Object.entries(points) ) {
    const c = canvas.tokens.get(token).center;
    let best = 0;
    for ( const dy of [-30, 0, 30] ) {
      const p = canvas.stage.worldTransform.apply({ x: c.x + (feet / 5) * 100, y: c.y + dy });
      gl.readPixels(Math.round(p.x * res), renderer.height - Math.round(p.y * res), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      best = Math.max(best, Math.max(buf[0], buf[1], buf[2]) - Math.min(buf[0], buf[1], buf[2]));
    }
    out[label] = best;
  }
  const image = capture ? renderer.view.toDataURL("image/png") : null;
  const sources = {};
  for ( const id of wanted ) {
    const t = canvas.tokens.get(id);
    const u = t.vision?.layers?.background?.shader?.uniforms ?? {};
    sources[t.name] = { mode: t.vision?.visionMode?.id ?? null, range: t.document.sight.range, core: ("colourCore" in u) ? u.colourCore : null,
      expected: t.getLightRadius(15) / t.getLightRadius(40) };
  }
  return { user: game.user.name, controlled: canvas.tokens.controlled.map(t => t.name), sources, at: out, image };`;

import { writeFileSync } from "node:fs";
import { join } from "node:path";

const COLOUR = 40;

/** With DAS_CAPTURE_DIR set, a screen of the client is written there (a picture for a report); the result loses its image. */
function keep(r, name) {
  const dir = process.env.DAS_CAPTURE_DIR;
  if ( dir && r?.image ) writeFileSync(join(dir, `${name}.png`), Buffer.from(r.image.split(",")[1], "base64"));
  if ( r ) delete r.image;
  return r;
}
const GREY = 12;

export default {
  name: "issue #318: Truesight shorter than Darkvision keeps its disc in colour (GM and player)",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;

    const setup = await gm(`
      const TEST = { "dnd5e-combat": { test: true } };
      const previous = { viewed: canvas.scene?.id ?? null, active: game.scenes.active?.id ?? null };
      const player = game.users.getName("claude player");
      if ( !player ) return { error: "no « claude player » user" };
      const scene = await Scene.create({ name: "DAS colour core (test)", width: 6000, height: 3000, padding: 0,
        grid: { size: 100, distance: 5, units: "ft" }, tokenVision: true, fog: { exploration: false },
        environment: { darknessLevel: 1, globalLight: { enabled: false } }, flags: TEST });
      const colors = ["#ff0000", "#00ff00", "#0000ff"];
      await scene.createEmbeddedDocuments("Drawing", Array.from({ length: 60 }, (_, i) => ({ x: i * 100, y: 0,
        shape: { type: "r", width: 100, height: 3000 }, fillType: 1, fillColor: colors[i % 3], fillAlpha: 1, strokeWidth: 0 })));
      const ownership = { default: 0, [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER };
      const make = name => Actor.implementation.create({ name, type: "npc", img: "icons/svg/mystery-man.svg", ownership, flags: TEST });
      const actors = [await make("DAS colour A"), await make("DAS colour B"), await make("DAS colour C")];
      await actors[2].createEmbeddedDocuments("Item", [{ name: "Devil's Sight", type: "feat", system: { identifier: "devils-sight" } }]);
      const tokens = await scene.createEmbeddedDocuments("Token", actors.map((a, i) => ({ name: a.name, actorId: a.id, actorLink: true,
        x: [1000, 2000, 4500][i], y: 1500, sight: { enabled: true } })));
      await scene.activate();
      await scene.view();
      for ( let i = 0; (i < 40) && !(canvas.ready && (canvas.scene?.id === scene.id)); i++ ) await new Promise(r => setTimeout(r, 150));
      // By actor, not by position: the server returns a batch in the order its ids were drawn, not the order asked (Foundry 14.371).
      const of = i => tokens.find(t => t.actorId === actors[i].id)?.id ?? null;
      return { previous, scene: scene.id, actors: actors.map(a => a.id), A: of(0), B: of(1), C: of(2) };`);
    if ( !ctx.expect(setup?.A, `temporary scene, stripes and three owned viewers ready (${setup?.error ?? "ok"})`) ) return;
    ctx.restore(() => gm(`
      if ( args.previous.active ) await game.scenes.get(args.previous.active)?.activate();
      if ( args.previous.viewed ) await game.scenes.get(args.previous.viewed)?.view();
      await game.scenes.get(args.scene)?.delete();
      await Actor.implementation.deleteDocuments(args.actors.filter(id => game.actors.get(id)));
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));
    const { A, B, C } = setup;
    const asGm = args => gm(LOOK, args);
    const asPlayer = args => ctx.asPlayer(LOOK, args);
    const show = r => JSON.stringify(r);

    // 1. GM, A with Truesight 15 + Darkvision 40.
    let r = await asGm({ tokens: [A], focus: A, ranges: { [A]: { truesight: 15, darkvision: 40 }, [B]: { darkvision: 40 },
      [C]: {} }, points: { a5: { token: A, feet: -5 }, a30: { token: A, feet: -30 } } });
    const a = r?.sources?.["DAS colour A"];
    ctx.expect(a?.mode === "darkvision" && a.range === 40, `GM: darkvision mode kept for the whole 40 ft (${show(r)})`);
    ctx.expect((typeof a?.core === "number") && (Math.abs(a.core - a.expected) < 0.001),
      `GM: A's vision source carries the colour core of Truesight 15 ft (${a?.core} for ${a?.expected})`);
    ctx.expect((r?.at.a5 > COLOUR) && (r.at.a30 < GREY), `GM: colour at 5 ft, grey at 30 ft (${show(r?.at)})`);

    // 2. GM, B with Darkvision alone.
    r = await asGm({ tokens: [B], focus: B, points: { b5: { token: B, feet: 5 } } });
    ctx.expect(r?.sources?.["DAS colour B"]?.core === 0 && r.at.b5 < GREY, `GM: Darkvision alone, no colour core, grey at 5 ft (${show(r)})`);

    // 3. GM, B with Truesight alone, then back.
    r = await asGm({ tokens: [B], focus: B, ranges: { [B]: { truesight: 30 } }, points: { b5: { token: B, feet: 5 } } });
    ctx.expect(r?.sources?.["DAS colour B"]?.mode === "dasTruesight" && r.at.b5 > COLOUR,
      `GM: Truesight alone, its own field in colour (${show(r)})`);
    await asGm({ tokens: [], focus: B, ranges: { [B]: { darkvision: 40 } }, points: {} });

    // 4. Player, A selected.
    r = keep(await asPlayer({ tokens: [A], focus: A, scale: 0.4, capture: true,
      points: { a5: { token: A, feet: -5 }, a30: { token: A, feet: -30 }, a12right: { token: A, feet: 12 } } }), "issue-318-joueur-A");
    const alone = r?.at.a12right;
    ctx.expect(r?.user === "claude player" && r.controlled?.length === 1, `player client, A selected (${show(r?.controlled)})`);
    ctx.expect((r?.at.a5 > COLOUR) && (r.at.a30 < GREY) && (Math.abs((r.sources["DAS colour A"]?.core ?? 0) - a.expected) < 0.001),
      `player, A: colour at 5 ft, grey at 30 ft (${show(r)})`);

    // 5. Player, B selected.
    r = await asPlayer({ tokens: [B], focus: B, points: { b5: { token: B, feet: 5 } } });
    ctx.expect(r?.at.b5 < GREY, `player, B (Darkvision alone): grey at 5 ft (${show(r)})`);

    // 6. Player, A and B selected.
    const both = { a5left: { token: A, feet: -5 }, a12right: { token: A, feet: 12 }, b5: { token: B, feet: 5 } };
    r = keep(await asPlayer({ tokens: [A, B], focus: A, scale: 0.4, points: both, capture: true }), "issue-318-joueur-A-et-B");
    ctx.log(`player, A + B selected: ${show(r)}`);
    ctx.expect((r?.at.a5left > COLOUR) && (r.at.b5 < GREY), `player, A + B: colour by A, grey by B (${show(r?.at)})`);
    ctx.expect(r?.at.a12right > COLOUR,
      `player, A + B: A's colour disc stays in colour where B's disc covers it (${r?.at.a12right}; A alone: ${alone})`);

    // 7. Player, nothing selected: every owned token.
    r = await asPlayer({ tokens: [], focus: A, scale: 0.4, points: both });
    ctx.log(`player, nothing selected: ${show(r)}`);
    ctx.expect((r?.at.a5left > COLOUR) && (r.at.a12right > COLOUR) && (r.at.b5 < GREY),
      `player, nothing selected: the same as A + B (${show(r?.at)})`);

    // 8. Player, C with Devil's Sight 120 + Darkvision 150.
    r = keep(await asPlayer({ tokens: [C], focus: C, scale: 0.2, ranges: { [C]: { darkvision: 150 } }, capture: true,
      points: { c60: { token: C, feet: 60 }, c135: { token: C, feet: 135 } } }), "issue-318-joueur-C-vision-du-diable");
    const c = r?.sources?.["DAS colour C"];
    ctx.expect(c?.mode === "darkvision" && (c.core > 0.75) && (c.core < 0.85) && (r.at.c60 > COLOUR) && (r.at.c135 < GREY),
      `player, Devil's Sight 120 ft inside Darkvision 150 ft: colour at 60 ft, grey at 135 ft (${show(r)})`);

    // 9. The player keeps A; the GM selects B.
    await asPlayer({ tokens: [A], focus: A, points: {} });
    r = await asGm({ tokens: [B], focus: B, points: { b5: { token: B, feet: 5 } } });
    ctx.expect(r?.at.b5 < GREY && r.controlled?.length === 1, `GM selects B while the player holds A: grey at 5 ft from B (${show(r)})`);
  }
};
