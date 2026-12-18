/**
 * Areas as volumes, step 6 (issue #380; draft rows AOE-V14, AOE-V15, AOE-V11; AOE-V08 for stacked tokens): the engine's aim of a Cone
 * of range Self follows the mouse alone. Played through the engine's own aim (Burning Hands used from the module, the core's region
 * placement open) and synthetic pointer events on the canvas stage, as the core listens to them (regions.mjs:785-786): a `pointermove`
 * where the mouse would be, then a left `pointerdown` to cast. In the "Arène des sorts", out of combat, the climbing system off.
 *  1. The mouse on a corner of the Cible's square, the Cible flying 10 ft up two squares away: the preview points at the Cible's centre
 *     (0°), tilted up 53°, its drawing widened to 96°; cast, the region keeps the tilt and the flyer is taken.
 *  2. The Cible in a pit 7.5 ft down: tilted down 45°, taken.
 *  3. The mouse on bare ground three squares away, on the Lanceur's floor: level, no tilt flag (AOE-V11).
 *  4. The Cible 10 ft down next to the Lanceur: held at 60°, and the aim's prompt says so.
 *  5. Stacked: the Cible voisine on the ground under the flying Cible. Foundry highlighting the Cible voisine: aimed at it (level);
 *     highlighting nothing: the one drawn on top, the flyer (tilted up).
 *  6. Escape during the aim: no area is created.
 * The wheel is not played: the aim's `onRotate` returns false, as before this step.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const SPELLS = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** A synthetic pointer event on the canvas stage at a scene point (its client point mid-window, so the canvas does not pan). */
const POINTER = `
const ev = new PIXI.FederatedPointerEvent(canvas.app.renderer.events);
const g = canvas.stage.worldTransform.apply(new PIXI.Point(args.x, args.y));
ev.global.set(g.x, g.y);
ev.client.set(window.innerWidth / 2, window.innerHeight / 2);
ev.button = args.button ?? 0;
ev.type = args.type;
ev.target = canvas.stage;
ev.currentTarget = canvas.stage;
ev.nativeEvent = new PointerEvent(args.type);
if ( !canvas.regions._placementContext ) return { open: false };
canvas.tokens.hover = args.hover ? (canvas.scene.tokens.get(args.hover)?.object ?? null) : null;
// The core also replays the real pointer's last move (MouseInteractionManager.emulateMoveEvent, throttled): a click is played as a
// move then a press in one go, as a real click happens where the mouse is.
if ( args.type === "pointerdown" ) { ev.type = "pointermove"; canvas.stage.emit("pointermove", ev); ev.type = "pointerdown"; }
canvas.stage.emit(args.type, ev);
const shape = canvas.regions._placementContext?.shape ?? null;
return { open: true, rotation: shape?.rotation ?? null, angle: shape?.angle ?? null,
  prompt: game.modules.get("dnd5e-combat").api.ui.targeting?.()?.prompt ?? null };`;

const REGION = `const r = canvas.scene.regions.get(args.region); return r ? { angle: r.shapes[0]?.angle ?? null,
  rotation: r.shapes[0]?.rotation ?? null, flag: r.getFlag("dnd5e-combat", "cone") ?? null } : null;`;

export default {
  name: "cone-vise-token — the mouse alone aims a Cone at the token under it, up or down, else at the ground (#380 step 6)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Lanceur", "Cible", "Cible voisine"];
    const { tokens } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    const [caster, target, other] = await Promise.all(names.map(n => ctx.token(n)));
    const g = await ctx.gridSize();
    const script = (code, args) => ctx.call("run-script", { code, ...(args ? { args } : {}) }).then(r => r?.result);
    const climb = await ctx.engine("setting", { key: "climbSystem", value: false });
    ctx.restore(() => ctx.engine("setting", { key: "climbSystem", value: climb.before }).catch(() => {}));
    const volumes = await ctx.engine("setting", { key: "volumes", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "volumes", value: volumes.before }).catch(() => {}));
    const drop = id => ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});
    const regionsNow = () => script("return canvas.scene.regions.map(r => r.id);");
    const place = (token, x, y, elevation) => ctx.call("move-token", { tokenId: token.id, x, y, elevation });
    for ( const t of [caster, target, other] ) {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: t.id });
      ctx.restore(() => place(t, data.x, data.y, data.elevation ?? 0));
      const hp = await ctx.hp(t);
      ctx.restore(() => ctx.setHp(t, hp));
      if ( t === caster ) ctx.c0 = data;
    }
    ctx.restore(() => script("canvas.tokens.hover = null; if ( canvas.regions._placementContext ) canvas.regions._cancelPlacement(); return true;"));
    const c0 = ctx.c0;
    await place(caster, c0.x, c0.y, 0);
    const hands = await ctx.ensureItem(caster, `${SPELLS}phbsplBurningHan`);
    const at = (col, row=0, dx=0.5, dy=0.5) => ({ x: c0.x + ((col + dx) * g), y: c0.y + ((row + dy) * g) });

    /** Opens the engine's aim, moves the mouse to `point` (Foundry highlighting `hover`), then casts or presses Escape. */
    const aim = async (label, point, { hover=null, escape=false }={}) => {
      for ( const t of [target, other] ) await ctx.setHp(t, 200);
      const before = new Set(await regionsNow());
      const used = await ctx.call("call-module-api", { moduleId: "dnd5e-combat", fn: "use", args: { tokenId: caster.id, itemId: hands }, waitMs: 800 });
      let open = false;
      for ( let n = 0; (n < 20) && !open; n++ ) { open = !!(await script("return !!canvas.regions._placementContext;")); if ( !open ) await pause(150); }
      if ( !ctx.expect(open, `${label}: the engine's aim is open`) ) return null;
      const moved = await script(POINTER, { ...point, type: "pointermove", hover });
      let cast = null;
      if ( escape ) await script("canvas.regions._onDismissKey(new KeyboardEvent('keydown', { key: 'Escape' })); return true;");
      else cast = await script(POINTER, { ...point, type: "pointerdown", button: 0, hover });
      let r = used;
      for ( let n = 0; !r?.settled && (n < 20); n++ ) r = await ctx.call("call-module-api", { callId: r.callId, waitMs: 4000 });
      await pause(1500);
      const fresh = (await regionsNow()).filter(id => !before.has(id));
      for ( const id of fresh ) ctx.restore(() => drop(id));
      const region = fresh.length ? await script(REGION, { region: fresh[0] }) : null;
      const message = r?.result?.messageId ?? null;
      const resolution = (message && fresh.length) ? await ctx.settle(message, { timeoutMs: 60000 }).catch(() => null) : null;
      const taken = (resolution?.targets ?? []).map(t => t.name);
      ctx.log(`${label}: preview ${JSON.stringify(moved)}, cast ${JSON.stringify(cast?.open ?? null)}, region ${JSON.stringify(region)}, targets ${taken.join(", ") || "none"}`);
      for ( const id of fresh ) await drop(id);
      await script("canvas.tokens.hover = null; return true;");
      return { moved, region, taken, created: fresh.length };
    };

    ctx.log("1. The mouse on a corner of the flying Cible's square");
    await place(other, c0.x - (5 * g), c0.y, 0);
    await place(target, c0.x + (2 * g), c0.y, 10);
    const up = await aim("1", at(2, 0, 0.85, 0.15));
    if ( up ) {
      ctx.expect(Math.abs(up.moved?.rotation ?? 99) < 0.5, `the preview points at the Cible's centre, not the mouse (${up.moved?.rotation}°)`);
      ctx.expect(Math.abs((up.moved?.angle ?? 0) - 96.38) < 0.5, `the preview is widened for a 53° tilt (${up.moved?.angle}°)`);
      ctx.expect(Math.abs((up.region?.flag?.tilt ?? 0) - 53.13) < 0.5, `the cast Cone keeps its tilt up (${up.region?.flag?.tilt})`);
      ctx.expect(up.taken.includes("Cible"), `the flyer is taken (${up.taken.join(", ") || "none"})`);
    }

    ctx.log("2. The Cible in a pit 7.5 ft down");
    await place(target, c0.x + (2 * g), c0.y, -7.5);
    const pit = await aim("2", at(2));
    if ( pit ) {
      ctx.expect(Math.abs((pit.region?.flag?.tilt ?? 0) + 45) < 0.5, `tilted down 45° (${pit.region?.flag?.tilt})`);
      ctx.expect(pit.taken.includes("Cible"), `the Cible in the pit is taken (${pit.taken.join(", ") || "none"})`);
    }

    ctx.log("3. The mouse on bare ground three squares away");
    await place(target, c0.x - (3 * g), c0.y, 0);
    const level = await aim("3", at(3));
    if ( level ) {
      ctx.expect(!level.region?.flag && Math.abs((level.region?.angle ?? 0) - 53.13) < 0.1, `level: no tilt flag, the usual opening (${JSON.stringify(level.region)})`);
    }

    ctx.log("4. The Cible 10 ft down next to the Lanceur");
    await place(target, c0.x + g, c0.y, -10);
    const below = await aim("4", at(1));
    if ( below ) {
      ctx.expect(Math.abs((below.region?.flag?.tilt ?? 0) + 60) < 1e-6, `held at 60° down (${below.region?.flag?.tilt})`);
      ctx.expect(/60/.test(below.moved?.prompt ?? ""), `the aim's prompt says the Cone is held at 60° (${below.moved?.prompt})`);
      ctx.expect(below.taken.includes("Cible"), `the Cible below is taken (${below.taken.join(", ") || "none"})`);
    }

    ctx.log("5. Stacked: the Cible voisine on the ground under the flying Cible");
    await place(target, c0.x + (2 * g), c0.y, 10);
    await place(other, c0.x + (2 * g), c0.y, 0);
    const lit = await aim("5a", at(2), { hover: other.id });
    if ( lit ) ctx.expect(!lit.region?.flag, `Foundry highlighting the Cible voisine: aimed at it, level (${JSON.stringify(lit.region?.flag)})`);
    const top = await aim("5b", at(2));
    if ( top ) ctx.expect((top.region?.flag?.tilt ?? 0) > 50, `highlighting nothing: the one drawn on top, the flyer (tilt ${top.region?.flag?.tilt})`);

    ctx.log("6. Escape during the aim");
    await place(other, c0.x - (5 * g), c0.y, 0);
    const esc = await aim("6", at(2), { escape: true });
    if ( esc ) ctx.expect(esc.created === 0, `no area is created (${esc.created})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
