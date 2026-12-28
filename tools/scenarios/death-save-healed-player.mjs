/**
 * #363, player side: the Death Saving Throw window of a connected player (« claude player », owner of the Magicien) is open, the GM heals
 * the character, then the player clicks a button of the window. The result must not count, as in the GM's window
 * (`death-save-healed-meanwhile`). The die is forced on the player's client.
 *  1. The die shows 7: no failure is kept. 2. The die shows 20: the Hit Points stay at 9 (dnd5e would set them to 1).
 *  3. Opposite, not healed: a 7 counts one failure. Every time one death save, rolled by the player.
 */
import { script } from "../lib/faerun-f8.mjs";
import { WATCH, SEEN, UNWATCH, pause, savesSince, prepare, noErrors } from "../lib/gm-save-window.mjs";

/** On the player's page: the next die shows `args.face`, then « Normal » is clicked in the open roll window. */
const ANSWER = `
  const app = [...foundry.applications.instances.values()].find(a => a.rendered && (a instanceof dnd5e.applications.dice.RollConfigurationDialog));
  if ( !app ) return false;
  const draw = CONFIG.Dice.randomUniform;
  CONFIG.Dice.randomUniform = () => { CONFIG.Dice.randomUniform = draw; return 1 - ((args.face - 0.5) / 20); };
  app.element.querySelector('button[data-action="normal"]').click();
  await new Promise(r => setTimeout(r, 2500));
  const unused = CONFIG.Dice.randomUniform !== draw;
  CONFIG.Dice.randomUniform = draw;
  return { unused, hp: canvas.scene.tokens.get(args.id).actor.system.attributes.hp.value };`;

export default {
  name: "Death Saving Throw answered by a player after a healing: the character keeps its Hit Points and no failure (#363)",
  players: true,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien or Zombi absent: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const zombi = await ctx.token("Zombi");
    const who = await ctx.asPlayer(`return { gm: game.user.isGM, owner: !!game.actors.get(args.a)?.isOwner, name: game.user.name };`, { a: mage.actorId });
    if ( !ctx.expect(!who.gm && who.owner, `a player client that owns the Magicien (${JSON.stringify(who)})`) ) return;
    await prepare(ctx, { seconds: 20 });
    ctx.restorePlayer(UNWATCH);
    const hp0 = await ctx.hp(mage);
    const reset = () => ctx.call("update-actor", { actorId: mage.actorId, actorData: { "system.attributes.death.success": 0, "system.attributes.death.failure": 0 } });
    ctx.restore(async () => {
      await ctx.setHp(mage, hp0);
      await pause(1500);
      await reset();
      for ( const s of ["unconscious", "incapacitated", "prone", "dead", "stable", "bloodied"] ) await ctx.removeStatusEffects(mage, s).catch(() => {});
    });
    const c = await ctx.startCombat([mage, zombi]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    for ( const [t, value] of [[mage, 20], [zombi, 10]] ) {
      await ctx.call("set-initiative", { combatId: c.id, combatantId: (await state()).combatants.find(x => x.tokenId === t.id).id, value });
    }
    const current = async () => { const s = await state(); return s.combatants.find(x => x.id === s.currentCombatantId)?.tokenId; };
    for ( const [n, face, healed] of [[1, 7, true], [2, 20, true], [3, 7, false]] ) {
      for ( let i = 0; (i < 3) && ((await current()) !== zombi.id); i++ ) { await ctx.nextTurn(); await pause(1500); }
      await ctx.setHp(mage, 0);
      await reset();
      await pause(1200);
      await ctx.asPlayer(WATCH, { act: "none" });
      const since = await ctx.lastMessageId();
      await ctx.nextTurn();
      let open = null;
      for ( const stop = Date.now() + 10000; !open && (Date.now() < stop); await pause(300) ) open = (await ctx.asPlayer(SEEN, {}))?.windows?.find(w => !w.closed) ?? null;
      if ( !ctx.expect(!!open, `${n}. the window is open on the player's client`) ) continue;
      if ( healed ) await ctx.setHp(mage, 9);
      await pause(1000);
      const clicked = await ctx.asPlayer(ANSWER, { face, id: mage.id });
      ctx.expect(clicked && !clicked.unused, `${n}. the player answered, the die was forced (${JSON.stringify(clicked)})`);
      await pause(1000);
      const now = await script(ctx, `const a = game.actors.get(args.id).system.attributes; return { hp: a.hp.value, failure: a.death.failure, success: a.death.success };`, { id: mage.actorId });
      if ( healed ) ctx.expect((now.hp === 9) && !now.failure && !now.success, `${n}. healed to 9, then the die shows ${face}: nothing changes (${JSON.stringify(now)})`);
      else ctx.expect((now.hp === 0) && (now.failure === 1) && !now.success, `${n}. not healed, the die shows ${face}: one failure (${JSON.stringify(now)})`);
      const saves = await savesSince(ctx, since);
      ctx.expect((saves.length === 1) && (saves[0].kind === "death") && (saves[0].author === who.name) && (saves[0].total === face),
        `${n}. one death save of ${face}, rolled by ${who.name} (${JSON.stringify(saves)})`);
    }
    await noErrors(ctx);
  }
};
