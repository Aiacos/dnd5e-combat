/**
 * Areas as volumes, step 8b-2 (issue #380; the H labels and marks of issue #416 for the Line and the Emanation): while the "Show area
 * heights" key is held, a tilted Line's label gives its start and its far end's band, an Emanation's its band said as an Emanation's;
 * under the pointer each gives its column; a token out of either gets its own reason. Read through `areaHeightLabels(point)` and
 * `areaTokenMarks()` of ui/area-heights.mjs (dynamic import in the GM's client), the client in English. In the "Arène des sorts", out of
 * combat, the climbing system off.
 *  1. The Lanceur casts Lightning Bolt through the engine's aim (synthetic pointer events) at the Cible in a pit 10 ft down two squares
 *     away: tilted down 53°. The Cible is marked "reached"; the Cible voisine on the ground under the drawing, four squares away,
 *     "outside the line"; the label says "start at +2.5 ft · far end …"; under the pointer on the Cible voisine, a column far below.
 *  2. Spirit Guardians around the Lanceur: the Cible 17 ft up two squares away (inside the band, past 15 ft): "outside the emanation";
 *     the Cible voisine on the ground two squares away: "reached"; the label says "-15 ft to +20 ft around its creature"; under the
 *     pointer on the Cible, its column tops out near 13.3 ft.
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

/** The labels and marks the GM's client would draw for one region, the pointer at `args.point`. */
const READ = `
const mod = await import(foundry.utils.getRoute("modules/dnd5e-combat/scripts/ui/area-heights.mjs"));
const label = mod.areaHeightLabels(args.point).find(l => l.id === args.region)?.lines ?? [];
const marks = mod.areaTokenMarks().filter(m => m.regionId === args.region).map(m => ({ token: m.tokenId, reason: m.reason, text: m.text }));
return { label, marks };`;

export default {
  name: "ligne-emanation-marques — the H labels, columns and marks of a tilted Line and an Emanation (#380 step 8b-2)",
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
    const says = (read, re) => (read?.label ?? []).some(l => re.test(l));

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
        const read = made.length ? await script(READ, { region: made[0], point: centre(4) }) : null;
        ctx.log(`label ${JSON.stringify(read?.label)}, marks ${JSON.stringify(read?.marks)}`);
        ctx.expect(says(read, /start at \+2\.5 ft · far end/), "the tilted Line's label gives its start and its far end's band");
        ctx.expect(says(read, /−|-/) && says(read, /under the pointer/), "under the pointer on the Cible voisine, a column below the ground");
        ctx.expect(JSON.stringify(reasonOf(read, target)) === "[\"reached\"]", `the Cible in the pit: reached (${reasonOf(read, target)})`);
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
      const read = await script(READ, { region: region.id, point: centre(3) });
      ctx.log(`label ${JSON.stringify(read?.label)}, marks ${JSON.stringify(read?.marks)}`);
      ctx.expect(says(read, /-15 ft to \+20 ft around its creature|−15 ft to \+20 ft around its creature/), "the Emanation's label gives its band, said as an Emanation's");
      ctx.expect(says(read, /\+13\.29 ft under the pointer/), "under the pointer on the Cible, its column tops out at 13.29 ft");
      ctx.expect(JSON.stringify(reasonOf(read, target)) === "[\"outsideEmanation\"]", `the Cible 17 ft up two squares away: outside the emanation (${reasonOf(read, target)})`);
      ctx.expect((read?.marks ?? []).some(m => (m.token === target.id) && (m.text === "outside the emanation")), "its mark reads « outside the emanation »");
      ctx.expect(JSON.stringify(reasonOf(read, other)) === "[\"reached\"]", `the Cible voisine on the ground two squares away: reached (${reasonOf(read, other)})`);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
