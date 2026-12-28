/**
 * #363, GM side: Death Saving Throws with the NPC switch of the saves row. « Arène de test », no player online: the Guerrier (a character
 * whose player is away) at 0 HP, in combat with the Zombi; his turn starts.
 *  1. Switch on: no window, one death save. 2. Off, Advantage clicked: one death save with Advantage. 3. Off, unanswered: the window
 *     closes after the delay, one plain die. 4. Healed while the window is open, then closed: no death save.
 *  5. Healed while the window is open, then a button clicked: the Guerrier, conscious, keeps no death save count.
 */
import { pause, watch, seen, opened, answer, savesSince, prepare, noErrors } from "../lib/gm-save-window.mjs";

export default {
  name: "NPC saves in a window — Death Saving Throw of a character whose player is away: Advantage, unanswered, healed meanwhile (#363)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Guerrier", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Guerrier or Zombi absent: not applicable"); return; }
    const fighter = await ctx.token("Guerrier");
    const zombi = await ctx.token("Zombi");
    const { auto } = await prepare(ctx);
    const hp0 = await ctx.hp(fighter);
    const counts = async () => { const d = (await ctx.call("get-actor", { actorId: fighter.actorId })).system?.attributes?.death ?? {}; return { success: d.success ?? 0, failure: d.failure ?? 0 }; };
    const reset = () => ctx.call("update-actor", { actorId: fighter.actorId, actorData: { "system.attributes.death.success": 0, "system.attributes.death.failure": 0 } });
    ctx.restore(async () => {
      await ctx.setHp(fighter, hp0);
      await pause(1500);
      await reset();
      for ( const s of ["unconscious", "incapacitated", "prone", "dead", "stable", "bloodied"] ) await ctx.removeStatusEffects(fighter, s).catch(() => {});
    });
    const c = await ctx.startCombat([fighter, zombi]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    for ( const [t, value] of [[fighter, 20], [zombi, 10]] ) {
      await ctx.call("set-initiative", { combatId: c.id, combatantId: (await state()).combatants.find(x => x.tokenId === t.id).id, value });
    }
    const current = async () => { const s = await state(); return s.combatants.find(x => x.id === s.currentCombatantId)?.tokenId; };
    /** The Zombi's turn, the Guerrier put at 0 HP, then his turn starts. Returns the last message before it. */
    const begin = async act => {
      for ( let i = 0; (i < 3) && ((await current()) !== zombi.id); i++ ) { await ctx.nextTurn(); await pause(1500); }
      await ctx.setHp(fighter, 0);
      await reset();
      await pause(1200);
      await watch(ctx, act);
      const since = await ctx.lastMessageId();
      await ctx.nextTurn();
      return since;
    };
    const play = async act => {
      const since = await begin(act);
      let saves = [];
      for ( const stop = Date.now() + 16000; !saves.length && (Date.now() < stop); await pause(400) ) saves = await savesSince(ctx, since);
      await pause(1500);
      return { ...(await seen(ctx)), saves: await savesSince(ctx, since) };
    };
    const once = (label, r, mode) => ctx.expect((r.saves.length === 1) && (r.saves[0].kind === "death") && (r.saves[0].mode === mode),
      `${label}: one death save, ${mode === 1 ? "with Advantage" : "plain die"} (${JSON.stringify(r.saves)})`);

    let r = await play("none");
    ctx.expect(!r.windows.length, `1. switch on: no window (${r.windows.length})`);
    once("1. switch on", r, 0);

    await auto(false);
    r = await play("advantage");
    ctx.expect((r.windows.length === 1) && (r.windows[0].who === fighter.name), `2. switch off: the window opens for the GM (${JSON.stringify(r.windows)})`);
    once("2. Advantage clicked", r, 1);

    r = await play("none");
    const w = r.windows[0];
    ctx.expect((r.windows.length === 1) && w.closed && (w.closed - w.opened >= 5000), `3. unanswered: closed by the delay (${w?.closed ? (w.closed - w.opened) / 1000 : "still open"} s)`);
    once("3. unanswered", r, 0);

    for ( const [n, button] of [[4, null], [5, "normal"]] ) {
      const since = await begin("none");
      if ( !ctx.expect(!!(await opened(ctx)), `${n}. the window is open`) ) continue;
      await ctx.setHp(fighter, 5);
      await pause(1000);
      await answer(ctx, button);
      await pause(2500);
      const saves = await savesSince(ctx, since);
      const d = await counts();
      if ( !button ) ctx.expect(!saves.length, `4. healed, then the window closed: no death save (${JSON.stringify(saves)})`);
      else ctx.log(`5. healed, then a button clicked: ${JSON.stringify(saves)}`);
      ctx.expect(!d.success && !d.failure, `${n}. conscious, no death save count kept (${JSON.stringify(d)})`);
    }
    await noErrors(ctx);
  }
};
