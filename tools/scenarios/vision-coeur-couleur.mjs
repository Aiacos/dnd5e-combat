/**
 * Issue #318 (Aiacos): Truesight (or Devil's Sight) shorter than Darkvision. The token keeps dnd5e's `darkvision` vision mode, grey for
 * its whole radius; the Core now keeps in colour the inner disc where the shorter colour sense reaches (core/light.mjs `colourCore`,
 * the darkvision background shader of ui/perception.mjs). On a temporary dark scene of red / green / blue stripes, one NPC with sight:
 *  1. Truesight 15 ft + Darkvision 40 ft: vision mode `darkvision`, range 40; the background shader of its vision source carries the
 *     colour core, (15 ft + external radius) / (40 ft + external radius); on screen, colour at 5 ft, grey at 30 ft;
 *  2. Darkvision 30 ft alone: colour core 0, grey at 5 ft (the core's darkvision, unchanged);
 *  3. Truesight 30 ft alone: vision mode `dasTruesight` (the field of view of 0.288), colour at 5 ft;
 *  4. back to Truesight 15 + Darkvision 40, then Truesight removed: the colour core goes back to 0.
 * Put back: the scene viewed before, the temporary scene and actor.
 */
export default {
  name: "issue #318: Truesight shorter than Darkvision keeps its disc in colour",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;

    const setup = await gm(`
      const TEST = { "dnd5e-combat": { test: true } };
      const previous = canvas.scene?.id ?? null;
      const scene = await Scene.create({ name: "DAS colour core (test)", width: 3000, height: 3000, padding: 0,
        grid: { size: 100, distance: 5, units: "ft" }, tokenVision: true, fog: { exploration: false },
        environment: { darknessLevel: 1, globalLight: { enabled: false } }, flags: TEST });
      const colors = ["#ff0000", "#00ff00", "#0000ff"];
      await scene.createEmbeddedDocuments("Drawing", Array.from({ length: 30 }, (_, i) => ({ x: i * 100, y: 0,
        shape: { type: "r", width: 100, height: 3000 }, fillType: 1, fillColor: colors[i % 3], fillAlpha: 1, strokeWidth: 0 })));
      const actor = await Actor.implementation.create({ name: "DAS colour core viewer", type: "npc", img: "icons/svg/mystery-man.svg",
        flags: TEST });
      const [token] = await scene.createEmbeddedDocuments("Token", [{ name: "DAS colour core viewer", actorId: actor.id, actorLink: true,
        x: 1500, y: 1500, sight: { enabled: true } }]);
      await scene.view();
      for ( let i = 0; (i < 40) && !(canvas.ready && (canvas.scene?.id === scene.id)); i++ ) await new Promise(r => setTimeout(r, 150));
      return { previous, scene: scene.id, actor: actor.id, token: token.id };`);
    if ( !ctx.expect(setup?.token, "temporary scene, stripes and viewer ready") ) return;
    ctx.restore(() => gm(`
      if ( args.previous ) await game.scenes.get(args.previous)?.view();
      await game.scenes.get(args.scene)?.delete();
      await game.actors.get(args.actor)?.delete();
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));

    /** Gives the viewer these senses, controls it, and reads its vision and the colour of the screen at 5 ft and 30 ft. */
    const look = ranges => gm(`
      const actor = game.actors.get(args.actor);
      await actor.update({ "system.attributes.senses.ranges": { darkvision: null, blindsight: null, tremorsense: null, truesight: null,
        ...args.ranges } });
      await new Promise(r => setTimeout(r, 600));
      const token = canvas.tokens.get(args.token);
      token.control({ releaseOthers: true });
      canvas.perception.update({ initializeVision: true, refreshVision: true, refreshLighting: true }, true);
      await new Promise(r => setTimeout(r, 1200));
      canvas.pan({ x: token.center.x, y: token.center.y, scale: 0.5 });
      await new Promise(r => setTimeout(r, 600));
      const renderer = canvas.app.renderer;
      renderer.render(canvas.app.stage);
      const gl = renderer.gl;
      const res = renderer.resolution;
      const buf = new Uint8Array(4);
      // The widest gap between the colour channels at a distance, over three points; a grey pixel has none.
      const saturationAt = feet => {
        let best = 0;
        for ( const dy of [-30, 0, 30] ) {
          const p = canvas.stage.worldTransform.apply({ x: token.center.x + (feet / 5) * 100, y: token.center.y + dy });
          gl.readPixels(Math.round(p.x * res), renderer.height - Math.round(p.y * res), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, buf);
          best = Math.max(best, Math.max(buf[0], buf[1], buf[2]) - Math.min(buf[0], buf[1], buf[2]));
        }
        return best;
      };
      const uniforms = token.vision?.layers?.background?.shader?.uniforms ?? {};
      const expected = token.getLightRadius(15) / token.getLightRadius(40);
      return { mode: token.vision?.visionMode?.id ?? null, range: token.document.sight.range,
        core: ("colourCore" in uniforms) ? uniforms.colourCore : null, expected, at5: saturationAt(5), at30: saturationAt(30) };`,
      { ...setup, ranges });

    // 1. Truesight 15 + Darkvision 40.
    let r = await look({ truesight: 15, darkvision: 40 });
    ctx.expect(r?.mode === "darkvision" && r.range === 40, `darkvision mode kept for the whole 40 ft (${JSON.stringify(r)})`);
    ctx.expect((typeof r?.core === "number") && (Math.abs(r.core - r.expected) < 0.001),
      `the vision source carries the colour core of Truesight 15 ft (${r?.core} for ${r?.expected})`);
    ctx.expect((r?.at5 > 40) && (r.at30 < 12), `colour at 5 ft, grey at 30 ft (saturation ${r?.at5} / ${r?.at30})`);

    // 2. Darkvision alone.
    r = await look({ darkvision: 30 });
    ctx.expect(r?.mode === "darkvision" && r.core === 0 && r.at5 < 12, `Darkvision alone: no colour core, grey at 5 ft (${JSON.stringify(r)})`);

    // 3. Truesight alone.
    r = await look({ truesight: 30 });
    ctx.expect(r?.mode === "dasTruesight" && r.at5 > 40, `Truesight alone: its own field, in colour (${JSON.stringify(r)})`);

    // 4. Truesight removed: the core goes back to 0.
    await look({ truesight: 15, darkvision: 40 });
    r = await look({ darkvision: 40 });
    ctx.expect(r?.mode === "darkvision" && r.core === 0 && r.at5 < 12, `Truesight removed: grey again at 5 ft (${JSON.stringify(r)})`);
  }
};
