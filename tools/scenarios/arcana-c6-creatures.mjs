/**
 * Arcana Unleashed, bench campaign C6: the module's creatures — family 6c (Brain Drain, Spell Mimicry), the Baelnorn's Frightening
 * Glance lock, summary G check 46 (Frightening Appearance).
 *  Taisus, Brain Drain (`failedSave` of the save activity → `drainSlot`): Bramo fails the Constitution save → his highest unexpended
 *   slot (level 3) is expended.
 *  Living Vitriolic Sphere, Spell Mimicry (data fixes: the "Lingering Acid" effect added to the save; `endOfTurn` via that effect):
 *   the Bandit fails → the effect; at the end of his next turn, 5d4 acid, then the effect goes.
 *  Baelnorn, Frightening Glance (legendary, casts Fear; "can't take this action again until the start of its next turn"): used after
 *   the Guerrier's turn starts → used again during the Bandit's turn: the refusal window names the lock.
 *  46. Frightening Appearance (the dragon Bramo's Illusory Dragon summons, `failedSave` → `disarm`; `endOfTurn` → `resave`
 *   `unlessSeesOrigin`): the Bandit fails the Wisdom save (Bramo's DC: the summon matches the caster's saves) → Frightened and his
 *   scimitar dropped (unequipped); at the end of his turn, the dragon in sight → no resave (the save forced to succeed, he stays
 *   Frightened); Blinded (the dragon out of sight) → the resave, made → the Frightened ends. A dragon placed on its own (no caster)
 *   has a save without DC (data: `dc.calculation` empty) — every save succeeds: noted, not a fix (it is a summon).
 * Arène de test: Bramo, Guerrier, Bandit; Taisus, Living Vitriolic Sphere, Baelnorn posés pour le scénario, le dragon invoqué. Needs
 * the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`.
 * Remis en état : créatures posées, effets, emplacements, équipement, positions, PV, combat.
 */
import { answerChoice, aun, available, lend, openDialogs, setSlots } from "../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const ACTORS = "Compendium.dnd-arcana-unleashed.actors.Actor.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Arcana Unleashed C6 — créatures : Brain Drain, Spell Mimicry, regard du Baelnorn, Frightening Appearance",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    const need = ["Bramo", "Guerrier", "Bandit"];
    if ( !need.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} requis : non applicable`); return; }
    const bramo = await ctx.token("Bramo");
    const fighter = await ctx.token("Guerrier");
    const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const mine = [bramo, fighter, bandit];
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const homes = new Map();
    for ( const t of mine ) homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
    const flail = await ctx.itemId(fighter.id, "flail");
    const equipped = () => script(`return canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.system.equipped ?? null;`, { t: fighter.id, i: flail });
    const flail0 = await equipped();
    const unrig = () => script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`).catch(() => {});
    const rig = async (face, count=1) => { await unrig(); await ctx.engine("rigD20", { face, count }); };
    const regions = [];
    ctx.restore(async () => {
      await unrig();
      for ( const id of regions ) await ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});
      await script(`await canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.update({ "system.equipped": args.e });`, { t: fighter.id, i: flail, e: flail0 }).catch(() => {});
      for ( const t of mine ) {
        for ( const s of ["frightened", "blinded", "dead", "unconscious", "prone"] ) await ctx.removeStatusEffects(t, s).catch(() => {});
        await ctx.removeEffectsFrom(t, "spell-mimicry", "spell-mimicry-vitriolic-sphere", "frightening-appearance", "frightening-glance", "fear").catch(() => {});
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp).catch(() => {});
      }
    });
    const rect = await script(`const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y };`);
    // The scene's empty corner (the arena's other creatures stand within x 10–20, y 19–30).
    const at = (t, x, y) => ctx.call("move-token", { tokenId: t.id, x: rect.x + (x * grid), y: rect.y + (y * grid), elevation: 0 });
    await at(bramo, 22, 36); await at(fighter, 24, 36); await at(bandit, 26, 36);
    for ( const t of mine ) for ( const s of ["prone", "frightened", "blinded"] ) await ctx.removeStatusEffects(t, s).catch(() => {});
    await pause(1200);
    const cast = await ctx.cast({ "Taisus": ACTORS + "aunTaisus0000000", "Living Vitriolic Sphere": ACTORS + "aunLivingVitriol",
      "Baelnorn": ACTORS + "aunBaelnorn00000" }, { near: "Bramo", disposition: -1 });
    const taisus = cast["Taisus"], sphere = cast["Living Vitriolic Sphere"], baelnorn = cast["Baelnorn"];
    ctx.expect(!!(taisus && sphere && baelnorn), "Taisus, la sphère et le Baelnorn posés (hostiles)");
    if ( taisus ) await at(taisus, 22, 38);
    if ( sphere ) await at(sphere, 28, 40);
    if ( baelnorn ) await at(baelnorn, 30, 36);
    await pause(1500);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const turnOf = async token => {
      for ( let i = 0; (i < 8) && ((await current()) !== token.id); i++ ) { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1300); }
      return (await current()) === token.id;
    };
    const fight = async order => {
      await ctx.startCombat(order.map(([t]) => t));
      const combat = await state();
      for ( const [tok, init] of order ) {
        const c = combat.combatants.find(x => x.tokenId === tok.id);
        if ( c ) await ctx.call("set-initiative", { combatantId: c.id, value: init, combatId: ctx.ownCombat });
      }
      await pause(800);
    };
    const endFight = async () => { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; await pause(1200); };

    // --- Taisus, Brain Drain ------------------------------------------------------------------------------------------------------------------
    if ( taisus ) {
      await setSlots(ctx, bramo, { spell3: 2 });
      const slots = () => script(`const s = canvas.tokens.get(args.t)?.actor?.system.spells; return { spell1: s.spell1.value, spell2: s.spell2.value, spell3: s.spell3.value };`, { t: bramo.id });
      const s0 = await slots();
      const brain = await ctx.itemId(taisus.id, "brain-drain");
      await rig(1, 1);
      const u = await ctx.use({ tokenId: taisus.id, itemId: brain, activityId: "EDnYhkZo9t8uEw1d", consume: false, targetTokenIds: [bramo.id] }).catch(err => ({ error: err.message }));
      const r = u?.usageMessageId ? await ctx.settle(u.usageMessageId, { timeoutMs: 30000 }).catch(() => null) : null;
      await unrig();
      await pause(2500);
      const s1 = await slots();
      ctx.log(`Brain Drain : ${JSON.stringify({ error: u?.error ?? null, save: r?.targets?.[0]?.save ?? null, before: s0, after: s1 })}`);
      ctx.expect(r?.targets?.[0]?.save?.success === false, "Bramo rate sa sauvegarde de Constitution");
      ctx.expect((s1.spell3 === s0.spell3 - 1) && (s1.spell2 === s0.spell2) && (s1.spell1 === s0.spell1), `son emplacement le plus haut est dépensé (niveau 3 : ${s0.spell3} → ${s1.spell3})`);
    }

    // --- Living Vitriolic Sphere, Spell Mimicry -----------------------------------------------------------------------------------------------
    if ( sphere ) {
      await ctx.setHp(bandit, 300);
      const mimicry = await ctx.itemId(sphere.id, "spell-mimicry");
      const box = await ctx.box(bandit);
      await rig(1, 1);
      const u = await ctx.use({ tokenId: sphere.id, itemId: mimicry, activityId: "CvW0tKkSbKydWPqF", consume: false, targetTokenIds: [bandit.id], area: { shape: "rectangle", ...box } }).catch(err => ({ error: err.message }));
      if ( u?.regionId ) regions.push(u.regionId);
      const r = u?.usageMessageId ? await ctx.settle(u.usageMessageId, { timeoutMs: 30000 }).catch(() => null) : null;
      await unrig();
      await pause(2500);
      const acid = async () => (await ctx.effectsFrom(bandit, "spell-mimicry", "spell-mimicry-vitriolic-sphere")).filter(e => !e.disabled);
      const a0 = await acid();
      const hp1 = await ctx.hp(bandit);
      ctx.log(`Spell Mimicry : ${JSON.stringify({ error: u?.error ?? null, save: r?.targets?.[0]?.save ?? null, hp: hp1, acid: a0.map(e => e.effect) })}`);
      ctx.expect((r?.targets?.[0]?.save?.success === false) && (hp1 < 300), `le Bandit rate sa sauvegarde et prend l'acide (${hp1})`);
      ctx.expect(a0.length === 1, `l'acide persistant reste sur lui (${a0.map(e => e.effect).join(", ")})`);
      if ( a0.length ) {
        await fight([[bandit, 20], [sphere, 5]]);
        await turnOf(bandit);
        const before = await ctx.hp(bandit);
        await ctx.call("next-turn", { combatId: ctx.ownCombat });
        let after = before;
        for ( let i = 0; (i < 12) && (after === before); i++ ) { await pause(1000); after = await ctx.hp(bandit); }
        await pause(1500);
        const a1 = await acid();
        ctx.log(`fin du tour suivant du Bandit : ${JSON.stringify({ before, after, acid: a1.map(e => e.effect) })}`);
        ctx.expect((before - after >= 5) && (before - after <= 20), `fin de son tour : 5d4 d'acide (${before} → ${after})`);
        ctx.expect(!a1.length, "puis l'effet s'en va");
        await endFight();
      }
      await ctx.setHp(bandit, 300);
    }

    // --- Baelnorn, Frightening Glance -------------------------------------------------------------------------------------------------------
    if ( baelnorn ) {
      await at(bandit, 26, 37);
      await fight([[fighter, 20], [bandit, 10], [baelnorn, 5]]);
      await turnOf(fighter);
      const glance = await ctx.itemId(baelnorn.id, "frightening-glance");
      const box = await ctx.box(fighter);
      const once = await ctx.use({ tokenId: baelnorn.id, itemId: glance, activityId: "2HHuZL1B4YAevEry", consume: false, targetTokenIds: [fighter.id],
        area: { shape: "rectangle", ...box } }).catch(err => ({ error: err.message }));
      if ( once?.regionId ) regions.push(once.regionId);
      if ( once?.usageMessageId ) await ctx.settle(once.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      await pause(2500);
      const flags = await script(`const a = canvas.tokens.get(args.t)?.actor; return { locked: a?.getFlag(args.m, "legendaryLocked") ?? null, legact: a?.system.resources.legact ?? null,
        glance: a?.items.find(i => i.system.identifier === "frightening-glance")?.id ?? null };`, { t: baelnorn.id, m: MODULE_ID });
      ctx.log(`Frightening Glance, 1re fois : ${JSON.stringify({ error: once?.error ?? null, flags })}`);
      await ctx.removeStatusEffects(fighter, "frightened").catch(() => {});
      await script(`for ( const e of canvas.tokens.get(args.t)?.actor?.effects.filter(e => e.statuses.has("concentrating")) ?? [] ) await e.delete(); return 1;`, { t: baelnorn.id });
      await turnOf(bandit);
      const known = await openDialogs(ctx);
      const again = ctx.use({ tokenId: baelnorn.id, itemId: glance, activityId: "2HHuZL1B4YAevEry", consume: false, targetTokenIds: [fighter.id],
        area: { shape: "rectangle", ...box }, usageConfig: { [MODULE_ID]: { confirmed: false } } }).catch(err => ({ error: err.message }));
      const refused = await answerChoice(ctx, /./, () => null, { ms: 12000, known });
      const second = await again;
      if ( second?.regionId ) regions.push(second.regionId);
      ctx.log(`Frightening Glance, 2e fois : ${JSON.stringify({ refused: refused && { title: refused.title, text: refused.text.slice(0, 400) } })}`);
      ctx.expect(!!flags?.locked && Object.keys(flags.locked).includes(flags.glance), `le verrou est posé sur Frightening Glance (${JSON.stringify(flags?.locked)})`);
      ctx.expect(/until the start of its next turn|avant le début de son prochain tour/i.test(refused?.text ?? ""), "pendant le tour du Bandit : refusé, « pas avant le début de son prochain tour »");
      await endFight();
      await ctx.removeStatusEffects(fighter, "frightened").catch(() => {});
    }

    // --- 46. Frightening Appearance -----------------------------------------------------------------------------------------------------------
    // The dragon summoned by Bramo's Illusory Dragon (its saves match the caster's DC: placed on its own, its save has no DC), on the
    // Bandit, an enemy of Bramo holding his scimitar.
    {
      const tokens0 = new Set((await ctx.liveTokens()).map(t => t.id));
      const actors0 = new Set((await ctx.call("list-actors", {})).map(a => a.id));
      ctx.restore(async () => {
        for ( const t of (await ctx.liveTokens()).filter(t => !tokens0.has(t.id)) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
        for ( const a of await ctx.call("list-actors", {}) ) if ( !actors0.has(a.id) ) await ctx.call("trash-document", { documentType: "Actor", documentId: a.id }).catch(() => {});
      });
      const spell = (await lend(ctx, bramo, aun("spells", "aunIllusoryDralw"))).itemId;
      await pause(800);
      const s = await ctx.engine("summonAt", { tokenId: bramo.id, itemId: spell, activityId: "feMpFNp0RXdbDXrD", profile: "DjFqsWazCOWIU5R5",
        x: rect.x + (29 * grid), y: rect.y + (40 * grid) }).catch(err => ({ error: err.message }));
      await pause(3000);
      const summoned = s?.tokens?.[0] ?? null;
      if ( ctx.expect(!!summoned, `Bramo invoque le dragon illusoire (${summoned?.name ?? s?.error ?? "rien"})`) ) {
        const scimitar = await ctx.itemId(bandit.id, "scimitar");
        const held = () => script(`return canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.system.equipped ?? null;`, { t: bandit.id, i: scimitar });
        const held0 = await held();
        if ( !held0 ) await script(`await canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.update({ "system.equipped": true });`, { t: bandit.id, i: scimitar });
        ctx.restore(() => script(`await canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.update({ "system.equipped": args.e });`, { t: bandit.id, i: scimitar, e: held0 }).catch(() => {}));
        await at(bandit, 29, 37);
        await pause(1000);
        const appearance = await ctx.itemId(summoned.id, "frightening-appearance");
        await rig(1, 1);
        const u = await ctx.use({ tokenId: summoned.id, itemId: appearance, activityId: "PIe36SXfuAauEt2d", consume: false, targetTokenIds: [bandit.id] }).catch(err => ({ error: err.message }));
        const r = u?.usageMessageId ? await ctx.settle(u.usageMessageId, { timeoutMs: 30000 }).catch(() => null) : null;
        await unrig();
        await pause(2500);
        const frightened = async () => (await ctx.effectsFrom(bandit, "frightening-appearance")).some(e => !e.disabled);
        const f0 = await frightened();
        const after = await held();
        ctx.log(`Frightening Appearance : ${JSON.stringify({ error: u?.error ?? null, save: r?.targets?.[0]?.save ?? null, frightened: f0, scimitarEquipped: after })}`);
        ctx.expect((r?.targets?.[0]?.save?.success === false) && f0, "le Bandit rate sa sauvegarde de Sagesse (DD de Bramo) : Effrayé");
        ctx.expect(after === false, "46 — et il lâche son cimeterre (déséquipé)");
        if ( f0 ) {
          await fight([[bandit, 20], [summoned, 5]]);
          /** The end of the Bandit's turn, any resave forced to succeed: still Frightened? */
          const endTurn = async () => {
            await turnOf(bandit);
            await rig(20, 1);
            await ctx.call("next-turn", { combatId: ctx.ownCombat });
            await pause(6000);
            await unrig();
            return frightened();
          };
          const seen = await endTurn();
          ctx.expect(seen, "fin de son tour, le dragon en vue : pas de nouvelle sauvegarde, toujours Effrayé");
          await ctx.call("set-status", { tokenId: bandit.id, statusId: "blinded", active: true }).catch(err => ctx.log(`set-status : ${err.message}`));
          await pause(1000);
          const blind = await script(`return canvas.tokens.get(args.t)?.actor?.statuses.has("blinded") ?? null;`, { t: bandit.id });
          await ctx.engineLog();
          const unseen = await endTurn();
          ctx.log(`Aveuglé : ${JSON.stringify({ blind, log: (await ctx.engineLog()).filter(l => /Frightening|sees|saving throw|Bandit/i.test(l)).slice(-6) })}`);
          ctx.expect(!unseen, "Aveuglé (le dragon hors de vue) : la sauvegarde, réussie, met fin à l'effroi");
          await ctx.removeStatusEffects(bandit, "blinded").catch(() => {});
          await endFight();
        }
        await ctx.removeEffectsFrom(bandit, "frightening-appearance").catch(() => {});
      }
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
