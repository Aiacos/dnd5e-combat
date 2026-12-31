/**
 * Issue #533, player side: the caster is a player's character (« claude player », owner of the Magicien) standing in its own Hunger of Hadar. At the
 * start of its turn the cold damage opens at the player a window with the protective Reaction only, never Hellish Rebuke; without the
 * protective feature, no window. Contrary: wounded by the Zombi, the player is offered Hellish Rebuke.
 */
import { RESTORED_KEEP } from "../lib/stages.mjs";
import { freshFight } from "../lib/smite-counter.mjs";
import { script, lendReaction, withSettings, windowAtPlayer, declineAll, noErrors } from "../lib/turn-end-reaction.mjs";
import { lendOwnSpells, standInOwnHadar, hurtByNextTurn, zombiHits, PROTECT } from "../lib/own-damage.mjs";

export default {
  name: "issue #533, player side — own spell's damage: no Reaction against oneself, the protective ones stay offered",
  players: true,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Guerrier", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Guerrier or Zombi missing: not applicable"); return; }
    await ctx.stage(RESTORED_KEEP);
    const { sceneId } = await ctx.scene();
    const [mage, fighter, zombi] = [await ctx.token("Magicien"), await ctx.token("Guerrier"), await ctx.token("Zombi")];
    await withSettings(ctx, { reactionPrompts: "ask" });
    const protect = await lendReaction(ctx, mage, PROTECT);
    const { hadar, rebukeName } = await lendOwnSpells(ctx, mage, { concentration: false });
    const who = await ctx.asPlayer(`
      if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene).view(); await new Promise(r => setTimeout(r, 4000)); }
      return { gm: game.user.isGM, owner: !!canvas.tokens.get(args.t)?.actor?.isOwner };`, { scene: sceneId, t: mage.id });
    if ( !ctx.expect(!who.gm && who.owner, `a player's client owning the Magicien (${JSON.stringify(who)})`) ) return;
    const full = await ctx.hp(mage);
    const offered = () => declineAll(ctx, windowAtPlayer, 8000, 20000);
    const said = m => `HP ${full} → ${m.hp}; ${m.labels.join(", ") || "no window"}`;

    await freshFight(ctx, [fighter, mage]);
    let end = await standInOwnHadar(ctx, mage, hadar);
    let m = await hurtByNextTurn(ctx, mage, full, offered);
    ctx.expect(m.hurt, `1. start of the Magicien's turn in its own sphere: cold damage (${said(m)})`);
    ctx.expect(m.labels.some(l => l.includes(PROTECT.name)), `1. the player is offered the protective Reaction (${said(m)})`);
    ctx.expect(!m.labels.some(l => l.includes(rebukeName)), `1. ${rebukeName} is not offered against oneself (${said(m)})`);

    await script(ctx, `await canvas.tokens.get(args.t).actor.items.get(args.i).delete(); return true;`, { t: mage.id, i: protect });
    await end();
    await freshFight(ctx, [fighter, mage]);
    end = await standInOwnHadar(ctx, mage, hadar);
    m = await hurtByNextTurn(ctx, mage, full, offered);
    ctx.expect(m.hurt && !m.labels.length, `2. nothing protective left: no window (${said(m)})`);
    await end();

    m = await zombiHits(ctx, zombi, mage, full, offered);
    ctx.expect(m.hurt && m.labels.some(l => l.includes(rebukeName)), `3. contrary: wounded by the Zombi, the player is offered ${rebukeName} (${said(m)})`);
    await noErrors(ctx);
  }
};
