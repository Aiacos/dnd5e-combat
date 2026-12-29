/**
 * Arcana Unleashed, bench campaign C5 (family 4): reactions that move or turn an attack — Masterful Shots, Instinctive Charm. In
 * combat, the Bandit's turn; the reactions are taken by the engine's first option (`autoReact: "first"`, as a player answering
 * yes).
 *  Masterful Shots (`isMissed`, `target.seesSource`; `use`, `withdraw` 0.5, `strike` ranged), lent to the Guerrier (shortbow held):
 *  - the Bandit, next to him, misses him with his scimitar (d20 forced to 2) → the Reaction; the Guerrier moves away from the
 *    Bandit, at most half his Speed (15 feet), no Opportunity Attack from the Bandit; then a shortbow attack against the Bandit;
 *  - Grappled (Speed 0): no withdrawal, the shot all the same;
 *  - his shortbow put away (no ranged weapon held): no shot.
 *  Instinctive Charm (`isHit`, within 30 feet and seen; `use` target source, `miss.ifSourceFails`, `deflect`), lent to the Magicien
 *  (spell save DC 14), the Bandit's scimitar next to him:
 *  - d20 forced to 12 (15 against AC 12: hit; the Bandit's Wisdom save 12 against 14: failed) → the attack misses the Magicien and
 *    goes on to the Zombi, the only other creature in reach, with the same natural d20 (12); the use spent;
 *  - d20 forced to 19 (save made) → the hit lands on the Magicien;
 *  - nobody else in reach, save failed → the attack is lost (no second attack).
 * Arène de test: Guerrier, Magicien, Bandit, Zombi. Needs the module active in the bench's world copy:
 * `ACTIVER=dnd-arcana-unleashed`. Restored: lent features, bow re-equipped, conditions, positions, HP, combat.
 */
import { aun, available, lend } from "../lib/arcana.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const AUTO = { "dnd5e-combat": { autoReact: "first" } };

export default {
  name: "Arcana Unleashed C5 — réactions de mouvement : Masterful Shots (recul puis tir), Instinctive Charm (attaque détournée)",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    const need = ["Guerrier", "Magicien", "Bandit", "Zombi"];
    if ( !need.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} requis : non applicable`); return; }
    const fighter = await ctx.token("Guerrier");
    const mage = await ctx.token("Magicien");
    const bandit = await ctx.token("Bandit");
    const zombi = await ctx.token("Zombi");
    const grid = await ctx.gridSize();
    const all = [fighter, mage, bandit, zombi];
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
    const unrig = () => script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`).catch(() => {});
    const rig = async (face, count=1) => { await unrig(); await ctx.engine("rigD20", { face, count }); };
    ctx.restore(async () => {
      await unrig();
      await ctx.call("set-status", { tokenId: fighter.id, statusId: "grappled", active: false }).catch(() => {});
      for ( const t of all ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp).catch(() => {});
      }
    });
    const rect = await script(`const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y };`);
    const anchor = { x: rect.x + (14 * grid), y: rect.y + (24 * grid) };
    const place = (t, dx, dy=0) => ctx.call("move-token", { tokenId: t.id, x: anchor.x + (dx * grid), y: anchor.y + (dy * grid), elevation: 0 });
    const at = async t => { const p = await ctx.position(t); return { col: Math.round((p.x - anchor.x) / grid), row: Math.round((p.y - anchor.y) / grid) }; };
    const scimitar = await ctx.itemId(bandit.id, "scimitar");
    const bow = await ctx.itemId(fighter.id, "shortbow");
    const bowEquipped = await script(`return canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.system.equipped ?? null;`, { t: fighter.id, i: bow });
    ctx.restore(() => script(`await canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.update({ "system.equipped": args.e });`, { t: fighter.id, i: bow, e: bowEquipped }).catch(() => {}));

    await place(bandit, 0); await place(fighter, 1, 0); await place(mage, 0, 6); await place(zombi, 6, 6);
    await pause(1000);
    await ctx.startCombat(all);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const combat = await state();
    for ( const [tok, init] of [[bandit, 20], [fighter, 15], [mage, 10], [zombi, 5]] ) {
      const c = combat.combatants.find(x => x.tokenId === tok.id);
      if ( c ) await ctx.call("set-initiative", { combatantId: c.id, value: init, combatId: ctx.ownCombat });
    }
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const turnOf = async token => {
      for ( let i = 0; (i < 6) && ((await current()) !== token.id); i++ ) { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1300); }
      return (await current()) === token.id;
    };
    const resetReaction = tok => script(`const c = game.combats.get(args.c)?.combatants.find(x => x.tokenId === args.t);
      if ( c ) await c.unsetFlag("dnd5e-combat", "turn"); return true;`, { c: ctx.ownCombat, t: tok.id }).catch(() => {});
    /** The Bandit's scimitar on `target`, every die forced to `face`; the resolution's line for each named creature and the cards. */
    const strike = async (target, face) => {
      await ctx.setHp(target, 999);
      await rig(face, 3);
      const since = await ctx.lastMessageId();
      const u = await ctx.use({ tokenId: bandit.id, itemId: scimitar, activityType: "attack", targetTokenIds: [target.id], usageConfig: AUTO });
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(6000);
      await unrig();
      const msgs = await ctx.messagesSince(since);
      const attacks = msgs.filter(m => m.type === "attack");
      const by = name => attacks.filter(m => (m.alias === name) || (m.tokenId === all.find(t => t.name === name)?.id));
      /** `name`'s reaction card (flag `reaction`), or a strike card carried by a reaction named `re` (flag `reactionStrike`). */
      const used = (name, re) => msgs.some(m => (m.type === "usage") && (m.alias === name)
        && ((m.flags?.["dnd5e-combat"]?.reaction === true) || re.test(String(m.flags?.["dnd5e-combat"]?.reactionStrike ?? ""))));
      return { first: r?.targets?.find(x => x.name === target.name) ?? null, attacks, by, used, usage: u.usageMessageId, msgs };
    };
    const naturals = m => (JSON.stringify(m?.rolls?.[0] ?? {}).match(/"result":(\d+)/g) ?? []).map(x => Number(x.split(":")[1]));

    // --- Masterful Shots ----------------------------------------------------------------------------------------------------------------
    const masterful = (await lend(ctx, fighter, aun("subclasses", "aunMasterfulShot"))).itemId;
    if ( await turnOf(bandit) ) {
      await resetReaction(fighter);
      const s1 = await strike(fighter, 2);
      const p1 = await at(fighter);
      const fromBandit = s1.by("Bandit"), fromFighter = s1.by("Guerrier");
      ctx.log(`Masterful Shots : ${JSON.stringify({ reaction: s1.used("Guerrier", /Masterful/i), hit: s1.first?.hit, at: p1, bandit: fromBandit.length, guerrier: fromFighter.map(m => m.flavor ?? m.id) })}`);
      ctx.expect(s1.used("Guerrier", /Masterful/i) && (s1.first?.hit === false), "le Bandit rate le Guerrier : Masterful Shots en réaction (sa carte)");
      const gap = Math.max(Math.abs(p1.col), Math.abs(p1.row));
      ctx.expect((gap > 1) && (gap <= 4), `le Guerrier s'éloigne du Bandit, au plus la moitié de sa Vitesse (${gap} case(s) du Bandit)`);
      ctx.expect(fromBandit.length === 1, `aucune attaque d'opportunité du Bandit (${fromBandit.length} attaque(s) du Bandit)`);
      ctx.expect(fromFighter.length >= 1, `puis un tir d'arc court contre le Bandit (${fromFighter.length})`);

      await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1200);
    }
    if ( await turnOf(bandit) ) {
      await place(fighter, 1, 0);
      await ctx.refill(fighter, masterful);
      await resetReaction(fighter);
      await ctx.call("set-status", { tokenId: fighter.id, statusId: "grappled", active: true });
      await pause(1000);
      const s2 = await strike(fighter, 2);
      const p2 = await at(fighter);
      ctx.log(`Agrippé : ${JSON.stringify({ reaction: s2.used("Guerrier", /Masterful/i), at: p2, guerrier: s2.by("Guerrier").length })}`);
      ctx.expect(s2.used("Guerrier", /Masterful/i), "agrippé : la réaction est prise");
      ctx.expect((p2.col === 1) && (p2.row === 0), `agrippé (Vitesse 0) : pas de recul (${p2.col}, ${p2.row})`);
      ctx.expect(s2.by("Guerrier").length >= 1, "le tir part quand même");
      await ctx.call("set-status", { tokenId: fighter.id, statusId: "grappled", active: false });
      await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1200);
    }
    if ( await turnOf(bandit) ) {
      await place(fighter, 1, 0);
      await ctx.refill(fighter, masterful);
      await resetReaction(fighter);
      await script(`await canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.update({ "system.equipped": false });`, { t: fighter.id, i: bow });
      await pause(800);
      const s3 = await strike(fighter, 2);
      ctx.log(`sans arc : ${JSON.stringify({ reaction: s3.used("Guerrier", /Masterful/i), at: await at(fighter), guerrier: s3.by("Guerrier").length })}`);
      ctx.expect(!s3.by("Guerrier").length, "aucune arme à distance tenue : pas de tir");
      ctx.expect(!s3.msgs.some(m => /Masterful/i.test(String(m.flags?.["dnd5e-combat"]?.reactionStrike ?? ""))), "aucune carte de tir portée par la réaction");
      await script(`await canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.update({ "system.equipped": args.e });`, { t: fighter.id, i: bow, e: bowEquipped });
    }
    await ctx.call("remove-embedded-item", { documentType: "Actor", id: fighter.actorId, itemId: masterful }).catch(() => {});
    await place(fighter, 0, 12);

    // --- Instinctive Charm -------------------------------------------------------------------------------------------------------------
    const charm = (await lend(ctx, mage, aun("subclasses", "aunInstinctiveCh"))).itemId;
    const charmUses = () => script(`return canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.system.uses?.value ?? null;`, { t: mage.id, i: charm });
    await place(mage, 1, 0); await place(zombi, -1, 0);
    await pause(1000);
    await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1200);
    if ( await turnOf(bandit) ) {
      await ctx.refill(mage, charm);
      await resetReaction(mage);
      const u0 = await charmUses();
      const c1 = await strike(mage, 12);
      const lines = c1.by("Bandit").map(m => ({ flavor: (m.flavor ?? "").slice(0, 60), d20: naturals(m), rolls: JSON.stringify(m.rolls ?? []).slice(0, 200) }));
      ctx.log(`Instinctive Charm, sauvegarde ratée : ${JSON.stringify({ reaction: c1.first?.reaction, hit: c1.first?.hit, attacks: lines, uses: [u0, await charmUses()] })}`);
      ctx.expect(/Instinctive/i.test(String(c1.first?.reaction ?? "")), `le Bandit touche le Magicien : Instinctive Charm en réaction (${c1.first?.reaction ?? "aucune"})`);
      ctx.expect(c1.first?.hit === false, "sauvegarde de Sagesse ratée : l'attaque rate le Magicien");
      const deflected = c1.by("Bandit")[1]?.targets?.map(t => t.name) ?? [];
      ctx.expect((c1.by("Bandit").length >= 2) && deflected.includes("Zombi"), `elle repart contre le Zombi, seule autre créature à portée (${c1.by("Bandit").length} jet(s) du Bandit, cible ${deflected.join(",") || "aucune"})`);
      const d1 = naturals(c1.by("Bandit")[0]), d2 = naturals(c1.by("Bandit")[1]);
      ctx.expect(d2.includes(12) && d1.includes(12), `le même d20 naturel (${d1.join(",")} puis ${d2.join(",")})`);
      ctx.expect((await charmUses()) === u0 - 1, "une utilisation dépensée");
      await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1200);
    }
    if ( await turnOf(bandit) ) {
      await ctx.refill(mage, charm);
      await resetReaction(mage);
      const c2 = await strike(mage, 19);
      ctx.log(`Instinctive Charm, sauvegarde réussie : ${JSON.stringify({ reaction: c2.first?.reaction, hit: c2.first?.hit, applied: c2.first?.damage?.applied ?? null, attacks: c2.by("Bandit").length })}`);
      ctx.expect(/Instinctive/i.test(String(c2.first?.reaction ?? "")), "réaction prise de nouveau");
      ctx.expect((c2.first?.hit === true) && (c2.by("Bandit").length === 1), "sauvegarde réussie : le coup porte sur le Magicien, pas de second jet");
      await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1200);
    }
    await place(zombi, 6, 6);
    await pause(800);
    if ( await turnOf(bandit) ) {
      await ctx.refill(mage, charm);
      await resetReaction(mage);
      const c3 = await strike(mage, 12);
      ctx.log(`Instinctive Charm, personne à portée : ${JSON.stringify({ reaction: c3.first?.reaction, hit: c3.first?.hit, attacks: c3.by("Bandit").length })}`);
      ctx.expect(/Instinctive/i.test(String(c3.first?.reaction ?? "")) && (c3.first?.hit === false), "sauvegarde ratée : le coup rate le Magicien");
      ctx.expect(c3.by("Bandit").length === 1, `personne d'autre à portée : l'attaque est perdue (${c3.by("Bandit").length} jet(s))`);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
