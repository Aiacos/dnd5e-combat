/**
 * Walking from one level to another by the ENGINE's path (P2 b, SPEC §14.2) on a scene with levels and staircases
 * (Restored Keep) — like a movement click, through `call-module-api` (connector ≥ 0.28.0) and `api.mcp.move`.
 *  1. Out of combat: the A* goes to a cell of the other level next to a staircase — a single `displace` step on the staircase,
 *     with its height (`climb`), then walking. The token arrives at the planned level and cell, at the plan's elevation,
 *     without the core's "Change Level" dialog (one never enters a staircase by walking), and the GM's view follows.
 *  2. Return to the starting cell, same path in reverse.
 *  2 bis. Click on a staircase cell of its own level (§18.26): the token stops beside it and enters it by walking, the
 *     core opens its "Change Level" dialog, the scenario answers it (connector ≥ 0.29.0: list-dialogs, answer-dialog)
 *     and the token moves to the other level.
 *  3. In combat, placed beside the staircase: a budget one unit under the height leaves the staircase out of budget; with
 *     the turn's budget, the climb passes and its height is noted (`climbed`) and counted as spent.
 * Restores the GM's view on its level; the safety net puts the token back. Without a staircase, not applicable.
 */
const NAMES = ["Paladin", "Guerrier"];
const NEIGHBOURS = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];
const MAX_CANDIDATES = 40;

export default {
  scene: "keep",   // §83: floors and staircases, in Restored Keep
  name: "escaliers — l'A* du moteur change de niveau par un escalier",

  async run(ctx) {
    const { levels } = await ctx.call("list-levels", {});
    if ( !(levels?.length > 1) ) { ctx.log("scène à un seul niveau : non applicable"); return; }
    const { tokens } = await ctx.scene();
    const name = NAMES.find(n => tokens.some(t => t.name === n));
    if ( !name ) { ctx.log(`aucun de ${NAMES.join(", ")} sur la scène : non applicable`); return; }
    const walker = await ctx.token(name);
    const levelName = id => levels.find(l => l.id === id)?.name ?? id;

    const start = await ctx.engine("movement", { tokenId: walker.id });
    const home = start.position;
    const initialView = start.viewedLevel;
    if ( initialView ) ctx.restore(() => ctx.engine("view", { levelId: initialView }));
    const size = await ctx.gridSize();
    const centerOf = w => ({ x: w.x + (size / 2), y: w.y + (size / 2) });

    // The staircases that start from the token's level.
    const stairs = (await ctx.engine("stairs", { tokenId: walker.id })).filter(s => s.levels.includes(home.level) && (s.levels.length > 1));
    if ( !stairs.length ) { ctx.log(`aucun escalier au niveau « ${levelName(home.level)} » : non applicable`); return; }

    // A destination: a cell next to a staircase, on the other level, off the staircase, that the A* reaches by going through it.
    let found = null;
    let tried = 0;
    search: for ( const s of stairs ) {
      const inside = new Set(s.cells.map(c => `${c.i},${c.j}`));
      for ( const other of s.levels.filter(l => l !== home.level) ) {
        for ( const c of s.cells ) for ( const [di, dj] of NEIGHBOURS ) {
          const cell = { i: c.i + di, j: c.j + dj };
          if ( inside.has(`${cell.i},${cell.j}`) ) continue;
          if ( ++tried > MAX_CANDIDATES ) break search;
          const plan = await ctx.engine("plan", { tokenId: walker.id, cell, levelId: other, maxCost: 1e9 });
          const index = plan.found ? plan.waypoints.findIndex(w => (w.action === "displace") && w.level) : -1;
          if ( plan.arrives && (index >= 0) && (index < plan.waypoints.length - 1) ) { found = { stairs: s, level: other, cell, plan, index }; break search; }
        }
      }
    }
    if ( !ctx.expect(found, `a path to another level by a staircase (${tried} square(s) tried)`) ) return;
    const { plan, index, level } = found;
    const change = plan.waypoints[index];
    const last = plan.waypoints.at(-1);
    ctx.log(`destination: square ${found.cell.i},${found.cell.j} at level « ${levelName(level)} » by « ${found.stairs.name} », ${plan.waypoints.length} point(s)`);
    ctx.expect(plan.waypoints.filter(w => w.action === "displace").length === 1, "a single `displace` step in the path");
    ctx.expect((change.level === level) && (change.climb > 0), `the stair step changes level and carries its height (climb ${change.climb})`);

    // 1. Going there.
    const there = await ctx.engine("move", { tokenId: walker.id, cell: found.cell, levelId: level });
    ctx.log(`way there: ${there.elapsedMs} ms`);
    ctx.expect(there.after.level === level, `arrived at level « ${levelName(there.after.level)} »`);
    ctx.expect((there.after.x === last.x) && (there.after.y === last.y), `at the planned square (${there.after.x}, ${there.after.y}; plan ${last.x}, ${last.y})`);
    if ( last.elevation !== null ) ctx.expect(there.after.elevation === last.elevation, `at the elevation of the plan (${there.after.elevation}; plan ${last.elevation})`);
    ctx.expect(!there.newWindows.length, `no dialog open${there.newWindows.length ? ` — ${there.newWindows.map(w => w.title ?? w.id).join(", ")}` : ""}`);
    if ( initialView === home.level ) ctx.expect(there.viewedLevel === level, `the GM's view follows the token (« ${levelName(there.viewedLevel)} »)`);

    // 2. Coming back.
    const back = await ctx.engine("move", { tokenId: walker.id, cell: home.cell, levelId: home.level });
    ctx.log(`way back: ${back.elapsedMs} ms`);
    ctx.expect((back.after.level === home.level) && (back.after.x === home.x) && (back.after.y === home.y), `back at the starting square, level « ${levelName(back.after.level)} »`);
    ctx.expect(!back.newWindows.length, "no dialog on the way back");

    // 2 bis. §18.26: a click on the staircase of its own level — the token stops beside it then enters it by walking, and the
    // core opens its "Change Level" dialog; we answer it (connector ≥ 0.29.0: list-dialogs, answer-dialog).
    const ownStairs = found.stairs.cells.find(c => (c.i !== home.cell.i) || (c.j !== home.cell.j));
    // §167: the core dialog's id is the same for a given staircase and token ("dialog-<behavior>-<token>") — a dialog
    // left open from a previous pass hid the new one (excluded as "already there"). We first close those that linger.
    for ( const w of (await ctx.call("list-dialogs", { dialogsOnly: true }).catch(() => ({ windows: [] }))).windows ?? [] ) {
      if ( String(w.id).startsWith("dialog-") && /Change Level|Changer de niveau/i.test(w.title ?? "") ) {
        await ctx.call("answer-dialog", { id: w.id, button: "no" }).catch(() => ctx.call("answer-dialog", { id: w.id, close: true }).catch(() => {}));
      }
    }
    const known = (await ctx.call("list-dialogs", {})).windows.map(w => w.id);
    let entering = await ctx.call("call-module-api", { moduleId: "dnd5e-combat", fn: "move", args: { tokenId: walker.id, cell: ownStairs, levelId: home.level }, waitMs: 500 });
    let dialog = null;
    // §167: in slices of 2.5 s — GM window in the background, the browser slows its timers and an 8 s wait
    // overran the connector's 10 s delay ("Timeout en attente de la reponse a list-dialogs"); an isolated exceeded delay stops
    // nothing.
    for ( let n = 0; (n < 12) && !dialog && !entering.settled; n++ ) {
      dialog = (await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: known, waitMs: 2500 }).catch(() => null))?.windows?.[0] ?? null;
    }
    const levelField = dialog?.fields?.find(f => f.name === "level");
    ctx.expect(!!levelField && levelField.options.some(o => o.value === level), `the core opens its dialog « ${dialog?.title ?? "—"} » (levels offered: ${levelField?.options.map(o => o.label).join(", ") ?? "—"})`);
    if ( dialog ) {
      const yes = dialog.buttons.find(b => b.action === "yes");
      const answer = await ctx.call("answer-dialog", { id: dialog.id, ...(levelField?.disabled ? {} : { fields: { level } }), button: "yes" });
      ctx.expect(!answer.stillOpen, `answered « ${answer.clicked?.label ?? yes?.label} », dialog closed`);
    }
    for ( let n = 0; (n < 24) && !entering.settled; n++ ) {
      entering = (await ctx.call("call-module-api", { callId: entering.callId, waitMs: 2500 }).catch(() => null)) ?? entering;
    }
    if ( ctx.expect(entering.settled, "the movement ends after the answer") ) {
      // The core changes the level AFTER the step ends (change-level.mjs, `#moveToken`): we wait for it to do so.
      let upstairs = entering.result.after;
      for ( let n = 0; (n < 20) && (upstairs.level !== level); n++ ) {
        await new Promise(r => setTimeout(r, 250));
        upstairs = (await ctx.engine("movement", { tokenId: walker.id })).position;
      }
      ctx.expect(upstairs.level === level, `moved to level « ${levelName(upstairs.level)} » through the core's dialog`);
    }

    // 3. In combat, from the cell where the staircase step starts (on the starting level).
    const from = index > 0 ? plan.waypoints[index - 1] : home;
    const placed = await ctx.call("move-token", { tokenId: walker.id, x: from.x, y: from.y, levelId: home.level, elevation: home.elevation });
    if ( initialView ) await ctx.engine("view", { levelId: initialView });
    if ( !ctx.expect(placed.moved, `placed next to the staircase (${from.x}, ${from.y})`) ) return;
    await ctx.startCombat([walker]);
    const fresh = await ctx.engine("movement", { tokenId: walker.id });
    if ( !ctx.expect(fresh.combat, "the token is in the combat") ) return;
    ctx.log(`speed ${fresh.combat.speed} ${fresh.combat.units}, cap ${fresh.cap}, spent ${fresh.combat.spent}`);
    const stairsCell = { point: centerOf(change) };

    const short = await ctx.engine("plan", { tokenId: walker.id, ...stairsCell, levelId: level, maxCost: change.climb - 1 });
    ctx.expect(short.found && !short.arrives && short.beyond.some(w => (w.action === "displace") && (w.level === level)),
      `budget one unit under the height: the staircase goes over budget (${short.waypoints?.length ?? 0} passable point(s))`);

    const climb = await ctx.engine("plan", { tokenId: walker.id, ...stairsCell, levelId: level });
    const fits = (fresh.cap === null) || (change.climb <= fresh.cap);
    if ( !fits ) {
      ctx.expect(!climb.arrives, `height ${change.climb} beyond the turn's cap ${fresh.cap}: staircase over budget`);
      return;
    }
    ctx.expect(climb.arrives && (climb.waypoints.at(-1)?.level === level), "with the turn's budget, the climb passes");
    const up = await ctx.engine("move", { tokenId: walker.id, ...stairsCell, levelId: level });
    ctx.expect(up.after.level === level, `in combat, arrived at level « ${levelName(up.after.level)} »`);
    const spent = await ctx.engine("movement", { tokenId: walker.id });
    const climbed = spent.combat?.climbed ?? 0;
    const want = climb.waypoints.find(w => w.action === "displace")?.climb ?? change.climb;
    ctx.expect(climbed === want, `height noted in the turn's budget (climbed ${climbed}, expected ${want})`);
    ctx.expect((spent.combat?.spent ?? 0) >= climbed, `and counted as spent (spent ${spent.combat?.spent} ${spent.combat?.units})`);
  }
};
