/**
 * Core#515, the player's side: the attacker's own window before the roll opens on the player's client, and after a yes to Tides of
 * Chaos (a utility activity that rolls nothing) the attack follows at once. Control: the same shot answered "no".
 * Arène de test: Magicien (owned by claude player), Bandit.
 */
import { setUp, pause, rollsSince, playerReady, playerUse, answerAtPlayer, PHB } from "../lib/aiacos-review.mjs";

export default {
  name: "Tides of Chaos, from the player's client: the attack follows the answer without a wait (Core#515)",
  players: true,

  async run(ctx) {
    await ctx.closeWindowsAfter();
    const k = await setUp(ctx, ["Magicien", "Bandit"], { settings: { reactionPrompts: "ask" } });
    if ( !k ) return;
    const [mage, bandit] = k.tokens;
    await ctx.setHp(bandit, 300);
    const tides = await k.lend(mage, PHB("classes", "phbscrTidesOfCha")), ray = await k.lend(mage, PHB("spells", "phbsplRayofFrost"));
    if ( !(await playerReady(ctx, k.sceneId, mage)) ) return;
    const shot = async want => {
      const since = await ctx.lastMessageId();
      await playerUse(ctx, mage, ray, null, [bandit], { flags: { cost: "free", autoReact: "ask" }, nowait: true, wait: 0 });
      const seen = await answerAtPlayer(ctx, "Tides", want);
      const t0 = Date.now();
      let rolls = [];
      while ( !rolls.length && (Date.now() - t0 < 25000) ) { await pause(300); rolls = await rollsSince(ctx, since, ["attack"]); }
      return { answered: seen?.clicked ?? null, seconds: Math.round((Date.now() - t0) / 100) / 10, f: rolls[0]?.f ?? null };
    };
    const no = await shot("Do not");
    await pause(2500);
    const yes = await shot("Tides");
    const left = await k.gm(`return canvas.scene.tokens.get(args.t).actor.items.get(args.i).system.uses.value;`, { t: mage.id, i: tides });
    ctx.log(JSON.stringify({ no, yes, left }));
    ctx.expect(!!no.answered && !!no.f && (no.seconds < 5), `control, answered no: the attack comes at once (${no.seconds} s)`);
    ctx.expect(!!yes.answered && !!yes.f && (left === 0), `answered yes: the use is spent, the attack is rolled (${yes.f})`);
    ctx.expect(yes.seconds < 5, `and it follows the answer without a wait (${yes.seconds} s)`);
    await k.noErrors();
  }
};
