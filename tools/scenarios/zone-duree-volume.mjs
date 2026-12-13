/**
 * Areas as volumes, step 2 (issue #380; draft rows AOE-51 rewritten, AOE-V03 in prive/specs/AREAS-volumes.draft.md): an area that
 * lasts makes, each time it acts on a creature, the same tests as when it appeared — the true ball, and no floor or ceiling between
 * its point of origin and the creature. In the "Arène des sorts", out of combat, the climbing system off. Three creatures each time:
 * the Cible flies in a corner of the drawing (inside the drawing and the height band, outside the true ball): spared; the Cible
 * voisine stands on a floor (a Surface) inside the ball, the floor between it and the point of origin: spared; the Cible lointaine
 * stands on the ground inside the ball, nothing in between: taken (so that nothing that should be taken is lost).
 *  1. Cloudkill (Lanceur) and Stinking Cloud (Allié), 20-ft Spheres on the same point, nobody inside; the three move in: only the
 *     Cible lointaine "enters" Cloudkill. A combat of the three: only the Cible lointaine starts its turn in Stinking Cloud and ends
 *     it in Cloudkill.
 *  2. The caster's turn: the three stand where Cloudkill will be once it has moved 10 ft away from the Lanceur, outside it; the
 *     Lanceur's turn starts, the Sphere moves onto them: only the Cible lointaine "enters".
 *  3. Spike Growth (Lanceur), each square crossed: the Cible flies across a corner of it (15 ft up), the Cible voisine walks on a floor over it,
 *     the Cible lointaine walks on its ground: only the Cible lointaine is hurt.
 * Before #380 step 2 the true ball and the floor were tested only when the area appeared: the three were taken each time.
 * Positions, elevations, hit points, effects, regions, surfaces, the combat and the lent spells are put back.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "zone-duree-volume — a lasting area tests the true ball and the floors each time it acts (#380 step 2)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Lanceur", "Allié", "Cible", "Cible voisine", "Cible lointaine"];
    const { tokens, sceneId } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    const [caster, ally, flyer, floored, control] = await Promise.all(names.map(n => ctx.token(n)));
    const three = [flyer, floored, control];
    const g = await ctx.gridSize();
    const del = (type, objectId) => ctx.call("delete-scene-object", { type, objectId }).catch(() => {});
    const regions = [];
    ctx.restore(async () => { for ( const id of regions.splice(0) ) await del("Region", id); });

    for ( const key of ["climbSystem"] ) {
      const s = await ctx.engine("setting", { key, value: false });
      ctx.restore(() => ctx.engine("setting", { key, value: s.before }).catch(() => {}));
    }
    const volumes = await ctx.engine("setting", { key: "volumes", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "volumes", value: volumes.before }).catch(() => {}));

    // Positions, hit points and effects put back.
    const homes = new Map();
    for ( const t of [caster, ally, ...three] ) homes.set(t.id, (await ctx.call("get-scene-object", { type: "Token", objectId: t.id })).data);
    for ( const t of [caster, ally, ...three] ) {
      const h = homes.get(t.id);
      ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation ?? 0, action: "displace" }).catch(() => {}));
    }
    for ( const t of three ) { const hp = await ctx.hp(t); ctx.restore(() => ctx.setHp(t, hp)); await ctx.setHp(t, 200); }
    const effects0 = new Map();
    for ( const t of [caster, ally, ...three] ) effects0.set(t.id, new Set((await ctx.effects(t)).map(e => e._id ?? e.id)));
    const targetOf = t => {
      const h = homes.get(t.id);
      return h.actorLink ? { documentType: "Actor", id: h.actorId } : { uuid: `Scene.${sceneId}.Token.${t.id}.Actor.${h.actorId}` };
    };
    ctx.restore(async () => {
      for ( const t of [caster, ally, ...three] ) {
        for ( const e of (await ctx.effects(t)).filter(e => !effects0.get(t.id).has(e._id ?? e.id)) ) {
          await ctx.call("remove-embedded-effect", { ...targetOf(t), effectId: e._id ?? e.id }).catch(() => {});
        }
      }
    });

    /** Puts a token in square (col, row) at this elevation, as a teleport (no square crossed). */
    const put = (t, col, row, elevation=0) => ctx.call("move-token", { tokenId: t.id, x: col * g, y: row * g, elevation, action: "displace" });
    const surface = async (name, elevation, col, row, cols=1, rows=1) => {
      const r = await ctx.call("create-surface", { sceneId, name: `DAS test ${name}`, elevation,
        shapes: [{ type: "rectangle", x: col * g, y: row * g, width: cols * g, height: rows * g }], blocks: ["move"] }).catch(err => ({ error: err.message }));
      const id = r?.id ?? r?.regionId ?? r?.region?.id ?? r?.surface?.regionId;
      if ( id ) regions.push(id);
      return id ?? null;
    };
    const cast = async (by, uuid, col, row, activityType="save") => {
      const itemId = await ctx.ensureItem(by, uuid, { system: { method: "atwill" } });
      const used = await ctx.use({ tokenId: by.id, itemId, activityType, consume: false,
        area: { shape: "circle", x: (col + 0.5) * g, y: (row + 0.5) * g, radius: 4 * g } });
      if ( used.regionId ) regions.push(used.regionId);
      if ( used.usageMessageId ) await ctx.settle(used.usageMessageId).catch(() => null);
      return used;
    };
    /** The area's replays on these tokens since a message, by event, settled: { tokenName: [events] }. */
    const ticks = async (since, regionId) => {
      const found = (await ctx.messagesSince(since)).filter(m => (m.type === "usage") && m.flags?.["dnd5e-combat"]?.areaTick
        && String(m.flags["dnd5e-combat"].areaTick.region ?? "").endsWith(regionId));
      for ( const m of found ) await ctx.settle(m.id).catch(() => null);
      const by = {};
      for ( const m of found ) {
        const tick = m.flags["dnd5e-combat"].areaTick;
        const who = three.find(t => String(tick.token ?? "").endsWith(t.id))?.name ?? "?";
        (by[who] ??= []).push(tick.event);
      }
      return by;
    };
    const lastMessage = () => ctx.lastMessageId();
    const only = (by, event) => JSON.stringify(Object.keys(by).filter(n => by[n].includes(event)).sort());

    // The point P: square (15, 10), ten squares right of the Lanceur. The Cible voisine's floor: one square right of P, 10 ft up.
    const [P, row] = [15, 10];
    await put(control, 30, 10);
    await put(flyer, 20, 16);
    await put(floored, 20, 4);
    await pause(800);

    // 1. Enter, turn start, turn end.
    const cloudkill = await cast(caster, PHB + "phbsplCloudkill0", P, row);
    const stinking = await cast(ally, PHB + "phbsplStinkingCl", P, row, "utility");
    if ( !ctx.expect(!!cloudkill.regionId && !!stinking.regionId, `Cloudkill and Stinking Cloud placed (${cloudkill.regionId}, ${stinking.regionId})`) ) return;
    ctx.expect(!!(await surface("floor P+1", 10, P + 1, row)), "a floor 10 ft up, one square right of P");
    let since = await lastMessage();
    await ctx.call("move-token", { tokenId: flyer.id, x: (P + 3) * g, y: (row + 2) * g, elevation: 15, action: "fly" });
    await ctx.call("move-token", { tokenId: floored.id, x: (P + 1) * g, y: row * g, elevation: 10, action: "displace" });
    await ctx.call("move-token", { tokenId: control.id, x: (P - 2) * g, y: row * g, elevation: 0, action: "walk" });
    await pause(3000);
    let by = await ticks(since, cloudkill.regionId);
    ctx.expect(only(by, "enter") === JSON.stringify(["Cible lointaine"]),
      `entering Cloudkill: the creature on the ground is taken, the flyer in the corner and the one on the floor are not (${JSON.stringify(by)})`);

    const combat = await ctx.startCombat(three);
    const c = await ctx.combat();
    const idOf = t => (c?.combatants ?? []).find(x => x.tokenId === t.id)?.id ?? (c?.combatants ?? []).find(x => x.tokenId === t.id)?._id;
    for ( const [t, value] of [[flyer, 30], [floored, 20], [control, 10]] ) {
      await ctx.call("set-initiative", { combatId: combat?.id ?? c?.id, combatantId: idOf(t), value }).catch(() => {});
    }
    since = await lastMessage();
    for ( let i = 0; i < 3; i++ ) { await ctx.nextTurn(); await pause(2500); }
    by = await ticks(since, cloudkill.regionId);
    const byCloud = await ticks(since, stinking.regionId);
    ctx.expect(only(by, "turnEnd") === JSON.stringify(["Cible lointaine"]),
      `ending a turn in Cloudkill: only the creature on the ground (${JSON.stringify(by)})`);
    ctx.expect(only(byCloud, "turnStart") === JSON.stringify(["Cible lointaine"]),
      `starting a turn in Stinking Cloud: only the creature on the ground (${JSON.stringify(byCloud)})`);
    if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
    await del("Region", stinking.regionId);

    // 2. The caster's turn: Cloudkill moves 10 ft (two squares) away from the Lanceur, onto the three. Its centre will be P + 2.
    const Q = P + 2;
    await put(control, Q + 3, row);                       // outside now (25 ft from P), 15 ft from the moved centre
    await put(flyer, Q + 3, row + 2, 15);                 // outside now, in the corner of the moved drawing
    ctx.expect(!!(await surface("floor Q", 10, Q, row - 3, 3, 3)), "a floor 10 ft up over the squares (Q..Q+2, 7..9)");
    await put(floored, Q + 2, row - 3, 10);               // outside now (25 ft from P), on the floor, inside the moved ball
    await pause(1500);
    await ctx.startCombat([caster, ...three]);
    const c2 = await ctx.combat();
    const id2 = t => (c2?.combatants ?? []).find(x => x.tokenId === t.id)?.id ?? (c2?.combatants ?? []).find(x => x.tokenId === t.id)?._id;
    for ( const [t, value] of [[control, 30], [caster, 20], [flyer, 10], [floored, 5]] ) {
      await ctx.call("set-initiative", { combatId: c2?.id ?? ctx.ownCombat, combatantId: id2(t), value }).catch(() => {});
    }
    since = await lastMessage();
    await ctx.nextTurn();                                 // the Lanceur's turn starts: the Sphere moves
    await pause(4000);
    by = await ticks(since, cloudkill.regionId);
    ctx.expect(only(by, "enter") === JSON.stringify(["Cible lointaine"]),
      `Cloudkill moving onto them at the Lanceur's turn: only the creature on the ground is taken (${JSON.stringify(by)})`);
    if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }

    // 3. Each square crossed: Spike Growth at R, square (28, 10); casting it ends Cloudkill (concentration).
    const R = 28;
    await put(control, R - 2, row - 3);
    // The core's path gives the squares between two waypoints an elevation rounded down to 5 ft: the flyer stays at 15 ft and
    // crosses only the corner squares (R+2, row+3) and (R+3, row+2), 18 ft from the centre — the squares nearer the centre, at 15 ft,
    // touch the ball (19.5 ft).
    await put(flyer, R + 1, row + 4, 15);
    ctx.expect(!!(await surface("floor R", 10, R - 2, row + 1, 5, 1)), "a floor 10 ft up over the row R+1");
    await put(floored, R - 2, row + 1, 10);
    await pause(800);
    const spikes = await cast(caster, PHB + "phbsplSpikeGrowt", R, row, "damage");
    if ( !ctx.expect(!!spikes.regionId, `Spike Growth placed (${spikes.regionId})`) ) return;
    await pause(1500);
    since = await lastMessage();
    await ctx.call("move-token", { tokenId: flyer.id, x: (R + 3) * g, y: (row + 2) * g, elevation: 15, action: "fly" });
    await ctx.call("move-token", { tokenId: floored.id, x: (R + 2) * g, y: (row + 1) * g, elevation: 10, action: "walk" });
    await ctx.call("move-token", { tokenId: control.id, x: (R + 2) * g, y: (row - 3) * g, elevation: 0, action: "walk" });
    await pause(3000);
    by = await ticks(since, spikes.regionId);
    ctx.expect(only(by, "moves") === JSON.stringify(["Cible lointaine"]),
      `crossing Spike Growth: only the creature walking on its ground is hurt (${JSON.stringify(by)})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
