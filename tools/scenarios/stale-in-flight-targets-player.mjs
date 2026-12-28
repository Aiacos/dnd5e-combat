/**
 * §125, the checks 1 to 6 of `stale-in-flight-targets` on a real player's client ("claude player", owner of the Guerrier and the Mage of
 * the "Arène des refus"): a target set by hand serves after Help or an attack given up in the legality window; the one Help left does not;
 * Bless on two creatures and the chained darts of Magic Missile.
 */
import { handTargets, pause } from "../lib/in-flight-targets.mjs";

export default {
  name: "targets set by hand after an action that never settles — a player's client",
  scene: "Arène des refus",
  players: true,

  async run(ctx) {
    const { sceneId } = await ctx.scene();
    const mage = await ctx.token("Mage des refus");
    const ready = () => ctx.asPlayer(`if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene).view(); await new Promise(r => setTimeout(r, 4000)); }
      return { gm: game.user.isGM, owner: !!canvas.tokens.get(args.m)?.actor?.isOwner };`, { scene: sceneId, m: mage.id });
    let who = await ready();
    for ( let i = 0; (i < 10) && !who?.owner; i++ ) { await pause(1500); who = await ready(); }
    if ( !ctx.expect(!who?.gm && who?.owner, `a player's client owning the Mage (${JSON.stringify(who)})`) ) return;
    await handTargets(ctx, (code, args) => ctx.asPlayer(code, args), { player: true });
  }
};
