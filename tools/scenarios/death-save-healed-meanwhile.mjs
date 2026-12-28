/**
 * #363, GM side: a Death Saving Throw window is open, the creature is healed, then a button of the window is clicked. dnd5e checks the Hit
 * Points before its window, not after; the engine keeps it from writing the result. « Arène de test », no player online, NPC switch of
 * the saves row off, the Guerrier. The player's side: `death-save-healed-player`.
 *  1. The die shows 7: no failure is kept. 2. The die shows 20: his Hit Points stay at 9 (dnd5e would set them to 1).
 *  3. Opposite, not healed: a 7 counts one failure.
 */
import { script } from "../lib/faerun-f8.mjs";
import { pause, watch, opened, answer, prepare, noErrors } from "../lib/gm-save-window.mjs";

export default {
  name: "Death Saving Throw answered after a healing: a conscious creature keeps its Hit Points and no failure (#363)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Guerrier", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Guerrier or Zombi absent: not applicable"); return; }
    const fighter = await ctx.token("Guerrier");
    const zombi = await ctx.token("Zombi");
    const { auto } = await prepare(ctx, { seconds: 20 });
    const hp0 = await ctx.hp(fighter);
    const reset = () => ctx.call("update-actor", { actorId: fighter.actorId, actorData: { "system.attributes.death.success": 0, "system.attributes.death.failure": 0 } });
    ctx.restore(async () => {
      await ctx.setHp(fighter, hp0);
      await pause(1500);
      await reset();
      for ( const s of ["unconscious", "incapacitated", "prone", "dead", "stable", "bloodied"] ) await ctx.removeStatusEffects(fighter, s).catch(() => {});
    });
    await auto(false);
    const c = await ctx.startCombat([fighter, zombi]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    for ( const [t, value] of [[fighter, 20], [zombi, 10]] ) {
      await ctx.call("set-initiative", { combatId: c.id, combatantId: (await state()).combatants.find(x => x.tokenId === t.id).id, value });
    }
    const current = async () => { const s = await state(); return s.combatants.find(x => x.id === s.currentCombatantId)?.tokenId; };
    for ( const [n, face, healed] of [[1, 7, true], [2, 20, true], [3, 7, false]] ) {
      for ( let i = 0; (i < 3) && ((await current()) !== zombi.id); i++ ) { await ctx.nextTurn(); await pause(1500); }
      await ctx.setHp(fighter, 0);
      await reset();
      await pause(1200);
      await watch(ctx, "none");
      await ctx.nextTurn();
      if ( !ctx.expect(!!(await opened(ctx)), `${n}. the window is open`) ) continue;
      if ( healed ) await ctx.setHp(fighter, 9);
      await pause(1000);
      await ctx.engine("rigD20", { face, count: 1 });
      await answer(ctx, "normal");
      await pause(2500);
      const now = await script(ctx, `const a = game.actors.get(args.id).system.attributes; return { hp: a.hp.value, failure: a.death.failure, success: a.death.success };`, { id: fighter.actorId });
      if ( healed ) ctx.expect((now.hp === 9) && !now.failure && !now.success, `${n}. healed to 9, then the die shows ${face}: nothing changes (${JSON.stringify(now)})`);
      else ctx.expect((now.hp === 0) && (now.failure === 1) && !now.success, `${n}. not healed, the die shows ${face}: one failure (${JSON.stringify(now)})`);
    }
    await noErrors(ctx);
  }
};
