/**
 * Aim frames (issue #380, plan 1): while an area of an activity is aimed, each creature it would take now gets a frame of the token
 * border's shape and thickness, in white, recomputed as the mouse moves, gone when the placement ends. Played with
 * synthetic pointer events on the canvas stage, in the "Arène des sorts", out of combat, the climbing system off.
 *  1. Fireball (dnd5e's placement) over the Cible and the Cible voisine: both framed; moved far away: none; placed where both were
 *     framed: the creatures that roll are exactly the framed ones. While aiming, the user's targets, controlled tokens and hovered
 *     token do not change, and no region is created.
 *  2. The Cible hidden: still framed for the GM, not in what a player would get.
 *  3. Escape, a right-click, and the core's cancellation (what a refusal does): no frame left.
 *  4. Lightning Bolt (the engine's aim) toward the Cible flying 20 ft up: the flyer framed, the Cible voisine on the ground under the
 *     drawing not; cast, the creatures that roll are the framed ones. Bare ground on the caster's floor: the level Line frames the
 *     Cible voisine in its path.
 *  5. Spirit Guardians: placed at once around the caster by the engine, with no aim: no frame.
 * The time one computation takes is logged. With the environment variable DAS_CAPTURES (a folder), a PNG of the canvas around each case is written there.
 * Positions, hit points, regions, hidden state and lent spells are put back.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { ARENE_SORTS } from "../lib/stages.mjs";

const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const FRAMES = `const fr = await import(foundry.utils.getRoute("modules/dnd5e-combat/scripts/ui/area-aim-frames.mjs"));`;

/** A synthetic pointer event on the canvas stage at a scene point, then the frames recomputed at once from the preview. */
const POINTER = `${FRAMES}
const ev = new PIXI.FederatedPointerEvent(canvas.app.renderer.events);
const g = canvas.stage.worldTransform.apply(new PIXI.Point(args.x, args.y));
ev.global.set(g.x, g.y);
ev.client.set(window.innerWidth / 2, window.innerHeight / 2);
ev.button = args.button ?? 0;
ev.target = canvas.stage;
ev.currentTarget = canvas.stage;
ev.nativeEvent = new PointerEvent(args.type);
if ( !canvas.regions._placementContext ) return { open: false, frames: fr.aimFramesNow() };
if ( args.type === "pointermove" ) canvas.mousePosition.set(args.x, args.y);
if ( args.type === "pointerdown" ) { ev.type = "pointermove"; canvas.stage.emit("pointermove", ev); }
ev.type = args.type;
const frames = (args.type === "pointermove") ? (canvas.stage.emit(args.type, ev), fr.aimFramesNow()) : fr.aimFramesNow();
if ( args.type !== "pointermove" ) canvas.stage.emit(args.type, ev);
return { open: true, frames };`;

/** What the user's own state is: targets, controlled tokens, hovered token. */
const STATE = `return { targets: [...game.user.targets].map(t => t.id).sort(), controlled: canvas.tokens.controlled.map(t => t.id).sort(),
  hover: canvas.tokens.hover?.id ?? null, regions: canvas.scene.regions.size };`;

/**
 * A PNG of the whole canvas view centred on a scene point, as a base64 data URL. The core replays the pointer's last DOM position after
 * a pan (MouseInteractionManager.emulateMoveEvent, from \`events.rootPointerEvent\`): a real DOM pointermove at the aimed point is sent
 * to the canvas element, so the replay keeps it there; the preview and the frames redraw at the next frames, then the view is rendered
 * and read at once.
 */
const CAPTURE = `canvas.pan({ x: args.x, y: args.y, scale: args.scale ?? 1 }); await new Promise(r => setTimeout(r, 600));
const dom = canvas.app.renderer.events.domElement;
const last = canvas.app.renderer.events.rootPointerEvent;
const move = at => dom.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, pointerType: "mouse", isPrimary: true, bubbles: true, ...at, pageX: at.clientX, pageY: at.clientY }));
const was = { clientX: last.clientX, clientY: last.clientY };
const aimed = !!canvas.regions._placementContext && (args.aim !== false);
if ( aimed ) {
  const g = canvas.stage.worldTransform.apply(new PIXI.Point(args.x, args.y));
  const rect = dom.getBoundingClientRect();
  const res = canvas.app.renderer.resolution;
  const at = { clientX: rect.left + (g.x / res), clientY: rect.top + (g.y / res) };
  move(at);
  for ( let n = 0; n < 4; n++ ) await new Promise(r => requestAnimationFrame(r));
}
canvas.app.renderer.render(canvas.app.stage);
const png = canvas.app.renderer.view.toDataURL("image/png");
// The pointer back where it was: no hover left behind by the capture.
if ( aimed ) move(was);
return png;`;

export default {
  name: "zone-cadres-visee — while an area is aimed, the creatures it would take are framed (#380, plan 1)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const captures = process.env.DAS_CAPTURES ?? null;
    const names = ["Lanceur", "Cible", "Cible voisine"];
    const { tokens } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    const [caster, target, other] = await Promise.all(names.map(n => ctx.token(n)));
    const g = await ctx.gridSize();
    const script = (code, a) => ctx.call("run-script", { code, ...(a ? { args: a } : {}) }).then(r => r?.result);
    for ( const [key, value] of [["climbSystem", false], ["volumes", true]] ) {
      const s = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: s.before }).catch(() => {}));
    }
    const place = (token, x, y, elevation) => ctx.call("move-token", { tokenId: token.id, x, y, elevation, action: "displace" });
    let c0 = null;
    for ( const t of [caster, target, other] ) {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: t.id });
      ctx.restore(() => place(t, data.x, data.y, data.elevation ?? 0));
      const hp = await ctx.hp(t);
      ctx.restore(() => ctx.setHp(t, hp));
      if ( t === caster ) c0 = data;
    }
    ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: target.id, data: { hidden: false } }).catch(() => {}));
    ctx.restore(() => script("if ( canvas.regions._placementContext ) canvas.regions._cancelPlacement(); return true;"));
    const fireball = await ctx.ensureItem(caster, `${PHB}phbsplFireball00`, { system: { method: "atwill" } });
    const bolt = await ctx.ensureItem(caster, `${PHB}phbsplLightningB`, { system: { method: "atwill" } });
    const guardians = await ctx.ensureItem(caster, `${PHB}phbsplSpiritGuar`, { system: { method: "atwill" } });
    const at = (col, row=0) => ({ x: c0.x + ((col + 0.5) * g), y: c0.y + ((row + 0.5) * g) });
    const regionsNow = () => script("return canvas.scene.regions.map(r => r.id);");
    const drop = id => ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});
    const capture = async (name, point) => {
      if ( !captures ) return;
      const data = await script(CAPTURE, point).catch(err => { ctx.log(`capture ${name}: ${err.message}`); return null; });
      if ( !data ) return ctx.log(`capture ${name}: none`);
      mkdirSync(captures, { recursive: true });
      writeFileSync(join(captures, `${name}.png`), Buffer.from(data.split(",")[1], "base64"));
      ctx.log(`capture ${name}: ${join(captures, `${name}.png`)}`);
    };
    const open = async itemId => {
      for ( const t of [target, other, caster] ) await ctx.setHp(t, 300);
      await pause(500);
      const used = await ctx.call("call-module-api", { moduleId: "dnd5e-combat", fn: "use", args: { tokenId: caster.id, itemId }, waitMs: 800 });
      let ok = false;
      for ( let n = 0; (n < 20) && !ok; n++ ) { ok = !!(await script("return !!canvas.regions._placementContext;")); if ( !ok ) await pause(150); }
      return { used, ok };
    };
    /** Clicks at `point`, waits for the use to settle, and gives the creatures that roll; the created regions are removed. */
    const cast = async (used, point, before) => {
      await script(POINTER, { ...point, type: "pointerdown" });
      let r = used;
      for ( let n = 0; !r?.settled && (n < 20); n++ ) r = await ctx.call("call-module-api", { callId: r.callId, waitMs: 4000 });
      await pause(1200);
      const fresh = (await regionsNow()).filter(id => !before.has(id));
      for ( const id of fresh ) ctx.restore(() => drop(id));
      const message = r?.result?.messageId ?? null;
      const resolution = (message && fresh.length) ? await ctx.settle(message, { timeoutMs: 60000 }).catch(() => null) : null;
      for ( const id of fresh ) await drop(id);
      return (resolution?.targets ?? []).map(t => t.name).sort();
    };
    const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
    const gone = async label => {
      await pause(300);
      ctx.expect((await script(`${FRAMES} return fr.aimFramesNow();`)) === null, `${label}: no frame left`);
    };

    await place(caster, c0.x, c0.y, 0);
    await place(target, c0.x + (6 * g), c0.y, 0);
    await place(other, c0.x + (7 * g), c0.y, 0);
    await pause(600);

    ctx.log("1. Fireball over the Cible and the Cible voisine");
    {
      const state0 = await script(STATE);
      const before = new Set(await regionsNow());
      const { used, ok } = await open(fireball);
      if ( ctx.expect(ok, "dnd5e's placement is open") ) {
        const on = await script(POINTER, { ...at(6.5), type: "pointermove" });
        ctx.log(`over both: ${JSON.stringify(on.frames)}`);
        ctx.expect(same(on.frames?.lit ?? [], ["Cible", "Cible voisine"]), "both are framed");
        ctx.expect(on.frames?.color === 0xffffff, `the frames are white (${on.frames?.color?.toString(16)})`);
        ctx.log(`one computation: ${on.frames?.ms?.toFixed?.(2)} ms, ${await script("return canvas.scene.tokens.size;")} tokens on the scene`);
        await capture("1-boule-de-feu", at(6.5));
        await script(POINTER, { ...at(6.5), type: "pointermove" });
        const far = await script(POINTER, { ...at(6.5, 12), type: "pointermove" });
        ctx.expect((far.frames?.lit ?? []).length === 0, `moved far away: none framed (${JSON.stringify(far.frames?.lit)})`);
        const back = await script(POINTER, { ...at(6.5), type: "pointermove" });
        const state1 = await script(STATE);
        ctx.expect(same(state0.targets, state1.targets) && same(state0.controlled, state1.controlled) && (state0.hover === state1.hover),
          `while aiming, the user's targets, controlled and hovered tokens are unchanged (${JSON.stringify(state0)} → ${JSON.stringify(state1)})`);
        ctx.expect(state1.regions === state0.regions, "no region created while aiming");

        ctx.log("2. The Cible hidden");
        await ctx.call("update-scene-object", { type: "Token", objectId: target.id, data: { hidden: true } });
        await pause(300);
        const hidden = await script(POINTER, { ...at(6.5), type: "pointermove" });
        ctx.expect((hidden.frames?.lit ?? []).includes("Cible") && !(hidden.frames?.player ?? []).includes("Cible"),
          `the hidden Cible: framed for the GM, not for a player (${JSON.stringify(hidden.frames)})`);
        await ctx.call("update-scene-object", { type: "Token", objectId: target.id, data: { hidden: false } });
        await pause(300);
        await script(POINTER, { ...at(6.5), type: "pointermove" });
        const taken = await cast(used, at(6.5), before);
        ctx.expect(same(taken, back.frames?.lit ?? []), `placed there, the creatures that roll are the framed ones (${taken.join(", ")} / ${(back.frames?.lit ?? []).join(", ")})`);
        await gone("after the area is created");
      }
    }

    ctx.log("3. Escape, a right-click, the core's cancellation");
    for ( const [label, end] of [
      ["Escape", () => script("canvas.regions._onDismissKey(new KeyboardEvent('keydown', { key: 'Escape' })); return true;")],
      ["right-click", () => script(POINTER, { ...at(6.5), type: "pointerdown", button: 2 })],
      ["the core's cancellation (as a refusal)", () => script("canvas.regions._cancelPlacement(); return true;")]] ) {
      const before = new Set(await regionsNow());
      const { used, ok } = await open(fireball);
      if ( !ctx.expect(ok, `${label}: the placement is open`) ) continue;
      const on = await script(POINTER, { ...at(6.5), type: "pointermove" });
      ctx.expect((on.frames?.lit ?? []).length === 2, `${label}: framed before`);
      await end();
      await gone(label);
      let r = used;
      for ( let n = 0; !r?.settled && (n < 10); n++ ) r = await ctx.call("call-module-api", { callId: r.callId, waitMs: 3000 });
      for ( const id of (await regionsNow()).filter(id => !before.has(id)) ) await drop(id);
    }

    ctx.log("4. Lightning Bolt toward the Cible flying 20 ft up, the Cible voisine on the ground under the drawing");
    await place(target, c0.x + (2 * g), c0.y, 20);
    await place(other, c0.x + (5 * g), c0.y, 0);
    await pause(600);
    {
      const before = new Set(await regionsNow());
      const { used, ok } = await open(bolt);
      if ( ctx.expect(ok, "the engine's aim of the Line is open") ) {
        const up = await script(POINTER, { ...at(2), type: "pointermove" });
        ctx.log(`tilted: ${JSON.stringify(up.frames)} (one computation ${up.frames?.ms?.toFixed?.(2)} ms)`);
        ctx.expect((up.frames?.lit ?? []).includes("Cible") && !(up.frames?.lit ?? []).includes("Cible voisine"),
          "the flyer is framed, not the Cible voisine under the drawing");
        await capture("2-eclair-incline", at(2));
        const taken = await cast(used, at(2), before);
        ctx.expect(same(taken, up.frames?.lit ?? []), `cast, the creatures that roll are the framed ones (${taken.join(", ")})`);
        await gone("after the Line is cast");
      }
    }
    await place(target, c0.x - (4 * g), c0.y + (4 * g), 0);
    await pause(400);
    {
      const before = new Set(await regionsNow());
      const { used, ok } = await open(bolt);
      if ( ok ) {
        const flat = await script(POINTER, { ...at(3), type: "pointermove" });
        ctx.expect((flat.frames?.lit ?? []).includes("Cible voisine"), `level, toward bare ground: the Cible voisine in its path is framed (${JSON.stringify(flat.frames?.lit)})`);
        await script("canvas.regions._cancelPlacement(); return true;");
        let r = used;
        for ( let n = 0; !r?.settled && (n < 10); n++ ) r = await ctx.call("call-module-api", { callId: r.callId, waitMs: 3000 });
        for ( const id of (await regionsNow()).filter(id => !before.has(id)) ) await drop(id);
      }
    }

    ctx.log("5. Spirit Guardians: placed at once around the caster, no aim, so no frame");
    {
      const before = new Set(await regionsNow());
      const { used, ok } = await open(guardians);
      ctx.expect(!ok, "no placement opens: the engine places the Emanation itself (selfAreaOf)");
      ctx.expect((await script(`${FRAMES} return fr.aimFramesNow();`)) === null, "no frame");
      let r = used;
      for ( let n = 0; !r?.settled && (n < 10); n++ ) r = await ctx.call("call-module-api", { callId: r.callId, waitMs: 3000 });
      await pause(800);
      const fresh = (await regionsNow()).filter(id => !before.has(id));
      if ( fresh.length ) await capture("3-esprits-gardiens", { ...at(1), aim: false });
      for ( const id of fresh ) await drop(id);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
