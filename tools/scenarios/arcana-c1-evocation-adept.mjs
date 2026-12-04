/**
 * Arcana Unleashed, bench campaign C1 (lot 9, 6c): Evocation Adept, Fueled Evocation (`hitDiceDamage: { school: "evo", max: 2,
 * oncePerTurn: true }`), on the Magicien's turn (wizard 5, d6 Hit Dice).
 *  1. Ray of Frost (an Evocation spell attack) hits the Bandit → the question before the damage roll offers 1d6 and 2d6; 2d6 chosen →
 *     two Hit Point Dice spent, the damage roll carries 2d6 more.
 *  2. Sacred Flame (an Evocation spell with a save) the same turn → no question (once per turn).
 *  3. Next round, Sacred Flame → the question again (the save path); "Not this time" → nothing spent.
 *  4. Toll the Dead (Necromancy) → no question.
 * Arène de test: Magicien, Bandit. Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`. Remis en état :
 * items prêtés, dés de vie, PV, combat.
 */
import { answerChoice, aun, available, buttonLike, keepVitals, lend, openDialogs, vitals } from "../lib/arcana.mjs";

const PHB = id => `Compendium.dnd-players-handbook.spells.Item.${id}`;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Arcana Unleashed C1 — Evocation Adept : dés de vie ajoutés aux dégâts d'un sort d'évocation, une fois par tour",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Bandit"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien ou Bandit absent : non applicable"); return; }
    const wizard = await ctx.token("Magicien");
    const bandit = await ctx.token("Bandit");
    await keepVitals(ctx, wizard);
    await lend(ctx, wizard, aun("feats", "aunEvocationAdep"));
    const flame = await lend(ctx, wizard, PHB("phbsplSacredFlam"));
    const toll = await lend(ctx, wizard, PHB("phbsplTolltheDea"));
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
    ctx.expect((await current()) === wizard.id, "tour du Magicien");

    const QUESTION = /Evocation Adept/;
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
      const r = await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(2500);
      return { asked, r, damage: await damageOf(since) };
    };

    // 1. Ray of Frost, until a hit.
    let ray = null;
    for ( let n = 0; (n < 8) && !ray; n++ ) {
      const hd0 = (await vitals(ctx, wizard)).hd;
      const c = await cast(frost, buttonLike(/2d6/));
      if ( c.r?.targets?.find(t => t.name === "Bandit")?.hit !== true ) { if ( c.asked ) ctx.log(`raté, mais question : ${JSON.stringify(c.asked)}`); continue; }
      ray = { ...c, hd0, hd1: (await vitals(ctx, wizard)).hd };
    }
    if ( ctx.expect(!!ray, "Rayon de givre touche le Bandit (8 essais)") ) {
      ctx.log(`question : ${JSON.stringify(ray.asked)} ; dégâts : ${JSON.stringify(ray.damage)}`);
      ctx.expect((ray.asked?.buttons ?? []).some(b => /1d6/.test(b)) && (ray.asked?.buttons ?? []).some(b => /2d6/.test(b)), "la question offre 1d6 et 2d6");
      ctx.expect(ray.hd1 === ray.hd0 - 2, `deux dés de vie dépensés (${ray.hd0} → ${ray.hd1})`);
      ctx.expect((ray.damage ?? []).some(f => /2d6/.test(f)), `le jet de dégâts porte 2d6 de plus (${JSON.stringify(ray.damage)})`);
    }
    // 2. Same turn.
    const same = await cast(flame.itemId, () => null, 8000);
    ctx.expect(!same.asked, `même tour : Flamme sacrée sans question (${JSON.stringify(same.asked)})`);
    // 3. Next round: back to the Magicien's turn.
    for ( let i = 0; (i < 4) && ((await current()) === wizard.id); i++ ) { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    for ( let i = 0; (i < 4) && ((await current()) !== wizard.id); i++ ) { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    ctx.expect((await current()) === wizard.id, "round suivant : tour du Magicien");
    const hd2 = (await vitals(ctx, wizard)).hd;
    const next = await cast(flame.itemId, buttonLike(/Not this time|Pas cette fois/));
    ctx.log(`Flamme sacrée, round suivant : ${JSON.stringify(next.asked)}`);
    ctx.expect(!!next.asked, "round suivant : la question revient (sort à sauvegarde)");
    ctx.expect((await vitals(ctx, wizard)).hd === hd2, "« Pas cette fois » : aucun dé de vie dépensé");
    // 4. Another school.
    const nec = await cast(toll.itemId, () => null, 8000);
    ctx.expect(!nec.asked, "Glas (nécromancie) : pas de question");

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
