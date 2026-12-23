/**
 * Bait and Switch (Battle Master), played by the GM and by the Fighter's player (« claude player », opened by the bench: `players: true`),
 * out of combat. The swap is carried out by the active GM, whose client shows the refusals.
 *  1. The player uses it on the Cleric: places exchanged, one die spent, the player is asked who gets the die, the Cleric's AC goes up.
 *  2. The GM uses it on the Cleric made Large (2 × 2): they end side by side, on the squares the pair stood on; then again, back.
 *  3. The player, the Fighter Prone in midair (both hover at 5 ft): the GM's window, given up — nobody moves, no question about the AC.
 *  4. The same, forced: places exchanged at 5 ft.
 *  5. The Fighter held by a leash (Compelled Duel's, its source 35 ft behind): the GM's window; the Cleric moves one square (still next to
 *     the Fighter) while it is open; forced: the Fighter takes the Cleric's NEW square, the Cleric the Fighter's.
 *  6. The same leash, « forced » remembered for 60 s: the Cleric too far away, nobody moves.
 * Put back: ownership, lent items, class level, places, sizes, conditions, effects.
 */
const PLAYER = "claude player";
const PHB = "Compendium.dnd-players-handbook.classes.Item";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const WINDOW = ".dnd5e-combat-legality";

export default {
  name: "Bait and Switch — sizes, refused, forced, the ally moved meanwhile; GM and player",
  players: true,

  async run(ctx) {
    const { tokens, sceneId } = await ctx.scene();
    if ( !["Guerrier", "Clerc", "Paladin"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Guerrier, Clerc or Paladin missing: not applicable"); return; }
    const [fighter, cleric, paladin] = [await ctx.token("Guerrier"), await ctx.token("Clerc"), await ctx.token("Paladin")];
    const grid = await ctx.gridSize();
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args: { f: fighter.id, c: cleric.id, p: paladin.id, grid, ...args }, waitMs: 8000 }))?.result;
    const SET = `const [f, c, p] = [args.f, args.c, args.p].map(id => canvas.scene.tokens.get(id));
      const wait = ms => new Promise(r => setTimeout(r, ms));
      const put = (t, at) => t.move([{ elevation: 0, ...at, action: "displace" }], { animate: false, "dnd5e-combat": { altitude: true, cleared: true },
        constrainOptions: { ignoreWalls: true, ignoreTokens: true } });
      const off = async t => { for ( const s of ["prone", "hovering", "falling"] ) if ( t.actor.statuses.has(s) ) { await t.actor.toggleStatusEffect(s, { active: false }); await wait(250); } };`;
    const home = await gm(`${SET} return [f, c, p].map(t => ({ x: t._source.x, y: t._source.y, elevation: t._source.elevation, width: t._source.width, height: t._source.height, mode: t._source.movementAction ?? null }));`);
    const clean = () => gm(`${SET}
      for ( const a of [f.actor, c.actor] ) { const ids = a.effects.filter(e => e.getFlag("world", "baitScenario") || e.system?.changes?.some(x => x.key === "system.attributes.ac.bonus") || e.name.startsWith(args.item)).map(e => e.id);
        if ( ids.length ) await a.deleteEmbeddedDocuments("ActiveEffect", ids); }
      await off(f); await off(c); return true;`, { item: "Bait and Switch (" });
    ctx.restore(() => gm(`${SET} for ( const [i, t] of [f, c, p].entries() ) { const { mode, width, height, ...at } = args.home[i];
      await t.update({ width, height, movementAction: mode }, { "dnd5e-combat": { altitude: true } }); await put(t, at); } return true;`, { home }));
    ctx.restore(clean);

    // The Fighter is level 3, a Battle Master, and belongs to the player.
    const sheet = await ctx.call("get-actor", { actorId: fighter.actorId });
    const cls = (sheet.items ?? []).find(i => (i.type === "class") && (i.system?.identifier === "fighter"));
    if ( !ctx.expect(!!cls, "the Fighter has its class") ) return;
    const level = levels => ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData: { "system.levels": levels }, match: { path: "_id", value: cls._id } });
    ctx.restore(() => level(cls.system.levels).catch(() => {}));
    await level(Math.max(3, cls.system.levels));
    const lend = async id => {
      const uuid = `${PHB}.${id}`;
      const { data } = await ctx.call("get-compendium-entry", { uuid });
      const { _id, folder, ownership, _stats, ...itemData } = data;
      itemData.flags = { ...(itemData.flags ?? {}), dnd5e: { ...(itemData.flags?.dnd5e ?? {}), sourceId: uuid } };
      const r = await ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: uuid } });
      ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: fighter.actorId, itemId: r.id }).catch(() => {}));
      return r.id;
    };
    await lend("phbftrBattleMast");
    const superiority = await lend("phbftrCombatSupe");
    const bait = await lend("phbmnvBaitandSwi");
    await ctx.ensureItem(paladin, "Compendium.dnd-players-handbook.spells.Item.phbsplCompelledD", { system: { method: "atwill" } });
    const own = await gm(`const u = game.users.getName(args.user), a = canvas.scene.tokens.get(args.f).actor; if ( !u ) return null;
      const before = a.ownership[u.id] ?? null; await a.update({ ownership: { [u.id]: 3 } }); return { id: u.id, before };`, { user: PLAYER });
    if ( !ctx.expect(!!own, `the player account « ${PLAYER} » exists`) ) return;
    ctx.restore(() => gm(`await canvas.scene.tokens.get(args.f).actor.update(args.own.before === null ? { ["ownership.-=" + args.own.id]: null } : { ownership: { [args.own.id]: args.own.before } }); return true;`, { own }));
    let owner = false;
    for ( let i = 0; (i < 10) && !owner; i++ ) {
      await pause(1000);
      owner = await ctx.asPlayer(`if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene).view(); await new Promise(r => setTimeout(r, 4000)); }
        return !game.user.isGM && !!canvas.tokens.get(args.t)?.actor?.isOwner;`, { scene: sceneId, t: fighter.id });
    }
    if ( !ctx.expect(owner, "the player owns the Fighter") ) return;

    /** The Fighter on its square, the Cleric (`size` squares wide) on the next one to the east, both at `up` ft; the maneuver's dice full. */
    const place = async ({ size=1, up=0, prone=false, leash=false }={}) => {
      await clean();
      await gm(`${SET}
        const at = { x: args.home[0].x, y: args.home[0].y };
        await c.update({ width: args.size, height: args.size });
        if ( args.up ) for ( const t of [f, c] ) { await t.actor.toggleStatusEffect("hovering", { active: true }); await wait(300); }
        await put(f, { ...at, elevation: args.up });
        await put(c, { x: at.x + args.grid, y: at.y, elevation: args.up });
        if ( args.prone ) { await f.actor.toggleStatusEffect("prone", { active: true }); await wait(300); }
        if ( args.leash ) {
          await put(p, { x: at.x - (7 * args.grid), y: at.y });
          const item = p.actor.items.find(i => i.system.identifier === "compelled-duel");
          await f.actor.createEmbeddedDocuments("ActiveEffect", [{ name: "Leash (scenario)", origin: item.uuid, system: { origin: { item: item.uuid } }, flags: { world: { baitScenario: true } } }]);
        }
        await f.actor.items.get(args.dice).update({ "system.uses.spent": 0 });
        await wait(500); return true;`, { home, size, up, prone, leash, dice: superiority });
    };
    const read = () => gm(`${SET} const s = t => ({ x: (t._source.x - args.home[0].x) / args.grid, y: (t._source.y - args.home[0].y) / args.grid, up: t._source.elevation });
      return { f: s(f), c: s(c), ac: c.actor.system.attributes.ac.value, spent: f.actor.items.get(args.dice).system.uses.spent,
        windows: [...foundry.applications.instances.values()].filter(a => a.element?.matches?.(args.window)).length };`, { home, dice: superiority, window: WINDOW });
    const USE = `canvas.tokens.get(args.c).setTarget(true, { releaseOthers: true }); await new Promise(r => setTimeout(r, 300));
      const a = canvas.tokens.get(args.f).actor.items.get(args.item).system.activities.contents[0];
      a.use({ "dnd5e-combat": { autoReact: "none", confirmed: true } }, { configure: false }, {}).catch(err => console.error(err)); return true;`;
    const use = who => (who === "player" ? ctx.asPlayer(USE, { f: fighter.id, c: cleric.id, item: bait }) : gm(USE, { item: bait }));
    /** The question « who gets the die » at the player's client, answered with the Cleric: true if it opened within `ms`. */
    const chooseCleric = ms => ctx.asPlayer(`for ( let t = 0; t < args.ms; t += 200 ) {
        for ( const app of foundry.applications.instances.values() ) for ( const b of (app.rendered && app.element?.querySelectorAll("button")) || [] )
          if ( b.textContent.trim().startsWith("Clerc") && app.element.textContent.includes(args.name) ) { b.click(); return true; }
        await new Promise(r => setTimeout(r, 200));
      }
      return false;`, { ms, name: "Guerrier" });
    /** The refusal at the GM's client: true if it opened within 6 s. `before` runs while it is open. */
    const answerGm = async (button, before="") => gm(`${SET}
      for ( let t = 0; t < 6000; t += 200 ) {
        const app = [...foundry.applications.instances.values()].find(a => a.element?.matches?.(args.window));
        if ( app ) { ${before}; app.element.querySelector('button[data-action="' + args.button + '"]')?.click(); return true; }
        await wait(200);
      }
      return false;`, { button, window: WINDOW });
    const spots = s => `Fighter ${s.f.x},${s.f.y} at ${s.f.up} ft; Cleric ${s.c.x},${s.c.y} at ${s.c.up} ft`;
    const at = (s, f, c, up=0) => (s.f.x === f[0]) && (s.f.y === f[1]) && (s.c.x === c[0]) && (s.c.y === c[1]) && (s.f.up === up) && (s.c.up === up);

    // 1. The player, same size.
    await place();
    const ac = (await read()).ac;
    await use("player");
    ctx.expect(await chooseCleric(7500), "player: asked who gets the die");
    await pause(1500);
    let s = await read();
    ctx.expect(at(s, [1, 0], [0, 0]), `player: places exchanged (${spots(s)})`);
    ctx.expect((s.ac > ac) && (s.ac <= ac + 8) && (s.spent === 1), `player: the Cleric's AC ${ac} → ${s.ac}, ${s.spent} die spent`);

    // 2. The GM, a Large creature: the Fighter 0, the Cleric 1–2; then the Cleric 0–1, the Fighter 2.
    await place({ size: 2 });
    await use("gm");
    await chooseCleric(7500);
    await pause(1000);
    s = await read();
    ctx.expect(at(s, [2, 0], [0, 0]) || at(s, [2, 1], [0, 0]), `GM, a Large creature: side by side (${spots(s)})`);
    ctx.expect(!s.windows, "GM: no window");
    await use("gm");
    await chooseCleric(7500);
    await pause(1000);
    s = await read();
    ctx.expect((s.f.x === 0) && (s.c.x === 1), `GM, again: back on the same squares, side by side (${spots(s)})`);

    // 3. Prone in midair, given up.
    await place({ up: 5, prone: true });
    await use("player");
    ctx.expect(await answerGm("cancel"), "Prone in midair, used by the player: the window opens at the GM's client");
    ctx.expect(!(await chooseCleric(2500)), "given up: no question about the die");
    s = await read();
    ctx.expect(at(s, [0, 0], [1, 0], 5), `given up: nobody has moved (${spots(s)})`);

    // 4. The same, forced.
    await place({ up: 5, prone: true });
    await use("player");
    ctx.expect(await answerGm("go"), "Prone in midair again: the window");
    ctx.expect(await chooseCleric(7500), "forced: the player is asked who gets the die");
    await pause(1000);
    s = await read();
    ctx.expect(at(s, [1, 0], [0, 0], 5), `forced: places exchanged at 5 ft (${spots(s)})`);

    // 5. Held by a leash, the Cleric moved while the window is open.
    await place({ leash: true });
    await use("player");
    ctx.expect(await answerGm("go", "await put(c, { x: args.home[0].x + args.grid, y: args.home[0].y + args.grid }); await wait(300)".replaceAll("args.home[0]", JSON.stringify(home[0]))),
      "held by a leash: the window opens at the GM's client");
    ctx.expect(await chooseCleric(7500), "forced: the player is asked who gets the die");
    await pause(1000);
    s = await read();
    ctx.expect(at(s, [1, 1], [0, 0]), `the Cleric moved meanwhile: its new square is the one exchanged (${spots(s)})`);

    // 6. Too far away.
    await place({ leash: true });
    await gm(`${SET} await put(c, { x: args.home[0].x + (3 * args.grid), y: args.home[0].y }); return true;`, { home });
    await use("player");
    ctx.expect(!(await chooseCleric(2500)), "too far away: no question about the die");
    s = await read();
    ctx.expect(at(s, [0, 0], [3, 0]), `too far away: nobody moves (${spots(s)})`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
