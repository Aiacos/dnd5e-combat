/**
 * Review of #480 (Monster Manual creatures, second lot), Invisible Stalker's Vortex: the target is held and Silenced, and the damage of the
 * hold falls once at the start of the stalker's turn (the installed text is read by the engine, and #480 declares the same damage).
 */
import { openStage, said, pause, MM } from "../lib/creature-stage.mjs";

export default {
  name: "review 480 — Monster Manual features: the Invisible Stalker's Vortex",

  async run(ctx) {
    const s = await openStage(ctx, {
      Stalker: { uuid: MM("mmInvisibleStalk"), at: [10, 10] },
      Human: { uuid: MM("mmBerserker00000"), at: [11, 10], disposition: 1 },
      Human2: { uuid: MM("mmBerserker00000"), at: [30, 20], disposition: 1 }
    });
    if ( !s ) return;
    await s.force("Human", -60);
    await s.clean("Human", 900);
    const entry = await s.gm(`const { contentOf } = await import("/modules/dnd5e-combat/scripts/adapter/content/content.mjs");
      return contentOf(canvas.scene.tokens.get(args.t).actor.items.get("mmVortex00000000")).entry;`, { t: s.token("Stalker").id });
    ctx.log(`the entry read: ${JSON.stringify(entry)}`.slice(0, 900));
    if ( await s.fight(["Stalker", "Human", "Human2"]) ) {
      await s.use("Stalker", "mmVortex00000000", { type: "save", activityId: "cZy0VYbCVY8aRB4z", targets: ["Human"] });
      const held = await s.read("Human");
      ctx.expect(held.statuses.includes("grappled") && held.statuses.includes("silenced"), `Vortex: held, no Verbal spell (${said(held)})`);
      await s.turnOf("Human2");
      await s.gm(`const uuid = canvas.scene.tokens.get(args.t).actor.uuid; globalThis.dasReviewHits = [];
        globalThis.dasReviewHook = Hooks.on("dnd5e.applyDamage", (a, n) => { if ( a.uuid === uuid ) globalThis.dasReviewHits.push(n); }); return true;`, { t: s.token("Human").id });
      const before = await s.read("Human");
      await s.turnOf("Stalker");
      await pause(5000);
      const after = await s.read("Human");
      const hits = await s.gm(`Hooks.off("dnd5e.applyDamage", globalThis.dasReviewHook); return globalThis.dasReviewHits;`);
      ctx.expect(hits?.length === 1, `Vortex: its 2d6 once at the start of the stalker's turn (${before.hp} -> ${after.hp}, damage applied ${JSON.stringify(hits)})`);
    }
    await ctx.endCombat();
    await s.done();
  }
};
