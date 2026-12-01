/**
 * §587: cover by a creature does not depend on the level the GM is looking at (V14 scene levels, Restored Keep). The core only draws
 * the tokens included in the viewed level (client/documents/token.mjs:398); bodies used to be the drawn tokens.
 *  1. The Fighter between the Sorcerer and the Zombie, on their level: half cover, by a creature.
 *  2. The GM client shows another level (one that does not see theirs): still half cover, by a creature.
 *  3. The Fighter on the lowest level, under the same cell: no cover from him.
 * The Zombie is first moved to an open spot a few squares from the Sorcerer, on the Sorcerer's level (where they stand in Restored
 * Keep, a wall gives total cover). Restores both tokens (position, level) and the viewed level. Without levels: not applicable.
 */
import { coveringCell } from "./abri.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  scene: "keep",
  name: "abri-niveaux — creature cover is judged on the fighters' levels, not on the level shown",

  async run(ctx) {
    const { levels } = await ctx.call("list-levels", {});
    const sorc = await ctx.token("Ensorceleur");
    const zombi = await ctx.token("Zombi");
    const guerrier = await ctx.token("Guerrier");
    const sorted = [...(levels ?? [])].sort((a, b) => a.elevation.base - b.elevation.base);
    const own = levels?.find(l => l.id === sorc.level);
    if ( !own || (sorted.length < 2) || (zombi.level !== sorc.level) ) { ctx.log("no levels, or Sorcerer and Zombie apart: not applicable"); return; }
    const script = async code => (await ctx.call("run-script", { code }))?.result;
    // A level whose view does not include the fighters' level: its tokens are not drawn there.
    const blind = await script(`return canvas.scene.levels.contents.filter(l => (l.id !== ${JSON.stringify(own.id)})
      && !l.visibility.levels.has(${JSON.stringify(own.id)})).map(l => l.id);`);
    const lowest = sorted.find(l => l.id !== own.id);
    const setting = await ctx.engine("setting", { key: "cover" }).catch(() => null);
    if ( setting ) ctx.restore(() => ctx.engine("setting", { key: "cover", value: setting.before }));
    await ctx.engine("setting", { key: "cover", value: true }).catch(() => null);

    const home = { x: guerrier.x, y: guerrier.y, elevation: guerrier.elevation ?? 0, levelId: guerrier.level };
    const homeZ = { x: zombi.x, y: zombi.y, elevation: zombi.elevation ?? 0, levelId: zombi.level };
    const moveToken = async (token, where) => {
      const moved = await ctx.call("move-token", { tokenId: token.id, ...where });
      if ( !moved?.moved ) throw new Error(`${token.name} not moved: ${moved?.warning ?? "refused"} (${JSON.stringify(where)})`);
      await pause(800);
    };
    const move = where => moveToken(guerrier, where);
    ctx.restore(() => moveToken(zombi, homeZ).catch(() => {}));
    const view = async id => { await script(`await canvas.scene.view({ level: ${JSON.stringify(id)} }); return canvas.level?.id;`); await pause(1500); };
    ctx.restore(() => view(own.id));
    ctx.restore(() => move(home).catch(() => {}));

    const size = await ctx.gridSize();
    const { tokens } = await ctx.scene();
    const cover = async label => {
      const c = await ctx.engine("cover", { attackerId: sorc.id, targetId: zombi.id });
      ctx.log(`${label}: cover ${c?.degree ?? "none"} [${(c?.sources ?? []).join(", ")}]`);
      return c;
    };

    // An open spot for the Zombie, three squares from the Sorcerer, with a free square between them for the Fighter.
    await view(own.id);
    const elevation = sorc.elevation ?? own.elevation.base;
    const sameLevel = t => (t.level ?? null) === own.id;
    const taken = (x, y) => tokens.some(t => sameLevel(t) && ![zombi.id, guerrier.id].includes(t.id)
      && (x < t.x + ((t.width ?? 1) * size)) && (x + size > t.x) && (y < t.y + ((t.height ?? 1) * size)) && (y + size > t.y));
    let cell = null;
    for ( const [dx, dy] of [[3, 0], [-3, 0], [0, 3], [0, -3], [3, 1], [-3, 1], [1, 3], [1, -3]] ) {
      const spot = { x: sorc.x + (dx * size), y: sorc.y + (dy * size) };
      if ( taken(spot.x, spot.y) ) continue;
      const moved = await ctx.call("move-token", { tokenId: zombi.id, ...spot, levelId: own.id, elevation }).catch(() => null);
      if ( !moved?.moved ) continue;
      await pause(800);
      const open = await cover(`Zombie at ${spot.x},${spot.y}, Fighter away`);
      if ( open?.degree && (open.degree !== "none") ) continue;
      cell = coveringCell({ sorc, zombi: { ...zombi, ...spot, level: own.id }, guerrier: { ...guerrier, level: own.id },
        tokens: tokens.map(t => (t.id === zombi.id) ? { ...t, ...spot, level: own.id } : t), size });
      if ( cell && !taken(cell.x, cell.y) ) break;
      cell = null;
    }
    if ( !cell ) { ctx.log("no open spot near the Sorcerer where the Fighter would cover: not applicable"); return; }

    // 1. On their level, the GM looking at it.
    await move({ x: cell.x, y: cell.y, levelId: own.id, elevation });
    const seen = await cover(`Fighter between them, level « ${own.name} » shown`);
    // A wall corner near the spot may decide the degree along with him: what matters is that the Fighter counts.
    const counts = c => (c?.degree === "half") && (c.sources ?? []).includes("creature");
    ctx.expect(counts(seen), "Fighter between them: half cover, the Fighter counted");

    // 2. The GM looking at a level that does not show theirs.
    if ( blind?.length ) {
      await view(blind[0]);
      const drawn = await script(`return !!canvas.scene.tokens.get(${JSON.stringify(guerrier.id)})?.object;`);
      ctx.log(`level ${blind[0]} shown; Fighter drawn: ${drawn}`);
      const away = await cover("same, another level shown");
      ctx.expect(counts(away) && ((away?.sources ?? []).join() === (seen?.sources ?? []).join()),
        `the level on screen does not change the cover (${away?.degree ?? "none"} [${(away?.sources ?? []).join(", ")}])`);
      await view(own.id);
    } else ctx.log("every level sees the fighters' level: step 2 not applicable");

    // 3. The Fighter on another level, under the same cell.
    await move({ x: cell.x, y: cell.y, levelId: lowest.id, elevation: lowest.elevation.base });
    const below = await cover(`Fighter on level « ${lowest.name} »`);
    ctx.expect(!(below?.sources ?? []).includes("creature"), "a creature on another level gives no cover");
  }
};
