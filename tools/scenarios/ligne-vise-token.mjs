/**
 * Areas as volumes, step 8b-1 (issue #380; AOE-47, AOE-192, AOE-195): the engine's aim of a Line of range Self tilts it toward the
 * token under the mouse, as for a Cone (step 6), but never holds it. Played through the engine's own aim (Lightning Bolt used from the
 * module) and synthetic pointer events on the canvas stage, as in `cone-vise-token`. In the "Arène des sorts", out of combat, the
 * climbing system off.
 *  1. The Cible flying 20 ft up two squares away: the Line tilts up 69°, its drawing shrinks to its shadow on the map (about 40 ft), the
 *     aim label says "Line tilted 69° up"; cast, the region keeps its tilt and true length (100 ft), the flyer is taken, the Cible
 *     voisine on the ground under the flat drawing is spared.
 *  2. The Cible in a pit 10 ft down two squares away: tilted down 53°, taken; the Cible voisine under the drawing, spared.
 *  3. Bare ground on the Lanceur's floor: level, the full 100 ft drawn, no tilt flag; the Cible voisine in its path is taken.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const SPELLS = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const MOD = `const mod = await import(foundry.utils.getRoute("modules/dnd5e-combat/scripts/ui/area-aim-indicator.mjs"));`;

/** A synthetic pointer event on the canvas stage at a scene point; the preview's shape and the aim label read at once. */
const POINTER = `${MOD}
const ev = new PIXI.FederatedPointerEvent(canvas.app.renderer.events);
const g = canvas.stage.worldTransform.apply(new PIXI.Point(args.x, args.y));
ev.global.set(g.x, g.y);
ev.client.set(window.innerWidth / 2, window.innerHeight / 2);
ev.button = 0;
ev.target = canvas.stage;
ev.currentTarget = canvas.stage;
ev.nativeEvent = new PointerEvent(args.type);
if ( !canvas.regions._placementContext ) return { open: false };
if ( args.type === "pointermove" ) canvas.mousePosition.set(args.x, args.y);
if ( args.type === "pointerdown" ) { ev.type = "pointermove"; canvas.stage.emit("pointermove", ev); }
ev.type = args.type;
canvas.stage.emit(args.type, ev);
const s = canvas.regions._placementContext?.shape ?? null;
return { open: true, length: s?.length ?? null, rotation: s?.rotation ?? null, label: mod.aimLabelNow?.() ?? null };`;

const REGION = `const r = canvas.scene.regions.get(args.region); return r ? { length: r.shapes[0]?.length ?? null,
  flag: r.getFlag("dnd5e-combat", "line") ?? null, bottom: r.elevation.bottom, top: r.elevation.top } : null;`;

export default {
  name: "ligne-vise-token — the mouse tilts a Line toward the token under it, never held (#380 step 8b-1)",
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
    const place = (token, x, y, elevation) => ctx.call("move-token", { tokenId: token.id, x, y, elevation, action: "displace" });
    let c0 = null;
    for ( const t of [caster, target, other] ) {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: t.id });
      ctx.restore(() => place(t, data.x, data.y, data.elevation ?? 0));
      const hp = await ctx.hp(t);
      ctx.restore(() => ctx.setHp(t, hp));
      if ( t === caster ) c0 = data;
    }
    ctx.restore(() => script("if ( canvas.regions._placementContext ) canvas.regions._cancelPlacement(); return true;"));
    await place(caster, c0.x, c0.y, 0);
    const bolt = await ctx.ensureItem(caster, `${SPELLS}phbsplLightningB`, { system: { method: "atwill" } });
    const at = (col, row=0) => ({ x: c0.x + ((col + 0.5) * g), y: c0.y + ((row + 0.5) * g) });

    /** Opens the engine's aim, moves the mouse to `point`, then casts. */
    const aim = async (label, point) => {
      for ( const t of [target, other] ) await ctx.setHp(t, 300);
      await pause(600);
      const before = new Set(await regionsNow());
      const used = await ctx.call("call-module-api", { moduleId: "dnd5e-combat", fn: "use", args: { tokenId: caster.id, itemId: bolt }, waitMs: 800 });
      let open = false;
      for ( let n = 0; (n < 20) && !open; n++ ) { open = !!(await script("return !!canvas.regions._placementContext;")); if ( !open ) await pause(150); }
      if ( !ctx.expect(open, `${label}: the engine's aim of the Line is open`) ) return null;
      const moved = await script(POINTER, { ...point, type: "pointermove" });
      await script(POINTER, { ...point, type: "pointerdown" });
      let r = used;
      for ( let n = 0; !r?.settled && (n < 20); n++ ) r = await ctx.call("call-module-api", { callId: r.callId, waitMs: 4000 });
      await pause(1500);
      const fresh = (await regionsNow()).filter(id => !before.has(id));
      for ( const id of fresh ) ctx.restore(() => drop(id));
      const region = fresh.length ? await script(REGION, { region: fresh[0] }) : null;
      const message = r?.result?.messageId ?? null;
      const resolution = (message && fresh.length) ? await ctx.settle(message, { timeoutMs: 60000 }).catch(() => null) : null;
      const taken = (resolution?.targets ?? []).map(t => t.name);
      ctx.log(`${label}: preview ${JSON.stringify(moved)}, region ${JSON.stringify(region)}, targets ${taken.join(", ") || "none"}`);
      for ( const id of fresh ) await drop(id);
      return { moved, region, taken };
    };
    const feet = px => (px / g) * 5;

    ctx.log("1. The Cible flying 20 ft up, two squares away");
    await place(target, c0.x + (2 * g), c0.y, 20);
    await place(other, c0.x + (5 * g), c0.y, 0);
    const up = await aim("1", at(2));
    if ( up ) {
      ctx.expect(Math.abs((up.region?.flag?.tilt ?? 0) - 69.44) < 0.5, `the cast Line keeps its tilt up, 69° (${up.region?.flag?.tilt})`);
      ctx.expect(Math.abs(feet(up.region?.flag?.length ?? 0) - 100) < 0.5, `and its true length, 100 ft (${feet(up.region?.flag?.length ?? 0)})`);
      ctx.expect(Math.abs(feet(up.moved?.length ?? 0) - 39.8) < 0.5, `the preview is the Line's shadow on the map, about 40 ft (${feet(up.moved?.length ?? 0)})`);
      ctx.expect((up.moved?.label ?? []).some(l => /69/.test(l) && /Lin|Lig/.test(l)), `the aim label says the Line's tilt (${(up.moved?.label ?? []).join(" | ")})`);
      ctx.expect(up.taken.includes("Cible"), `the flyer is taken (${up.taken.join(", ") || "none"})`);
      ctx.expect(!up.taken.includes("Cible voisine"), "the Cible voisine on the ground under the flat drawing, far below the true Line, is spared");
    }

    ctx.log("2. The Cible in a pit 10 ft down, two squares away");
    await place(target, c0.x + (2 * g), c0.y, -10);
    await place(other, c0.x + (4 * g), c0.y, 0);
    const down = await aim("2", at(2));
    if ( down ) {
      ctx.expect(Math.abs((down.region?.flag?.tilt ?? 0) + 53.13) < 0.5, `tilted down 53° (${down.region?.flag?.tilt})`);
      ctx.expect(down.taken.includes("Cible"), `the Cible in the pit is taken (${down.taken.join(", ") || "none"})`);
      ctx.expect(!down.taken.includes("Cible voisine"), "the Cible voisine on the ground under the drawing is spared");
    }

    ctx.log("3. Bare ground on the Lanceur's floor");
    await place(target, c0.x - (4 * g), c0.y + (4 * g), 0);
    await place(other, c0.x + (6 * g), c0.y, 0);
    const flat = await aim("3", at(3));
    if ( flat ) {
      ctx.expect(!flat.region?.flag, `level: no tilt flag (${JSON.stringify(flat.region?.flag ?? null)})`);
      ctx.expect(Math.abs(feet(flat.region?.length ?? 0) - 100) < 0.5, `the full 100 ft drawn (${feet(flat.region?.length ?? 0)})`);
      ctx.expect(flat.taken.includes("Cible voisine"), `the Cible voisine in its path is taken (${flat.taken.join(", ") || "none"})`);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
