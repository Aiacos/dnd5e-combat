/**
 * Areas as volumes, step 4 (issue #380; draft rows AOE-21, AOE-31, AOE-V05, AOE-V07 in prive/specs/AREAS-volumes.draft.md): the
 * balcony case. In Restored Keep, the screen shows Second Floor; the Ensorceleur stands on a Second Floor floor at its edge, the courtyard below past that edge belongs to First Floor. Fireball (Player's Handbook, at will) is cast through dnd5e's own
 * placement (`placeRegionAt`, as a click):
 *  1. aimed at the Magicien, on First Floor three squares past the edge: the area lands on First Floor, centred on the Magicien's
 *     middle, and the Magicien is taken; its ball reaching 22.5 ft, it spreads to Second Floor, cut by the engine (step 9a);
 *  2. aimed at the bare ground there: the area lands on First Floor, centred on that ground;
 *     The screen switches to First Floor first, so that the core cuts the area by First Floor's walls: the Clerc, within 15 ft of the
 *     centre but behind such a wall, is spared;
 *  3. aimed at the Magicien just past the edge, the Ensorceleur two squares back: the Second Floor floor stands between its eyes and
 *     that point — no clear path (`rangedPlacement`, without opening the placement);
 *  4. the view cannot switch (a stub): the area stays at the Ensorceleur's height, placed from Second Floor, never empty; its ball
 *     reaching the courtyard, it spreads to First Floor (step 9a);
 *  5. Burning Hands (a Cone from the caster) aimed at the Magicien below and clicked with real pointer events: the user is warned that
 *     the area stays on the caster's level; aimed at bare ground, with the Magicien highlighted when the placement opens, no warning.
 * Before step 4 the area stayed on the level shown (Second Floor), at the Ensorceleur's height, and the clear path was a level line.
 * Without a Second Floor balcony over First Floor, the scenario says it is not applicable. Positions, levels, hit points, regions, the
 * view and the lent spell are put back.
 */
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * A floored Second Floor square, two more floored behind it, whose three squares on one side (east or west) have no floor of that level
 * and no wall in the way; preferably one with a First Floor wall near the aimed square.
 */
const SCAN = `
const scene = canvas.scene; const g = scene.grid.size;
const upper = scene.levels.find(l => l.elevation.base === 20); const lower = scene.levels.find(l => l.elevation.base === 0);
if ( !upper || !lower ) return null;
const floors = scene.getSurfaces({ type: "move", level: upper.id }).filter(s => (s.elevation >= upper.elevation.bottom) && (s.elevation < upper.elevation.top));
const floored = p => floors.some(s => s.region?.polygonTree?.testPoint(p));
const blocked = (a, b, level) => !!CONFIG.Canvas.polygonBackends.move.testCollision(a, b, { type: "move", mode: "any", level });
const d = scene.dimensions;
let first = null;
for ( let i = 1; i < (d.sceneHeight / g) - 1; i++ ) {
  for ( let j = 4; j < (d.sceneWidth / g) - 4; j++ ) {
    const p = { x: d.sceneX + (j + 0.5) * g, y: d.sceneY + (i + 0.5) * g };
    for ( const dir of [1, -1] ) {
      const at = k => ({ x: p.x + (dir * k * g), y: p.y });
      if ( !floored(p) || !floored(at(-1)) || !floored(at(-2)) || [1, 2, 3].some(k => floored(at(k))) ) continue;
      if ( blocked(at(-2), at(3), upper) || blocked(at(1), at(3), lower) ) continue;
      // A square within three of the aimed one (inside the ball), behind a First Floor wall seen from it: the cut must spare it.
      let behind = null;
      for ( let dy = -3; (dy <= 3) && !behind; dy++ ) for ( let dx = -3; (dx <= 3) && !behind; dx++ ) {
        const q = { x: at(3).x + (dx * g), y: at(3).y + (dy * g) };
        if ( ((dx * dx) + (dy * dy) <= 9) && blocked(at(3), q, lower) ) behind = q;
      }
      const found = { p, dir, behind, upper: upper.id, lower: lower.id, g };
      if ( behind ) return found;
      first ??= found;
    }
  }
}
return first;`;

export default {
  scene: "keep",
  name: "zone-niveau-visee — a Fireball from a balcony at the courtyard below lands on the lower level (#380 step 4)",

  async run(ctx) {
    const run = async (code, args={}) => (await ctx.call("run-script", { code, args }))?.result;
    const sorc = await ctx.token("Ensorceleur");
    const mage = await ctx.token("Magicien");
    const spot = await run(SCAN);
    if ( !spot ) { ctx.log("no Second Floor balcony over First Floor: not applicable"); return; }
    const { p, dir, behind, upper, lower, g } = spot;
    const cleric = await ctx.token("Clerc");
    const climb = await ctx.engine("setting", { key: "climbSystem", value: false });
    ctx.restore(() => ctx.engine("setting", { key: "climbSystem", value: climb.before }).catch(() => {}));
    const volumes = await ctx.engine("setting", { key: "volumes", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "volumes", value: volumes.before }).catch(() => {}));
    const shown0 = await run(`return canvas.level?.id ?? null;`);
    ctx.restore(() => run(`await canvas.scene.view({ level: args.id }); return true;`, { id: shown0 }));
    for ( const t of [sorc, mage, cleric] ) {
      const home = { x: t.x, y: t.y, elevation: t.elevation ?? 0, levelId: t.level };
      ctx.restore(() => ctx.call("move-token", { tokenId: t.id, ...home, action: "displace" }).catch(() => {}));
    }
    const hp0 = await ctx.hp(mage);
    ctx.restore(() => ctx.setHp(mage, hp0));
    // Step 9a: in case 4 the ball spreads and takes its own caster; it must stay up for case 5.
    const hpSorc = await ctx.hp(sorc);
    ctx.restore(() => ctx.setHp(sorc, hpSorc));
    await ctx.setHp(sorc, 300);
    const fireball = await ctx.ensureItem(sorc, `${PHB}phbsplFireball00`, { system: { method: "atwill" } });
    const place = async (t, at, levelId, elevation) => {
      const moved = await ctx.call("move-token", { tokenId: t.id, x: at.x - (g / 2), y: at.y - (g / 2), levelId, elevation, action: "displace" });
      if ( !moved.moved ) throw new Error(`move-token ${t.name}: ${moved.warning ?? "refused"}`);
    };
    const east = k => ({ x: p.x + (dir * k * g), y: p.y });
    await place(sorc, p, upper, 20);
    await place(mage, east(3), lower, 0);
    if ( behind ) await place(cleric, behind, lower, 0);
    await run(`await canvas.scene.view({ level: args.id }); return true;`, { id: upper });
    await pause(1500);

    const regionsNow = () => run(`return canvas.scene.regions.map(r => r.id);`);
    const regionInfo = id => run(`const r = canvas.scene.regions.get(args.id); return r ? { bottom: r.elevation.bottom, top: r.elevation.top, levels: [...r.levels],
      cut: !!r._source._shapeConstraints?.length, empty: !r.polygons?.length, shown: canvas.level?.id,
      cross: r.getFlag("dnd5e-combat", "crossLevels") ?? null, restricted: r.restriction.enabled } : null;`, { id });
    const showUpper = () => run(`await canvas.scene.view({ level: args.id }); return canvas.level?.id;`, { id: upper });
    const drop = id => ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});
    const castAt = async (at, { view=true }={}) => {
      await ctx.setHp(mage, 300);
      if ( view ) await showUpper();
      await pause(800);
      const before = new Set(await regionsNow());
      const start = await ctx.call("call-module-api", { moduleId: "dnd5e-combat", fn: "use", args: { tokenId: sorc.id, itemId: fireball }, waitMs: 500 });
      await pause(1500);
      const placed = await ctx.engine("placeRegionAt", at);
      if ( !placed?.placed ) throw new Error(`area not placed at ${JSON.stringify(at)}`);
      let r = start;
      for ( let n = 0; !r.settled && (n < 20); n++ ) r = await ctx.call("call-module-api", { callId: r.callId, waitMs: 4000 });
      const made = (await regionsNow()).filter(id => !before.has(id));
      for ( const id of made ) ctx.restore(() => drop(id));
      const info = made.length ? await regionInfo(made[0]) : null;
      const used = r.result;
      const resolution = used?.messageId ? await ctx.settle(used.messageId, { timeoutMs: 60000 }).catch(() => null) : null;
      for ( const id of made ) await drop(id);
      return { info, taken: (resolution?.targets ?? []).map(t => t.name) };
    };

    ctx.log("1. Fireball at the Magicien, on First Floor past the balcony's edge");
    {
      const { info, taken } = await castAt(east(3));
      ctx.expect(!!info && (info.cross?.from === lower) && info.levels.includes(upper), `the area is placed on First Floor and, its ball reaching 22.5 ft, spreads to Second Floor (step 9a; ${JSON.stringify(info)})`);
      ctx.expect(!!info && (info.shown === lower), "the screen now shows First Floor, the courtyard's level");
      ctx.expect(!!info && !info.restricted && !info.empty, "the area is unrestricted, cut by the engine; it is not empty");
      ctx.expect(!!info && Math.abs(((info.bottom + info.top) / 2) - 2.5) < 0.01, "centred on the Magicien's middle, 2.5 ft");
      ctx.expect(taken.includes("Magicien"), `the Magicien is taken (taken: ${taken.join(", ") || "none"})`);
      if ( behind ) ctx.expect(!taken.includes("Clerc"), "the Clerc, within the ball behind a First Floor wall, is spared");
      else ctx.log("no First Floor wall near the aimed point: the cut is not checked on a creature");
    }
    ctx.log("2. Fireball at the bare ground there");
    await ctx.call("move-token", { tokenId: mage.id, x: mage.x, y: mage.y, elevation: mage.elevation ?? 0, levelId: mage.level, action: "displace" });
    await pause(500);
    {
      const bare = east(3);
      const { info } = await castAt(bare);
      ctx.expect(!!info && info.levels.includes(lower) && !info.levels.includes(upper) && Math.abs((info.bottom + info.top) / 2) < 0.01,
        `the area lands on First Floor, centred on its ground; it does not reach Second Floor (${JSON.stringify(info)})`);
    }
    ctx.log("3. The Magicien just past the edge, the Ensorceleur two squares back: the floor is in the way");
    await showUpper();
    await place(sorc, east(-2), upper, 20);
    await place(mage, east(1), lower, 0);
    await pause(500);
    const steep = await ctx.engine("rangedPlacement", { tokenId: sorc.id, itemId: fireball, shapes: [{ type: "circle", x: east(1).x, y: east(1).y, radius: 4 * g }] });
    ctx.expect(steep?.problem === "hidden", `no clear path through the Second Floor floor (${JSON.stringify(steep)})`);

    ctx.log("4. The view cannot switch: the area stays on the level shown, not empty");
    await place(sorc, p, upper, 20);
    await place(mage, east(3), lower, 0);
    await showUpper();
    await pause(800);
    await run(`canvas.scene._dasNoView = canvas.scene.view; canvas.scene.view = async () => { throw new Error("probe: no switch"); }; return true;`);
    ctx.restore(() => run(`if ( canvas.scene._dasNoView ) { canvas.scene.view = canvas.scene._dasNoView; delete canvas.scene._dasNoView; } return true;`));
    {
      const { info, taken } = await castAt(east(3), { view: false }).catch(err => ({ info: null, taken: [], err }));
      await run(`if ( canvas.scene._dasNoView ) { canvas.scene.view = canvas.scene._dasNoView; delete canvas.scene._dasNoView; } return true;`);
      ctx.expect(!!info && info.levels.includes(upper) && !info.empty, `the area stays on Second Floor and is not empty (${JSON.stringify(info)})`);
      ctx.expect(!!info && Math.abs(((info.bottom + info.top) / 2) - 20) < 0.01, "at the Ensorceleur's height (its feet, 20 ft)");
      // Step 9a: centred on the balcony's edge at 20 ft, the ball reaches 0 ft and spreads to First Floor (before: Second Floor only).
      ctx.expect(!!info && info.levels.includes(lower) && (info.cross?.from === upper), "its ball reaching the courtyard, it spreads to First Floor");
      ctx.log(`taken: ${taken.join(", ") || "none"}`);
    }

    ctx.log("5. Burning Hands aimed with the pointer: at the Magicien below, then at bare ground");
    const hands = await ctx.ensureItem(sorc, `${PHB}phbsplBurningHan`, { system: { method: "atwill" } });
    await showUpper();
    await pause(800);
    await run(`globalThis._dasWarns = []; const w = ui.notifications.warn; ui.notifications._dasWarn = w;
      ui.notifications.warn = function(m, o) { globalThis._dasWarns.push(String(m)); return w.call(this, m, o); }; return true;`);
    const unwrap = () => run(`if ( ui.notifications._dasWarn ) { ui.notifications.warn = ui.notifications._dasWarn; delete ui.notifications._dasWarn; }
      return true;`);
    ctx.restore(unwrap);
    // The view centred on the balcony, so that no point aimed at is near an edge of the window (the core scrolls the view there).
    await run(`await canvas.animatePan({ x: args.x, y: args.y, scale: 0.5, duration: 0 }); return true;`, p);
    const pointer = (at, click=false) => run(`const pause = ms => new Promise(r => setTimeout(r, ms));
      const view = canvas.app.view, c = canvas.clientCoordinatesFromCanvas(args.at);
      const send = (type, x, o={}) => view.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: c.y,
        pointerId: 1, pointerType: "mouse", isPrimary: true, button: -1, buttons: 0, ...o }));
      send("pointermove", c.x - 3); await pause(200); send("pointermove", c.x); await pause(300);
      const seen = { placing: !!canvas.regions._placementContext, hover: canvas.tokens.hover?.name ?? null };
      if ( args.click ) { send("pointerdown", c.x, { button: 0, buttons: 1 }); await pause(60); send("pointerup", c.x, { button: 0 }); await pause(300); }
      return { ...seen, open: !!canvas.regions._placementContext };`, { at, click });
    /** Burning Hands from the keyboard: the pointer rests on `from` when the placement opens, then goes and clicks at `to`. */
    const burn = async (from, to) => {
      await showUpper();
      await run(`globalThis._dasWarns = []; return true;`);
      const rest = await pointer(from);
      const before = new Set(await regionsNow());
      const start = await ctx.call("call-module-api", { moduleId: "dnd5e-combat", fn: "use", args: { tokenId: sorc.id, itemId: hands }, waitMs: 500 });
      await pause(1500);
      const click = await pointer(to, true);
      let r = start;
      for ( let n = 0; !r.settled && (n < 20); n++ ) r = await ctx.call("call-module-api", { callId: r.callId, waitMs: 4000 });
      const made = (await regionsNow()).filter(id => !before.has(id));
      for ( const id of made ) { ctx.restore(() => drop(id)); await drop(id); }
      return { rest, click, made: made.length, warns: await run(`return globalThis._dasWarns ?? [];`) };
    };
    const told = r => r.warns.some(m => m.includes("Magicien"));
    const bare = { x: east(2).x, y: east(2).y };
    const at = await burn(bare, east(3));
    ctx.expect(at.click.placing && !at.click.open && (at.made === 1), `the Cone was aimed at the Magicien and placed by the click (${JSON.stringify(at)})`);
    ctx.expect(told(at), `the user is told the Cone stays on the caster's level (${JSON.stringify(at.warns)})`);
    const away = await burn(east(3), bare);
    ctx.expect(away.click.placing && !away.click.open && (away.made === 1), `the Cone was aimed at bare ground and placed by the click (${JSON.stringify(away)})`);
    ctx.expect(!told(away), `aimed at bare ground, no such warning, the Magicien highlighted when the placement opened (${away.rest.hover ?? "nothing"}) or not`);
    await unwrap();
  }
};
