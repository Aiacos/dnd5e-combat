/**
 * Arcana Unleashed, bench campaign C1 (theme A, check 4): Arcane Shot options (`hitRider` paid with an Arcane Shot use,
 * `ammunition`, `oncePerTurn: "arcane-shot"`), on the Guerrier's turn, Arcane Shot, Shadow Shot and Banishing Shot lent,
 * Intelligence 16 (3 uses).
 *  1. A thrown weapon (the spear, thrown) hits the Bandit → no Arcane Shot option.
 *  2. The shortbow hits → both options offered; Shadow Shot chosen → exactly one Arcane Shot use spent, the Bandit's save played.
 *  3. The shortbow hits again in the same turn (uses left) → no option (one per turn across all of them).
 * Ever-Ready Shot (check 6) is its own scenario: `arcana-ever-ready-shot`.
 * Arène de test: Guerrier, Bandit. Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`. Restored:
 * lent items, Intelligence, combat, the Bandit's effects and conditions.
 */
import { answerChoice, aun, available, buttonLike, lend, openDialogs, readItem } from "../lib/arcana.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Arcana Unleashed C1 — Tirs arcaniques : une utilisation, une option par tour, seulement avec des munitions",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Guerrier", "Bandit"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Guerrier ou Bandit absent : non applicable"); return; }
    const fighter = await ctx.token("Guerrier");
    const bandit = await ctx.token("Bandit");
    const actor0 = await ctx.call("get-actor", { actorId: fighter.actorId });
    const int0 = actor0.system?.abilities?.int?.value ?? 10;
    ctx.restore(() => ctx.call("update-actor", { actorId: fighter.actorId, actorData: { "system.abilities.int.value": int0 } }));
    await ctx.call("update-actor", { actorId: fighter.actorId, actorData: { "system.abilities.int.value": 16 } });
    ctx.restore(() => ctx.removeEffectsFrom(bandit, "shadow-shot", "banishing-shot").catch(() => {}));
    ctx.restore(async () => { for ( const s of ["blinded", "banished"] ) await ctx.call("set-status", { tokenId: bandit.id, statusId: s, active: false }).catch(() => {}); });
    const shot = await lend(ctx, fighter, aun("subclasses", "aunArcaneShot000"));
    await lend(ctx, fighter, aun("subclasses", "aunShadowShot000"));
    await lend(ctx, fighter, aun("subclasses", "aunBanishingShot"));
    const uses0 = (await readItem(ctx, fighter, shot.itemId))?.uses;
    ctx.log(`Arcane Shot : ${JSON.stringify(uses0)}`);
    if ( !ctx.expect(Number(uses0?.max) >= 2, `Arcane Shot a au moins 2 utilisations (${uses0?.max})`) ) return;

    // The Guerrier's turn: the once-per-turn mark needs one.
    await ctx.startCombat([fighter, bandit]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const combat = await state();
    for ( const [tok, init] of [[fighter, 20], [bandit, 5]] ) {
      const c = combat.combatants.find(x => x.tokenId === tok.id);
      if ( c ) await ctx.call("set-initiative", { combatantId: c.id, value: init, combatId: ctx.ownCombat });
    }
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    for ( let i = 0; (i < 3) && ((await current()) !== fighter.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    ctx.expect((await current()) === fighter.id, "tour du Guerrier");

    /** Attacks until a hit (8 tries); the "on hit" question, if any, answered with `pick`. Returns { asked, msgs } or null. */
    const hitWith = async (itemId, usage, pick) => {
      for ( let n = 0; n < 8; n++ ) {
        const known = await openDialogs(ctx);
        const since = await ctx.lastMessageId();
        const used = await ctx.use({ tokenId: fighter.id, itemId, activityType: "attack", consume: false, targetTokenIds: [bandit.id], ...usage });
        const asked = await answerChoice(ctx, /Shot|Tir/, pick, { ms: 20000, known });
        const r = await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
        if ( r?.targets?.find(t => t.name === "Bandit")?.hit !== true ) { if ( asked ) ctx.log(`raté, mais question : ${JSON.stringify(asked)}`); continue; }
        await pause(2500);
        return { asked, msgs: await ctx.messagesSince(since) };
      }
      return null;
    };

    // 1. Thrown spear.
    const spear = await ctx.itemId(fighter.id, "spear");
    const thrown = await hitWith(spear, { usageConfig: { attackMode: "thrown" } }, () => "none");
    if ( ctx.expect(!!thrown, "lance lancée : le Bandit touché") ) {
      ctx.expect(!thrown.asked, `arme de jet : aucune option de Tir arcanique (${JSON.stringify(thrown.asked)})`);
    }
    // 2. Shortbow.
    const bow = await ctx.itemId(fighter.id, "shortbow");
    const first = await hitWith(bow, {}, buttonLike(/Shadow Shot/));
    if ( ctx.expect(!!first, "arc court : le Bandit touché") ) {
      ctx.log(`question : ${JSON.stringify(first.asked)}`);
      ctx.expect(/Shadow Shot/.test(first.asked?.text ?? "") && /Banishing Shot/.test(first.asked?.text ?? ""), "les deux options proposées au toucher de l'arc");
      const spent = (await readItem(ctx, fighter, shot.itemId))?.uses?.spent;
      ctx.expect(spent === (uses0.spent ?? 0) + 1, `une seule utilisation de Tir arcanique dépensée (${uses0.spent ?? 0} → ${spent})`);
      ctx.expect(first.msgs.some(m => (m.type === "save") && /Bandit/.test(m.alias ?? "")), `la sauvegarde du Bandit jouée (${first.msgs.map(m => m.type).join(", ")})`);
    }
    // 3. Shortbow again, same turn.
    await ctx.removeEffectsFrom(bandit, "shadow-shot").catch(() => {});
    const second = await hitWith(bow, {}, () => "none");
    if ( ctx.expect(!!second, "arc court, même tour : le Bandit touché de nouveau") ) {
      ctx.expect(!second.asked, `même tour : plus d'option de Tir arcanique (${JSON.stringify(second.asked)})`);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
