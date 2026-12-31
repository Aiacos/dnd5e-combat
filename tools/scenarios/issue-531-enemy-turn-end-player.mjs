/**
 * Issue #531, player side: the reactor is a player's character. The window opens at the player (« claude player », owner of the Magicien), who takes
 * it; the Zombi beside the Magicien is the enemy that ends its turn, the Magicien acts next.
 *  1. Two rounds in a row: offered at the player, never at the GM; taken; the Magicien's new turn has its Reaction, on the player's page too.
 *  2. The Magicien already reacted during the Zombi's turn: no window at the player, and the new turn has its Reaction.
 */
import { freshFight, knownWindows } from "../lib/smite-counter.mjs";
import { script, MODULE_ID, pause, lendReaction, besideOf, withSettings, turnOf, reactionsLeft, windowAtGm, windowAtPlayer, noErrors }
  from "../lib/turn-end-reaction.mjs";

const NAME = "Test: turn end";
const IDENTIFIER = "test-turn-end-reaction";
const ACTIVITY = "testTurnEnd00001";
const ENTRY = { triggers: [{ on: "enemyTurnEnd", if: { "source.nearSelf": { distance: 5, units: "ft" } }, do: [{ type: "use", activity: ACTIVITY, target: "source" }] }] };

export default {
  name: "issue #531, player side — a Reaction at the end of an enemy's turn never takes the one of the character's new turn",
  players: true,

  async run(ctx) {
    const { tokens, sceneId } = await ctx.scene();
    if ( !["Magicien", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien or Zombi missing: not applicable"); return; }
    const [mage, zombi] = [await ctx.token("Magicien"), await ctx.token("Zombi")];
    await withSettings(ctx, { reactionPrompts: "ask" });
    await besideOf(ctx, zombi, mage);
    const item = await lendReaction(ctx, mage, { identifier: IDENTIFIER, activity: ACTIVITY, name: NAME, entry: ENTRY });
    const who = await ctx.asPlayer(`
      if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene).view(); await new Promise(r => setTimeout(r, 4000)); }
      return { gm: game.user.isGM, owner: !!canvas.tokens.get(args.t)?.actor?.isOwner };`, { scene: sceneId, t: mage.id });
    if ( !ctx.expect(!who.gm && who.owner, `a player's client owning the Magicien (${JSON.stringify(who)})`) ) return;

    const left = () => reactionsLeft(ctx, mage);
    const leftAtPlayer = () => ctx.asPlayer(`const c = game.combats.get(args.c)?.combatants.find(x => x.tokenId === args.t);
      return c?.getFlag("${MODULE_ID}", "turn")?.reaction ?? null;`, { c: ctx.ownCombat, t: mage.id });
    const endZombiTurn = async (answer, ms) => {
      const known = await knownWindows(ctx);
      const asked = Promise.all([windowAtPlayer(ctx, NAME, { answer, ms }), windowAtGm(ctx, NAME, { answer: "none", known, ms })]);
      await ctx.nextTurn();
      const [player, gm] = await asked;
      await pause(2500);
      return { player, gm };
    };

    await freshFight(ctx, [mage, zombi]);
    for ( const round of [1, 2] ) {
      await ctx.nextTurn(); await pause(1500);
      ctx.expect((await turnOf(ctx)).token === zombi.id, `1. round ${round}: the Zombi's turn`);
      const { player, gm } = await endZombiTurn("use", 9000);
      ctx.expect(!!player && !gm, `1. round ${round}: offered at the player, not at the GM (${player?.title ?? "none"} / ${gm?.title ?? "none"})`);
      ctx.expect(((await left()) === 1) && ((await leftAtPlayer()) === 1), `1. round ${round}: taken; the new turn has its Reaction (GM ${await left()}, player ${await leftAtPlayer()})`);
    }

    await ctx.nextTurn(); await pause(1500);
    await script(ctx, `const a = canvas.tokens.get(args.t).actor.items.get(args.i).system.activities.contents[0];
      await a.use({ "${MODULE_ID}": { confirmed: true } }, { configure: false }); return true;`, { t: mage.id, i: item });
    await pause(2000);
    ctx.expect((await left()) === 0, `2. the Magicien reacts during the Zombi's turn (${await left()} left)`);
    const { player, gm } = await endZombiTurn("none", 6000);
    ctx.expect(!player && !gm, "2. no window at the end of that turn, for the player or the GM");
    ctx.expect((await left()) === 1, `2. the new turn has its Reaction (${await left()})`);

    await noErrors(ctx);
  }
};
