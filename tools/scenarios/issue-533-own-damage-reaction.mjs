/**
 * Issue #533: damage from one's own spell offers no Reaction turned against its source — oneself. The Magicien, lent Hunger of Hadar, Hellish Rebuke
 * (both at will) and a test feature that protects from cold and acid (no target, as Absorb Elements), stands in its own sphere.
 *  1. Start of its turn, cold damage: the protective Reaction is offered, Hellish Rebuke is not.
 *  2. Without the protective feature: no window at all.
 *  3. Contrary: the Zombi wounds it, Hellish Rebuke is offered.
 */
import { RESTORED_KEEP } from "../lib/stages.mjs";
import { freshFight } from "../lib/smite-counter.mjs";
import { script, lendReaction, withSettings, windowAtGm, declineAll, noErrors } from "../lib/turn-end-reaction.mjs";
import { lendOwnSpells, standInOwnHadar, hurtByNextTurn, zombiHits, PROTECT } from "../lib/own-damage.mjs";

export default {
  name: "issue #533 — own spell's damage: no Reaction against oneself, the protective ones stay offered",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Guerrier", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Guerrier or Zombi missing: not applicable"); return; }
    await ctx.stage(RESTORED_KEEP);
    const [mage, fighter, zombi] = [await ctx.token("Magicien"), await ctx.token("Guerrier"), await ctx.token("Zombi")];
    await withSettings(ctx, { reactionPrompts: "ask" });
    const protect = await lendReaction(ctx, mage, PROTECT);
    const { hadar, rebukeName } = await lendOwnSpells(ctx, mage);
    const full = await ctx.hp(mage);
    const offered = () => declineAll(ctx, windowAtGm);
    const said = m => `HP ${full} → ${m.hp}; ${m.labels.join(", ") || "no window"}`;

    await freshFight(ctx, [fighter, mage]);
    const end = await standInOwnHadar(ctx, mage, hadar);
    let m = await hurtByNextTurn(ctx, mage, full, offered);
    ctx.expect(m.hurt, `1. start of the Magicien's turn in its own sphere: cold damage (${said(m)})`);
    ctx.expect(m.labels.some(l => l.includes(PROTECT.name)), `1. the protective Reaction is offered (${said(m)})`);
    ctx.expect(!m.labels.some(l => l.includes(rebukeName)), `1. ${rebukeName} is not offered against oneself (${said(m)})`);

    await script(ctx, `await canvas.tokens.get(args.t).actor.items.get(args.i).delete(); return true;`, { t: mage.id, i: protect });
    await ctx.engine("rigD20", { face: 1, count: 1 });
    m = await hurtByNextTurn(ctx, mage, full, offered);
    ctx.expect(m.hurt && !m.labels.length, `2. end of its turn, acid damage: no window (${said(m)})`);
    m = await hurtByNextTurn(ctx, mage, full, offered);
    ctx.expect(m.hurt && !m.labels.length, `2. next start of turn, cold damage: no window (${said(m)})`);
    await end();

    m = await zombiHits(ctx, zombi, mage, full, offered);
    ctx.expect(m.hurt && m.labels.some(l => l.includes(rebukeName)), `3. contrary: wounded by the Zombi, the Magicien is offered ${rebukeName} (${said(m)})`);
    await noErrors(ctx);
  }
};
