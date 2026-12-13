/**
 * Areas as volumes, step 8b-2 and plan 2 (issue #380; the area heights display of issue #416 for the Line and the Emanation): while the
 * "Show area heights" key is held, each square of a tilted Line's or an Emanation's drawing shows the true shape's column at its
 * centre; a token out of either gets its own reason, a taken one no mark. Read through `areaHeightLabels()` and `areaTokenMarks()` of
 * ui/area-heights.mjs (dynamic import in the GM's client), the client in English. In the "Arène des sorts", out of combat, the climbing
 * system off.
 *  1. The Lanceur casts Lightning Bolt through the engine's aim (synthetic pointer events) at the Cible in a pit 10 ft down two squares
 *     away: tilted down 53°. The Cible is taken (no mark) and its square's column holds it; the Cible voisine on the ground under the
 *     drawing, four squares away, "outside the line", its square's column all below the ground.
 *  2. Spirit Guardians around the Lanceur: the Cible 17 ft up two squares away (inside the band, past 15 ft): "outside the emanation",
 *     its square topping out at +13 (13.29 exact); the Cible voisine on the ground two squares away: taken, no mark.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const POINTER = `
const ev = new PIXI.FederatedPointerEvent(canvas.app.renderer.events);
const g = canvas.stage.worldTransform.apply(new PIXI.Point(args.x, args.y));
ev.global.set(g.x, g.y);
ev.client.set(window.innerWidth / 2, window.innerHeight / 2);
ev.button = 0;
ev.target = canvas.stage;
ev.currentTarget = canvas.stage;
ev.nativeEvent = new PointerEvent("pointermove");
if ( !canvas.regions._placementContext ) return false;
ev.type = "pointermove";
canvas.stage.emit("pointermove", ev);
ev.type = "pointerdown";
canvas.stage.emit("pointerdown", ev);
return true;`;

/** The squares and marks the GM's client would draw for one region. */
const READ = `
const mod = await import(foundry.utils.getRoute("modules/dnd5e-combat/scripts/ui/area-heights.mjs"));
const cells = mod.areaHeightLabels().find(l => l.id === args.region)?.cells ?? [];
const marks = mod.areaTokenMarks().filter(m => m.regionId === args.region).map(m => ({ token: m.tokenId, reason: m.reason, text: m.text }));
return { cells, marks };`;

export default {
  name: "ligne-emanation-marques — the squares' heights and the marks of a tilted Line and an Emanation (#380 step 8b-2, plan 2)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Lanceur", "Cible", "Cible voisine"];
    const { tokens } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    const [caster, target, other] = await Promise.all(names.map(n => ctx.token(n)));
    const g = await ctx.gridSize();
    const script = (code, args) => ctx.call("run-script", { code, ...(args ? { args } : {}) }).then(r => r?.result);
    for ( const [key, value] of [["climbSystem", false], ["volumes", true]] ) {
      const s = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: s.before }).catch(() => {}));
    }
    const place = (token, x, y, elevation) => ctx.call("move-token", { tokenId: token.id, x, y, elevation, action: "displace" });
    const drop = id => ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});
    const regionsNow = () => script("return canvas.scene.regions.map(r => r.id);");
    let c0 = null;
    for ( const t of [caster, target, other] ) {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: t.id });
      ctx.restore(() => place(t, data.x, data.y, data.elevation ?? 0));
      const hp = await ctx.hp(t);
      ctx.restore(() => ctx.setHp(t, hp));
      if ( t === caster ) c0 = data;
    }
    ctx.restore(() => script("if ( canvas.regions._placementContext ) canvas.regions._cancelPlacement(); return true;"));
    const centre = (col, row=0) => ({ x: c0.x + ((col + 0.5) * g), y: c0.y + ((row + 0.5) * g) });
    const reasonOf = (read, t) => (read?.marks ?? []).filter(m => m.token === t.id).map(m => m.reason);
    const num = t => ((t === null) || (t === undefined) ? NaN : Number(String(t).replace("−", "-").replace(",", ".")));
    const square = (read, col, row=0) => (read?.cells ?? []).find(c => (Math.abs(c.x - centre(col, row).x) < 1) && (Math.abs(c.y - centre(col, row).y) < 1)) ?? null;

    ctx.log("1. A Lightning Bolt tilted down at the Cible in a pit");
    {
      await place(caster, c0.x, c0.y, 0);
      await place(target, c0.x + (2 * g), c0.y, -10);
      await place(other, c0.x + (4 * g), c0.y, 0);
      for ( const t of [target, other] ) await ctx.setHp(t, 300);
      await pause(600);
      const bolt = await ctx.ensureItem(caster, `${PHB}phbsplLightningB`, { system: { method: "atwill" } });
      const before = new Set(await regionsNow());
      const used = await ctx.call("call-module-api", { moduleId: "dnd5e-combat", fn: "use", args: { tokenId: caster.id, itemId: bolt }, waitMs: 800 });
      let open = false;
      for ( let n = 0; (n < 20) && !open; n++ ) { open = !!(await script("return !!canvas.regions._placementContext;")); if ( !open ) await pause(150); }
      if ( ctx.expect(open, "the engine's aim of the Line is open") ) {
        await script(POINTER, centre(2));
        let r = used;
        for ( let n = 0; !r?.settled && (n < 20); n++ ) r = await ctx.call("call-module-api", { callId: r.callId, waitMs: 4000 });
        await pause(1500);
        const made = (await regionsNow()).filter(id => !before.has(id));
        for ( const id of made ) ctx.restore(() => drop(id));
        const message = r?.result?.messageId ?? null;
        if ( message ) await ctx.settle(message, { timeoutMs: 60000 }).catch(() => null);
        const read = made.length ? await script(READ, { region: made[0] }) : null;
        const pit = square(read, 2), ground = square(read, 4);
        ctx.log(`squares: the Cible's ${JSON.stringify(pit)}, the Cible voisine's ${JSON.stringify(ground)}; marks ${JSON.stringify(read?.marks)}`);
        ctx.expect(!!pit && (num(pit.bottom) <= -5) && (num(pit.top) >= -10), "the Cible's square: its column holds it, 10 ft down");
        ctx.expect(!!ground && (num(ground.top) < 0), "the Cible voisine's square: the whole column below the ground");
        ctx.expect(!reasonOf(read, target).length, `the Cible in the pit: taken, no mark (${reasonOf(read, target)})`);
        ctx.expect(JSON.stringify(reasonOf(read, other)) === "[\"outsideLine\"]", `the Cible voisine under the drawing: outside the line (${reasonOf(read, other)})`);
        ctx.expect((read?.marks ?? []).some(m => (m.token === other.id) && (m.text === "outside the line")), "its mark reads « outside the line »");
        for ( const id of made ) await drop(id);
      }
    }

    ctx.log("2. Spirit Guardians around the Lanceur");
    {
      await place(caster, c0.x, c0.y, 0);
      await place(target, c0.x + (8 * g), c0.y, 0);
      await place(other, c0.x - (8 * g), c0.y, 0);
      const itemId = await ctx.ensureItem(caster, `${PHB}phbsplSpiritGuar`);
      const v3 = !!((await ctx.call("get-actor", { actorId: caster.actorId })).items ?? []).find(i => i._id === itemId)?.system?.activities?.tevaatMC9LZxVPLS;
      const used = await ctx.engine("use", { tokenId: caster.id, itemId, ...(v3 ? { activityId: "tevaatMC9LZxVPLS" } : { activityType: "save" }) });
      for ( const r of used.regions ?? [] ) ctx.restore(() => drop(r.id));
      ctx.restore(async () => {
        const actor = await ctx.call("get-actor", { actorId: caster.actorId });
        for ( const e of (actor.effects ?? []).filter(e => /concentr/i.test(e.name ?? "")) ) {
          await ctx.call("remove-embedded-effect", { uuid: `Actor.${caster.actorId}`, effectId: e._id ?? e.id }).catch(() => {});
        }
      });
      const [region] = used.regions ?? [];
      if ( !ctx.expect(!!region, "Spirit Guardians is up, attached to the Lanceur") ) return;
      await place(target, c0.x + (3 * g), c0.y, 17);
      await place(other, c0.x, c0.y + (3 * g), 0);
      await pause(1500);
      const read = await script(READ, { region: region.id });
      const under = square(read, 3);
      ctx.log(`the Cible's square ${JSON.stringify(under)}, ${read?.cells?.length ?? 0} squares; marks ${JSON.stringify(read?.marks)}`);
      ctx.expect(num(under?.top) === 13, `the Cible's square tops out at +13, under its 17 ft (${under?.top})`);
      ctx.expect(JSON.stringify(reasonOf(read, target)) === "[\"outsideEmanation\"]", `the Cible 17 ft up two squares away: outside the emanation (${reasonOf(read, target)})`);
      ctx.expect((read?.marks ?? []).some(m => (m.token === target.id) && (m.text === "outside the emanation")), "its mark reads « outside the emanation »");
      ctx.expect(!reasonOf(read, other).length, `the Cible voisine on the ground two squares away: taken, no mark (${reasonOf(read, other)})`);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
