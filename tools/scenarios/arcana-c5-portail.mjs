/**
 * Arcana Unleashed, bench campaign C5 (check 31): Portal Jumper, Portal Step (`usageLimits: { oncePerTurn, movement: 15 ft }`).
 *  - the Magicien's turn, all his movement left: Portal Step used → 15 feet taken from the turn's movement (budget `stood`), the
 *    "used this turn" mark set;
 *  - again the same turn: refused (once per turn) — the warning window; answered no → nothing spent;
 *  - his next turn, after walking 20 of his 30 feet (10 left): refused (not enough movement) — the window; answered no → nothing spent;
 *    forced ("do it anyway", the scenario's confirmed use) → used, the 15 feet counted.
 * Not played: the same on a player's client (the budget written by the player who owns the combatant — the bench plays with the GM).
 * Arène de test: Magicien, Bandit. Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`.
 * Remis en état : aptitude prêtée, positions, combat.
 */
import { aun, available, lend } from "../lib/arcana.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const STEP = "Fc2kkq313ZM4xd7K";

export default {
  name: "Arcana Unleashed C5 — Portal Jumper : 4,50 m de déplacement, une fois par tour, refus forçable",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Bandit"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien ou Bandit absent : non applicable"); return; }
    const mage = await ctx.token("Magicien");
    const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const home = await ctx.position(mage);
    const bHome = await ctx.position(bandit);
    ctx.restore(async () => {
      await ctx.call("move-token", { tokenId: mage.id, x: home.x, y: home.y, elevation: home.elevation }).catch(() => {});
      await ctx.call("move-token", { tokenId: bandit.id, x: bHome.x, y: bHome.y, elevation: bHome.elevation }).catch(() => {});
    });
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const rect = await script(`const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y };`);
    const anchor = { x: rect.x + (2 * grid), y: rect.y + (14 * grid) };
    await ctx.call("move-token", { tokenId: mage.id, x: anchor.x, y: anchor.y, elevation: 0 });
    await ctx.call("move-token", { tokenId: bandit.id, x: anchor.x + (12 * grid), y: anchor.y, elevation: 0 });
    const feat = (await lend(ctx, mage, aun("feats", "aunPortalJumpeRu"))).itemId;
    await pause(1000);

    await ctx.startCombat([mage, bandit]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const combat = await state();
    for ( const [tok, init] of [[mage, 20], [bandit, 5]] ) {
      const c = combat.combatants.find(x => x.tokenId === tok.id);
      if ( c ) await ctx.call("set-initiative", { combatantId: c.id, value: init, combatId: ctx.ownCombat });
    }
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const turnOf = async token => {
      for ( let i = 0; (i < 5) && ((await current()) !== token.id); i++ ) { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1300); }
      return (await current()) === token.id;
    };
    const budget = async () => (await ctx.engine("budget", { tokenId: mage.id }).catch(() => null)) ?? {};
    const stood = async () => Number((await budget()).stood) || 0;
    const windows = async () => (await ctx.engine("windows").catch(() => [])) ?? [];
    /** A use the engine judges (not confirmed): the window it opens is closed (answered no). Rend the windows seen. */
    const refused = async () => {
      const known = new Set((await windows()).map(w => w.id));
      const since = await ctx.lastMessageId();
      const pending = ctx.use({ tokenId: mage.id, itemId: feat, activityId: STEP, usageConfig: { "dnd5e-combat": { confirmed: false } } }).catch(err => ({ error: err.message }));
      let seen = [];
      for ( let i = 0; (i < 12) && !seen.length; i++ ) { await pause(700); seen = (await windows()).filter(w => !known.has(w.id)); }
      const texts = ((await ctx.call("list-dialogs", { details: true }).catch(() => null))?.windows ?? [])
        .filter(d => seen.some(w => w.id === d.id)).map(d => `${d.title ?? ""} ${d.content ?? d.text ?? ""}`.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
      for ( const w of seen ) await ctx.engine("closeWindow", { id: w.id }).catch(() => {});
      await Promise.race([pending, pause(8000)]);
      await pause(1500);
      const cards = (await ctx.messagesSince(since)).filter(m => m.type === "usage");
      return { seen, cards: cards.length, text: texts.join(" | ") };
    };

    if ( !ctx.expect(await turnOf(mage), "tour du Magicien") ) return;
    const s0 = await stood();
    const b0 = await budget();
    await ctx.use({ tokenId: mage.id, itemId: feat, activityId: STEP });
    await pause(2500);
    const s1 = await stood();
    const mark = await script(`return canvas.tokens.get(args.t)?.actor?.getFlag("dnd5e-combat", "usedOnTurn")?.[args.a] ?? null;`, { t: mage.id, a: STEP });
    ctx.log(`budget avant ${JSON.stringify(b0)} ; après stood=${s1} ; marque ${mark}`);
    ctx.expect(Math.abs((s1 - s0) - 15) < 0.01, `Portal Step : 4,50 m retirés du déplacement du tour (stood ${s0} → ${s1})`);
    ctx.expect(!!mark, `la marque « utilisée ce tour » est posée (${mark})`);

    const again = await refused();
    ctx.log(`second usage : ${again.text || again.seen.map(w => w.title).join(", ") || "aucune fenêtre"}, ${again.cards} carte(s)`);
    ctx.expect(again.seen.length > 0, "second usage du même tour : refusé, la fenêtre « faire quand même » s'ouvre");
    ctx.expect(!again.cards && (Math.abs((await stood()) - s1) < 0.01), "réponse non : rien utilisé, rien dépensé");

    // Next turn: 20 of the 30 feet walked, 10 left.
    await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1500);
    if ( !ctx.expect(await turnOf(mage), "tour suivant du Magicien") ) return;
    const walked = await ctx.engine("move", { tokenId: mage.id, cell: await script(`const t = canvas.tokens.get(args.t).document;
      return canvas.grid.getOffset({ x: t.x + (4 * canvas.grid.size) + 1, y: t.y + 1 });`, { t: mage.id }) }).catch(err => ({ error: err.message }));
    await pause(1500);
    const moved = (await ctx.position(mage)).x - anchor.x;
    ctx.log(`après la marche : ${moved / grid} case(s) ; ${walked?.error ?? "ok"}`);
    ctx.expect(moved === 4 * grid, "le Magicien a marché 6 m (3 m restants)");
    const s2 = await stood();
    const short = await refused();
    ctx.log(`3 m restants : ${short.text || short.seen.map(w => w.title).join(", ") || "aucune fenêtre"}, ${short.cards} carte(s)`);
    ctx.expect(!!short.text && (short.text !== again.text), "la raison n'est plus « une fois par tour » mais le déplacement");
    ctx.expect(short.seen.length > 0, "3 m de déplacement restants (moins de 4,50 m) : refusé, la fenêtre s'ouvre");
    ctx.expect(!short.cards && (Math.abs((await stood()) - s2) < 0.01), "réponse non : rien utilisé, rien dépensé");
    await ctx.use({ tokenId: mage.id, itemId: feat, activityId: STEP });
    await pause(2500);
    const s3 = await stood();
    ctx.expect(Math.abs((s3 - s2) - 15) < 0.01, `forcé : utilisé, 4,50 m comptés (stood ${s2} → ${s3})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
