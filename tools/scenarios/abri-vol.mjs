/**
 * §586: cover by a creature counts its height. An interposed creature gives half cover only when the line from the attacker's eyes
 * to the target's eyes passes through its height slice (feet to head):
 *  1. the Fighter standing between the Sorcerer and the Zombie: half cover, by a creature (as in `abri`);
 *  2. the same Fighter flying 60 ft above that cell: no cover from it;
 *  3. the Fighter back on the ground, the Zombie flying 60 ft up: no cover from the Fighter;
 * and a creature never blocks sight (RAW): what the Sorcerer sees of the Zombie does not change when the Fighter stands between them.
 * Cover is read with `ctx.engine("cover")`, the same `coverFor` as the attack verdict. The climbing and falling system is off (no one
 * here has a Fly Speed).
 */
import { coveringCell } from "./abri.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "abri-vol — an interposed creature covers only at its height (flying above the line, or under a flying target)",

  async run(ctx) {
    const sorc = await ctx.token("Ensorceleur");
    const zombi = await ctx.token("Zombi");
    const guerrier = await ctx.token("Guerrier");
    const setting = await ctx.engine("setting", { key: "cover" }).catch(() => null);
    if ( setting ) ctx.restore(() => ctx.engine("setting", { key: "cover", value: setting.before }));
    await ctx.engine("setting", { key: "cover", value: true }).catch(() => null);
    // Nobody here has a Fly Speed: the climbing and falling system would make the Fighter (or the Zombie) fall.
    const climb = await ctx.engine("setting", { key: "climbSystem", value: false });
    ctx.restore(() => ctx.engine("setting", { key: "climbSystem", value: climb.before }).catch(() => {}));

    const homeG = { x: guerrier.x, y: guerrier.y, elevation: guerrier.elevation ?? 0 };
    const homeZ = { x: zombi.x, y: zombi.y, elevation: zombi.elevation ?? 0 };
    ctx.restore(() => ctx.call("move-token", { tokenId: guerrier.id, ...homeG }).catch(() => {}));
    ctx.restore(() => ctx.call("move-token", { tokenId: zombi.id, ...homeZ }).catch(() => {}));
    const move = async (token, pos) => {
      const moved = await ctx.call("move-token", { tokenId: token.id, ...pos });
      if ( !moved?.moved ) throw new Error(`${token.name} not moved to ${JSON.stringify(pos)}`);
      await pause(600);
    };

    const size = await ctx.gridSize();
    const { tokens } = await ctx.scene();
    const cell = coveringCell({ sorc, zombi, guerrier, tokens, size });
    if ( !cell ) { ctx.log("no free cell between the Sorcerer and the Zombie where the Fighter would cover: not applicable"); return; }
    const cover = async label => {
      const c = await ctx.engine("cover", { attackerId: sorc.id, targetId: zombi.id });
      ctx.log(`${label}: cover ${c?.degree ?? "none"} [${(c?.sources ?? []).join(", ")}]`);
      return c;
    };
    const sees = async () => (await ctx.engine("sees", { observerId: sorc.id, targetId: zombi.id }))?.sees;

    // 0. The Fighter away: what the Sorcerer sees of the Zombie, and the cover that does not come from him.
    await move(guerrier, homeG);
    const seenOpen = await sees();
    const open = await cover("Fighter away");

    // 1. Standing between them: half cover by a creature; sight unchanged.
    await move(guerrier, { x: cell.x, y: cell.y, elevation: 0 });
    const standing = await cover("Fighter between, on the ground");
    ctx.expect((standing?.degree === "half") && standing.byCreature === true, "Fighter standing between them: half cover, by a creature");
    const seenThrough = await sees();
    ctx.expect(seenThrough === seenOpen, `a creature does not block sight: sees ${seenThrough} with the Fighter between, ${seenOpen} without`);

    // 2. The Fighter flying 60 ft above the same cell: the line passes under him.
    await move(guerrier, { x: cell.x, y: cell.y, elevation: 60 });
    const above = await cover("Fighter 60 ft above the line");
    ctx.expect(!(above?.sources ?? []).includes("creature"), "a creature flying above the line gives no cover");
    ctx.expect((above?.degree ?? "none") === (open?.degree ?? "none"), `cover back to what it was without him (${open?.degree ?? "none"})`);

    // 3. The Fighter on the ground, the Zombie flying 60 ft up: the line rises over the Fighter (the cell is the one closest to the
    //    target, where the line is already high).
    await move(guerrier, { x: cell.x, y: cell.y, elevation: 0 });
    await move(zombi, { x: homeZ.x, y: homeZ.y, elevation: 60 });
    const flying = await cover("Zombie 60 ft up, Fighter on the ground");
    ctx.expect(!(flying?.sources ?? []).includes("creature"), "a target flying over a creature on the ground gets no cover from it");
  }
};
