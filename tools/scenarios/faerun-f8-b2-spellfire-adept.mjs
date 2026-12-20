/**
 * Heroes of Faerun F8 B2: Spellfire Adept (`spellfire-adept`, `dnd-heroes-faerun` 2.1.1), « Arène de test ». The Magicien (wizard 5, d6 Hit Dice) bears it.
 * Fueled Spellfire (`hitDiceDamage { max: 2, oncePerTurn, damageType: "radiant" }`): once per turn, when a spell deals Radiant damage, up to two Hit
 * Dice are spent and their roll is added to a Radiant damage roll. Searing Spellfire (`ignoresResistance` radiant): the existing key, played for the
 * other bearers; here only its declaration is read.
 *  1. Ray of Frost (cold) on the Bandit: no question (the spell deals no Radiant damage), nothing spent;
 *  2. Sacred Flame (radiant): the question offers 1d6 and 2d6; 2d6 → two dice spent, the damage roll carries 2d6 more;
 *  3. contrary: a second Sacred Flame the same turn: no question.
 * Restores: lent items, Hit Dice, HP, combat.
 */
import { answerChoice, available, buttonLike, keepVitals, lend, openDialogs, vitals } from "../lib/arcana.mjs";
import { HOF, hasHeroes, phbSpell, pause } from "../lib/faerun-f3.mjs";

export default {
  name: "faerun F8 B2 — Spellfire Adept: Hit Dice added to a Radiant spell's damage, once per turn (hitDiceDamage radiant)",

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Bandit"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien or Bandit absent: not applicable"); return; }
    const wizard = await ctx.token("Magicien");
    const bandit = await ctx.token("Bandit");
    await keepVitals(ctx, wizard);
    await lend(ctx, wizard, HOF("hofSpellfireAdep"));
    const flameUuid = await phbSpell(ctx, "sacred-flame");
    if ( !flameUuid ) { ctx.log("Sacred Flame not found: not applicable"); return; }
    const flame = await lend(ctx, wizard, flameUuid);
    const frost = await ctx.itemId(wizard.id, "ray-of-frost");

    await ctx.startCombat([wizard, bandit]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const combat = await state();
    for ( const [tok, init] of [[wizard, 20], [bandit, 5]] ) {
      const c = combat.combatants.find(x => x.tokenId === tok.id);
      if ( c ) await ctx.call("set-initiative", { combatantId: c.id, value: init, combatId: ctx.ownCombat });
    }
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    for ( let i = 0; (i < 3) && ((await current()) !== wizard.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    ctx.expect((await current()) === wizard.id, "the Magicien's turn");

    const QUESTION = /Spellfire Adept/;
    const damageOf = async since => {
      const msg = (await ctx.messagesSince(since)).find(m => m.type === "damage");
      if ( !msg ) return null;
      return (await ctx.call("run-script", { code: `const m = game.messages.get(args.id); return m ? m.rolls.map(r => r.formula) : null;`,
        args: { id: msg.id ?? msg._id } }))?.result ?? null;
    };
    const cast = async (itemId, pick, ms=12000) => {
      const known = await openDialogs(ctx);
      const since = await ctx.lastMessageId();
      const used = await ctx.use({ tokenId: wizard.id, itemId, consume: false, targetTokenIds: [bandit.id] });
      const asked = await answerChoice(ctx, QUESTION, pick, { ms, known });
      await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(2500);
      return { asked, damage: await damageOf(since) };
    };

    const hd0 = (await vitals(ctx, wizard)).hd;
    const cold = await cast(frost, () => null, 8000);
    ctx.expect(!cold.asked, `Ray of Frost (cold): no question (${JSON.stringify(cold.asked)})`);
    ctx.expect((await vitals(ctx, wizard)).hd === hd0, "... nothing spent");

    const radiant = await cast(flame.itemId, buttonLike(/2d6/));
    ctx.log(`Sacred Flame: ${JSON.stringify(radiant.asked)} ; damage ${JSON.stringify(radiant.damage)}`);
    if ( ctx.expect(!!radiant.asked, "Sacred Flame (radiant): the question is asked") ) {
      ctx.expect((radiant.asked.buttons ?? []).some(b => /1d6/.test(b)) && (radiant.asked.buttons ?? []).some(b => /2d6/.test(b)), "the question offers 1d6 and 2d6");
      ctx.expect((await vitals(ctx, wizard)).hd === hd0 - 2, `two Hit Dice spent (${hd0} → ${(await vitals(ctx, wizard)).hd})`);
      if ( radiant.damage ) ctx.expect(radiant.damage.some(f => /2d6/.test(f)), `the damage roll carries 2d6 more (${JSON.stringify(radiant.damage)})`);
      else ctx.log("the Bandit saved: no damage roll to read (the Hit Dice spend is the proof)");
    }
    const again = await cast(flame.itemId, () => null, 8000);
    ctx.expect(!again.asked, `second Radiant spell the same turn: no question (${JSON.stringify(again.asked)})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
