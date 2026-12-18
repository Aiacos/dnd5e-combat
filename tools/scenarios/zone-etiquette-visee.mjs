/**
 * Areas as volumes, step 7 (issue #380; draft rows AOE-V17, AOE-V18): while an area is aimed, a label under the mouse says what is
 * aimed. Read through the test hook `aimLabelNow` (a dynamic import of ui/area-aim-indicator.mjs, what is drawn), the mouse played by
 * synthetic pointer events on the canvas stage as in `cone-vise-token`. In the "Arène des sorts", out of combat.
 *  1. Engine's aim (Burning Hands), the mouse on the Cible flying 10 ft up: the label names it, gives its height and the tilt up.
 *  2. Same, bare ground: no name, no tilt (a level Cone).
 *  3. Escape: the label is gone.
 *  4. dnd5e's placement of a Fireball, the mouse on the Cible: the label names it and gives the Sphere's height — the one the region
 *     gets when created (the label reads `aimedPlacementFor`, as the creation does).
 *  5. The Cible hidden, read as a player: no name (a player's aim never takes a hidden token: bare ground).
 *  6. Right-click: the label is gone, no area created.
 * What the bench cannot show: the drawing itself under a real mouse, a real player's client (manual checks).
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const MOD = `const mod = await import(foundry.utils.getRoute("modules/dnd5e-combat/scripts/ui/area-aim-indicator.mjs"));`;

/** A synthetic pointer event on the canvas stage at a scene point, then the label as drawn (as GM and as a player). */
const POINTER = `${MOD}
const ev = new PIXI.FederatedPointerEvent(canvas.app.renderer.events);
const g = canvas.stage.worldTransform.apply(new PIXI.Point(args.x, args.y));
ev.global.set(g.x, g.y);
ev.client.set(window.innerWidth / 2, window.innerHeight / 2);
ev.button = args.button ?? 0;
ev.type = args.type;
ev.target = canvas.stage;
ev.currentTarget = canvas.stage;
ev.nativeEvent = new PointerEvent(args.type);
if ( args.type === "pointermove" ) canvas.mousePosition.set(args.x, args.y);
if ( !canvas.regions._placementContext ) return { open: false, label: mod.aimLabelNow() };
canvas.stage.emit(args.type, ev);
// Read at once: the core replays the real pointer's last move a moment later (MouseInteractionManager.emulateMoveEvent).
return { open: !!canvas.regions._placementContext, label: mod.aimLabelNow(), player: mod.aimLabelNow({ asPlayer: true }) };`;

export default {
  name: "zone-etiquette-visee — a label under the mouse says what an area aims at (#380 step 7)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Lanceur", "Cible", "Cible voisine"];
    const { tokens } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    const [caster, target, other] = await Promise.all(names.map(n => ctx.token(n)));
    const g = await ctx.gridSize();
    const script = (code, args) => ctx.call("run-script", { code, ...(args ? { args } : {}) }).then(r => r?.result);
    for ( const key of ["climbSystem"] ) {
      const s = await ctx.engine("setting", { key, value: false });
      ctx.restore(() => ctx.engine("setting", { key, value: s.before }).catch(() => {}));
    }
    const volumes = await ctx.engine("setting", { key: "volumes", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "volumes", value: volumes.before }).catch(() => {}));
    const place = (token, x, y, elevation) => ctx.call("move-token", { tokenId: token.id, x, y, elevation, action: "displace" });
    let c0 = null;
    for ( const t of [caster, target, other] ) {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: t.id });
      ctx.restore(() => place(t, data.x, data.y, data.elevation ?? 0));
      if ( t === caster ) c0 = data;
    }
    ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: target.id, data: { hidden: false } }).catch(() => {}));
    ctx.restore(() => script("if ( canvas.regions._placementContext ) canvas.regions._cancelPlacement?.(); return true;"));
    const hands = await ctx.ensureItem(caster, `${PHB}phbsplBurningHan`);
    const fireball = await ctx.ensureItem(caster, `${PHB}phbsplFireball00`, { system: { method: "atwill" } });
    const regionsNow = () => script("return canvas.scene.regions.map(r => r.id);");
    const at = (col, row=0) => ({ x: c0.x + ((col + 0.5) * g), y: c0.y + ((row + 0.5) * g) });
    await place(caster, c0.x, c0.y, 0);
    await place(other, c0.x - (5 * g), c0.y, 0);
    await place(target, c0.x + (2 * g), c0.y, 10);
    await pause(600);

    const open = async itemId => {
      const used = await ctx.call("call-module-api", { moduleId: "dnd5e-combat", fn: "use", args: { tokenId: caster.id, itemId }, waitMs: 800 });
      let ok = false;
      for ( let n = 0; (n < 20) && !ok; n++ ) { ok = !!(await script("return !!canvas.regions._placementContext;")); if ( !ok ) await pause(150); }
      return { used, ok };
    };
    const settle = async used => {
      let r = used;
      for ( let n = 0; !r?.settled && (n < 20); n++ ) r = await ctx.call("call-module-api", { callId: r.callId, waitMs: 4000 });
      await pause(800);
    };
    const said = (r, word) => (r?.label ?? []).some(l => l.includes(word));

    ctx.log("1–3. The engine's aim of Burning Hands");
    {
      const before = new Set(await regionsNow());
      const { used, ok } = await open(hands);
      if ( ctx.expect(ok, "the engine's aim is open") ) {
        const up = await script(POINTER, { ...at(2), type: "pointermove" });
        ctx.log(`1: ${JSON.stringify(up)}`);
        ctx.expect(said(up, "Cible"), "the label names the Cible aimed at");
        ctx.expect((up?.label ?? []).length >= 3, "it gives the aimed height and the tilt");
        ctx.expect((up?.label ?? []).some(l => /53/.test(l)), "the tilt up is 53°");
        const ground = await script(POINTER, { ...at(3, 2), type: "pointermove" });
        ctx.log(`2: ${JSON.stringify(ground)}`);
        ctx.expect(!said(ground, "Cible") && (ground?.label ?? []).length === 1, "bare ground: no name, the height only (level Cone)");
        await script("canvas.regions._onDismissKey(new KeyboardEvent('keydown', { key: 'Escape' })); return true;");
        await pause(300);
        ctx.expect((await script(`${MOD} return mod.aimLabelNow();`)) === null, "after Escape the label is gone");
      }
      await settle(used);
      ctx.expect((await regionsNow()).every(id => before.has(id)), "no area created");
    }

    ctx.log("4–6. dnd5e's placement of a Fireball");
    {
      const before = new Set(await regionsNow());
      const { used, ok } = await open(fireball);
      if ( ctx.expect(ok, "dnd5e's placement is open") ) {
        const on = await script(POINTER, { ...at(2), type: "pointermove" });
        ctx.log(`4: ${JSON.stringify(on)}`);
        ctx.expect(said(on, "Cible"), "the label names the Cible aimed at");
        ctx.expect((on?.label ?? []).some(l => /12[.,]5/.test(l)), "it gives the Sphere's height, the flyer's middle (12.5 ft)");
        await ctx.call("update-scene-object", { type: "Token", objectId: target.id, data: { hidden: true } });
        await pause(300);
        const hidden = await script(POINTER, { ...at(2), type: "pointermove" });
        ctx.log(`5: ${JSON.stringify(hidden)}`);
        ctx.expect(!said({ label: hidden?.player }, "Cible"), "read as a player, the hidden Cible is not named");
        await ctx.call("update-scene-object", { type: "Token", objectId: target.id, data: { hidden: false } });
        await script(POINTER, { ...at(2), type: "pointerdown", button: 2 });
        await pause(300);
        ctx.expect((await script(`${MOD} return mod.aimLabelNow();`)) === null, "after a right-click the label is gone");
      }
      await settle(used);
      const made = (await regionsNow()).filter(id => !before.has(id));
      for ( const id of made ) await ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});
      ctx.expect(!made.length, `no area created (${made.length})`);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
