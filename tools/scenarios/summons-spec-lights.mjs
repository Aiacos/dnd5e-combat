/**
 * Summons spec (prive/specs/SUMMONS.md), Dancing Lights and Invoke Duplicity on the GM side, Arène de test. Spells and features lent
 * from the Player's Handbook; three lights placed at once by the summon activity (a test placement instead of dnd5e's clicks).
 *  1. Dancing Lights, the Magicien's turn: moving one light pays the Bonus Action, moving another in the same turn is free — one
 *     command moves them all (SUM-44); a light raised 110 ft above the Magicien stays, one raised 140 ft disappears (beyond the spell's
 *     range, 120 ft). The GM moves the ground light 30 ft along, alone: it moves (the 20 ft rule binds players only); the
 *     Magicien flies up 130 ft: the ground light disappears, the high one stays (the caster moving away).
 *  2. Invoke Duplicity, out of combat: the illusion wears the Clerc's image (SUM-46); Sacred Flame (60 ft) on the Zombi 70 ft away is
 *     out of range from the Clerc alone, in range with the illusion 10 ft from the Zombi (SUM-46).
 *  3. In combat, the Clerc's turn: the illusion asked to go 40 ft stops at 30 ft and the move pays the Bonus Action (SUM-45).
 *  4. "Dismiss" on the illusion (no concentration): the token goes (SUM-52).
 *  5. A new illusion; the Clerc Incapacitated: the illusion goes (SUM-47).
 * Fixed: initiative. Restored: combat, positions, statuses, effects, summoned tokens, lent items.
 */
const PHB = "Compendium.dnd-players-handbook.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Places the creatures of an item's summon activity at the given points, without consuming anything (GM page). */
const PLACE = `
const token = canvas.scene.tokens.get(args.caster);
const item = token?.actor?.items.get(args.item);
const activity = item?.system.activities.find(a => a.type === "summon");
if ( !activity ) return { error: "no summon activity" };
await activity.use({ consume: false, create: { summons: false }, "dnd5e-combat": { confirmed: true, autoReact: "none", placeSummons: false } },
  { configure: false });
activity.getPlacement = async () => args.points.map(p => ({ x: p.x, y: p.y, elevation: 0, rotation: 0 }));
try {
  const created = await activity.placeSummons({ profile: activity.profiles[0]?._id });
  return { tokens: (created ?? []).map(t => ({ id: t.id, name: t.name, img: t.texture?.src ?? null })) };
} finally { delete activity.getPlacement; }`;

export default {
  name: "summons spec — Dancing Lights and Invoke Duplicity: shared command, range, image, cast from, distance, ends (SUM-44…47, 52)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const names = ["Clerc", "Magicien", "Zombi"];
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required: not applicable`); return; }
    const [cleric, mage, zombi] = await Promise.all(names.map(n => ctx.token(n)));
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 })).result;
    const grid = await ctx.gridSize();
    const tokens0 = new Set(tokens.map(t => t.id));
    const effects0 = new Map();
    for ( const t of [cleric, mage] ) effects0.set(t.id, new Set((await ctx.effects(t)).map(e => e._id ?? e.id)));
    ctx.restore(async () => {
      if ( ctx.ownCombat ) await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
      ctx.ownCombat = null;
      await ctx.call("set-status", { tokenId: cleric.id, statusId: "incapacitated", active: false }).catch(() => {});
      await gm(`const a = canvas.scene.tokens.get(args.id)?.actor; if ( a?.concentration?.effects?.size ) await a.endConcentration(); return true;`,
        { id: mage.id }).catch(() => {});
      await pause(1500);
      for ( const t of await ctx.liveTokens() ) if ( !tokens0.has(t.id) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
      for ( const t of [cleric, mage] ) {
        const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: t.id });
        for ( const e of (await ctx.effects(t)).filter(e => !effects0.get(t.id).has(e._id ?? e.id)) ) {
          await ctx.call("remove-embedded-effect", { documentType: "Actor", id: data.actorId, effectId: e._id ?? e.id }).catch(() => {});
        }
      }
    });
    const rect = await gm(`const r = canvas.scene.dimensions.sceneRect; return { x: r.x, y: r.y, w: r.width, h: r.height };`);
    const lightsSpell = await ctx.ensureItem(mage, PHB + "spells.Item.phbsplDancingLig");
    const duplicity = await ctx.ensureItem(cleric, PHB + "classes.Item.phbclcInvokeDupl");
    const flame = await ctx.ensureItem(cleric, PHB + "spells.Item.phbsplSacredFlam", { system: { method: "atwill" } });
    const place = async (caster, item, points) => {
      const r = await gm(PLACE, { caster: caster.id, item, points });
      await pause(2500);
      if ( r?.error ) ctx.log(`placement: ${r.error}`);
      return r?.tokens ?? [];
    };
    const live = async id => (await ctx.liveTokens()).some(t => t.id === id);
    const pos = async t => { const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: t.id }); return { x: data.x, y: data.y }; };
    const bonus = async t => (await ctx.engine("budget", { tokenId: t.id }))?.bonus ?? null;
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId; };
    const fight = async first => {
      await ctx.startCombat([first, zombi]);
      for ( const [i, t] of [first, zombi].entries() ) {
        const c = (await state()).combatants.find(x => x.tokenId === t.id);
        await ctx.call("set-initiative", { combatId: ctx.ownCombat, combatantId: c.id, value: 20 - (10 * i) });
      }
      for ( let i = 0; (i < 4) && ((await current()) !== first.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1200); }
      return (await current()) === first.id;
    };
    const endFight = async () => {
      if ( ctx.ownCombat ) await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
      ctx.ownCombat = null;
      await pause(1500);
    };

    // 1. Dancing Lights.
    const m = await ctx.position(mage);
    const dir = (m.x + (29 * grid) <= rect.x + rect.w) ? 1 : -1;
    if ( !ctx.expect(await fight(mage), "Dancing Lights: the Magicien's turn") ) return;
    const lights = await place(mage, lightsSpell, [1, 2, 3].map(i => ({ x: m.x + (dir * i * grid), y: m.y + grid })));
    if ( ctx.expect(lights.length === 3, `three lights placed (${lights.map(l => l.name).join(", ")})`) ) {
      const [a, b, c] = lights;
      const free = await bonus(mage);
      const a0 = await pos(a);
      await ctx.engine("move", { tokenId: a.id, point: { x: a0.x + (grid / 2), y: a0.y + grid + (grid / 2) } });
      await pause(2000);
      const afterA = await bonus(mage);
      const b0 = await pos(b);
      await ctx.engine("move", { tokenId: b.id, point: { x: b0.x + (grid / 2), y: b0.y + grid + (grid / 2) } });
      await pause(2000);
      const b1 = await pos(b);
      ctx.expect((free === 1) && (afterA === 0) && (b1.y === b0.y + grid) && ((await bonus(mage)) === 0),
        `SUM-44: one light moved pays the Bonus Action (${free} → ${afterA}), a second light moves in the same command (${b0.y} → ${b1.y}), nothing more paid`);
      // Raised rather than moved aside: the scene is not 120 ft wide everywhere (distances are measured in three dimensions). A flown
      // step (`rawMove`, as the elevation field would), not the connector's placement: a teleport is not a move for the leash.
      // Out of combat: no command caps the step (the leash holds whatever the turn).
      await endFight();
      await ctx.engine("rawMove", { tokenId: b.id, elevation: 110, action: "fly", settleMs: 6000 });
      await pause(2500);
      const high = await gm(`return canvas.scene.tokens.get(args.id)?.elevation ?? null;`, { id: b.id });
      ctx.expect(high === 110, `SUM-44: a light raised 110 ft above the Magicien stays (range 120 ft; elevation ${high})`);
      await ctx.engine("rawMove", { tokenId: c.id, elevation: 140, action: "fly", settleMs: 6000 });
      await pause(2500);
      const where = await gm(`const t = canvas.scene.tokens.get(args.c); if ( !t ) return null;
        return { x: t.x, y: t.y, elevation: t.elevation };`, { c: c.id });
      ctx.expect(!where, `SUM-44: a light raised 140 ft above the Magicien disappears (${where ? JSON.stringify(where) : "gone"})`);
      // SUM-44: the 20 ft rule binds players only — the GM moves the ground light 30 ft along, more than 20 ft from the other one.
      const a1 = await pos(a);
      const lone = { i: Math.round(a1.y / grid), j: Math.round(a1.x / grid) + (dir * 6) };
      await ctx.engine("rawMove", { tokenId: a.id, cell: lone, action: "fly", settleMs: 3000 });
      await pause(1500);
      const a2 = await pos(a);
      ctx.expect(Math.round(a2.x / grid) === lone.j, `SUM-44: the GM is not bound by the 20 ft rule — the light ends 30 ft away, alone (${a1.x} → ${a2.x})`);
      // SUM-44: the caster moving away — the Magicien flies up 130 ft: the ground light is now beyond 120 ft and disappears; the light
      // 110 ft up is 20 ft from him and stays.
      await ctx.engine("rawMove", { tokenId: mage.id, elevation: 130, action: "fly", settleMs: 6000 });
      await pause(2500);
      ctx.expect(!(await live(a.id)) && (await live(b.id)),
        `SUM-44: the caster moves away — the light now beyond 120 ft disappears, the one still within range stays (ground light ${(await live(a.id)) ? "still there" : "gone"}, high light ${(await live(b.id)) ? "there" : "gone"})`);
      await ctx.engine("rawMove", { tokenId: mage.id, elevation: 0, action: "fly", settleMs: 3000 });
    }
    await endFight();
    await gm(`const a = canvas.scene.tokens.get(args.id)?.actor; if ( a?.concentration?.effects?.size ) await a.endConcentration(); return true;`, { id: mage.id });
    await pause(1500);

    // 2. Invoke Duplicity: the image, and spells cast from the illusion's space.
    const cl = await ctx.position(cleric);
    const side = (cl.x + (15 * grid) <= rect.x + rect.w) ? 1 : -1;
    await ctx.stage({ tokens: { Zombi: [cl.x + (side * 14 * grid), cl.y] } });
    const zp = await ctx.position(zombi);
    const outOfRange = async () => (await ctx.engine("rangeCheck", { tokenId: cleric.id, itemId: flame, targetIds: [zombi.id] })).some(p => p.issue === "outOfRange");
    ctx.expect(await outOfRange(), "SUM-46 witness: Sacred Flame on the Zombi 70 ft away is out of range from the Clerc");
    let [illusion] = await place(cleric, duplicity, [{ x: zp.x - (side * 2 * grid), y: zp.y }]);
    if ( !ctx.expect(!!illusion, `the illusion is placed (${illusion?.name ?? "nothing"})`) ) return;
    const look = await gm(`return { mine: canvas.scene.tokens.get(args.c)?.texture?.src, its: canvas.scene.tokens.get(args.i)?.texture?.src };`, { c: cleric.id, i: illusion.id });
    ctx.expect(!!look.mine && (look.its === look.mine), `SUM-46: the illusion wears the Clerc's image (${look.its})`);
    ctx.expect(!(await outOfRange()), "SUM-46: with the illusion 10 ft from the Zombi, Sacred Flame is in range — cast from its space");

    // 3. In combat: one Bonus Action, 30 ft at most.
    if ( !ctx.expect(await fight(cleric), "Invoke Duplicity: the Clerc's turn") ) return;
    const i0 = await pos(illusion);
    const before = await bonus(cleric);
    await ctx.engine("move", { tokenId: illusion.id, point: { x: i0.x + (grid / 2), y: i0.y + (8 * grid) + (grid / 2) } });
    await pause(2500);
    const i1 = await pos(illusion);
    const went = Math.round((i1.y - i0.y) / grid);
    ctx.expect((went === 6) && (before === 1) && ((await bonus(cleric)) === 0),
      `SUM-45: asked for 40 ft, the illusion moves 30 ft (${went * 5} ft) for the Bonus Action (${before} → ${await bonus(cleric)})`);
    await endFight();

    // 4. Dismissed with no concentration: the token goes.
    const menu = await ctx.engine("menu", { tokenId: illusion.id, targetId: illusion.id });
    const label = (menu.labels ?? []).find(l => /^Dismiss /.test(l));
    if ( ctx.expect(!!label, `SUM-52: the menu offers to dismiss the illusion (${(menu.labels ?? []).join(" | ")})`) ) {
      await ctx.engine("menu", { tokenId: illusion.id, targetId: illusion.id, run: label });
      await pause(2500);
      ctx.expect(!(await live(illusion.id)), "SUM-52: no concentration — the illusion is removed");
    }

    // 5. The Clerc Incapacitated: the illusion goes.
    [illusion] = await place(cleric, duplicity, [{ x: zp.x - (side * 2 * grid), y: zp.y }]);
    if ( !ctx.expect(!!illusion, "a new illusion") ) return;
    await ctx.call("set-status", { tokenId: cleric.id, statusId: "incapacitated", active: true });
    await pause(2500);
    ctx.expect(!(await live(illusion.id)), "SUM-47: the Clerc Incapacitated, the illusion disappears");
    await ctx.call("set-status", { tokenId: cleric.id, statusId: "incapacitated", active: false });
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
