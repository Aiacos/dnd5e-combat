/**
 * Silver Dragon, Paralyzing Breath (Monster Manual 2024): a first failure gives Incapacitated until the end of the target's next turn,
 * when the save is repeated; a second failure gives Paralyzed (the item's own effect), a repeated save at the end of each of its turns
 * (not the turn it was placed in), a success ends it, and it ends by itself after 1 minute. Cases (each with its opposite):
 *  - first failure: Incapacitated only; repeat succeeded: nothing left;
 *  - second failure: Paralyzed placed with its own length, Incapacitated gone;
 *  - no save in the turn Paralyzed was placed; next turn's save failed: still Paralyzed; then succeeded: ended;
 *  - left alone: ended after 1 minute; target immune to Paralyzed: the first stage ends, nothing is placed.
 * Restores positions, hit points, immunities, effects, combat and the lent item. Shared play: tools/lib/two-stage-breath.mjs.
 */
import { ARENA, playTwoStageBreath } from "../lib/two-stage-breath.mjs";

export default {
  name: "souffle-argent-paralysant — Silver Dragon's Paralyzing Breath: Incapacitated, then Paralyzed on the second failure (Spell Arena)",
  scene: ARENA,

  async run(ctx) {
    await playTwoStageBreath(ctx, {
      breath: "Compendium.dnd-monster-manual.actors.Actor.mmAdultSilverDra.Item.mmParalyzingBrea",
      first: "incapacitated", second: "paralyzed", firstEffect: "MML0hjuixzKZ61FT", secondEffect: "qHhQi1VSyVic0Z22", seconds: 60,

      async stageTwoCases(h) {
        const { ctx: c, cfg, statuses, force, repeat, nextTurn, pause, breathEffects } = h;
        // Not the turn it was placed in: the next turn change brings no repeated save.
        await nextTurn();
        await pause(3000);
        c.expect(!(await h.resavesSince(h.secondId)).length, "no repeated save before the end of its NEXT turn");
        // Its own repeated save, at the end of its turn: failed, still Paralyzed.
        const again = await repeat(h.secondId, "Paralyzed: next turn", 2);
        if ( !again ) return;
        c.expect(!again.counted, "a plain repeated save (no count)");
        c.expect(again.save?.success === false, `the next save fails (${again.save?.total})`);
        c.expect((await statuses()).includes(cfg.second), "failed again: still Paralyzed");
        // Then a success ends it.
        await force(40);
        const last = await repeat(again.id, "Paralyzed: the turn after");
        if ( !last ) return;
        c.expect(last.save?.success === true, `the save succeeds (${last.save?.total})`);
        const after = await statuses();
        c.expect(!after.includes(cfg.second) && !after.includes(cfg.first), `success: Paralyzed ends (${after.join(", ") || "none"})`);
        c.expect(!(await breathEffects()).length, "no effect of the breath is left");
      },

      async moreParts(h) {
        const { ctx: c, cfg, statuses, toSecondStage } = h;
        await h.part("left alone for a minute", async () => {
          if ( !await toSecondStage() ) return;
          await c.engine("advanceTime", { seconds: 30 });
          await h.pause(1500);
          c.expect((await statuses()).includes(cfg.second), "after 30 s: still Paralyzed");
          await c.engine("advanceTime", { seconds: 35 });
          await h.pause(2500);
          // V14 ends a timed effect at the bearer's next turn start once its time has run out (its stored expiry is "turnStart").
          for ( let i = 0; (i < 2) && (await statuses()).includes(cfg.second); i++ ) { await h.nextTurn(); await h.pause(2500); }
          const after = await statuses();
          c.expect(!after.includes(cfg.second), `after 1 minute: Paralyzed has ended by itself (${after.join(", ") || "none"})`);
          c.expect(!(await h.carried()).some(e => e.statuses.includes(cfg.second) && !e.suppressed), "no active effect of the breath is left");
        });
      }
    });
  }
};
