/**
 * Arcana Unleashed, bench campaign C4 (theme E, checks 26 and 27): magic ammunition played on a hit (`ammunitionHit`, lot 6, F7).
 *  26. Dispelling Ammunition (Arrow) (`ammunitionHit { activity RzZlVb6EX2tbSZsN, wounds }`, `dispel { upTo: 3, beyond: "none" }`):
 *      the Clerc's Bless (level 1) is on the Bandit; the Guerrier's shortbow fires a dispelling arrow and hits —
 *      - the attack card carries `system.ammunition` = the arrow;
 *      - the arrow's "Dispelling Effect" usage card is made with the Bandit as its target, on the GM's side;
 *      - Bless ends on the Bandit;
 *      - with the last arrow of the stack (quantity 1, which dnd5e may destroy as it fires): what happens is logged — nothing is played
 *        when the item is gone (lot 6 note), and nothing breaks.
 *  27. Goading Ammunition (Arrow) (`ammunitionHit { activity ZmDXxcujlFLeb3de }`, `noReactions`): the hit plays the Bandit's
 *      Charisma save, DC 13 (forced 1: failed); the "No Reactions" effect placed comes from the arrow (its origin is the ammunition item).
 * Arène de test: Guerrier, Bandit, Clerc. Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`.
 * Remis en état : munitions prêtées, dernière munition choisie de l'arc, Bénédiction, effets du Bandit, PV.
 */
import { aun, available, lend } from "../lib/arcana.mjs";

const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Arcana Unleashed C4 — munitions : Dispelling et Goading Ammunition au toucher",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Guerrier", "Bandit", "Clerc"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Guerrier, Bandit ou Clerc absent : non applicable"); return; }
    const fighter = await ctx.token("Guerrier");
    const bandit = await ctx.token("Bandit");
    const cleric = await ctx.token("Clerc");
    const hp0 = await ctx.hp(bandit);
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args }))?.result;
    const unrig = () => script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`).catch(() => {});
    ctx.restore(async () => {
      await unrig();
      await ctx.setHp(bandit, hp0?.value ?? hp0).catch(() => {});
      await ctx.removeEffectsFrom(bandit, "bless", "goading-ammunition-arrow", "dispelling-ammunition-arrow").catch(() => {});
      await ctx.removeEffectsFrom(cleric, "bless").catch(() => {});
      await ctx.call("set-status", { tokenId: cleric.id, statusId: "concentrating", active: false }).catch(() => {});
    });

    const bow = await ctx.itemId(fighter.id, "shortbow");
    const bowInfo = await script(`const i = canvas.tokens.get(args.t)?.actor?.items.get(args.i);
      return { attack: i?.system.activities.find(a => a.type === "attack")?.id, last: i?.flags?.dnd5e?.last ?? null };`, { t: fighter.id, i: bow });
    ctx.restore(() => script(`const i = canvas.tokens.get(args.t)?.actor?.items.get(args.i);
      if ( args.last ) await i.setFlag("dnd5e", "last", args.last); else await i.unsetFlag("dnd5e", "last");`, { t: fighter.id, i: bow, last: bowInfo.last }).catch(() => {}));
    const choose = ammo => script(`const i = canvas.tokens.get(args.t)?.actor?.items.get(args.i);
      await i.setFlag("dnd5e", "last." + args.a + ".ammunition", args.ammo); return true;`, { t: fighter.id, i: bow, a: bowInfo.attack, ammo });
    const quantity = id => script(`return canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.system.quantity ?? null;`, { t: fighter.id, i: id });

    /** Fires the bow with `ammo` until a hit (8 tries, the Bandit kept alive); the messages since the last shot. */
    const hitWith = async (ammo, { save=null }={}) => {
      for ( let n = 0; n < 8; n++ ) {
        await ctx.setHp(bandit, 200);
        await choose(ammo);
        await unrig();
        // Draws: the attack's d20 shows 18; then (Goading) the save's d20 shows `save` (rigs nest: the newer one first).
        if ( save ) await ctx.engine("rigD20", { face: save, count: 1 });
        await ctx.engine("rigD20", { face: 18, count: 1 });
        const since = await ctx.lastMessageId();
        const used = await ctx.use({ tokenId: fighter.id, itemId: bow, activityType: "attack", targetTokenIds: [bandit.id] });
        const r = used?.usageMessageId ? await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null) : null;
        if ( r?.targets?.find(t => t.name === "Bandit")?.hit !== true ) continue;
        let msgs = [];
        for ( const stop = Date.now() + 15000; Date.now() < stop; await pause(1000) ) {
          msgs = await ctx.messagesSince(since);
          if ( msgs.some(m => (m.type === "usage") && (m.id !== used.usageMessageId)) || msgs.some(m => (m.type === "save") && /Bandit/.test(m.alias ?? "")) ) break;
        }
        await pause(2000);
        return { used, msgs: await ctx.messagesSince(since) };
      }
      return null;
    };
    const blessed = async () => (await ctx.effectsFrom(bandit, "bless")).length > 0;
    const bless = async () => {
      const id = await ctx.ensureItem(cleric, PHB + "phbsplBless00000");
      await ctx.use({ tokenId: cleric.id, itemId: id, consume: false, targetTokenIds: [bandit.id] }).catch(() => {});
      await pause(2500);
      return blessed();
    };

    // --- 26. Dispelling Ammunition ---------------------------------------------------------------------------------------------
    const dispelling = (await lend(ctx, fighter, aun("items", "aunDispellingA5p"), { system: { quantity: 3 } })).itemId;
    if ( !ctx.expect(await bless(), "Bénédiction du Clerc posée sur le Bandit") ) return;
    const q0 = await quantity(dispelling);
    const shot = await hitWith(dispelling);
    if ( ctx.expect(!!shot, "flèche dissipante : le Bandit est touché") ) {
      const attack = shot.msgs.find(m => m.type === "attack");
      const sys = await script(`return game.messages.get(args.m)?.system?.ammunition ?? null;`, { m: attack?.id ?? null });
      const card = shot.msgs.find(m => (m.type === "usage") && (m.id !== shot.used.usageMessageId));
      const cardInfo = card ? await script(`const m = game.messages.get(args.m);
        return { item: m?.getAssociatedItem?.()?.name ?? null, targets: [...(m?.system?.targets ?? m?.getFlag("dnd5e", "targets") ?? [])].map(t => t.name ?? t),
          systemKeys: Object.keys(m?.system?.toObject?.() ?? m?.system ?? {}),
          das: Object.keys(m?.flags?.["dnd5e-combat"] ?? {}), dnd5e: Object.keys(m?.flags?.dnd5e ?? {}),
          author: m?.author?.isGM ?? null, speaker: m?.speaker?.alias ?? null };`, { m: card.id }) : null;
      ctx.log(`tir dissipant : ${JSON.stringify({ ammunition: sys, card: cardInfo, quantity: [q0, await quantity(dispelling)], msgs: shot.msgs.map(m => m.flavor || m.type).slice(0, 10) })}`);
      ctx.expect(sys === dispelling, `la carte d'attaque porte system.ammunition = la flèche (${sys})`);
      ctx.expect(!!cardInfo && cardInfo.targets.includes("Bandit"), `la carte « Dispelling Effect » a le Bandit pour cible, côté MJ (${JSON.stringify(cardInfo)})`);
      await pause(1500);
      ctx.expect(!(await blessed()), "la Bénédiction (niveau 1) est dissipée sur le Bandit");
    }
    // The last arrow of the stack.
    await ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData: { "system.quantity": 1 }, match: { path: "_id", value: dispelling } });
    await bless();
    await ctx.clientErrors();
    const last = await hitWith(dispelling);
    if ( last ) {
      const gone = (await quantity(dispelling)) === null;
      const card = last.msgs.find(m => (m.type === "usage") && (m.id !== last.used.usageMessageId));
      const log = (await ctx.engineLog()).filter(l => /ammunition|Dispelling/i.test(l)).slice(0, 4);
      ctx.log(`dernière flèche : ${JSON.stringify({ itemGone: gone, card: card?.flavor ?? card?.id ?? null, blessed: await blessed(), log })}`);
      const errs = await ctx.clientErrors();
      ctx.expect(!errs.length, `dernière flèche de la pile : rien ne casse (${errs.map(e => e.message ?? e.text).join(" | ").slice(0, 200)})`);
    } else ctx.log("dernière flèche : pas de touche en 8 essais");
    await ctx.removeEffectsFrom(bandit, "bless").catch(() => {});
    await ctx.removeEffectsFrom(cleric, "bless").catch(() => {});

    // --- 27. Goading Ammunition -------------------------------------------------------------------------------------------------
    const goading = (await lend(ctx, fighter, aun("items", "aunGoadingAmmuiO"), { system: { quantity: 3 } })).itemId;
    const g = await hitWith(goading, { save: 1 });
    if ( ctx.expect(!!g, "flèche provocatrice : le Bandit est touché") ) {
      const save = g.msgs.find(m => (m.type === "save") && /Bandit/.test(m.alias ?? ""));
      const saveInfo = save ? await script(`const m = game.messages.get(args.m); const r = m?.rolls?.[0];
        return { ability: m?.flags?.dnd5e?.roll?.ability ?? m?.system?.ability ?? r?.options?.ability ?? null, flavor: m?.flavor ?? "",
          target: r?.options?.target ?? null, total: r?.total ?? null };`, { m: save.id }) : null;
      ctx.log(`sauvegarde : ${JSON.stringify(saveInfo)} ; ${JSON.stringify(g.msgs.map(m => m.flavor || m.type).slice(0, 10))}`);
      ctx.expect((saveInfo?.ability === "cha") || /Charisma|Charisme/.test(saveInfo?.flavor ?? ""), `sauvegarde de Charisme du Bandit (${saveInfo?.ability ?? saveInfo?.flavor})`);
      ctx.expect(saveInfo?.target === 13, `DD 13 (${saveInfo?.target})`);
      const origins = await ctx.effectsFrom(bandit, "goading-ammunition-arrow");
      const placed = await script(`const a = canvas.tokens.get(args.t)?.actor;
        return a?.effects.filter(e => /No Reactions/.test(e.name)).map(e => ({ name: e.name, origin: e.origin })) ?? [];`, { t: bandit.id });
      ctx.log(`effets de la flèche : ${JSON.stringify({ origins, placed })}`);
      ctx.expect(origins.length > 0 && placed.some(e => (e.origin ?? "").includes(`.Item.${goading}`)),
        `sauvegarde ratée : « No Reactions » posé, son origine est la munition (${placed.map(e => e.origin).join(", ")})`);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
