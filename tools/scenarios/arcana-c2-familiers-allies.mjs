/**
 * Arcana Unleashed, bench campaign C2 (lot 9 6b, checks 2 and 3): the familiar that helps its master's allies.
 *  2. Warlike Familiar, Intercept Attack (`allyIsHit`, `reactor: "familiar"` / `"summon"` + `summonedBy: "battle-familiar"`): the Bandit
 *     hits the Guerrier, who stands within 5 feet of the wizard's familiar — the familiar's reaction is offered and taken (`autoReact:
 *     "first"`, the GM plays it: no player connected), the Guerrier's AC is raised by the wizard's Proficiency Bonus for that roll,
 *     the master's activity is used and the familiar's Reaction is spent. Same with a Battle Familiar. A Guerrier more than 5 feet from
 *     the familiar: no reaction.
 *  3. Soothing Familiar, Healing Beacon (`aura` carried by the familiar, `healingDiceMin: 3`): Alara (cleric, an ally), within 5 feet of
 *     the familiar, casts Cure Wounds — its healing dice are rolled as `min3`; the familiar more than 120 feet from its master — no.
 *     (Alara, not the Guerrier: a player character's healing roll waits for its player, absent on the bench.)
 * The question "to the player" of Warlike Familiar is played GM side (the bench has no player owning the wizard).
 * Arène de test: Magicien (wizard), Guerrier, Bandit, Alara (cleric). Find Familiar (the world's Stirge for its "by CR" summon), Battle Familiar, the feats
 * and Cure Wounds lent. Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`.
 * Remis en état : invocations (tokens et acteurs), items prêtés, positions, PV, combat.
 */
import { aun, available, lend, setSlots } from "../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const FIND_FAMILIAR = "Compendium.dnd-players-handbook.spells.Item.phbsplFindFamili";
const CR0 = "Actor.mmStirge00000000";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Arcana Unleashed C2 — Warlike Familiar (interception, aussi par un Battle Familiar) et Soothing Familiar (dés de soin min3)",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Guerrier", "Bandit", "Alara"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Guerrier, Bandit ou Alara absent : non applicable"); return; }
    const wizard = await ctx.token("Magicien");
    const fighter = await ctx.token("Guerrier");
    const bandit = await ctx.token("Bandit");
    const alara = await ctx.token("Alara");
    const grid = await ctx.gridSize();
    const homes = new Map();
    for ( const t of [wizard, fighter, bandit, alara] ) homes.set(t.id, { ...(await ctx.position(t)), hp: (await ctx.hp(t)) });
    const home = homes.get(wizard.id);
    const tokens0 = new Set((await ctx.liveTokens()).map(t => t.id));
    const actors0 = new Set((await ctx.call("list-actors", {})).map(a => a.id));
    const clear = async () => {
      for ( const t of (await ctx.liveTokens()).filter(t => !tokens0.has(t.id)) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
    };
    const place = (t, dx, dy) => ctx.call("move-token", { tokenId: t.id, x: home.x + (dx * grid), y: home.y + (dy * grid), elevation: 0 });
    ctx.restore(async () => {
      await ctx.engine("familiar", { tokenId: wizard.id, clear: true }).catch(() => {});
      await clear();
      for ( const a of await ctx.call("list-actors", {}) ) if ( !actors0.has(a.id) ) await ctx.call("trash-document", { documentType: "Actor", documentId: a.id }).catch(() => {});
      for ( const t of [wizard, fighter, bandit, alara] ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp?.value ?? h.hp).catch(() => {});
      }
    });
    const summon = async (itemId, extra={}) => {
      await clear();
      const s = await ctx.engine("summonAt", { tokenId: wizard.id, itemId, x: home.x + grid, y: home.y, ...extra })
        .catch(err => ({ error: err.message }));
      await pause(2500);
      return s?.tokens?.[0] ?? null;
    };
    const club = await ctx.itemId(bandit.id, "scimitar").catch(() => null)
      ?? (await ctx.call("run-script", { code: `const a = canvas.tokens.get(args.t)?.actor;
        return a?.items.find(i => [...(i.system.activities ?? [])].some(x => x.type === "attack"))?.id ?? null;`, args: { t: bandit.id } }))?.result;
    if ( !ctx.expect(!!club, "le Bandit a une attaque") ) return;
    const prof = (await ctx.call("run-script", { code: `return canvas.tokens.get(args.t)?.actor?.system.attributes.prof ?? null;`, args: { t: wizard.id } }))?.result;

    /** The Bandit attacks the Guerrier until it hits; the Guerrier's target line of the resolution (reaction, AC) and the roll. */
    const strike = async () => {
      for ( let n = 0; n < 20; n++ ) {
        await ctx.setHp(fighter, 999);
        const ac0 = (await ctx.engine("stats", { tokenId: fighter.id }))?.ac;
        const u = await ctx.use({ tokenId: bandit.id, itemId: club, activityType: "attack", targetTokenIds: [fighter.id],
          usageConfig: { [MODULE_ID]: { autoReact: "first" } } });
        const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
        const t = r?.targets?.find(x => x.name === "Guerrier");
        if ( t?.reaction || t?.hit ) return { ac0, t, total: r?.attack?.roll?.total, since: u.usageMessageId };
        await pause(600);
      }
      return null;
    };
    const reactionLeft = async tok => (await ctx.engine("budget", { tokenId: tok.id }).catch(() => null))?.reaction;
    const intercept = async label => {
      const familiar = (await ctx.liveTokens()).find(t => !tokens0.has(t.id));
      await ctx.startCombat([wizard, fighter, bandit, familiar]);
      const hit = await strike();
      if ( !ctx.expect(!!hit, `${label} : le Bandit touche le Guerrier ou une réaction vient (20 essais au plus)`) ) return;
      ctx.log(`${label} : ${JSON.stringify({ reaction: hit.t.reaction, ac0: hit.ac0, ac: hit.t.ac, total: hit.total, hit: hit.t.hit })}`);
      ctx.expect(/warlike|intercept/i.test(String(hit.t.reaction ?? "")), `${label} : la réaction du familier est prise (${hit.t.reaction ?? "aucune"})`);
      ctx.expect(hit.t.ac === hit.ac0 + prof, `${label} : CA du Guerrier ${hit.ac0} → ${hit.t.ac} (+ maîtrise du magicien, ${prof}) ; jet ${hit.total} → ${hit.t.hit ? "touché" : "raté"}`);
      ctx.expect(hit.t.hit === (hit.total >= hit.t.ac), `${label} : le verdict suit la nouvelle CA`);
      await pause(1500);
      // The master's activity, used as the familiar's reaction: its usage card carries the engine's `reactor` flag.
      const used = (await ctx.messagesSince(hit.since)).some(m => (m.type === "usage") && m.flags?.[MODULE_ID]?.reactor);
      ctx.expect(used, `${label} : l'activité du maître est utilisée (carte de réaction du magicien)`);
      ctx.expect((await reactionLeft(familiar)) === 0, `${label} : la Réaction du familier est dépensée`);
      await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
      ctx.ownCombat = null;
    };

    // 2. Warlike Familiar, with a Find Familiar familiar then a Battle Familiar.
    await lend(ctx, wizard, aun("feats", "aunWarlikeFamili"));
    const find = await lend(ctx, wizard, FIND_FAMILIAR);
    await place(fighter, 2, 0);
    await place(bandit, 3, 0);
    await pause(1000);
    const fam = await summon(find.itemId, { actorUuid: CR0 });
    if ( ctx.expect(!!fam, `Warlike Familiar : familier invoqué (${fam?.name ?? "rien"})`) ) await intercept("Warlike Familiar (familier)");
    // Out of reach: the Guerrier 10 feet from the familiar.
    await place(fighter, 3, 1);
    await place(bandit, 4, 1);
    await pause(1000);
    const far = await strike();
    ctx.expect(!!far && !far.t.reaction, `Warlike Familiar : Guerrier à 10 ft du familier, aucune réaction (${far?.t?.reaction ?? "aucune"})`);
    const battle = await lend(ctx, wizard, aun("spells", "aunBattleFamilq9"));
    await place(fighter, 2, 0);
    await place(bandit, 3, 0);
    await pause(1000);
    const bf = await summon(battle.itemId, { level: 2 });
    if ( ctx.expect(!!bf, `Warlike Familiar : Battle Familiar invoqué (${bf?.name ?? "rien"})`) ) await intercept("Warlike Familiar (Battle Familiar)");

    // 3. Soothing Familiar.
    await lend(ctx, wizard, aun("feats", "aunSoothingFamil"));
    await setSlots(ctx, alara, { spell1: 4 });
    const cure = await ctx.itemId(alara.id, "cure-wounds");
    const healFormula = async () => {
      await ctx.setHp(fighter, 1);
      const u = await ctx.use({ tokenId: alara.id, itemId: cure, consume: false, targetTokenIds: [fighter.id], usageConfig: { spell: { slot: "spell1" } } });
      // The healing waits for the card's "Healing" click (api.mcp.rollCard), as in the `clerc` scenario.
      await pause(1500);
      await ctx.engine("rollCard", { messageId: u.usageMessageId }).catch(() => null);
      await ctx.settle(u.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      await pause(2000);
      const msgs = await ctx.messagesSince(u.usageMessageId);
      const roll = msgs.flatMap(m => m.rolls ?? []).find(r => /d8/.test(String(r.formula ?? r)));
      return roll ? String(roll.formula ?? roll) : (await ctx.call("run-script", { code: `
        const m = game.messages.contents.slice(-8).reverse().find(m => m.rolls?.some(r => /d8/.test(r.formula)));
        return m?.rolls.find(r => /d8/.test(r.formula))?.formula ?? null;` }))?.result ?? null;
    };
    const fam2 = await summon(find.itemId, { actorUuid: CR0 });
    if ( ctx.expect(!!fam2, "Soothing Familiar : familier invoqué") ) {
      await place(alara, 2, 0);
      await place(fighter, 3, 0);
      await place(bandit, 6, 6);
      await pause(2500);
      const inside = await healFormula();
      ctx.log(`Soothing Familiar, Alara à 5 ft du familier : ${inside}`);
      ctx.expect(/min3/.test(inside ?? ""), `Soothing Familiar : les dés des Soins d'Alara comptent 1 et 2 comme 3 (${inside})`);
      await ctx.call("move-token", { tokenId: fam2.id, x: home.x + (26 * grid), y: home.y, elevation: 0 });
      await place(alara, 27, 0);
      await place(fighter, 28, 0);
      await pause(2500);
      const away = await healFormula();
      ctx.log(`Soothing Familiar, familier à 130 ft du maître : ${away}`);
      ctx.expect(!!away && !/min3/.test(away), `Soothing Familiar : familier à plus de 120 ft du maître, dés ordinaires (${away})`);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
