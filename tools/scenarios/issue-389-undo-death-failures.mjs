/**
 * Issue #389 (DAM-53, spec DAMAGE L1 / Q2): undoing an action's damage also removes the death saving throw failures that damage
 * added, and only those. Damage taken at 0 Hit Points adds a failure (two on a Critical Hit) in the same update as the Hit Points
 * (adapter/health/death.mjs, `planDamageAtZero`); the undo (the GM's "Undo" button, runtime/engine/engine.mjs `undo`) used to put
 * the Hit Points back only.
 * Arène de test: the Ensorceleur's Fire Bolt at the Guerrier (25 ft away, so no automatic Critical Hit), the Guerrier at 0 HP; the
 * d20 is rigged to 15 (no natural 20). The undo is the function the card's button calls.
 *  1. One failure already there (as from a roll): Fire Bolt hits, one more; undo: back to the rolled one. Undo again: nothing more.
 *  2. Contrary, other damage: no failure; two hits, two failures; the first undone: one stays (the second hit's); the second
 *     undone: none.
 * Put back: Hit Points, death saves, Unconscious / Prone / Dead / Stable.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const MARKS = ["unconscious", "prone", "dead", "stable", "incapacitated"];

export default {
  name: "issue #389 — undoing damage removes the death saving throw failures it added, and only those",
  scene: "Arène de test",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Ensorceleur", "Guerrier"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Ensorceleur or Guerrier missing: not applicable"); return; }
    const sorc = await ctx.token("Ensorceleur");
    const fighter = await ctx.token("Guerrier");
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const hp0 = await ctx.hp(fighter);
    const death0 = await script(`return foundry.utils.deepClone(canvas.tokens.get(args.t).actor.system.attributes.death ?? null);`, { t: fighter.id });
    const setFailures = (failure, success=0) => script(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.death.failure": args.f,
      "system.attributes.death.success": args.s }); return true;`, { t: fighter.id, f: failure, s: success });
    const failures = () => script(`return canvas.tokens.get(args.t).actor.system.attributes.death?.failure ?? null;`, { t: fighter.id });
    const clean = async () => {
      await ctx.setHp(fighter, hp0);
      await pause(500);
      for ( const s of MARKS ) await ctx.removeStatusEffects(fighter, s).catch(() => {});
      if ( death0 ) await script(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.death": args.d }); return true;`, { t: fighter.id, d: death0 });
    };
    ctx.restore(clean);
    /** The Guerrier at 0 HP with `n` failures already. */
    const down = async n => {
      await clean();
      await ctx.setHp(fighter, 0);
      await pause(1200);
      await setFailures(n);
      await pause(400);
    };
    /** Fire Bolt at the Guerrier, d20 rigged to 15 (two dice: Advantage on an Unconscious target); the usage card id once hit. */
    const hit = async () => {
      for ( let shot = 1; shot <= 4; shot++ ) {
        await ctx.engine("rigD20", { face: 15, count: 2 });
        const used = await ctx.use({ tokenId: sorc.id, identifier: "fire-bolt", activityType: "attack", targetTokenIds: [fighter.id] });
        const r = await ctx.settle(used.usageMessageId);
        if ( r.targets?.[0]?.hit ) { await pause(1200); return used.usageMessageId; }
      }
      return null;
    };
    /** The function the GM's "Undo" button calls (ui/chat.mjs `appendUndo` → runtime/engine/engine.mjs `undo`). */
    const undo = async id => {
      await script(`const { undo } = await import("/modules/dnd5e-combat/scripts/runtime/engine/engine.mjs");
        await undo(game.messages.get(args.m)); return true;`, { m: id });
      await pause(1500);
    };

    // 1. A rolled failure stays; the damage's goes; a second undo changes nothing.
    await down(1);
    let card = await hit();
    if ( !ctx.expect(!!card, "1: Fire Bolt hits the Guerrier at 0 HP") ) return;
    const afterHit = await failures();
    ctx.expect(afterHit === 2, `1: the damage at 0 HP adds one failure to the rolled one (${afterHit})`);
    await undo(card);
    const step = (await ctx.resolution(card))?.step;
    ctx.expect(step === "undone", `1: the action is undone (${step})`);
    let now = await failures();
    ctx.expect(now === 1, `1: undo removes the damage's failure, the rolled one stays (${now})`);
    await undo(card);
    now = await failures();
    ctx.expect(now === 1, `1: a second undo changes nothing (${now})`);

    // 2. Two hits, the first undone: the second hit's failure stays.
    await down(0);
    const first = await hit();
    const second = await hit();
    if ( !ctx.expect(!!first && !!second, "2: two Fire Bolts hit the Guerrier at 0 HP") ) return;
    now = await failures();
    ctx.expect(now === 2, `2: two hits at 0 HP, two failures (${now})`);
    await undo(first);
    now = await failures();
    ctx.expect(now === 1, `2: the first hit undone: the second hit's failure stays (${now})`);
    await undo(second);
    now = await failures();
    ctx.expect(now === 0, `2: the second hit undone too: none (${now})`);
  }
};
