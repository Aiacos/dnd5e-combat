/**
 * Arcana Unleashed, bench campaign C6: necromancy — family 6c (Death's Master, Spirit Lantern, Cursed Invocation).
 *  Death's Master, Extinguish Undead (`seesDrop` → `explode`; `noReactions`):
 *   - an Undead Bramo summoned (his Vestige Companion, Undead) drops to 0 → the question; yes, free (no slot) → the explosion on
 *     the creatures within 10 feet of it, not it: ceil(Hit Dice / 2)d6 necrotic (at least 1d6); a creature that fails can't take
 *     Reactions ("Extinguished");
 *   - an Undead he did not summon (the Zombi) drops to 0 → the question costs the Reaction and a level 5+ slot ("Expend
 *     Reaction/Slot").
 *  Spirit Lantern (`onFell`, Ward Ally, Repair Undead): lit, an enemy within its 60-foot Dim Light drops to 0 → a fragment
 *  regained;
 *   unlit → nothing; Ward Ally on the Guerrier → the Bandit's attack against him has Disadvantage (against Bramo: not); Repair
 *   Undead heals the Zombi, not the Guerrier.
 *  Cursed Invocation (Undead vestige's Divine Power): the Bandit cursed by Kaalisti's vestige has Disadvantage on attacks against
 *  the
 *   vestige and against Kaalisti, not against the Guerrier.
 * Arène de test: Bramo, Kaalisti, Guerrier, Bandit, Zombi; vestiges summoned then removed. Needs the module active in the bench's
 * world copy: `ACTIVER=dnd-arcana-unleashed`.
 * Restored: lent items, vestiges (tokens and actors), effects, slots, positions, HP.
 */
import { answerChoice, aun, available, lend, openDialogs, setSlots } from "../lib/arcana.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const SUMMON = "XJC90pq5QL1ogyZk";
const UNDEAD = "ACmUtexTxH6WALhK";
const LANTERN_CAST = "bwPJhDcNZrdWnDcO";
const REPAIR = "ES0ZDNTqVOnWYJDi";
const WARD = "tkRbFi2NoxFCPK3X";
const CURSE = "0zZc0MgR1V8AcUvT";

export default {
  name: "Arcana Unleashed C6 — nécromancie : Death's Master (explosion, gratuite ou non), Spirit Lantern, Cursed Invocation",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    const need = ["Bramo", "Kaalisti", "Guerrier", "Bandit", "Zombi"];
    if ( !need.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} requis : non applicable`); return; }
    const bramo = await ctx.token("Bramo");
    const warlock = await ctx.token("Kaalisti");
    const fighter = await ctx.token("Guerrier");
    const bandit = await ctx.token("Bandit");
    const zombi = await ctx.token("Zombi");
    const grid = await ctx.gridSize();
    const all = [bramo, warlock, fighter, bandit, zombi];
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
    const tokens0 = new Set((await ctx.liveTokens()).map(t => t.id));
    const actors0 = new Set((await ctx.call("list-actors", {})).map(a => a.id));
    const clearSummons = async () => {
      for ( const t of (await ctx.liveTokens()).filter(t => !tokens0.has(t.id)) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
    };
    const unrig = () => script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`).catch(() => {});
    const rig = async (face, count=1) => { await unrig(); await ctx.engine("rigD20", { face, count }); };
    ctx.restore(async () => {
      await unrig();
      await clearSummons();
      for ( const a of await ctx.call("list-actors", {}) ) if ( !actors0.has(a.id) ) await ctx.call("trash-document", { documentType: "Actor", documentId: a.id }).catch(() => {});
      for ( const t of all ) {
        await ctx.removeEffectsFrom(t, "deaths-master", "spirit-lantern", "divine-power").catch(() => {});
        await ctx.removeStatusEffects(t, "dead").catch(() => {});
        await ctx.removeStatusEffects(t, "unconscious").catch(() => {});
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp).catch(() => {});
      }
    });
    const rect = await script(`const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y };`);
    // The scene's empty corner (the arena's other creatures stand within x 10–20, y 19–30).
    const at = (t, x, y) => ctx.call("move-token", { tokenId: t.id ?? t, x: rect.x + (x * grid), y: rect.y + (y * grid), elevation: 0 });
    await at(bramo, 22, 36); await at(warlock, 22, 40); await at(fighter, 25, 36); await at(bandit, 27, 36); await at(zombi, 31, 36);
    // Nobody prone (an arena leftover): a prone target's Advantage would cancel the Disadvantage looked for.
    for ( const t of all ) await ctx.removeStatusEffects(t, "prone").catch(() => {});
    await pause(1500);
    const hpOf = t => script(`const a = canvas.tokens.get(args.t)?.actor; return a ? { value: a.system.attributes.hp.value, max: a.system.attributes.hp.max, hd: a.system.attributes.hd?.value ?? null } : null;`, { t: t.id ?? t });
    const slot5 = () => script(`return canvas.tokens.get(args.t)?.actor?.system.spells.spell5?.value ?? null;`, { t: bramo.id });
    const rollsOf = id => script(`const m = game.messages.get(args.id); return (m?.rolls ?? []).map(r => ({ formula: r.formula, total: r.total, type: r.options?.type ?? null, mode: r.options?.advantageMode ?? null, alias: m.speaker?.alias }));`, { id });
    const summon = async (owner, itemId, x, y) => {
      const s = await ctx.engine("summonAt", { tokenId: owner.id, itemId, activityId: SUMMON, profile: UNDEAD, x: rect.x + (x * grid), y: rect.y + (y * grid) })
        .catch(err => ({ error: err.message }));
      await pause(3000);
      return s?.tokens?.[0] ?? null;
    };
    /** Drops `token` to 0 and answers the Death's Master question with yes (the bystanders' Dex save forced to 1 first). */
    const drop = async (token, re) => {
      const known = await openDialogs(ctx);
      const since = await ctx.lastMessageId();
      const hp = await hpOf(token);
      const hurt = ctx.engine("hurt", { tokenId: token.id, amount: (hp?.value ?? 0) + 5, type: "force" }).catch(err => ({ error: err.message }));
      const asked = await answerChoice(ctx, re, buttons => buttons.find(b => re.test(b.label ?? ""))?.action ?? null, { ms: 15000, known, before: () => rig(1, 1) });
      await hurt;
      for ( let i = 0; (i < 15) && ((await ctx.hp(bandit)) >= 300); i++ ) await pause(1000);
      await unrig();
      await pause(2000);
      const msgs = await ctx.messagesSince(since);
      const damage = [];
      for ( const m of msgs.filter(x => x.type === "damage") ) damage.push(...await rollsOf(m.id));
      return { asked: asked && { title: asked.title, buttons: asked.buttons }, hd: hp?.hd ?? null, damage, bandit: await ctx.hp(bandit) };
    };

    // --- Death's Master: an Undead Bramo summoned --------------------------------------------------------------------------------------------
    const companion = await lend(ctx, bramo, aun("subclasses", "aunVestigeCompan"));
    await lend(ctx, bramo, aun("subclasses", "aunDeathsMaster0"));
    await setSlots(ctx, bramo, { spell5: 1 });
    await pause(800);
    const vestige = await summon(bramo, companion.itemId, 28, 37);
    if ( ctx.expect(!!vestige, `Bramo invoque un vestige mort-vivant (${vestige?.name ?? "rien"})`) ) {
      await ctx.setHp(bandit, 300);
      const s0 = await slot5();
      const d1 = await drop(vestige, /Death's Master|Extinguish/i);
      const extinguished = (await ctx.effectsFrom(bandit, "deaths-master")).some(e => !e.disabled);
      ctx.log(`Death's Master, vestige : ${JSON.stringify({ ...d1, slot5: [s0, await slot5()], extinguished })}`);
      ctx.expect(!!d1.asked, "le vestige tombe à 0 : la question Death's Master à Bramo");
      // The data's formula: `(ceil(max(@scaling, 1) / 2))d6`, @scaling = the Hit Dice the undead had left.
      const dice = Math.max(1, Math.ceil(Math.max(Number(d1.hd) || 0, 1) / 2));
      const necrotic = d1.damage.find(r => r.type === "necrotic");
      const m = /ceil\(max\((\d+),\s*1\)\s*\/\s*2\)\)d6|^(\d+)d6/.exec(necrotic?.formula ?? "");
      const rolled = m ? (m[1] !== undefined ? Math.max(1, Math.ceil(Math.max(Number(m[1]), 1) / 2)) : Number(m[2])) : null;
      ctx.expect(rolled === dice, `explosion : ${dice}d6 nécrotiques, moitié des ${d1.hd} DV restants arrondie au-dessus, au moins 1 (${necrotic?.formula ?? "pas de jet"})`);
      ctx.expect(d1.bandit < 300, `le Bandit, à 5 pieds, prend les dégâts (${d1.bandit})`);
      ctx.expect((await slot5()) === s0, "un mort-vivant invoqué par Bramo : gratuit, pas d'emplacement");
      ctx.expect(extinguished, "Dextérité ratée : le Bandit ne peut plus réagir (« Extinguished »)");
      await ctx.removeEffectsFrom(bandit, "deaths-master").catch(() => {});
    }
    await clearSummons();

    // --- Death's Master: the Zombi (not summoned by Bramo) ------------------------------------------------------------------------------------
    {
      await at(zombi, 28, 37);
      await pause(1000);
      await ctx.setHp(bandit, 300);
      const s0 = await slot5();
      const d2 = await drop(zombi, /Death's Master|Expend|Extinguish/i);
      ctx.log(`Death's Master, Zombi : ${JSON.stringify({ ...d2, slot5: [s0, await slot5()] })}`);
      ctx.expect(!!d2.asked, "le Zombi tombe à 0 : la question Death's Master");
      ctx.expect((s0 === 1) && ((await slot5()) === 0), `un mort-vivant qu'il n'a pas invoqué : un emplacement de niveau 5 dépensé (${s0} → ${await slot5()})`);
      ctx.expect(d2.bandit < 300, `l'explosion touche le Bandit (${d2.bandit})`);
      await ctx.removeStatusEffects(zombi, "dead").catch(() => {});
      await ctx.setHp(zombi, 100);
      await ctx.removeEffectsFrom(bandit, "deaths-master").catch(() => {});
    }

    // --- Spirit Lantern -------------------------------------------------------------------------------------------------------------------------
    const lantern = (await lend(ctx, bramo, aun("spells", "oY5tTbIhlVJbrnKW"))).itemId;
    await pause(800);
    const uses = () => script(`const i = canvas.tokens.get(args.t)?.actor?.items.get(args.i); return i ? { value: i.system.uses.value, max: i.system.uses.max, spent: i.system.uses.spent } : null;`, { t: bramo.id, i: lantern });
    const flail = await ctx.itemId(fighter.id, "flail");
    const fell = async () => {
      await at(bandit, 26, 36);
      await ctx.setHp(bandit, 1);
      await pause(800);
      await rig(18, 1);
      const u = await ctx.use({ tokenId: fighter.id, itemId: flail, activityType: "attack", targetTokenIds: [bandit.id] }).catch(err => ({ error: err.message }));
      if ( u?.usageMessageId ) await ctx.settle(u.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      await unrig();
      return ctx.hp(bandit);
    };
    const lit = async () => (await ctx.effectsFrom(bramo, "spirit-lantern")).some(e => !e.disabled && !e.suppressed);
    {
      const c = await ctx.use({ tokenId: bramo.id, itemId: lantern, activityId: LANTERN_CAST, consume: false }).catch(err => ({ error: err.message }));
      if ( c?.usageMessageId ) await ctx.settle(c.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      let on = false;
      for ( let i = 0; (i < 10) && !on; i++ ) { on = await lit(); if ( !on ) await pause(1000); }
      const u0 = await uses();
      ctx.log(`Spirit Lantern, lancée : ${JSON.stringify({ error: c?.error ?? null, on, uses: u0 })}`);
      ctx.expect(on, "la lanterne est allumée (effet sur Bramo)");
      if ( u0 && (u0.max > 0) ) {
        await script(`await canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.update({ "system.uses.spent": args.n });`, { t: bramo.id, i: lantern, n: u0.max });
        await pause(800);
        // The fall must go through an engine resolution (runtime/characters/felled.mjs): the Guerrier's flail, hitting, on the Bandit at 1 HP.
        await fell();
        let gained = null;
        for ( let i = 0; (i < 12) && !(gained?.value > 0); i++ ) { await pause(1000); gained = await uses(); }
        ctx.expect(gained?.value === 1, `allumée : le Bandit tombe à 9 m → un fragment regagné (${JSON.stringify(gained)})`);
        await ctx.removeStatusEffects(bandit, "dead").catch(() => {});
        // Unlit: the lantern's effect on Bramo (the copy the cast placed) taken off, the Bandit drops again → nothing.
        await ctx.removeEffectsFrom(bramo, "spirit-lantern").catch(() => {});
        ctx.expect(!(await lit()), "la lanterne est éteinte");
        await script(`await canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.update({ "system.uses.spent": args.n });`, { t: bramo.id, i: lantern, n: u0.max });
        await pause(800);
        await fell();
        await pause(5000);
        const none = await uses();
        ctx.expect(none?.value === 0, `éteinte : rien (${JSON.stringify(none)})`);
        await ctx.removeStatusEffects(bandit, "dead").catch(() => {});
        await ctx.setHp(bandit, 300);
      }
    }
    // Ward Ally on the Guerrier: the Bandit's attacks.
    {
      const w = await ctx.use({ tokenId: bramo.id, itemId: lantern, activityId: WARD, consume: false, targetTokenIds: [fighter.id] }).catch(err => ({ error: err.message }));
      if ( w?.usageMessageId ) await ctx.settle(w.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      let warded = false;
      for ( let i = 0; (i < 10) && !warded; i++ ) { warded = (await ctx.effectsFrom(fighter, "spirit-lantern")).some(e => !e.disabled); if ( !warded ) await pause(1000); }
      ctx.expect(warded, `Ward Ally posé sur le Guerrier (${w?.error ?? "ok"})`);
      await at(bandit, 26, 37);
      await pause(1000);
      const scimitar = await ctx.itemId(bandit.id, "scimitar");
      const attackMode = async target => {
        await ctx.setHp(target, (await hpOf(target))?.max ?? 13);
        const since = await ctx.lastMessageId();
        const u = await ctx.use({ tokenId: bandit.id, itemId: scimitar, activityType: "attack", targetTokenIds: [target.id] }).catch(err => ({ error: err.message }));
        if ( u?.usageMessageId ) await ctx.settle(u.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
        await pause(1500);
        const attack = (await ctx.messagesSince(since)).find(m => m.type === "attack");
        return attack ? (await rollsOf(attack.id))[0] ?? null : { error: u?.error ?? "no attack" };
      };
      const onWarded = await attackMode(fighter);
      const onBramo = await attackMode(bramo);
      ctx.log(`Ward Ally : ${JSON.stringify({ onWarded, onBramo })}`);
      ctx.expect((onWarded?.mode === -1) || /kl/.test(onWarded?.formula ?? ""), `l'attaque du Bandit contre le Guerrier protégé : désavantage (${onWarded?.formula})`);
      ctx.expect(!((onBramo?.mode === -1) || /kl/.test(onBramo?.formula ?? "")), `contre Bramo : sans désavantage (${onBramo?.formula})`);
      await ctx.removeEffectsFrom(fighter, "spirit-lantern").catch(() => {});
      await ctx.setHp(fighter, 13); await ctx.setHp(bramo, (await hpOf(bramo))?.max ?? 32);
    }
    // Repair Undead: the Zombi healed, the Guerrier not.
    {
      const repair = async (target, hp) => {
        await ctx.setHp(target, hp);
        const u = await ctx.use({ tokenId: bramo.id, itemId: lantern, activityId: REPAIR, consume: false, targetTokenIds: [target.id] }).catch(err => ({ error: err.message }));
        if ( u?.usageMessageId ) {
          await ctx.engine("rollCard", { messageId: u.usageMessageId }).catch(() => null);
          await ctx.settle(u.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
        }
        await pause(2500);
        return { error: u?.error ?? null, before: hp, after: await ctx.hp(target) };
      };
      await at(zombi, 26, 38);
      await pause(800);
      const rz = await repair(zombi, 50);
      const rf = await repair(fighter, 5);
      ctx.log(`Repair Undead : ${JSON.stringify({ rz, rf })}`);
      ctx.expect(rz.after > rz.before, `le Zombi (mort-vivant) est soigné (${rz.before} → ${rz.after})`);
      ctx.expect(rf.after === rf.before, `le Guerrier (vivant) ne l'est pas (${rf.before} → ${rf.after})`);
      await ctx.setHp(zombi, 100); await ctx.setHp(fighter, 13);
    }

    // --- Cursed Invocation --------------------------------------------------------------------------------------------------------------------
    {
      const comp = await lend(ctx, warlock, aun("subclasses", "aunVestigeCompan"));
      await setSlots(ctx, warlock, { pact: 2 });
      const v = await summon(warlock, comp.itemId, 23, 40);
      if ( ctx.expect(!!v, `Kaalisti invoque son vestige (${v?.name ?? "rien"})`) ) {
        await at(bandit, 23, 39); await at(fighter, 24, 39);
        await pause(1200);
        const power = await ctx.itemId(v.id, "divine-power");
        await rig(1, 1);
        const c = await ctx.use({ tokenId: v.id, itemId: power, activityId: CURSE, consume: false, targetTokenIds: [bandit.id] }).catch(err => ({ error: err.message }));
        if ( c?.usageMessageId ) await ctx.settle(c.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
        await unrig();
        let cursed = false;
        for ( let i = 0; (i < 10) && !cursed; i++ ) { cursed = (await ctx.effectsFrom(bandit, "divine-power")).some(e => !e.disabled); if ( !cursed ) await pause(1000); }
        ctx.expect(cursed, `le Bandit est maudit (${c?.error ?? "ok"})`);
        const scimitar = await ctx.itemId(bandit.id, "scimitar");
        const mode = async target => {
          const since = await ctx.lastMessageId();
          const u = await ctx.use({ tokenId: bandit.id, itemId: scimitar, activityType: "attack", targetTokenIds: [target.id] }).catch(err => ({ error: err.message }));
          if ( u?.usageMessageId ) await ctx.settle(u.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
          await pause(1500);
          const attack = (await ctx.messagesSince(since)).find(m => m.type === "attack");
          return attack ? (await rollsOf(attack.id))[0] ?? null : { error: u?.error ?? "no attack" };
        };
        const dis = r => (r?.mode === -1) || /kl/.test(r?.formula ?? "");
        const onVestige = await mode(v);
        const onWarlock = await mode(warlock);
        const onFighter = await mode(fighter);
        ctx.log(`Cursed Invocation : ${JSON.stringify({ onVestige, onWarlock, onFighter })}`);
        ctx.expect(dis(onVestige), `contre le vestige : désavantage (${onVestige?.formula})`);
        ctx.expect(dis(onWarlock), `contre Kaalisti : désavantage (${onWarlock?.formula})`);
        ctx.expect(!dis(onFighter), `contre le Guerrier : sans désavantage (${onFighter?.formula})`);
        await ctx.removeEffectsFrom(bandit, "divine-power").catch(() => {});
      }
      await clearSummons();
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
