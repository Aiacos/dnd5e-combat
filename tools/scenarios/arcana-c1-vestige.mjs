/**
 * Arcana Unleashed, bench campaign C1 (family 5): Vestige Companion (Vestige patron 3) — `summon.commanded` with the "Command"
 * activity the Core adds to the feature (`dataFixes`, `dasVestigeComman`, Bonus Action).
 *  1. The feature lent (as dnd5e imports it): it shows "Command", a Bonus Action.
 *  2. In combat, the vestige summoned (first profile) acts right after the warlock.
 *  3. Not commanded: an attack of the vestige raises the "on command" issue (a refusal the player can force).
 *  4. "Command" used by the warlock → the issue is gone this round.
 *  5. Next round → the issue is back (Dodge only again).
 * Not played: sacrificing an attack for the Vestige's Strike, acting freely while the warlock is Incapacitated (the player's, by
 * decision).
 * Arène de test: Kaalisti (warlock 5), Bandit. Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`.
 * Remis en état : item prêté, vestige (token et acteur), combat.
 */
import { aun, available, lend } from "../lib/arcana.mjs";

const COMMAND = "dasVestigeComman";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Arcana Unleashed C1 — Vestige Companion : « Command » ajouté, le vestige agit après l'occultiste et seulement sur ordre",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Kaalisti", "Bandit"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Kaalisti ou Bandit absent : non applicable"); return; }
    const warlock = await ctx.token("Kaalisti");
    const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const home = await ctx.position(warlock);
    const tokens0 = new Set((await ctx.liveTokens()).map(t => t.id));
    const actors0 = new Set((await ctx.call("list-actors", {})).map(a => a.id));
    ctx.restore(async () => {
      for ( const t of (await ctx.liveTokens()).filter(t => !tokens0.has(t.id)) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
      for ( const a of await ctx.call("list-actors", {}) ) if ( !actors0.has(a.id) ) await ctx.call("trash-document", { documentType: "Actor", documentId: a.id }).catch(() => {});
    });

    // 1. The Command activity.
    const feat = await lend(ctx, warlock, aun("subclasses", "aunVestigeCompan"));
    // The Core fixes the data right after the item's creation (runtime/content/data-fixes.mjs, on the active GM): read once it is done.
    let acts = [];
    for ( let n = 0; (n < 10) && !acts.some(a => a.id === COMMAND); n++ ) {
      await pause(500);
      acts = (await ctx.call("run-script", { code: `const i = canvas.tokens.get(args.t)?.actor?.items.get(args.i);
        return [...(i?.system.activities ?? [])].map(a => ({ id: a.id, name: a.name, type: a.type, activation: a.activation?.type }));`,
      args: { t: warlock.id, i: feat.itemId } }))?.result ?? [];
    }
    ctx.log(`activités : ${JSON.stringify(acts)}`);
    const command = acts.find(a => a.id === COMMAND);
    ctx.expect(!!command && (command.activation === "bonus"), `l'aptitude montre « Command », action Bonus (${JSON.stringify(command)})`);

    // 2. Summoned in combat.
    await ctx.startCombat([warlock, bandit]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const combat0 = await state();
    for ( const [tok, init] of [[warlock, 15], [bandit, 10]] ) {
      const c = combat0.combatants.find(x => x.tokenId === tok.id);
      if ( c ) await ctx.call("set-initiative", { combatantId: c.id, value: init, combatId: ctx.ownCombat });
    }
    const s = await ctx.engine("summonAt", { tokenId: warlock.id, itemId: feat.itemId, activityId: "XJC90pq5QL1ogyZk", x: home.x + grid, y: home.y + grid })
      .catch(err => ({ error: err.message }));
    await pause(3000);
    const vestige = s?.tokens?.[0];
    if ( !ctx.expect(!!vestige, `le vestige est invoqué (${vestige?.name ?? s?.error ?? "rien"})`) ) return;
    const combat = await state();
    const order = [...(combat.combatants ?? [])].sort((a, b) => (b.initiative ?? -99) - (a.initiative ?? -99)).map(c => ({ token: c.tokenId, init: c.initiative }));
    ctx.log(`ordre : ${JSON.stringify(order)}`);
    const iW = order.findIndex(c => c.token === warlock.id);
    const iV = order.findIndex(c => c.token === vestige.id);
    ctx.expect((iV >= 0) && (iV === iW + 1), `le vestige agit juste après l'occultiste (rangs ${iW} et ${iV})`);

    // 3–5. Orders.
    const attackOf = async () => (await ctx.call("run-script", { code: `const a = canvas.tokens.get(args.t)?.actor;
      const i = a?.items.find(i => [...(i.system.activities ?? [])].some(x => x.type === "attack"));
      return i ? i.id : null;`, args: { t: vestige.id } }))?.result ?? null;
    const strike = await attackOf();
    if ( !ctx.expect(!!strike, "le vestige a une attaque") ) return;
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    for ( let i = 0; (i < 4) && ((await current()) !== warlock.id); i++ ) { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    const issues = () => ctx.engine("issues", { tokenId: vestige.id, itemId: strike, activityType: "attack" });
    const before = await issues();
    ctx.expect(before.some(l => /ordre|command/i.test(l)), `sans ordre : l'attaque du vestige est refusée, forçable (${before.join(" | ") || "rien"})`);
    await ctx.use({ tokenId: warlock.id, itemId: feat.itemId, activityId: COMMAND, targetTokenIds: [vestige.id], consume: false });
    await pause(2500);
    const after = await issues();
    ctx.expect(!after.some(l => /ordre|command/i.test(l)), `« Command » utilisé : plus de refus ce round (${after.join(" | ") || "rien"})`);
    const round = (await state()).round;
    for ( let i = 0; (i < 6) && ((await state()).round === round); i++ ) { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    for ( let i = 0; (i < 4) && ((await current()) !== warlock.id); i++ ) { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    const later = await issues();
    ctx.expect(later.some(l => /ordre|command/i.test(l)), `round suivant : de nouveau sur ordre seulement (${later.join(" | ") || "rien"})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
