/**
 * Silver Dragon's Paralyzing Breath on a copy of the item whose activities no longer cite the second-stage effect. The second failure
 * cannot place that effect — and the creature is not immune — so the engine does what it does for a breath with no effect of its own:
 * the condition goes onto the first-stage effect and the count is settled (no new effect, nothing freed).
 * Contrary: the same breath whose activity cites the effect places it (scenario souffle-argent-paralysant).
 * Restores positions, hit points, effects, combat and the lent item. Shared play: tools/lib/two-stage-breath.mjs.
 */
import { ARENA, playTwoStageBreath } from "../lib/two-stage-breath.mjs";

export default {
  name: "souffle-second-effet-introuvable — a copy whose activities do not cite the second effect: the condition goes onto the first (Spell Arena)",
  scene: ARENA,

  async run(ctx) {
    await playTwoStageBreath(ctx, {
      breath: "Compendium.dnd-monster-manual.actors.Actor.mmAdultSilverDra.Item.mmParalyzingBrea",
      first: "incapacitated", second: "paralyzed", firstEffect: "MML0hjuixzKZ61FT", secondEffect: "qHhQi1VSyVic0Z22", seconds: 60,
      only: true,
      async stageTwoCases() {},

      async moreParts(h) {
        const { ctx: c, cfg, caster, breath, script, statuses, carried, part, toSecondStage } = h;
        await part("second effect not cited by any activity", async () => {
          const cut = await script(`const item = canvas.scene.tokens.get("${caster.id}").actor.items.get("${breath}");
            const act = [...item.system.activities].find(a => [...a.effects].some(e => e._id === "${cfg.secondEffect}"));
            if ( !act ) return false;
            await item.update({ ["system.activities." + act.id + ".effects"]: act.toObject().effects.filter(e => e._id !== "${cfg.secondEffect}") });
            return ![...item.system.activities].some(a => [...a.effects].some(e => e._id === "${cfg.secondEffect}"));`);
          if ( !c.expect(cut === true, "the lent copy no longer cites the second-stage effect in its activities") ) return;
          if ( !await toSecondStage() ) return;
          const now = await statuses();
          c.expect(now.includes(cfg.second), `the condition is on the creature (${now.join(", ") || "none"})`);
          const fx = await carried();
          const first = fx.filter(e => e.statuses.includes(cfg.first));
          c.expect(first.length === 1 && first[0].statuses.includes(cfg.second), `it rides on the first-stage effect (${JSON.stringify(fx.map(e => [e.name, e.statuses]))})`);
          c.expect(fx.length === 1, "no new effect was placed");
        });
      }
    });
  }
};
