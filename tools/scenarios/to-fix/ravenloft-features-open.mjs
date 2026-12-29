/**
 * Written before its fix: what the declarations of content/ravenloft-features.mjs cannot say yet.
 *  1. Trapped Ground (Ivan Dilisnya): the area should last until the end of Ivan's next turn; `zoneLasts` counts world time, so an area
 *     placed on another creature's turn goes at the change of round, before that turn;
 *  2. Transfer Harm (Bodytaker Plant): the window should open only with a podling within 5 feet, and the podling should take the other half.
 */
import { openStage, RHW, MM } from "../../lib/creature-stage.mjs";
import { answerChoice } from "../../lib/arcana.mjs";

export default {
  name: "to fix — Ravenloft creature features: Trapped Ground's end, Transfer Harm's podling",

  async run(ctx) {
    const s = await openStage(ctx, {
      Ivan: { uuid: RHW("rhwIvanDilisnya0"), at: [22, 26] },
      Walker: { uuid: MM("mmBerserker00000"), at: [16, 20], disposition: 1 },
      Plant: { uuid: RHW("rhwBodytakerPlan"), at: [24, 10] },
      Striker: { uuid: MM("mmBerserker00000"), at: [23, 10], disposition: 1 }
    });
    if ( !s ) return;
    const areas = () => s.gm(`return canvas.scene.regions.filter(r => r.name.startsWith("Trapped Ground")).length;`);
    if ( await s.fight(["Ivan", "Walker"]) ) {
      await s.turnOf("Walker");
      await s.use("Ivan", "JANYGGSqiAeg6Ef8", { type: "save", targets: [], area: { shape: "rectangle", x: 1800, y: 1800, width: 400, height: 400 }, wait: 3000 });
      await s.turnOf("Ivan");
      ctx.expect((await areas()) === 1, "Trapped Ground: still there during Ivan's next turn");
      await s.turnOf("Walker");
      ctx.expect((await areas()) === 0, "Trapped Ground: gone at the end of it");
    }
    await ctx.endCombat();
    await s.clean("Plant", 300);
    const weapon = await s.gm(`return canvas.scene.tokens.get(args.t).actor.items.find(i => i.type === "weapon").id;`, { t: s.token("Striker").id });
    const [answer] = await Promise.all([answerChoice(ctx, /Transfer Harm/i, buttons => buttons.at(-1)?.action, { ms: 12000 }),
      s.use("Striker", weapon, { targets: ["Plant"], face: 19, config: { autoReact: null }, wait: 4000 })]);
    ctx.expect(!answer, "Transfer Harm: nothing offered without a podling within 5 feet");
    await s.done();
  }
};
