/**
 * Arcana Unleashed, bench campaign C6: Exhaustion — family 3 (Vision of Elapsing Eons), 6c (Waves of Exhaustion), summary G checks
 * 40 (Blood Amulet) and 42 (Iron Body).
 *  Vision of Elapsing Eons (`resave.exhaustion: 1`), cast by Bramo on the Guerrier (Intelligence save failed: Paralyzed). In
 *  combat, at the end of the Guerrier's turns: save failed → +1 Exhaustion level (sheet), the effect stays; at level 6, failed →
 *  stays 6; save made → the effect ends, no Exhaustion.
 *  Waves of Exhaustion (`temporaryExhaustion.max 4`; data fixes: "Cast Spell" a Bonus Action with the concentration, "Emit Wave" an
 *  action without slot or concentration): Bramo casts it → concentrating; the Guerrier at Exhaustion 3, a wave failed → 4; again →
 *  stays 4; the concentration ends → back to 3 (the level the spell gave taken back).
 *  42. Iron Body (`locksExhaustion`): the Guerrier under it (cast by himself: a concentration spell), a wave failed → no Exhaustion
 *      gained. The wave's level goes through an ActiveEffect carrying the `exhaustion` status (K12, runtime/effects/cure.mjs),
 *      which the active GM turns into an update of `system.attributes.exhaustion`: the lock (preUpdateActor) catches it there.
 *  40. Blood Amulet (`dealsDamage`, the charge offered to the wearer when it deals damage): the Guerrier hits the Bandit
 *      (Exhaustion 1) →
 *  the question; yes → a charge spent, the Bandit's Con save (DC 15) failed → Exhaustion 2 (added to the existing level); the
 *  amulet neither equipped nor attuned: is it still offered? (logged as found).
 * Arène de test: Bramo, Guerrier, Bandit. Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`.
 * Restored: lent items, effects, concentration, Exhaustion, positions, HP, combat.
 */
import { answerChoice, aun, available, lend, openDialogs } from "../lib/arcana.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const VISION = "mN8N3ZxpWA2LQ4bA";
const WAVES_CAST = "dasWavesCast0000";
const WAVE = "GRYAmtjbmqTjVCtA";
const IRON = "dHkXebbl4aDVmCVx";
const AMULET = "6YuTh2XgNq7F2fpA";

export default {
  name: "Arcana Unleashed C6 — Épuisement : Vision of Elapsing Eons (+1 par échec), Waves of Exhaustion (plafond 4, rendu), Iron Body, Blood Amulet",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    const need = ["Bramo", "Guerrier", "Bandit"];
    if ( !need.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} requis : non applicable`); return; }
    const bramo = await ctx.token("Bramo");
    const fighter = await ctx.token("Guerrier");
    const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const all = [bramo, fighter, bandit];
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
    const exhaustionOf = t => script(`return Number(canvas.tokens.get(args.t)?.actor?.system.attributes.exhaustion) || 0;`, { t: t.id });
    const setExhaustion = (t, n) => script(`await canvas.tokens.get(args.t)?.actor?.update({ "system.attributes.exhaustion": args.n }); return true;`, { t: t.id, n });
    const ex0 = new Map();
    for ( const t of all ) ex0.set(t.id, await exhaustionOf(t));
    const unrig = () => script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`).catch(() => {});
    const rig = async (face, count=1) => { await unrig(); await ctx.engine("rigD20", { face, count }); };
    const endConcentration = () => script(`for ( const e of canvas.tokens.get(args.t)?.actor?.effects.filter(e => e.statuses.has("concentrating")) ?? [] ) await e.delete(); return true;`, { t: bramo.id });
    const regions = [];
    ctx.restore(async () => {
      await unrig();
      for ( const id of regions ) await ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});
      await endConcentration().catch(() => {});
      for ( const t of [fighter, bandit] ) {
        await ctx.removeEffectsFrom(t, "vision-of-elapsing-eons", "waves-of-exhaustion", "iron-body", "blood-amulet").catch(() => {});
        await ctx.removeStatusEffects(t, "exhaustion").catch(() => {});
        await ctx.removeStatusEffects(t, "paralyzed").catch(() => {});
      }
      for ( const t of all ) {
        await setExhaustion(t, ex0.get(t.id)).catch(() => {});
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp).catch(() => {});
      }
    });
    const rect = await script(`const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y };`);
    const anchor = { x: rect.x + (4 * grid), y: rect.y + (36 * grid) };
    const place = (t, dx, dy=0) => ctx.call("move-token", { tokenId: t.id, x: anchor.x + (dx * grid), y: anchor.y + (dy * grid), elevation: 0 });
    await place(bramo, 0); await place(fighter, 4, 0); await place(bandit, 5, 0);
    await pause(1500);
    const until = async (test, ms=15000) => { for ( const stop = Date.now() + ms; Date.now() < stop; ) { const v = await test(); if ( v ) return v; await pause(800); } return false; };
    const paralyzed = async () => (await ctx.effectsFrom(fighter, "vision-of-elapsing-eons")).some(e => !e.disabled);

    // --- Vision of Elapsing Eons ---------------------------------------------------------------------------------------------------------------
    const vision = (await lend(ctx, bramo, aun("spells", "aunVisionofElaMG"))).itemId;
    await pause(800);
    await rig(1, 12);
    const v = await ctx.use({ tokenId: bramo.id, itemId: vision, activityId: VISION, consume: false, targetTokenIds: [fighter.id] }).catch(err => ({ error: err.message }));
    if ( v?.usageMessageId ) await ctx.settle(v.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
    await unrig();
    const hit = await until(paralyzed);
    ctx.log(`Vision of Elapsing Eons : ${JSON.stringify({ error: v?.error ?? null, paralyzed: hit, hp: await ctx.hp(fighter) })}`);
    ctx.expect(hit, "sauvegarde d'Intelligence ratée : le Guerrier est Paralysé");
    await ctx.setHp(fighter, 13);
    await ctx.startCombat([fighter, bandit]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const combat = await state();
    for ( const [tok, init] of [[fighter, 20], [bandit, 5]] ) {
      const c = combat.combatants.find(x => x.tokenId === tok.id);
      if ( c ) await ctx.call("set-initiative", { combatantId: c.id, value: init, combatId: ctx.ownCombat });
    }
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const turnOf = async token => {
      for ( let i = 0; (i < 6) && ((await current()) !== token.id); i++ ) { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1300); }
      return (await current()) === token.id;
    };
    /** The end of the Guerrier's turn, its repeated save forced to `face`: Exhaustion and paralysis after it. */
    const endTurn = async face => {
      await turnOf(fighter);
      const before = await exhaustionOf(fighter);
      await rig(face, 1);
      await ctx.call("next-turn", { combatId: ctx.ownCombat });
      const after = (face === 20) ? (await until(async () => !(await paralyzed())) ? await exhaustionOf(fighter) : await exhaustionOf(fighter))
        : await until(async () => { const n = await exhaustionOf(fighter); return (n !== before) ? n : false; }, 10000) || await exhaustionOf(fighter);
      await unrig();
      await pause(1000);
      return { before, after, paralyzed: await paralyzed() };
    };
    if ( hit ) {
      const f1 = await endTurn(1);
      ctx.log(`fin de tour, échec : ${JSON.stringify(f1)}`);
      ctx.expect((f1.after === f1.before + 1) && f1.paralyzed, `sauvegarde ratée : +1 niveau d'Épuisement (${f1.before} → ${f1.after}), toujours Paralysé`);
      await setExhaustion(fighter, 6);
      await ctx.setHp(fighter, 13);
      const f2 = await endTurn(1);
      ctx.log(`fin de tour, échec à 6 : ${JSON.stringify(f2)}`);
      ctx.expect(f2.after === 6, `à 6, un échec : reste 6 (${f2.after})`);
      await setExhaustion(fighter, 1);
      await ctx.removeStatusEffects(fighter, "dead").catch(() => {});
      await ctx.setHp(fighter, 13);
      const f3 = await endTurn(20);
      ctx.log(`fin de tour, réussite : ${JSON.stringify(f3)}`);
      ctx.expect(!f3.paralyzed && (f3.after === 1), `sauvegarde réussie : l'effet finit, pas d'Épuisement (${f3.before} → ${f3.after})`);
    }
    await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
    ctx.ownCombat = null;
    await ctx.removeEffectsFrom(fighter, "vision-of-elapsing-eons").catch(() => {});
    await setExhaustion(fighter, 0);

    // --- Waves of Exhaustion, Iron Body --------------------------------------------------------------------------------------------------------
    const waves = (await lend(ctx, bramo, aun("spells", "aunWavesofExhacv"))).itemId;
    await pause(800);
    const activities = await script(`const i = canvas.tokens.get(args.t)?.actor?.items.get(args.i);
      return i ? [...i.system.activities].map(a => ({ id: a.id, name: a.name, activation: a.activation?.type, slot: a.consumption?.spellSlot, concentration: a.duration?.concentration ?? null })) : null;`, { t: bramo.id, i: waves });
    ctx.log(`Waves of Exhaustion, activités : ${JSON.stringify(activities)}`);
    const cast = activities?.find(a => a.id === WAVES_CAST), wave = activities?.find(a => a.id === WAVE);
    ctx.expect(cast?.activation === "bonus" && cast?.slot === true, "« Cast Spell » ajoutée : action bonus, avec emplacement");
    ctx.expect(wave?.activation === "action" && wave?.slot === false, "« Emit Wave » : une action, sans emplacement");
    const c = await ctx.use({ tokenId: bramo.id, itemId: waves, activityId: WAVES_CAST, consume: false }).catch(err => ({ error: err.message }));
    await pause(2500);
    const concentrating = await script(`return !!canvas.tokens.get(args.t)?.actor?.effects.find(e => e.statuses.has("concentrating"));`, { t: bramo.id });
    ctx.expect(concentrating, `lancé : Bramo se concentre (${c?.error ?? "ok"})`);
    /** A wave on the Guerrier alone (his square), the save forced to `face`: his Exhaustion after it. */
    const emit = async face => {
      const box = await ctx.box(fighter);
      const before = await exhaustionOf(fighter);
      await rig(face, 1);
      const u = await ctx.use({ tokenId: bramo.id, itemId: waves, activityId: WAVE, consume: false, targetTokenIds: [fighter.id], area: { shape: "rectangle", ...box } }).catch(err => ({ error: err.message }));
      if ( u?.regionId ) regions.push(u.regionId);
      const r = u?.usageMessageId ? await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null) : null;
      await unrig();
      await pause(2500);
      return { error: u?.error ?? null, save: r?.targets?.find(x => x.name === "Guerrier")?.save?.success ?? null, before, after: await exhaustionOf(fighter) };
    };
    if ( concentrating ) {
      await setExhaustion(fighter, 3);
      const w1 = await emit(1);
      const w2 = await emit(1);
      ctx.log(`vagues : ${JSON.stringify({ w1, w2 })}`);
      ctx.expect((w1.save === false) && (w1.after === 4), `Épuisement 3, vague ratée → 4 (${w1.before} → ${w1.after})`);
      ctx.expect((w2.save === false) && (w2.after === 4), `à 4, vague ratée : reste 4 (${w2.after})`);
      await endConcentration();
      const back = await until(async () => { const n = await exhaustionOf(fighter); return (n === 3) ? 3 : false; }, 10000) || await exhaustionOf(fighter);
      ctx.expect(back === 3, `fin de la concentration : le niveau donné par le sort est retiré (${back})`);

      // 42. Iron Body: the Guerrier under it, a wave failed → no Exhaustion gained.
      // Iron Body is a concentration spell: cast by the Guerrier on himself, so that Bramo's Waves keep his own concentration.
      const iron = (await lend(ctx, fighter, aun("spells", "aunIronBodyti7sg"))).itemId;
      await pause(800);
      const ib = await ctx.use({ tokenId: fighter.id, itemId: iron, activityId: IRON, consume: false, targetTokenIds: [fighter.id] }).catch(err => ({ error: err.message }));
      if ( ib?.usageMessageId ) await ctx.settle(ib.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      const armored = await until(async () => (await ctx.effectsFrom(fighter, "iron-body")).some(e => !e.disabled));
      await ctx.use({ tokenId: bramo.id, itemId: waves, activityId: WAVES_CAST, consume: false }).catch(() => null);
      await pause(2000);
      await setExhaustion(fighter, 1);
      const w3 = await emit(1);
      const still = (await ctx.effectsFrom(fighter, "iron-body")).some(e => !e.disabled);
      ctx.log(`Iron Body + vague : ${JSON.stringify({ armored, still, w3 })}`);
      ctx.expect(armored, "Iron Body sur le Guerrier");
      ctx.expect((w3.save === false) && (w3.after === 1), `42 — sous Iron Body, vague ratée : pas d'Épuisement (${w3.before} → ${w3.after})`);
      await endConcentration();
      await pause(3000);
      const released = await exhaustionOf(fighter);
      ctx.expect(released === 1, `fin de la concentration : le niveau qu'Iron Body a refusé n'est pas repris (${released})`);
      await ctx.removeEffectsFrom(fighter, "iron-body").catch(() => {});
      await script(`for ( const e of canvas.tokens.get(args.t)?.actor?.effects.filter(e => e.statuses.has("concentrating")) ?? [] ) await e.delete(); return true;`, { t: fighter.id });
    }

    // --- 40. Blood Amulet -----------------------------------------------------------------------------------------------------------------------
    await setExhaustion(fighter, 0);
    const amuletItem = (await lend(ctx, fighter, aun("items", "aunBloodAmuletFw"), { ready: true })).itemId;
    await pause(800);
    const charges = () => script(`const i = canvas.tokens.get(args.t)?.actor?.items.get(args.i); return i ? i.system.uses.value : null;`, { t: fighter.id, i: amuletItem });
    const flail = await ctx.itemId(fighter.id, "flail");
    /** The Guerrier's flail on the Bandit (hit), the question answered `answer` (the amulet's save forced to 1 before): what follows. */
    const strike = async answer => {
      await ctx.setHp(bandit, 300);
      const known = await openDialogs(ctx);
      const u0 = await charges();
      const ex = await exhaustionOf(bandit);
      await rig(18, 1);
      const u = await ctx.use({ tokenId: fighter.id, itemId: flail, activityType: "attack", targetTokenIds: [bandit.id], usageConfig: { "dnd5e-combat": { autoReact: null } } }).catch(err => ({ error: err.message }));
      const asked = await answerChoice(ctx, /Blood Amulet/i, buttons => (answer ? buttons.find(b => /Blood Amulet/i.test(b.label ?? "")) : buttons.at(-1))?.action ?? null,
        { ms: 15000, known, before: () => rig(1, 1) });
      if ( u?.usageMessageId ) await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(5000);
      await unrig();
      return { error: u?.error ?? null, asked: asked && { title: asked.title, buttons: asked.buttons }, charges: [u0, await charges()], exhaustion: [ex, await exhaustionOf(bandit)] };
    };
    await setExhaustion(bandit, 1);
    const b1 = await strike(true);
    ctx.log(`Blood Amulet, portée : ${JSON.stringify(b1)}`);
    ctx.expect(!!b1.asked, "le Guerrier blesse le Bandit : la question Blood Amulet");
    ctx.expect(b1.charges[1] === b1.charges[0] - 1, `une charge dépensée (${b1.charges.join(" → ")})`);
    ctx.expect(b1.exhaustion[1] === b1.exhaustion[0] + 1, `sauvegarde ratée : l'Épuisement s'ajoute au niveau existant (${b1.exhaustion.join(" → ")})`);
    await script(`await canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.update({ "system.equipped": false, "system.attuned": false });`, { t: fighter.id, i: amuletItem });
    await pause(800);
    const b2 = await strike(false);
    ctx.log(`Blood Amulet, ni portée ni harmonisée : ${JSON.stringify(b2)}`);
    ctx.expect(true, `amulette ni portée ni harmonisée : ${b2.asked ? "la question vient quand même" : "pas de question"} (relevé)`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
