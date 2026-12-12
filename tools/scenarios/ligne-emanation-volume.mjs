/**
 * Areas as volumes, step 8a (issue #380; AOE-46, AOE-42): a level Line keeps the height of its caster's space, and
 * the Emanation holds every point within its size of its creature's space, in three dimensions. In the "Arène des sorts", out of combat,
 * the climbing system off.
 *  1. A Huge caster (the Grande cible, an Ogre made Huge for the test) casts a level Lightning Bolt through the engine's aim (synthetic
 *     pointer events, as in `cone-vise-token`): its band is the height of its space, 0 → 15 ft — no caster's size spares the ground
 *     (AOE-46); the Cible voisine on the ground in its path and the Cible hovering 12 ft up in its path are both taken.
 *  2. The Lanceur keeps Spirit Guardians up (15 ft). The Cible comes in two squares away 17 ft up — inside the Emanation's band
 *     (−15 → 20 ft) but 10 ft out and 12 ft above the caster's head, past 15 ft: no save. Out again, then in at 10 ft up (11 ft away in
 *     3D): one save.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** A synthetic pointer event on the canvas stage at a scene point; a press is played as a move then a press, as a real click. */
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

export default {
  name: "ligne-emanation-volume — the Line and the Emanation as true volumes (#380 step 8a)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Lanceur", "Cible", "Cible voisine", "Grande cible"];
    const { tokens } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    const [caster, target, other, ogre] = await Promise.all(names.map(n => ctx.token(n)));
    const g = await ctx.gridSize();
    const script = (code, args) => ctx.call("run-script", { code, ...(args ? { args } : {}) }).then(r => r?.result);
    const climb = await ctx.engine("setting", { key: "climbSystem", value: false });
    ctx.restore(() => ctx.engine("setting", { key: "climbSystem", value: climb.before }).catch(() => {}));
    const volumes = await ctx.engine("setting", { key: "volumes", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "volumes", value: volumes.before }).catch(() => {}));
    const place = (token, x, y, elevation) => ctx.call("move-token", { tokenId: token.id, x, y, elevation, action: "displace" });
    let c0 = null;
    for ( const t of [caster, target, other, ogre] ) {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: t.id });
      ctx.restore(() => place(t, data.x, data.y, data.elevation ?? 0));
      const hp = await ctx.hp(t);
      ctx.restore(() => ctx.setHp(t, hp));
      if ( t === caster ) c0 = data;
    }
    const regionsNow = () => script("return canvas.scene.regions.map(r => r.id);");
    const walk = (token, x, y, elevation) => ctx.call("move-token", { tokenId: token.id, x, y, elevation });
    const drop = id => ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});

    ctx.log("1. A level Lightning Bolt from a Huge caster");
    {
      const { data: size0 } = await ctx.call("get-scene-object", { type: "Token", objectId: ogre.id });
      ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: ogre.id,
        data: { width: size0.width, height: size0.height, depth: size0.depth } }));
      await place(caster, c0.x, c0.y, 0);
      await place(ogre, c0.x, c0.y + (3 * g), 0);
      await ctx.call("update-scene-object", { type: "Token", objectId: ogre.id, data: { width: 3, height: 3, depth: 3 } });
      await place(target, c0.x + (5 * g), c0.y + (4 * g), 12);
      await place(other, c0.x + (8 * g), c0.y + (4 * g), 0);
      for ( const t of [target, other] ) await ctx.setHp(t, 300);
      await pause(600);
      const bolt = await ctx.ensureItem(ogre, `${PHB}phbsplLightningB`, { system: { method: "atwill" } });
      const before = new Set(await regionsNow());
      const used = await ctx.call("call-module-api", { moduleId: "dnd5e-combat", fn: "use", args: { tokenId: ogre.id, itemId: bolt }, waitMs: 800 });
      let open = false;
      for ( let n = 0; (n < 20) && !open; n++ ) { open = !!(await script("return !!canvas.regions._placementContext;")); if ( !open ) await pause(150); }
      if ( ctx.expect(open, "the engine's aim of the Line is open") ) {
        await script(POINTER, { x: c0.x + (5.5 * g), y: c0.y + (4.5 * g) });
        let r = used;
        for ( let n = 0; !r?.settled && (n < 20); n++ ) r = await ctx.call("call-module-api", { callId: r.callId, waitMs: 4000 });
        await pause(1500);
        const made = (await regionsNow()).filter(id => !before.has(id));
        for ( const id of made ) ctx.restore(() => drop(id));
        const band = made.length ? await script("const r = canvas.scene.regions.get(args.id); return { bottom: r.elevation.bottom, top: r.elevation.top };", { id: made[0] }) : null;
        const message = r?.result?.messageId ?? null;
        const resolution = (message && made.length) ? await ctx.settle(message, { timeoutMs: 60000 }).catch(() => null) : null;
        const taken = (resolution?.targets ?? []).map(t => t.name);
        ctx.log(`band ${JSON.stringify(band)}, taken ${taken.join(", ") || "none"}`);
        ctx.expect(!!band && Math.abs(band.bottom) < 0.01 && Math.abs(band.top - 15) < 0.01, `the level Line's band is the Huge caster's height, 0 → 15 ft (${JSON.stringify(band)})`);
        ctx.expect(taken.includes("Cible voisine"), "the creature on the ground in the path is taken");
        ctx.expect(taken.includes("Cible"), "the creature hovering 12 ft up in the path, within the caster's height, is taken");
        for ( const id of made ) await drop(id);
      }
      await ctx.call("update-scene-object", { type: "Token", objectId: ogre.id, data: { width: size0.width, height: size0.height, depth: size0.depth } });
      await place(ogre, c0.x + (14 * g), c0.y - (6 * g), 0);
    }

    ctx.log("2. Spirit Guardians around the Lanceur");
    {
      await place(caster, c0.x, c0.y, 0);
      await place(other, c0.x - (8 * g), c0.y + (3 * g), 0);
      await place(target, c0.x + (8 * g), c0.y, 0);
      await ctx.setHp(target, 300);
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
      await pause(1500);
      const enters = async since => {
        const found = (await ctx.messagesSince(since)).filter(m => (m.type === "usage")
          && (m.flags?.["dnd5e-combat"]?.areaTick?.event === "enter") && String(m.flags?.["dnd5e-combat"]?.areaTick?.token ?? "").endsWith(target.id));
        for ( const m of found ) await ctx.settle(m.id).catch(() => null);
        return found.length;
      };
      let since = await ctx.lastMessageId();
      await walk(target, c0.x + (3 * g), c0.y, 17);
      await pause(2500);
      const high = await enters(since);
      ctx.expect(high === 0, `17 ft up two squares away (past 15 ft in 3D, inside the band): no save (${high})`);
      await walk(target, c0.x + (8 * g), c0.y, 0);
      await pause(1500);
      since = await ctx.lastMessageId();
      await walk(target, c0.x + (3 * g), c0.y, 10);
      await pause(2500);
      const low = await enters(since);
      ctx.expect(low === 1, `10 ft up two squares away (within 15 ft): one save (${low})`);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
