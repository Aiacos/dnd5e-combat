/**
 * Floating damage numbers by type stay readable (§400 lot 3; Discord report 2026-11-30: a crossbow dealing three damage types drew
 * its numbers on top of each other). One hit with three damage types (piercing, fire, cold) on a token, applied from a chat card as
 * dnd5e's chat menu does; the GM client samples the engine's floating texts (`dmg-*` boxes of the text layer) every 60 ms and
 * measures, for every pair visible at the same time, how much of the smaller box the other covers.
 *  1. three numbers are drawn, one per type;
 *  2. no pair ever covers more than a fifth of the other while both are readable (alpha ≥ 0.5);
 *  3. a second hit while the first is still in the air does not land on it either.
 * Theme fixed to the defaults (world setting `floatTheme` = {}), spacing and scale fixed. With `DAS_SHOT_DIR` set, a PNG of the canvas
 * around the token is written there when the three numbers are up (proof for the report).
 * Put back: the settings, the scene and actor, the viewed scene.
 */

import { writeFileSync } from "node:fs";
import { join } from "node:path";

/** GM side: apply damage from a card, sample the `dmg-*` boxes, return the worst overlap and, at the busiest moment, a picture. */
const HIT_AND_SAMPLE = `
  const actor = game.actors.get(args.actor);
  const token = canvas.tokens.placeables.find(t => t.actor?.id === actor.id);
  const layer = canvas.interface.children.find(c => c.zIndex === 1200);
  const hit = async parts => {
    const msg = await ChatMessage.implementation.create({ content: "DAS damage by type (test)", flags: { "dnd5e-combat": { test: true } } });
    await actor.applyDamage(parts, { isDelta: true, originatingMessage: msg });
    await msg.delete();
  };
  const boxes = () => (canvas.interface.children.find(c => c.zIndex === 1200)?.children ?? [])
    .filter(b => !b.destroyed && String(b.name ?? "").startsWith("dmg-"));
  const samples = [];
  let shot = null;
  let busiest = 0;
  const t0 = performance.now();
  await hit(args.first);
  let second = false;
  while ( (performance.now() - t0) < args.ms ) {
    if ( args.second && !second && ((performance.now() - t0) > 1400) ) { second = true; hit(args.second); }
    const live = boxes().map(b => { const r = b.getBounds(); return { kind: b.name, a: b.alpha, x: r.x, y: r.y, w: r.width, h: r.height }; });
    samples.push({ t: Math.round(performance.now() - t0), live });
    const readable = live.filter(b => b.a >= 0.5).length;
    if ( args.shot && (readable > busiest) ) {
      busiest = readable;
      const c = token.center;
      const g = canvas.grid.size;
      const tl = canvas.stage.toGlobal({ x: c.x - (2.5 * g), y: c.y - (2 * g) });
      const br = canvas.stage.toGlobal({ x: c.x + (2.5 * g), y: c.y + (2 * g) });
      const frame = new PIXI.Rectangle(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
      try { shot = await canvas.app.renderer.extract.base64(canvas.stage, "image/png", 1, frame); } catch(err) { shot = "error: " + err.message; }
    }
    await new Promise(r => setTimeout(r, 60));
  }
  const kinds = new Set();
  let worst = { ratio: 0 };
  for ( const s of samples ) {
    s.live.forEach(b => kinds.add(b.kind));
    const live = s.live.filter(b => b.a >= 0.5);
    for ( let i = 0; i < live.length; i++ ) for ( let j = i + 1; j < live.length; j++ ) {
      const p = live[i]; const q = live[j];
      const ix = Math.max(0, Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x));
      const iy = Math.max(0, Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y));
      const ratio = (ix * iy) / Math.max(1, Math.min(p.w * p.h, q.w * q.h));
      if ( ratio > worst.ratio ) worst = { ratio: Math.round(ratio * 100) / 100, t: s.t, p, q };
    }
  }
  const peak = Math.max(0, ...samples.map(s => s.live.length));
  return { kinds: [...kinds], peak, worst, count: samples.length, layer: !!layer, shot };`;

export default {
  name: "floating damage numbers by type stay apart (§400, three damage types on one hit)",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;

    for ( const [key, value] of [["floatSystem", true], ["floatSpacing", 1], ["floatScale", 100], ["floatDuration", 4]] ) {
      const before = await ctx.engine("setting", { key }).catch(() => null);
      if ( before && ("before" in before) ) ctx.restore(() => ctx.engine("setting", { key, value: before.before }));
      await ctx.engine("setting", { key, value });
    }

    const setup = await gm(`
      const TEST = { "dnd5e-combat": { test: true } };
      const previous = { viewed: canvas.scene?.id ?? null, theme: game.settings.get("dnd5e-combat", "floatTheme"),
        feedback: game.settings.get("dnd5e-combat", "feedbackText") };
      await game.settings.set("dnd5e-combat", "feedbackText", true);
      await game.settings.set("dnd5e-combat", "floatTheme", {});
      const scene = await Scene.create({ name: "DAS damage by type (test)", width: 1400, height: 1000, padding: 0,
        grid: { size: 100, distance: 5, units: "ft" }, tokenVision: false, fog: { exploration: false },
        environment: { globalLight: { enabled: true } }, flags: TEST });
      const actor = await Actor.implementation.create({ name: "DAS damage target", type: "npc", img: "icons/svg/mystery-man.svg",
        system: { attributes: { hp: { value: 300, max: 300 } } }, flags: TEST });
      await scene.createEmbeddedDocuments("Token", [{ name: actor.name, actorId: actor.id, actorLink: true, x: 600, y: 400 }]);
      await scene.view();
      for ( let i = 0; (i < 40) && !(canvas.ready && (canvas.scene?.id === scene.id)); i++ ) await new Promise(r => setTimeout(r, 150));
      const token = canvas.tokens.placeables.find(t => t.actor?.id === actor.id);
      if ( token ) canvas.animatePan({ x: token.center.x, y: token.center.y, scale: 1, duration: 0 });
      await new Promise(r => setTimeout(r, 600));
      return { previous, scene: scene.id, actor: actor.id, onScene: canvas.scene?.id === scene.id, token: !!token };`);
    if ( !ctx.expect(setup?.actor && setup.onScene && setup.token, `temporary scene with one token, viewed by the GM (${JSON.stringify(setup)})`) ) return;
    ctx.restore(() => gm(`
      await game.settings.set("dnd5e-combat", "floatTheme", args.previous.theme ?? {});
      await game.settings.set("dnd5e-combat", "feedbackText", args.previous.feedback);
      if ( args.previous.viewed ) await game.scenes.get(args.previous.viewed)?.view();
      await game.scenes.get(args.scene)?.delete();
      await game.actors.get(args.actor)?.delete();
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));

    const three = [{ value: 9, type: "piercing" }, { value: 7, type: "fire" }, { value: 5, type: "cold" }];
    const shotDir = process.env.DAS_SHOT_DIR;
    const saveShot = (r, name) => {
      if ( !shotDir || !r?.shot?.startsWith?.("data:image/png;base64,") ) return;
      const file = join(shotDir, name);
      writeFileSync(file, Buffer.from(r.shot.slice(22), "base64"));
      ctx.log(`picture: ${file}`);
    };

    // 1–2. One hit, three types.
    let r = await gm(HIT_AND_SAMPLE, { actor: setup.actor, first: three, ms: 4600, shot: !!shotDir });
    saveShot(r, "degats-trois-types.png");
    ctx.log(`one hit: kinds ${JSON.stringify(r?.kinds)}, peak ${r?.peak}, samples ${r?.count}, worst ${JSON.stringify(r?.worst)}`);
    ctx.expect(["dmg-piercing", "dmg-fire", "dmg-cold"].every(k => r?.kinds?.includes(k)), `three numbers drawn, one per type (${JSON.stringify(r?.kinds)})`);
    ctx.expect((r?.peak ?? 0) >= 3, `the three numbers are in the air together (peak ${r?.peak})`);
    ctx.expect((r?.worst?.ratio ?? 1) <= 0.2, `no number covers another while readable (worst overlap ${r?.worst?.ratio} at ${r?.worst?.t} ms)`);

    // 3. A second hit while the first is still in the air.
    await new Promise(res => setTimeout(res, 600));
    r = await gm(HIT_AND_SAMPLE, { actor: setup.actor, first: three, second: [{ value: 4, type: "slashing" }, { value: 3, type: "acid" }], ms: 6200, shot: !!shotDir });
    saveShot(r, "degats-deux-coups.png");
    ctx.log(`two hits: kinds ${JSON.stringify(r?.kinds)}, peak ${r?.peak}, worst ${JSON.stringify(r?.worst)}`);
    ctx.expect((r?.peak ?? 0) >= 4, `numbers of both hits in the air together (peak ${r?.peak})`);
    ctx.expect((r?.worst?.ratio ?? 1) <= 0.2, `two hits in a row: no number covers another while readable (worst overlap ${r?.worst?.ratio} at ${r?.worst?.t} ms)`);
  }
};
