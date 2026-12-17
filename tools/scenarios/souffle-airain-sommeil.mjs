/**
 * Brass Dragon, Sleep Breath (Monster Manual 2024): a first failure gives Incapacitated until the end of the target's next turn, when the
 * save is repeated; a second failure gives Unconscious (the item's own effect, 10 minutes for the adult), which ends when the target takes
 * damage or when another creature within 5 feet takes an action to wake it. Damage during the FIRST stage ends nothing. Cases:
 *  - first failure: Incapacitated only (damage does not end it, no waking offered); repeat succeeded: nothing left;
 *  - second failure: Unconscious placed with its own 10 minutes, Incapacitated gone, waking offered to another creature;
 *  - damage ends Unconscious; another creature wakes it through the menu's own path;
 *  - target immune to Unconscious: the first stage ends, nothing is placed.
 * Restores positions, hit points, immunities, effects, combat and the lent item. Shared play: tools/lib/two-stage-breath.mjs.
 */
import { ARENA, playTwoStageBreath } from "../lib/two-stage-breath.mjs";

export default {
  name: "souffle-airain-sommeil — Brass Dragon's Sleep Breath: Incapacitated, then Unconscious on the second failure (Spell Arena)",
  scene: ARENA,

  async run(ctx) {
    await playTwoStageBreath(ctx, {
      breath: "Compendium.dnd-monster-manual.actors.Actor.mmAdultBrassDrag.Item.mmSleepBreath000",
      first: "incapacitated", second: "unconscious", firstEffect: "9t5G87DeDyAF22dr", secondEffect: "eiPsvHBjVi4pRHqJ", seconds: 600,

      async stageTwoCases(h) {
        const { ctx: c, cfg, layer } = h;
        c.expect(layer?.secondRemoves, "damage ends the second stage's effect (read from the text)");
        c.expect(layer?.wake?.[cfg.secondEffect]?.verb === "wake", `waking by another creature is declared on the second stage (${JSON.stringify(layer?.wake)})`);
        const ends = await c.engine("endings", { tokenId: h.target.id });
        c.expect(ends?.byOther?.length === 1, `another creature may end it with an action (${JSON.stringify(ends?.byOther)})`);
      },

      async moreParts(h) {
        const { ctx: c, cfg, statuses, target, caster, breathe, startFight, toSecondStage } = h;
        await h.part("damage in the first stage ends nothing, no waking offered", async () => {
          if ( !await startFight() ) return;
          await breathe();
          const hurt = await c.engine("hurt", { tokenId: target.id, amount: 3 });
          await h.pause(1500);
          c.expect(hurt?.after < hurt?.before, "the target took damage");
          c.expect((await statuses()).includes(cfg.first), `damage during the first stage: still ${cfg.first} (${(await statuses()).join(", ")})`);
          const ends = await c.engine("endings", { tokenId: target.id });
          c.expect(!ends?.byOther?.length, "no waking offered during the first stage");
        });
        await h.part("damage ends Unconscious", async () => {
          if ( !await toSecondStage() ) return;
          await c.engine("hurt", { tokenId: target.id, amount: 3 });
          await h.pause(2500);
          const after = await statuses();
          c.expect(!after.includes(cfg.second) && !after.includes(cfg.first), `damage: Unconscious ends (${after.join(", ") || "none"})`);
        });
        await h.part("another creature wakes it", async () => {
          if ( !await toSecondStage() ) return;
          const woke = await c.engine("actionEnd", { tokenId: caster.id, targetId: target.id });
          await h.pause(2500);
          c.expect(woke?.done === true, `the Caster wakes it through the menu's path (${JSON.stringify(woke)})`);
          const after = await statuses();
          c.expect(!after.includes(cfg.second), `woken: Unconscious ends (${after.join(", ") || "none"})`);
        });
      }
    });
  }
};
