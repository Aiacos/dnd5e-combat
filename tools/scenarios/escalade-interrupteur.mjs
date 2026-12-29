/**
 * §224: the climbing and falling system switch, on the "Escalade" scene of `dnd-6` (the Fighter against the wall, the Zombie
 * just to the south, against the wall too).
 *  1. System on: the Fighter climbs 2 cells (10 ft, `climb` mode); the menu offers climbing.
 *  2. Off (`climbSystem` setting): the GM's button is off; nobody moves — the Fighter stays on the wall at 10 ft, no fall;
 *     the menu no longer offers anything climbing, neither to the Fighter nor to the Zombie.
 *  3. Off: the Zombie (walks, no flight) rises in place to 15 ft, like the HUD's elevation field — kept, without "Falling";
 *     it moves one cell at that height (slide) then another on click (the engine's A*) — still at 15 ft.
 *  4. Back on: nobody moves (Zombie at 15 ft, Fighter on the wall); the menu offers climbing again; the Zombie's next
 *     move is aligned to the ground (the GM is not held: set on the ground, no fall).
 * Restores the setting, the modes, the elevations, the conditions; the runner's net takes the rest.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  scene: "Escalade",
  name: "escalade — l'interrupteur du MJ : hauteur libre, rien ne tombe, puis le sol de nouveau",

  async run(ctx) {
    const hero = await ctx.token("Guerrier");
    const zombi = await ctx.token("Zombi");
    const heroHome = await ctx.position(hero);
    const zombiHome = await ctx.position(zombi);
    const before = await ctx.engine("setting", { key: "climbSystem" });
    const rules = await ctx.engine("setting", { key: "climbRules", value: "2024" });
    const setSystem = async on => { await ctx.engine("setting", { key: "climbSystem", value: on }); await pause(1200); };
    const reset = async () => {
      await setSystem(true);
      for ( const [t, home] of [[hero, heroHome], [zombi, zombiHome]] ) {
        await ctx.call("update-scene-object", { type: "Token", objectId: t.id, data: { movementAction: "walk", [`flags.${MODULE_ID}.climb`]: null } }).catch(() => {});
        await ctx.call("move-token", { tokenId: t.id, x: home.x, y: home.y, elevation: home.elevation ?? 0 }).catch(() => {});
        for ( const statusId of ["prone", "falling"] ) await ctx.call("set-status", { tokenId: t.id, statusId, active: false }).catch(() => {});
      }
      await pause(600);
    };
    ctx.restore(() => ctx.engine("setting", { key: "climbRules", value: rules?.before ?? "2024" }));
    ctx.restore(() => ctx.engine("setting", { key: "climbSystem", value: before?.before ?? true }));
    ctx.restore(reset);
    const state = t => ctx.engine("climbState", { tokenId: t.id });
    const menu = t => ctx.engine("controls", { tokenId: t.id });

    // 1. On: climb.
    await setSystem(true);
    let m = await menu(hero);
    ctx.expect(m.climbSystem && (m.climbEntries?.length > 0), `on: the Guerrier's menu offers climbing (${(m.climbEntries ?? []).join(", ") || "nothing"})`);
    if ( m.climb ) ctx.expect(m.climb.present && m.climb.active, `« Escalade et chutes » button in the GM's bar, on (${JSON.stringify(m.climb)})`);
    const up = await ctx.engine("climb", { tokenId: hero.id, cells: 2 });
    if ( !ctx.expect(up.done && (up.after.elevation === (heroHome.elevation ?? 0) + 10) && (up.after.movementAction === "climb"),
      `climbs 2 squares: elevation ${up.after.elevation}, mode ${up.after.movementAction}`) ) return;
    await pause(1200);

    // 2. Off: nothing moves, no more climbing in the menu.
    await setSystem(false);
    m = await menu(hero);
    ctx.expect(m.climbSystem === false, "off: `api.climb.enabled()` false");
    ctx.expect(m.climb.present && !m.climb.active, `button present, off (${JSON.stringify(m.climb)})`);
    let s = await state(hero);
    ctx.expect((s.position.elevation === up.after.elevation) && (s.position.movementAction === "climb") && !s.falling,
      `the Guerrier stays on the wall: ${s.position.elevation} ft, mode ${s.position.movementAction}, ${s.falling ? "En chute" : "no fall"}`);
    ctx.expect((m.climbEntries?.length === 0) && (s.api?.enabled === false) && !s.api?.canClimb && !s.api?.canDrop,
      `no climbing entry for the Guerrier (${(m.climbEntries ?? []).join(", ") || "none"}), api.climb.state: enabled ${s.api?.enabled}`);
    const mz = await menu(zombi);
    ctx.expect(mz.climbEntries?.length === 0, `no climbing entry for the Zombi either (${(mz.climbEntries ?? []).join(", ") || "none"})`);

    // 3. Off: free height for the Zombie, on foot.
    const raise = await ctx.engine("rawMove", { tokenId: zombi.id, elevation: 15, action: "walk" });
    ctx.expect((raise.after.elevation === 15) && (raise.after.movementAction === "walk") && !raise.falling,
      `the Zombi goes up on the spot to 15 ft walking: ${raise.after.elevation} ft, mode ${raise.after.movementAction}, ${raise.falling ? "En chute!" : "no fall"}`);
    const zc = raise.after.cell;
    const away = { i: zc.i, j: zc.j - 1 };   // to the west: the wall is to the east
    const drag = await ctx.engine("rawMove", { tokenId: zombi.id, cell: away });
    ctx.expect((drag.after.cell.j === away.j) && (drag.after.elevation === 15) && !drag.falling,
      `dragged one square at that height: square (${drag.after.cell.i}, ${drag.after.cell.j}), ${drag.after.elevation} ft, ${drag.falling ? "En chute!" : "no fall"}`);
    const click = await ctx.engine("move", { tokenId: zombi.id, cell: { i: away.i, j: away.j - 1 } });
    await pause(1200);
    const zs = await state(zombi);
    ctx.expect((click.after.cell.j === away.j - 1) && (click.after.elevation === 15) && !zs.falling,
      `on click (engine's A*), one more square: ${click.after.elevation} ft, square (${click.after.cell.i}, ${click.after.cell.j}), ${zs.falling ? "En chute!" : "no fall"}`);

    // 4. Back on: nobody moves; climbing returns; the next move follows the ground.
    await setSystem(true);
    const z1 = await state(zombi);
    s = await state(hero);
    ctx.expect((z1.position.elevation === 15) && (s.position.elevation === up.after.elevation) && (s.position.movementAction === "climb"),
      `back on, nobody moves: Zombi at ${z1.position.elevation} ft, Guerrier on the wall at ${s.position.elevation} ft (${s.position.movementAction})`);
    m = await menu(hero);
    ctx.expect(m.climbEntries?.length > 0, `the Guerrier's menu offers climbing again (${(m.climbEntries ?? []).join(", ")})`);
    const next = await ctx.engine("rawMove", { tokenId: zombi.id, cell: drag.after.cell, settleMs: 2500 });
    const ground = (zombiHome.elevation ?? 0);
    ctx.expect((next.after.elevation === ground) || next.falling,
      `next move aligned: ${next.after.elevation} ft (ground ${ground})${next.falling ? ", En chute" : ""}`);
  }
};
