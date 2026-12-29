/**
 * Taking a staircase in one gesture (SPEC §41.2), on a scene with levels and staircases (Restored Keep): what a
 * click on the staircase does, or "Go up / Go down" from its menu.
 *  1. Under a point of the staircase, the engine says where it leads (`stairsAt`: what the cursor and the menu read).
 *  2. `takeStairs`: the token walks to the staircase and ends up on the other level, WITHOUT the core's "Change Level" dialog,
 *     and the GM's view follows.
 *  3. From the staircase of the other level, the same point leads back to the starting level.
 * Restores the GM's view; the safety net puts the token back. Without a two-level staircase, not applicable.
 */
const NAMES = ["Paladin", "Guerrier"];

export default {
  scene: "keep",   // §83: floors and staircases, in Restored Keep
  name: "escalier direct — un clic sur l'escalier change de niveau, sans dialogue",

  async run(ctx) {
    const { levels } = await ctx.call("list-levels", {});
    if ( !(levels?.length > 1) ) { ctx.log("scene with a single level: not applicable"); return; }
    const { tokens } = await ctx.scene();
    const name = NAMES.find(n => tokens.some(t => t.name === n));
    if ( !name ) { ctx.log(`none of ${NAMES.join(", ")} on the scene: not applicable`); return; }
    const walker = await ctx.token(name);
    const levelName = id => levels.find(l => l.id === id)?.name ?? id;
    const size = await ctx.gridSize();
    const start = await ctx.engine("movement", { tokenId: walker.id });
    const home = start.position;
    if ( start.viewedLevel ) ctx.restore(() => ctx.engine("view", { levelId: start.viewedLevel }));

    const stairs = (await ctx.engine("stairs", { tokenId: walker.id })).filter(s => s.levels.includes(home.level) && (s.levels.length > 1) && s.cells.length);
    if ( !stairs.length ) { ctx.log(`no staircase on level « ${levelName(home.level)} »: not applicable`); return; }

    // A staircase the token reaches: we try the first ones until one leads to the other level.
    let taken = null;
    for ( const s of stairs.slice(0, 6) ) {
      const cell = s.cells[Math.floor(s.cells.length / 2)];
      const point = { x: (cell.j * size) + (size / 2), y: (cell.i * size) + (size / 2) };
      const here = await ctx.engine("stairsAt", { tokenId: walker.id, point });
      if ( !here.length ) continue;
      const dest = here[0];
      const known = new Set((await ctx.engine("windows")).map(w => w.id));
      const r = await ctx.engine("takeStairs", { tokenId: walker.id, point, levelId: dest.id }, { timeoutMs: 120000 });
      if ( r.after.level !== dest.id ) { ctx.log(`staircase « ${s.name ?? s.regionId} »: no path, trying another one`); continue; }
      taken = { s, point, dest, here, r, known };
      break;
    }
    if ( !ctx.expect(!!taken, "a staircase the token can take") ) return;
    const { point, dest, here, r, known } = taken;
    ctx.expect(here.every(d => d.id !== home.level) && ["up", "down", "level"].includes(dest.direction),
      `under the point, the staircase leads to: ${here.map(d => `${d.name} (${d.direction})`).join(", ")}`);
    ctx.expect(r.after.level === dest.id, `the token went from « ${levelName(home.level)} » to « ${levelName(dest.id)} »`);
    const dialogs = r.newWindows.filter(w => !known.has(w.id) && /Dialog/i.test(w.className ?? ""));
    ctx.expect(!dialogs.length, `no core dialog opens (${dialogs.map(w => w.title).join(", ") || "none"})`);
    ctx.expect(r.viewedLevel === dest.id, `the GM's view follows (${levelName(r.viewedLevel)})`);

    // 3. Return by the same staircase.
    const back = await ctx.engine("stairsAt", { tokenId: walker.id, point });
    const homeward = back.find(d => d.id === home.level);
    if ( !ctx.expect(!!homeward, `from the other level, the same point leads back to « ${levelName(home.level)} » (${back.map(d => d.name).join(", ") || "nothing"})`) ) return;
    const r2 = await ctx.engine("takeStairs", { tokenId: walker.id, point, levelId: home.level }, { timeoutMs: 120000 });
    ctx.expect(r2.after.level === home.level, `return: the token is back on « ${levelName(home.level)} »`);
    ctx.expect(r2.viewedLevel === home.level, "return: the GM's view follows");
  }
};
