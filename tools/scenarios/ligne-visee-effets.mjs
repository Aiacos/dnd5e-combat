/**
 * §634: the look of the line of attack (ui/attack-line.mjs) — thin, and two effects switched on independently: curved
 * (`attackLineCurve`) and pulsing (`attackLinePulse`). Drawn on the GM client from the Sorcerer to the Zombie with Fire Bolt, in the
 * four combinations, then read back from what is on the canvas:
 *  1. straight and still: one line, no animated stroke, no ticker; thinner than the old line (a 14th of a square);
 *  2. curved: the line bows (a sagitta), still no ticker;
 *  3. pulse: animated strokes, the ticker runs, and their opacity changes with time without any stroke being rebuilt;
 *  4. curved + pulse: both;
 *  5. the two world settings alone give the same looks (no forced option);
 *  6. several lines at once towards the same target (`keep`), curved: each drawn, all bowing the same way;
 *  7. hidden: nothing drawn, no stroke left, the ticker removed.
 * With DAS_CAPTURE_DIR set, a picture of each variant is written there.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const DRAW = `
  const ui = await import("/modules/dnd5e-combat/scripts/ui/attack-line.mjs");
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const target = canvas.tokens.get(args.targetId);
  const out = { lines: [] };
  if ( args.frame ) {
    // A fixed view, set before drawing (a pan replays the hover, which clears the line): both ends of the first line on screen.
    const a = canvas.tokens.get(args.shots[0].attackerId).center, b = target.center;
    await canvas.animatePan({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, scale: args.scale ?? 1, duration: 0 });
    await wait(400);
  }
  ui.hideAttackLine();
  let first = true;
  for ( const shot of args.shots ) {
    const attacker = canvas.tokens.get(shot.attackerId);
    const item = attacker.actor.items.get(shot.itemId);
    const activity = item.system.activities.find(a => a.type === "attack");
    ui.showAttackLine(attacker.document, target.document, activity, { ...(args.look ?? {}), keep: !first });
    first = false;
  }
  out.state = ui.attackLineState();
  const strokes = () => canvas.controls.children.flatMap(c => c.children ?? []).flatMap(c => c.dasLine ? c.children : [])
    .filter(c => (c instanceof PIXI.Graphics)).map(c => Math.round(c.alpha * 1000) / 1000);
  out.alphaA = strokes();
  out.zoom = canvas.stage.scale.x;
  out.size = canvas.dimensions.size;
  await wait(args.waitMs ?? 250);
  out.alphaB = strokes();
  out.objects = strokes().length;
  if ( args.capture ) {
    canvas.app.renderer.render(canvas.app.stage);
    out.image = canvas.app.renderer.view.toDataURL("image/png");
  }
  if ( args.hide ) {
    ui.hideAttackLine();
    await wait(100);
    out.after = ui.attackLineState();
  }
  return out;`;

function keep(r, name) {
  const dir = process.env.DAS_CAPTURE_DIR;
  if ( dir && r?.image ) writeFileSync(join(dir, `${name}.png`), Buffer.from(r.image.split(",")[1], "base64"));
  if ( r ) delete r.image;
  return r;
}

export default {
  name: "line of attack: thin, curved, pulsing — each look alone and together (§634)",

  async run(ctx) {
    const sorc = await ctx.token("Ensorceleur");
    const zombi = await ctx.token("Zombi");
    const guerrier = await ctx.token("Guerrier");
    const fireBolt = await ctx.itemId(sorc.id, "fire-bolt");
    const capture = !!process.env.DAS_CAPTURE_DIR;

    // The scenario fixes the settings it checks.
    for ( const [key, value] of [["attackLine", true], ["attackLineMelee", true], ["attackLineCurve", false], ["attackLinePulse", false]] ) {
      const was = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: was.before }));
    }
    const draw = async args => (await ctx.call("run-script", { code: DRAW, args: { targetId: zombi.id, frame: true, capture, ...args }, waitMs: 30000 }))?.result;
    ctx.restore(() => ctx.call("run-script", { code: `(await import("/modules/dnd5e-combat/scripts/ui/attack-line.mjs")).hideAttackLine(); return true;` }).catch(() => {}));
    const shot = [{ attackerId: sorc.id, itemId: fireBolt }];
    const moved = r => (r?.alphaA ?? []).some((a, i) => Math.abs(a - r.alphaB[i]) > 0.02);
    const show = r => JSON.stringify({ state: r?.state, objects: r?.objects, after: r?.after });

    // 1. Straight, still.
    let r = keep(await draw({ shots: shot, look: { curve: false, pulse: false } }), "ligne-visee-1-droite");
    let line = r?.state?.lines?.[0];
    if ( !ctx.expect(r?.state?.shown && (r.state.lines.length === 1), `straight and still: one line drawn (${show(r)})`) ) return;
    ctx.expect(!line.curve && !line.pulse && (r.state.strokes === 0) && !r.state.ticking, "straight and still: no arc, no animated stroke, no ticker");
    ctx.expect(!moved(r), "straight and still: nothing changes with time");
    const old = Math.max(4, r.size / 14);
    ctx.expect((r.objects > 0) && (line.width <= old * 0.6), `drawn, and thinner than before: ${line.width.toFixed(1)} px for ${old.toFixed(1)} px (zoom ${r.zoom})`);
    const stillObjects = r.objects;

    // 2. Curved.
    r = keep(await draw({ shots: shot, look: { curve: true, pulse: false } }), "ligne-visee-2-courbe");
    line = r?.state?.lines?.[0];
    ctx.expect(line?.curve && (line.sagitta > 0) && (line.sagitta <= r.size * 0.8) && !r.state.ticking, `curved: a gentle arc, no ticker (${show(r)})`);
    ctx.expect(r.objects === stillObjects, "curved: no more display objects than the straight line");

    // 3. Pulse.
    r = keep(await draw({ shots: shot, look: { curve: false, pulse: true } }), "ligne-visee-3-pulsation");
    line = r?.state?.lines?.[0];
    ctx.expect(line?.pulse && !line.curve && (r.state.strokes >= 8) && (r.state.strokes <= 64) && r.state.ticking, `pulse: animated strokes, ticker running (${show(r)})`);
    ctx.expect(moved(r) && (r.alphaA.length === r.alphaB.length), "pulse: opacities change with time, the same strokes (nothing rebuilt)");
    ctx.expect(Math.min(...r.alphaB) >= 0.29, `pulse: never fainter than its low opacity (${Math.min(...r.alphaB)})`);

    // 4. Curved + pulse, then hidden.
    r = keep(await draw({ shots: shot, look: { curve: true, pulse: true }, hide: true }), "ligne-visee-4-courbe-pulsation");
    line = r?.state?.lines?.[0];
    ctx.expect(line?.pulse && line.curve && r.state.ticking && moved(r), `curved + pulse: both (${show(r)})`);
    // 7. Hidden.
    ctx.expect(r.after && !r.after.shown && (r.after.strokes === 0) && !r.after.ticking, `hidden: nothing left, ticker removed (${show(r)})`);

    // 5. The settings alone.
    await ctx.engine("setting", { key: "attackLineCurve", value: true });
    r = await draw({ shots: shot, capture: false });
    ctx.expect(r?.state?.lines?.[0]?.curve && !r.state.lines[0].pulse, `setting attackLineCurve alone: curved, still (${show(r)})`);
    await ctx.engine("setting", { key: "attackLineCurve", value: false });
    await ctx.engine("setting", { key: "attackLinePulse", value: true });
    r = await draw({ shots: shot, capture: false });
    ctx.expect(r?.state?.lines?.[0]?.pulse && !r.state.lines[0].curve, `setting attackLinePulse alone: pulsing, straight (${show(r)})`);
    await ctx.engine("setting", { key: "attackLinePulse", value: false });

    // 6. Several lines to the same target, curved (and pulsing for the picture).
    const { tokens } = await ctx.scene();
    const others = [];
    for ( const t of tokens.filter(t => ![sorc.id, zombi.id].includes(t.id)).slice(0, 6) ) {
      const itemId = (await ctx.call("run-script", { code: `const a = canvas.tokens.get(args.id)?.actor;
        return a?.items.find(i => i.system.activities?.some?.(x => x.type === "attack"))?.id ?? null;`, args: { id: t.id } }))?.result;
      if ( itemId ) others.push({ attackerId: t.id, itemId });
      if ( others.length === 3 ) break;
    }
    if ( others.length ) {
      const shots = [...shot, ...others];
      r = keep(await draw({ shots, look: { curve: true, pulse: false }, scale: 0.6 }), "ligne-visee-5-plusieurs-courbes");
      ctx.expect((r?.state?.lines?.length === shots.length) && r.state.lines.every(l => l.curve), `several lines to one target: ${shots.length} arcs drawn (${show(r)})`);
      r = keep(await draw({ shots, look: { curve: true, pulse: true }, scale: 0.6, hide: true }), "ligne-visee-6-plusieurs-courbes-pulsation");
      ctx.expect((r?.state?.lines?.length === shots.length) && r.state.ticking && r.after && !r.after.ticking, "several pulsing lines: one ticker, removed when hidden");
    }
    else ctx.log(`no other attacker on the scene (${guerrier.name} has no attack?): step 6 not applicable`);
  }
};
