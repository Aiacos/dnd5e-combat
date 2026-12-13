/**
 * Areas across levels, step 9a amended (issue #380): an instantaneous area, not attached to a creature, whose height band meets
 * another level spreads onto it only when some square of its drawing is reached from its point of origin with no surface in between
 * (rule (a), decided at creation); it is then cut by walls by the engine. In Restored Keep:
 *  1. Balcony: the Ensorceleur stands on a Second Floor balcony (20 ft); the Magicien flies 15 ft up over the First Floor courtyard three
 *     squares past the edge. Fireball aimed at the Magicien: its ball rises past 20 ft over the open courtyard, so it spreads onto the
 *     Second Floor (one region on both, unrestricted, flagged with First Floor) and takes both; the Clerc, within the ball behind a First
 *     Floor wall, is spared.
 *  2. Full floor: over an open stretch of the courtyard a test floor is laid at 20 ft on the Second Floor, nine squares wide. The
 *     Magicien flies 10 ft up under it, the Ensorceleur flies 25 ft up right above it. Fireball aimed at the Magicien: the floor covers
 *     the whole drawing, so the area stays on First Floor, restricted, and only the Magicien is taken.
 *  3. Hole: the same floor with a one-square hole right above the Magicien. The area spreads; the Ensorceleur, seen through the hole,
 *     is taken; the Clerc, standing on the floor two squares away, is shielded by it and spared.
 *  4. Spirit Guardians (lasting, attached to its caster) cast by the Magicien flying 5 ft up, its band past 20 ft: it never spreads. It
 *     stays a restricted region on First Floor, as on main, and the Zombi behind a First Floor wall is not inside it.
 * In cases 1 to 3, the frames shown while the Fireball is aimed light exactly the creatures that roll. Positions, levels, hit points,
 * regions, the test floor, the view and the lent spells are put back.
 */
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const FRAMES = `const fr = await import(foundry.utils.getRoute("modules/dnd5e-combat/scripts/ui/area-aim-frames.mjs"));`;

/** A Second Floor balcony over the First Floor courtyard (as zone-niveau-visee), an open stretch, and a wall square for the Zombi. */
const SCAN = `
const scene = canvas.scene; const g = scene.grid.size; const d = scene.dimensions;
const upper = scene.levels.find(l => l.elevation.base === 20); const lower = scene.levels.find(l => l.elevation.base === 0);
if ( !upper || !lower ) return null;
const floors = scene.getSurfaces({ type: "move", level: upper.id }).filter(s => (s.elevation >= upper.elevation.bottom) && (s.elevation < upper.elevation.top));
const floored = p => floors.some(s => s.region?.polygonTree?.testPoint(p));
const blocked = (a, b, level) => !!CONFIG.Canvas.polygonBackends.move.testCollision(a, b, { type: "move", mode: "any", level });
const square = (i, j) => ({ x: d.sceneX + (j + 0.5) * g, y: d.sceneY + (i + 0.5) * g });
const rows = Math.floor(d.sceneHeight / g), cols = Math.floor(d.sceneWidth / g);
let balcony = null, open = null, wall = null;
for ( let i = 1; i < rows - 1; i++ ) for ( let j = 4; j < cols - 4; j++ ) {
  const p = square(i, j);
  for ( const dir of [1, -1] ) {
    if ( balcony?.behind ) break;
    const at = k => ({ x: p.x + (dir * k * g), y: p.y });
    if ( !floored(p) || !floored(at(-1)) || !floored(at(-2)) || [1, 2, 3].some(k => floored(at(k))) ) continue;
    if ( blocked(at(-2), at(3), upper) || blocked(at(1), at(3), lower) ) continue;
    let behind = null;
    for ( let dy = -3; (dy <= 3) && !behind; dy++ ) for ( let dx = -3; (dx <= 3) && !behind; dx++ ) {
      const q = { x: at(3).x + (dx * g), y: at(3).y + (dy * g) };
      if ( ((dx * dx) + (dy * dy) <= 9) && blocked(at(3), q, lower) ) behind = q;
    }
    if ( !balcony || behind ) balcony = { p, dir, behind };
  }
  // An open square: no Second Floor floor over it or its neighbours, no First Floor wall within two squares (the test floor then
  // covers the whole ball, nine squares wide).
  if ( !open && (i > 5) && (i < rows - 6) && (j > 13) && (j < cols - 6) ) {
    let clear = true;
    for ( let di = -2; (di <= 2) && clear; di++ ) for ( let dj = -2; (dj <= 2) && clear; dj++ ) {
      const q = square(i + di, j + dj);
      if ( ((Math.abs(di) <= 1) && (Math.abs(dj) <= 1) && floored(q)) || blocked(p, q, lower) || blocked(p, q, upper) ) clear = false;
    }
    if ( clear ) open = p;
  }
  if ( !wall && blocked(p, { x: p.x + 2 * g, y: p.y }, lower) && !blocked(p, { x: p.x - g, y: p.y }, lower) ) wall = { p, q: { x: p.x + 2 * g, y: p.y } };
}
return { balcony, open, wall, upper: upper.id, lower: lower.id, g };`;

/** The area just created, as the core and the engine hold it. */
const AREA = `const r = canvas.scene.regions.get(args.id);
return r ? { levels: [...r.levels], bottom: r.elevation.bottom, top: r.elevation.top, restricted: r.restriction.enabled,
  flag: r.getFlag("dnd5e-combat", "crossLevels") ?? null, polygons: r.polygons.length } : null;`;

export default {
  scene: "keep",
  name: "zone-multi-niveaux — an instant area crosses into another level only where it reaches it, cut by walls (#380 step 9a amended)",

  async run(ctx) {
    const run = async (code, args={}) => (await ctx.call("run-script", { code, args }))?.result;
    const [sorc, mage, cleric, zombi, warlock, wraith] = await Promise.all(["Ensorceleur", "Magicien", "Clerc", "Zombi", "Occultiste", "Âme-en-peine"]
      .map(n => ctx.token(n)));
    const spot = await run(SCAN);
    if ( !spot?.balcony || !spot.open ) { ctx.log(`no balcony or no open stretch in Restored Keep (${JSON.stringify(spot)}): not applicable`); return; }
    const { balcony, open, wall, upper, lower, g } = spot;
    for ( const [key, value] of [["climbSystem", false], ["volumes", true]] ) {
      const set = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: set.before }).catch(() => {}));
    }
    const shown0 = await run(`return canvas.level?.id ?? null;`);
    ctx.restore(() => run(`await canvas.scene.view({ level: args.id }); return true;`, { id: shown0 }));
    for ( const t of [sorc, mage, cleric, zombi, warlock, wraith] ) {
      const home = { x: t.x, y: t.y, elevation: t.elevation ?? 0, levelId: t.level };
      ctx.restore(() => ctx.call("move-token", { tokenId: t.id, ...home, action: "displace" }).catch(() => {}));
      // dnd5e holds hit points at their maximum: a temporary maximum of +300 keeps every creature up through all the Fireballs.
      const hp = await run(`const a = canvas.scene.tokens.get(args.id).actor; const h = a.system.attributes.hp;
        const before = { value: h.value, tempmax: h.tempmax ?? 0 };
        await a.update({ "system.attributes.hp.tempmax": before.tempmax + 300 });
        await a.update({ "system.attributes.hp.value": before.value + 300 });
        const now = a.system.attributes.hp; return { ...before, now: { value: now.value, max: now.max, tempmax: now.tempmax } };`, { id: t.id });
      ctx.restore(() => run(`const a = canvas.scene.tokens.get(args.id).actor;
        await a.update({ "system.attributes.hp.tempmax": args.hp.tempmax, "system.attributes.hp.value": args.hp.value }); return true;`, { id: t.id, hp }));
    }
    const fireball = await ctx.ensureItem(sorc, `${PHB}phbsplFireball00`, { system: { method: "atwill" } });
    const place = async (t, at, levelId, elevation) => {
      const moved = await ctx.call("move-token", { tokenId: t.id, x: at.x - (g / 2), y: at.y - (g / 2), levelId, elevation, action: "displace" });
      if ( !moved.moved ) throw new Error(`move-token ${t.name}: ${moved.warning ?? "refused"}`);
    };
    // Out of every ball, one square of its own per creature (two creatures may not end on one square): a refused move fails the case.
    const spare = [sorc, mage, cleric, zombi, warlock, wraith].map(t => t.id);
    const away = t => place(t, { x: open.x - (12 * g), y: open.y + ((spare.indexOf(t.id) - 2) * g) }, lower, 0);
    const regionIds = () => run(`return canvas.scene.regions.map(r => r.id);`);

    /** The Sorcerer casts Fireball at `at`: the frames while aimed there, the area, and who rolled. */
    const cast = async (label, at) => {
      await run(`await canvas.scene.view({ level: args.id }); return true;`, { id: lower });
      await pause(1200);
      const before = new Set(await regionIds());
      // Every region made or removed while the spell resolves, as created: an instant area may be gone before it can be read.
      await run(`const log = globalThis._dasAreaLog = [];
        const snap = r => ({ id: r.id, levels: [...r.levels], bottom: r.elevation.bottom, top: r.elevation.top, restricted: r.restriction.enabled,
          flag: r.getFlag("dnd5e-combat", "crossLevels") ?? null, polygons: r.polygons.length, at: Date.now() });
        globalThis._dasAreaHooks = [["createRegion", Hooks.on("createRegion", r => log.push({ made: snap(r) }))],
          ["deleteRegion", Hooks.on("deleteRegion", r => log.push({ gone: r.id, at: Date.now() }))]];
        return true;`);
      const start = await ctx.call("call-module-api", { moduleId: "dnd5e-combat", fn: "use", args: { tokenId: sorc.id, itemId: fireball }, waitMs: 500 });
      await pause(1500);
      const framed = await run(`${FRAMES}
        const ev = new PIXI.FederatedPointerEvent(canvas.app.renderer.events);
        const p = canvas.stage.worldTransform.apply(new PIXI.Point(args.x, args.y));
        ev.global.set(p.x, p.y); ev.target = canvas.stage; ev.currentTarget = canvas.stage; ev.type = "pointermove";
        ev.nativeEvent = new PointerEvent("pointermove"); canvas.mousePosition.set(args.x, args.y);
        if ( canvas.regions._placementContext ) canvas.stage.emit("pointermove", ev);
        return fr.aimFramesNow()?.lit ?? null;`, at);
      const placed = await ctx.engine("placeRegionAt", at);
      if ( !placed?.placed ) throw new Error(`${label}: area not placed`);
      await pause(800);
      const dialogs = await ctx.call("list-dialogs").catch(err => ({ error: err.message }));
      const notes = await run(`return (ui.notifications?.queue ?? []).concat([...(ui.notifications?.active ?? [])]).map(n => n.message ?? n.textContent ?? String(n)).slice(-5);`).catch(() => null);
      const casterAt = await run(`const t = canvas.scene.tokens.get(args.id); return { x: t.x, y: t.y, elevation: t.elevation, level: t.level,
        statuses: [...(t.actor?.statuses ?? [])] };`, { id: sorc.id });
      ctx.log(`${label}: caster ${JSON.stringify(casterAt)}`);
      ctx.log(`${label}: after placing, dialogs ${JSON.stringify(dialogs).slice(0, 600)}; notifications ${JSON.stringify(notes)}`);
      let r = start;
      for ( let n = 0; !r.settled && (n < 20); n++ ) r = await ctx.call("call-module-api", { callId: r.callId, waitMs: 4000 });
      const made = (await regionIds()).filter(id => !before.has(id));
      for ( const id of made ) ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {}));
      const log = await run(`for ( const [hook, id] of globalThis._dasAreaHooks ?? [] ) Hooks.off(hook, id);
        const log = globalThis._dasAreaLog ?? []; delete globalThis._dasAreaLog; delete globalThis._dasAreaHooks; return log;`);
      const first = (log ?? []).find(e => e.made)?.made ?? null;
      const live = made.length ? await run(AREA, { id: made[0] }) : null;
      const area = live ?? first;
      ctx.log(`${label}: regions while resolving ${JSON.stringify(log)}; use ${JSON.stringify({ settled: r.settled, error: r.error ?? r.result?.error,
        message: r.result?.messageId ?? null, warning: r.result?.warning ?? null })}`);
      const resolution = r.result?.messageId ? await ctx.settle(r.result.messageId, { timeoutMs: 60000 }).catch(() => null) : null;
      const taken = (resolution?.targets ?? []).map(t => t.name).sort();
      ctx.log(`${label}: area ${JSON.stringify(area)}; framed ${JSON.stringify(framed)}; taken ${JSON.stringify(taken)}`);
      ctx.expect(JSON.stringify([...(framed ?? [])].sort()) === JSON.stringify(taken), `${label}: the frames while aiming light the creatures that roll`);
      for ( const id of made ) await ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});
      return { area, taken };
    };

    ctx.log("1. Balcony");
    {
      const east = k => ({ x: balcony.p.x + (balcony.dir * k * g), y: balcony.p.y });
      await place(sorc, balcony.p, upper, 20);
      await place(mage, east(3), lower, 15);
      if ( balcony.behind ) await place(cleric, balcony.behind, lower, 0); else await away(cleric);
      await away(zombi);
      await away(warlock);
      const { area, taken } = await cast("1. balcony", east(3));
      ctx.expect(!!area && area.levels.includes(upper) && area.levels.includes(lower) && !area.restricted && (area.flag?.from === lower)
        && (area.polygons > 0), "1. one region on both floors, unrestricted, flagged with First Floor, not empty");
      ctx.expect(taken.includes("Magicien") && taken.includes("Ensorceleur"), "1. the Magicien in the courtyard and the Ensorceleur on the balcony are taken");
      if ( balcony.behind ) ctx.expect(!taken.includes("Clerc"), "1. the Clerc, within the ball behind a First Floor wall, is spared");
      else ctx.log("no First Floor wall near the aimed point: the cut is not checked on a creature");
    }

    // The test floor over the open stretch: nine squares wide on the Second Floor, at its floor.
    const side = 9 * g;
    const rect = { type: "rectangle", x: open.x - (side / 2), y: open.y - (side / 2), width: side, height: side };
    // The hole: the Magicien's square and the next one east, where the Clerc flies.
    const hole = { type: "rectangle", x: open.x - (g / 2), y: open.y - (g / 2), width: 2 * g, height: g, hole: true };
    const east1 = { x: open.x + g, y: open.y };
    const surface = await ctx.call("create-surface", { name: "DAS test floor (zone-multi-niveaux)", elevation: 20, levels: [upper],
      shapes: [rect], blocks: ["move"] }).catch(err => ({ error: err.message }));
    const floorId = surface?.id ?? surface?.regionId ?? surface?.region?.id ?? null;
    if ( !ctx.expect(!!floorId, `a test floor at 20 ft on the Second Floor (${surface?.error ?? floorId})`) ) return;
    ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: floorId }).catch(() => {}));
    // The caster casts from out of the ball, the bystanders stand away; the Magicien flies 10 ft up under the floor.
    await away(sorc);
    await away(wraith);
    await place(mage, open, lower, 10);

    ctx.log("2. Full floor");
    {
      await place(cleric, east1, upper, 25);
      await away(zombi);
      const { area, taken } = await cast("2. full floor", open);
      ctx.expect(!!area && (JSON.stringify(area.levels) === JSON.stringify([lower])) && area.restricted && !area.flag,
        "2. the floor covers the whole drawing: the area stays on First Floor, restricted, not flagged");
      ctx.expect(taken.includes("Magicien") && !taken.includes("Clerc"), "2. only the Magicien, under the floor, is taken; the Clerc over it is not");
    }

    ctx.log("3. A hole in the floor");
    {
      await run(`const r = canvas.scene.regions.get(args.id); await r.update({ shapes: [...r.shapes.map(s => s.toObject()), args.hole] }); return true;`,
        { id: floorId, hole });
      await place(cleric, east1, upper, 25);
      await place(zombi, { x: open.x - (2 * g), y: open.y }, upper, 20);
      const { area, taken } = await cast("3. hole", open);
      ctx.expect(!!area && area.levels.includes(upper) && area.levels.includes(lower) && !area.restricted && (area.flag?.from === lower),
        "3. through the hole, the area spreads onto the Second Floor, unrestricted and flagged");
      ctx.expect(taken.includes("Magicien") && taken.includes("Clerc"), "3. the Magicien and the Clerc, above the hole, are taken");
      ctx.expect(!taken.includes("Zombi"), "3. the Zombi, standing on the floor two squares away, is shielded by it");
    }
    await ctx.call("delete-scene-object", { type: "Region", objectId: floorId }).catch(() => {});

    ctx.log("4. Spirit Guardians behind a wall");
    if ( !wall ) ctx.log("no First Floor wall found: not applicable");
    else {
      await away(cleric);
      await place(mage, wall.p, lower, 5);
      await place(zombi, wall.q, lower, 0);
      await run(`await canvas.scene.view({ level: args.id }); return true;`, { id: lower });
      await pause(1000);
      const spellId = await ctx.ensureItem(mage, `${PHB}phbsplSpiritGuar`);
      const v3 = !!((await ctx.call("get-actor", { actorId: mage.actorId })).items ?? []).find(i => i._id === spellId)?.system?.activities?.tevaatMC9LZxVPLS;
      const used = await ctx.engine("use", { tokenId: mage.id, itemId: spellId, ...(v3 ? { activityId: "tevaatMC9LZxVPLS" } : { activityType: "save" }) });
      for ( const reg of used.regions ?? [] ) ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: reg.id }).catch(() => {}));
      ctx.restore(async () => {
        const actor = await ctx.call("get-actor", { actorId: mage.actorId });
        for ( const e of (actor.effects ?? []).filter(e => /concentr/i.test(e.name ?? "")) ) {
          await ctx.call("remove-embedded-effect", { uuid: `Actor.${mage.actorId}`, effectId: e._id ?? e.id }).catch(() => {});
        }
      });
      const [region] = used.regions ?? [];
      if ( ctx.expect(!!region, "4. Spirit Guardians is up") ) {
        await pause(1500);
        const read = await run(`const r = canvas.scene.regions.get(args.id); const z = canvas.scene.tokens.get(args.z);
          return { levels: [...r.levels], bottom: r.elevation.bottom, top: r.elevation.top, restricted: r.restriction.enabled,
            flag: r.getFlag("dnd5e-combat", "crossLevels") ?? null, inside: z.testInsideRegion(r) };`, { id: region.id, z: zombi.id });
        ctx.log(`4. Spirit Guardians: ${JSON.stringify(read)}`);
        ctx.expect(read.top > 20, `4. its band rises past the Second Floor's floor (${read.bottom} to ${read.top})`);
        ctx.expect(read.restricted && !read.flag && (JSON.stringify(read.levels) === JSON.stringify([lower])),
          "4. a lasting area attached to its caster never spreads: restricted, on First Floor only, as on main");
        ctx.expect(read.inside === false, "4. the Zombi behind the First Floor wall is not inside it");
      }
    }
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
