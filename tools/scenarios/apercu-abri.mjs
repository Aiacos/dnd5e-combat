/**
 * #33: cover preview (`api.ui.cover`, badge at the cursor). Read on the GM side, it must say the same thing as the verdict's
 * computation (`cover`), and in addition: "none" when there is nothing, the source ("creature" for an interposed Fighter), the
 * cover condition applied by hand (source "manual"; §624: the verdict uses the same condition instead of calculating). The
 * player-side filter (invisible creatures not counted) cannot be
 * checked from here: to be tried with `claude player`.
 */
import { coveringCell } from "./abri.mjs";

export default {
  name: "aperçu de l'abri — sources, état posé à la main, cohérence avec le verdict",

  async run(ctx) {
    const sorc = await ctx.token("Ensorceleur");
    const zombi = await ctx.token("Zombi");
    const guerrier = await ctx.token("Guerrier");
    const itemId = await ctx.itemId(sorc.id, "fire-bolt");
    const home = { x: guerrier.x, y: guerrier.y };
    const place = async (x, y) => {
      const moved = await ctx.call("move-token", { tokenId: guerrier.id, x, y });
      if ( !moved?.moved ) throw new Error(`Guerrier not moved to ${x},${y}`);
    };
    ctx.restore(() => place(home.x, home.y));
    const preview = () => ctx.engine("coverPreview", { attackerId: sorc.id, targetId: zombi.id, itemId });
    const verdict = () => ctx.engine("cover", { attackerId: sorc.id, targetId: zombi.id, itemId, effective: true });

    // 1. Fighter at his place: the preview = the verdict ("none" when the verdict gives nothing).
    let p = await preview();
    let v = await verdict();
    ctx.log(`in its place: preview ${p?.degree} (${(p?.sources ?? []).join(", ") || "—"}), verdict ${v?.degree ?? "none"}`);
    ctx.expect(!!p && (p.degree === (v?.degree ?? "none")), "preview and verdict agree");
    if ( p?.degree === "none" ) ctx.expect(p.sources.length === 0, "clear: no source");

    // 2. Fighter interposed: Half Cover by creature.
    const size = await ctx.gridSize();
    const { tokens } = await ctx.scene();
    const cell = coveringCell({ sorc, zombi, guerrier, tokens, size });
    if ( cell ) {
      await place(cell.x, cell.y);
      p = await preview();
      v = await verdict();
      ctx.log(`Guerrier in between: preview ${p?.degree} (${(p?.sources ?? []).join(", ")}), verdict ${v?.degree ?? "none"}`);
      ctx.expect(p?.degree === (v?.degree ?? "none"), "in between: preview and verdict agree");
      ctx.expect((p?.degree === "half") ? p.sources.includes("creature") : (p?.degree !== "none"), "in between: the creature is named as the source");
      await place(home.x, home.y);
    }
    else ctx.log("no free square where the Guerrier would give cover: step 2 not applicable");

    // 3. Cover applied by hand: returned as is, source "manual".
    await ctx.call("set-status", { tokenId: zombi.id, statusId: "coverThreeQuarters", active: true });
    ctx.restore(() => ctx.call("set-status", { tokenId: zombi.id, statusId: "coverThreeQuarters", active: false }).catch(() => {}));
    await new Promise(r => setTimeout(r, 400));
    p = await preview();
    ctx.expect(p?.manual === true && p.degree === "threeQuarters" && p.bonus === 5 && p.sources[0] === "manual",
      `status set: superior cover +5, set by the GM (${JSON.stringify(p)})`);
    // §624: the verdict reads the same condition (it replaces the calculation); dnd5e already has its +5 in the sheet's AC (`inAc`).
    v = await verdict();
    ctx.expect((v?.manual === true) && (v.degree === "threeQuarters") && (v.inAc === 5), `condition: the verdict uses it, nothing added twice (${JSON.stringify(v)})`);
  }
};
