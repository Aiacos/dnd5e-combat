/**
 * Arcana Unleashed, bench campaign C4 (family 1, end-of-effect bricks): Hypnotic Presence, Grasping Shot, Beguiling Shot.
 *  F1. Hypnotic Presence (`endsWhen.apart` 10 ft, `endsWhen.unperceived`, damage trigger), the Bandit 10 feet from the Magicien,
 *      its Wisdom save forced to 1 each time:
 *      - a wall that blocks sight and sound comes between them, the Magicien steps (still 10 feet) → the effect ends;
 *      - a wall that blocks sight only → the effect stays (he is heard);
 *      - the Magicien Invisible, a turn change → stays; the Bandit Deafened too, a turn change → ends;
 *      - the Magicien 20 feet away → ends; damage to the Bandit → ends.
 *  F2. Grasping Shot (`endsWhen.reused`, `actionEnds` by the bearer with a check): the Guerrier's turn, a shortbow hit on the
 *  Bandit,
 *      Grasping Shot (Strength save forced to 1) → Restrained; the Bandit's own escape check, forced to 1, fails → still
 *      Restrained; the Guerrier's next turn, Grasping Shot on the Zombi → the Bandit's effect ends at that card, the Zombi's stays.
 *  F3. Beguiling Shot (`chosenOrigin` 30 ft, `breaksOnOrigin { on: attack, damage, forcesSave; against: bearer }`): the Guerrier's
 *      next turn, a hit on the Bandit, Beguiling Shot (Wisdom save forced to 1) → the archer is asked who charms; the Magicien
 *      chosen — flag `originActor`, card "comes from"; the shot's own damage did not break it; the Magicien is the Bandit's
 *      charmer; the Magicien attacks the Zombi → the charm stays; he attacks the Bandit → it ends. Then, the Bandit 50 feet from
 *      every ally: no question, the Guerrier is the charmer.
 * Arène de test: Magicien, Guerrier, Bandit, Zombi. Needs the module active in the bench's world copy:
 * `ACTIVER=dnd-arcana-unleashed`. Restored: lent items, the Guerrier's Intelligence, walls, positions, conditions, effects, HP,
 * combat.
 */
import { answerChoice, aun, available, buttonLike, lend, openDialogs } from "../lib/arcana.mjs";

const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const HYPNOTIC_SAVE = "up4Nn1IZv4KlxrTM";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Arcana Unleashed C4 — fins d'effet : Hypnotic Presence, Grasping Shot, Beguiling Shot",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Guerrier", "Bandit", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Guerrier, Bandit ou Zombi absent : non applicable"); return; }
    const mage = await ctx.token("Magicien");
    const fighter = await ctx.token("Guerrier");
    const bandit = await ctx.token("Bandit");
    const zombi = await ctx.token("Zombi");
    const grid = await ctx.gridSize();
    const homes = new Map();
    for ( const t of [mage, fighter, bandit, zombi] ) homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
    const base = homes.get(mage.id);
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args }))?.result;
    const unrig = () => script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`).catch(() => {});
    const rig = async (face, count=1) => { await unrig(); await ctx.engine("rigD20", { face, count }); };
    const walls = [];
    const statuses = [[mage, "invisible"], [bandit, "deafened"], [bandit, "restrained"], [zombi, "restrained"], [bandit, "charmed"], [bandit, "incapacitated"]];
    ctx.restore(async () => {
      await unrig();
      for ( const id of walls ) await ctx.call("delete-scene-object", { type: "Wall", objectId: id }).catch(() => {});
      for ( const [t, s] of statuses ) await ctx.call("set-status", { tokenId: t.id, statusId: s, active: false }).catch(() => {});
      for ( const t of [bandit, zombi] ) await ctx.removeEffectsFrom(t, "hypnotic-presence", "grasping-shot", "beguiling-shot").catch(() => {});
      for ( const t of [mage, fighter, bandit, zombi] ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp?.value ?? h.hp).catch(() => {});
      }
    });
    const place = (t, dx, dy, from=base) => ctx.call("move-token", { tokenId: t.id, x: from.x + (dx * grid), y: from.y + (dy * grid), elevation: 0 });
    const wall = async ({ sound }) => {
      const x = Math.round(base.x + (1.5 * grid));
      const r = await ctx.call("create-walls", { walls: [{ c: [x, Math.round(base.y - (3 * grid)), x, Math.round(base.y + (4 * grid))], sight: 20, light: 20, move: 20, sound }] });
      const ids = (r?.walls ?? r?.created ?? r?.ids ?? []).map(w => w.id ?? w._id ?? w).filter(Boolean);
      walls.push(...ids);
      await pause(800);
      return ids;
    };
    const unwall = async ids => { for ( const id of ids ) await ctx.call("delete-scene-object", { type: "Wall", objectId: id }).catch(() => {}); await pause(500); };
    const has = async (t, identifier) => (await ctx.effectsFrom(t, identifier)).length > 0;

    await ctx.startCombat([fighter, mage, bandit, zombi]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const combat = await state();
    for ( const [tok, init] of [[fighter, 20], [mage, 15], [bandit, 10], [zombi, 5]] ) {
      const c = combat.combatants.find(x => x.tokenId === tok.id);
      if ( c ) await ctx.call("set-initiative", { combatantId: c.id, value: init, combatId: ctx.ownCombat });
    }
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const turnOf = async token => { for ( let i = 0; (i < 5) && ((await current()) !== token.id); i++ ) { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1300); } return (await current()) === token.id; };
    const nextTurn = async () => { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(2500); };

    // --- F1. Hypnotic Presence ----------------------------------------------------------------------------------------------------
    const hypnotic = (await lend(ctx, mage, aun("subclasses", "aunHypnoticPrese"))).itemId;
    /** The Magicien back at his place, the Bandit 10 feet away, Hypnotic Presence used (Bandit's save forced to 1): is it on? */
    const entrance = async () => {
      await ctx.removeEffectsFrom(bandit, "hypnotic-presence").catch(() => {});
      await place(mage, 0, 0);
      await place(bandit, 2, 0);
      await ctx.setHp(bandit, 200);
      await pause(800);
      await ctx.refill(mage, hypnotic);
      await rig(1, 1);
      const u = await ctx.use({ tokenId: mage.id, itemId: hypnotic, activityId: HYPNOTIC_SAVE, targetTokenIds: [bandit.id] }).catch(err => ({ error: err.message }));
      if ( u?.usageMessageId ) await ctx.settle(u.usageMessageId, { timeoutMs: 40000 }).catch(() => null);
      await pause(2000);
      await unrig();
      return has(bandit, "hypnotic-presence");
    };
    await turnOf(mage);
    if ( ctx.expect(await entrance(), "Hypnotic Presence posée sur le Bandit (sauvegarde ratée)") ) {
      const w = await wall({ sound: 20 });
      await place(mage, 0, 1);
      await pause(2500);
      ctx.expect(!(await has(bandit, "hypnotic-presence")), `mur qui coupe la vue et le son, le Magicien bouge : fin (${w.length} mur)`);
      await unwall(w);
    }
    if ( ctx.expect(await entrance(), "reposée") ) {
      const w = await wall({ sound: 0 });
      await place(mage, 0, 1);
      await pause(2500);
      ctx.expect(await has(bandit, "hypnotic-presence"), "mur qui coupe la vue mais pas le son : l'effet reste (le Magicien est entendu)");
      await unwall(w);
    }
    if ( ctx.expect(await entrance(), "reposée") ) {
      await ctx.call("set-status", { tokenId: mage.id, statusId: "invisible", active: true });
      await nextTurn();
      ctx.expect(await has(bandit, "hypnotic-presence"), "Magicien Invisible, changement de tour : l'effet reste (entendu)");
      await ctx.call("set-status", { tokenId: bandit.id, statusId: "deafened", active: true });
      await nextTurn();
      ctx.expect(!(await has(bandit, "hypnotic-presence")), "Invisible et Bandit Assourdi, changement de tour : fin");
      await ctx.call("set-status", { tokenId: mage.id, statusId: "invisible", active: false });
      await ctx.call("set-status", { tokenId: bandit.id, statusId: "deafened", active: false });
    }
    if ( ctx.expect(await entrance(), "reposée") ) {
      await place(mage, -2, 0);
      await pause(2500);
      ctx.expect(!(await has(bandit, "hypnotic-presence")), "le Magicien à 20 ft (plus de 10 ft) : fin");
    }
    if ( ctx.expect(await entrance(), "reposée") ) {
      await ctx.engine("hurt", { tokenId: bandit.id, amount: 3 }).catch(() => {});
      await pause(2500);
      ctx.expect(!(await has(bandit, "hypnotic-presence")), "le Bandit subit des dégâts : fin");
    }
    await ctx.removeEffectsFrom(bandit, "hypnotic-presence").catch(() => {});

    // --- Arcane Shot set-up -------------------------------------------------------------------------------------------------------
    const int0 = (await ctx.call("get-actor", { actorId: fighter.actorId })).system?.abilities?.int?.value ?? 10;
    ctx.restore(() => ctx.call("update-actor", { actorId: fighter.actorId, actorData: { "system.abilities.int.value": int0 } }));
    await ctx.call("update-actor", { actorId: fighter.actorId, actorData: { "system.abilities.int.value": 16 } });
    const shot = (await lend(ctx, fighter, aun("subclasses", "aunArcaneShot000"))).itemId;
    const grasping = (await lend(ctx, fighter, aun("subclasses", "aunGraspingShot0"))).itemId;
    await lend(ctx, fighter, aun("subclasses", "aunBeguilingShot"));
    const bow = await ctx.itemId(fighter.id, "shortbow");
    await place(fighter, -1, 3);
    await place(mage, 0, 0);
    await place(bandit, 4, 0);
    await place(zombi, 4, 3);
    await pause(1000);
    /** The Guerrier's turn: the bow hits `target` (attack forced to 18), option `pick` taken, every die after it forced to 1 (damage dice, then the save). */
    const shoot = async (target, pick) => {
      if ( !(await turnOf(fighter)) ) return null;
      await ctx.refill(fighter, shot);
      await ctx.setHp(target, 200);
      for ( let n = 0; n < 6; n++ ) {
        const known = await openDialogs(ctx);
        const since = await ctx.lastMessageId();
        await rig(18, 1);
        const usePromise = ctx.use({ tokenId: fighter.id, itemId: bow, activityType: "attack", consume: false, targetTokenIds: [target.id] });
        const asked = await answerChoice(ctx, /Shot|Tir/, buttonLike(pick), { ms: 20000, known, before: () => rig(1, 8) });
        const used = await usePromise;
        const r = used?.usageMessageId ? await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null) : null;
        if ( r?.targets?.find(t => t.name === target.name)?.hit !== true ) { await unrig(); continue; }
        await pause(3000);
        await unrig();
        return { asked, msgs: await ctx.messagesSince(since) };
      }
      return null;
    };

    // --- F2. Grasping Shot -------------------------------------------------------------------------------------------------------
    const g1 = await shoot(bandit, /Grasping/);
    ctx.log(`Grasping 1 : ${JSON.stringify({ asked: g1?.asked?.buttons, msgs: g1?.msgs?.map(m => m.flavor || m.type).slice(0, 8) })}`);
    if ( ctx.expect(await has(bandit, "grasping-shot"), "Grasping Shot sur le Bandit : Entravé") ) {
      // The Bandit's own escape (an action, a check), forced to 1.
      await rig(1, 1);
      // The context menu's Escape (runtime/attack/grapple.mjs): an `actionEnds` with a check goes through the restraint's escape check.
      const escape = await script(`const { ownEndingsOf } = await import("/modules/dnd5e-combat/scripts/runtime/effects/action-end.mjs");
        const { escapeGrapple } = await import("/modules/dnd5e-combat/scripts/runtime/attack/grapple.mjs");
        const token = canvas.tokens.get(args.t); const ending = ownEndingsOf(token?.actor)[0];
        if ( !ending ) return { none: true };
        await escapeGrapple(token.document);
        return { item: ending.item?.name ?? null, check: ending.check ?? null };`, { t: bandit.id });
      await pause(2000);
      await unrig();
      ctx.log(`évasion du Bandit : ${JSON.stringify(escape)}`);
      ctx.expect(!escape?.none, "le Bandit a une action pour se libérer (Escape Check)");
      ctx.expect(await has(bandit, "grasping-shot"), "jet d'évasion raté : l'Entravé reste");
    }
    await nextTurn();
    const g2 = await shoot(zombi, /Grasping/);
    ctx.log(`Grasping 2 : ${JSON.stringify({ asked: g2?.asked?.buttons })}`);
    ctx.expect(await has(zombi, "grasping-shot"), "second Grasping Shot, sur le Zombi : Entravé");
    ctx.expect(!(await has(bandit, "grasping-shot")), "l'Entravé du premier usage (Bandit) tombe à la carte du second");
    await ctx.removeEffectsFrom(zombi, "grasping-shot").catch(() => {});
    await ctx.call("set-status", { tokenId: zombi.id, statusId: "restrained", active: false }).catch(() => {});

    // --- F3. Beguiling Shot ------------------------------------------------------------------------------------------------------
    await nextTurn();
    const known0 = await openDialogs(ctx);
    const b1 = await shoot(bandit, /Beguiling/);
    const who = await answerChoice(ctx, /Beguiling|charm|vient|comes/i, buttonLike(/Magicien/), { ms: 15000, known: known0 });
    await pause(2000);
    const flagOf = () => script(`const a = canvas.tokens.get(args.t)?.actor;
      const e = a?.effects.find(x => x.statuses?.has("charmed") && /Beguiling/.test(x.name));
      return e ? { origin: e.getFlag("dnd5e-combat", "originActor") ?? null } : null;`, { t: bandit.id });
    const flag = await flagOf();
    const mageUuid = await script(`return canvas.tokens.get(args.t)?.actor?.uuid;`, { t: mage.id });
    const charmers = () => script(`const { charmersOf } = await import("/modules/dnd5e-combat/scripts/adapter/effects/conditions.mjs");
      return [...charmersOf(canvas.tokens.get(args.t)?.actor)];`, { t: bandit.id });
    const card = (await ctx.messagesSince(null).catch(() => [])).slice(-12).some(m => /Magicien/.test(m.content ?? "") && /Beguiling/.test(m.content ?? ""));
    ctx.log(`Beguiling : ${JSON.stringify({ asked: b1?.asked?.buttons, who: who?.buttons ?? who?.options, flag, charmers: await charmers(), card })}`);
    if ( ctx.expect(await has(bandit, "beguiling-shot"), "Beguiling Shot sur le Bandit : Charmé, les dégâts du tir ne l'ont pas cassé") ) {
      ctx.expect(!!who, "l'archer est interrogé : qui charme (lui ou un allié à 30 ft)");
      ctx.expect(flag?.origin === mageUuid, `le Magicien choisi : drapeau originActor (${flag?.origin})`);
      ctx.expect((await charmers()).includes(mageUuid), "le Magicien est le charmeur du Bandit");
      const fireBolt = (await lend(ctx, mage, PHB + "phbsplFireBolt00")).itemId;
      if ( await turnOf(mage) ) {
        const z = await ctx.use({ tokenId: mage.id, itemId: fireBolt, activityType: "attack", consume: false, targetTokenIds: [zombi.id] }).catch(() => null);
        if ( z?.usageMessageId ) await ctx.settle(z.usageMessageId, { timeoutMs: 40000 }).catch(() => null);
        await pause(2000);
        ctx.expect(await has(bandit, "beguiling-shot"), "le Magicien attaque le Zombi : le charme reste");
        const b = await ctx.use({ tokenId: mage.id, itemId: fireBolt, activityType: "attack", consume: false, targetTokenIds: [bandit.id] }).catch(err => ({ error: err.message }));
        if ( b?.usageMessageId ) await ctx.settle(b.usageMessageId, { timeoutMs: 40000 }).catch(() => null);
        await pause(2500);
        ctx.log(`attaque du Magicien sur le Bandit : ${JSON.stringify({ card: b?.usageMessageId ?? null, error: b?.error ?? null })}`);
        ctx.expect(!(await has(bandit, "beguiling-shot")), "le Magicien attaque le Bandit : le charme tombe");
      }
    }
    await ctx.removeEffectsFrom(bandit, "beguiling-shot").catch(() => {});
    await ctx.call("set-status", { tokenId: bandit.id, statusId: "charmed", active: false }).catch(() => {});

    // No ally within 30 feet of the Bandit: it stands 50 feet from everyone of the party.
    const far = await script(`const g = canvas.grid.size; const xs = canvas.tokens.placeables.filter(t => t.id !== args.t).map(t => t.document.x);
      return { x: Math.min(...xs) - (11 * g), w: canvas.dimensions.sceneX };`, { t: bandit.id });
    const farX = Math.max(far.w, far.x);
    await ctx.call("move-token", { tokenId: bandit.id, x: farX, y: base.y, elevation: 0 });
    await ctx.call("move-token", { tokenId: fighter.id, x: farX + (8 * grid), y: base.y, elevation: 0 });
    await pause(1200);
    const nearest = await script(`const b = canvas.tokens.get(args.t);
      return Math.min(...canvas.tokens.placeables.filter(t => t !== b && t.actor?.hasPlayerOwner).map(t => canvas.grid.measurePath([b.center, t.center]).distance));`, { t: bandit.id });
    ctx.log(`Bandit isolé : allié le plus proche à ${nearest} ft`);
    const known1 = await openDialogs(ctx);
    const b2 = await shoot(bandit, /Beguiling/);
    const who2 = await answerChoice(ctx, /charm|vient|comes|Magicien/i, null, { ms: 6000, known: known1 });
    const flag2 = await flagOf();
    const fighterUuid = await script(`return canvas.tokens.get(args.t)?.actor?.uuid;`, { t: fighter.id });
    ctx.log(`Beguiling sans allié : ${JSON.stringify({ hit: !!b2, who2, flag2, charmers: await charmers() })}`);
    if ( ctx.expect(await has(bandit, "beguiling-shot"), "Beguiling Shot, Bandit isolé : Charmé") ) {
      ctx.expect(!who2 && !flag2?.origin, "pas d'allié à 30 ft : pas de question, pas de drapeau");
      ctx.expect((await charmers()).includes(fighterUuid), "le Guerrier (l'archer) est le charmeur");
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
