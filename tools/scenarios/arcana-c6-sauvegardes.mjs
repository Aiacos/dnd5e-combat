/**
 * Arcana Unleashed, bench campaign C6: saving throws — family 3 (Tenacious Spell, Power Word Pain, Uncertain Footing) and summary G,
 * check 45.
 *  Tenacious Spell (Modify Magic, `lowersSave`), lent to Alara (cleric 5, Channel Divinity). DAS follows the data: on a SUCCESSFUL save
 *  against the cleric's spell, 1d6 is taken off that save at once (not off the next save):
 *  - Sacred Flame on the Bandit, save d20 16 (17 vs DC 15: made) → the question to Alara ("Leave it" first); "subtract" → one Channel
 *    Divinity spent, the 1d6 (forced to 6) taken off → 11, the save becomes a failure and the damage lands in full; the card says so;
 *  - Word of Radiance on the Bandit and the Zombi, both saves made → one question only (once per cast);
 *  - no Channel Divinity left → no question; the Bandit Invisible (Alara does not see it) → no question.
 *  Power Word Pain (`hpTiers`, `spellFailure.save`, check 45 `resave` Con), cast by Bramo:
 *  - on the Bandit (300 Hit Points): the damage, no effect; on the Magicien (27): the damage and the effect;
 *  - in combat, the Magicien casts Magic Missile with a slot: Con save failed → the card "lost", the slot kept, the action lost; save
 *    made → the spell goes, the slot spent; Ray of Frost (a cantrip): the save too;
 *  - end of the Magicien's turn, Con save made → the effect ends; the next spell: no save.
 *  Uncertain Footing (`noDash`, data fix: Speed ×0.5), cast by Bramo on the Guerrier (Intelligence save failed): Speed halved; on his turn
 *  the Dash action → the refusal window ("you can't take the Dash action"), closed: no Dash; forced: the Dash is taken; the effect gone:
 *  Dash without a window.
 * Not played: the repeated end-of-turn save of a cleric's spell (Alara has none), a Legendary Resistance after the lowering, Cunning Action.
 * Arène de test: Alara, Bramo, Magicien, Guerrier, Bandit, Zombi. Needs the module active in the bench's world copy:
 * `ACTIVER=dnd-arcana-unleashed`. Remis en état : items prêtés, usages, emplacements, effets, états, positions, PV, combat.
 */
import { answerChoice, aun, available, lend, openDialogs, setSlots } from "../lib/arcana.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const PWP_CAST = "ac0OI2jWxjQy6Rji";
const PWP_EFFECT = "power-word-pain";
const FOOTING = "Swkig0stJ5UHrt9Z";

export default {
  name: "Arcana Unleashed C6 — sauvegardes : Tenacious Spell (1d6 ôté d'une sauvegarde réussie), Power Word Pain (sauvegarde pour lancer), Uncertain Footing (pas de Foncer)",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    const need = ["Alara", "Bramo", "Magicien", "Guerrier", "Bandit", "Zombi"];
    if ( !need.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} requis : non applicable`); return; }
    const alara = await ctx.token("Alara");
    const bramo = await ctx.token("Bramo");
    const mage = await ctx.token("Magicien");
    const fighter = await ctx.token("Guerrier");
    const bandit = await ctx.token("Bandit");
    const zombi = await ctx.token("Zombi");
    const grid = await ctx.gridSize();
    const all = [alara, bramo, mage, fighter, bandit, zombi];
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
    const unrig = () => script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`).catch(() => {});
    const rig = async (face, count=1) => { await unrig(); await ctx.engine("rigD20", { face, count }); };
    ctx.restore(async () => {
      await unrig();
      await ctx.call("set-status", { tokenId: bandit.id, statusId: "invisible", active: false }).catch(() => {});
      for ( const t of [mage, bandit, fighter] ) await ctx.removeEffectsFrom(t, PWP_EFFECT, "uncertain-footing").catch(() => {});
      for ( const t of all ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp).catch(() => {});
      }
    });
    const rect = await script(`const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y };`);
    const anchor = { x: rect.x + (4 * grid), y: rect.y + (30 * grid) };
    const place = (t, dx, dy=0) => ctx.call("move-token", { tokenId: t.id, x: anchor.x + (dx * grid), y: anchor.y + (dy * grid), elevation: 0 });
    await place(alara, 0); await place(bandit, 1, 0); await place(zombi, 0, 1); await place(bramo, 0, 6); await place(mage, 4, 6); await place(fighter, 8, 6);
    await pause(1500);
    const errorsOf = async () => { const e = await ctx.clientErrors(); return e.map(x => x.message ?? x.text).join(" | ").slice(0, 300); };

    // --- Tenacious Spell -------------------------------------------------------------------------------------------------------------------
    const modify = (await lend(ctx, alara, aun("subclasses", "aunModifyMagic00"))).itemId;
    const channel = await ctx.itemId(alara.id, "channel-divinity-cleric").catch(() => null);
    const channelState = async () => script(`const i = canvas.tokens.get(args.t)?.actor?.items.get(args.i);
      return i ? { spent: i.system.uses.spent, max: i.system.uses.max, value: i.system.uses.value } : null;`, { t: alara.id, i: channel });
    const channel0 = channel ? await channelState() : null;
    if ( channel ) ctx.restore(() => script(`await canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.update({ "system.uses.spent": args.s });`,
      { t: alara.id, i: channel, s: channel0?.spent ?? 0 }).catch(() => {}));
    const setChannel = spent => script(`await canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.update({ "system.uses.spent": args.s }); return true;`, { t: alara.id, i: channel, s: spent });
    const flame = await ctx.itemId(alara.id, "sacred-flame");
    const radiance = await ctx.itemId(alara.id, "word-of-radiance");
    /** Alara's spell on `targets`, the saves forced to `face`; each question answered `answer` (the 1d6 forced to 6 before). */
    const castLowered = async (itemId, targets, face, answer="yes") => {
      for ( const t of targets ) await ctx.setHp(t, 100);
      const known = await openDialogs(ctx);
      await rig(face, targets.length);
      const since = await ctx.lastMessageId();
      // Word of Radiance is an Emanation around Alara: its area laid on her and the squares next to her.
      const box = itemId === radiance ? await ctx.box(alara) : null;
      const area = box ? { area: { shape: "rectangle", x: box.x - grid, y: box.y - grid, width: box.width + (2 * grid), height: box.height + (2 * grid) } } : {};
      const used = ctx.use({ tokenId: alara.id, itemId, activityType: "save", consume: false, targetTokenIds: targets.map(t => t.id), ...area }).catch(err => ({ error: err.message }));
      const asked = [];
      for ( let i = 0; i < targets.length; i++ ) {
        const q = await answerChoice(ctx, /Tenacious Spell|subtract|ôter|retirer/i, buttons => (answer === "yes" ? buttons.at(-1) : buttons[0])?.action ?? null,
          { ms: i ? 8000 : 15000, known: [...known, ...asked.map(a => a.id)], before: () => rig(20, 1) });
        if ( !q ) break;
        asked.push(q);
      }
      const u = await used;
      if ( u?.regionId ) await ctx.call("delete-scene-object", { type: "Region", objectId: u.regionId }).catch(() => {});
      const r = u?.usageMessageId ? await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null) : null;
      await unrig();
      await pause(1500);
      const msgs = await ctx.messagesSince(since);
      return { error: u?.error ?? null, asked, targets: (r?.targets ?? []).map(x => ({ name: x.name, save: x.save, applied: x.damage?.applied ?? null })),
        lowered: msgs.filter(m => m.flags?.["dnd5e-combat"]?.lowersSave).map(m => ({ subtracted: m.flags["dnd5e-combat"].lowersSave.subtracted, flavor: (m.flavor ?? "").slice(0, 120) })) };
    };
    if ( ctx.expect(!!channel, "Alara a Conduit divin") ) {
      await setChannel(0);
      const before = await channelState();
      const a = await castLowered(flame, [bandit], 16);
      const after = await channelState();
      ctx.log(`Flamme sacrée, Bandit : ${JSON.stringify({ ...a, asked: a.asked.map(q => ({ title: q.title, buttons: q.buttons, text: q.text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 200) })), channel: [before, after] })}`);
      ctx.expect(a.asked.length === 1, "la sauvegarde réussie du Bandit (17 contre DD 15) : la question à Alara");
      ctx.expect(/Leave|Laisser/i.test(a.asked[0]?.buttons?.[0] ?? ""), `« Laisser » en premier (${a.asked[0]?.buttons?.join(" / ") ?? "—"})`);
      ctx.expect((after?.spent ?? 0) === (before?.spent ?? 0) + 1, `un Conduit divin dépensé (${before?.spent} → ${after?.spent})`);
      ctx.expect(a.lowered[0]?.subtracted === 6, `1d6 ôté de CETTE sauvegarde, carte au chat (${JSON.stringify(a.lowered)})`);
      const line = a.targets.find(x => x.name === "Bandit");
      ctx.expect(line?.save?.success === false, `la sauvegarde devient ratée (${JSON.stringify(line?.save ?? null)})`);
      ctx.expect((line?.applied ?? 0) > 0, `les dégâts d'un échec s'appliquent (${line?.applied})`);

      const b = await castLowered(radiance, [bandit, zombi], 20);
      ctx.log(`Mot de radiance, deux réussites : ${JSON.stringify({ ...b, asked: b.asked.length })}`);
      ctx.expect(b.asked.length === 1, `deux cibles réussissent : une seule question pour ce lancer (${b.asked.length})`);

      const max = (await channelState())?.max ?? 2;
      await setChannel(max);
      const c = await castLowered(flame, [bandit], 16);
      ctx.expect(!c.asked.length, `plus de Conduit divin : pas de question (${c.asked.length})`);
      await setChannel(0);
      await ctx.call("set-status", { tokenId: bandit.id, statusId: "invisible", active: true });
      await pause(1200);
      const d = await castLowered(flame, [bandit], 16);
      await ctx.call("set-status", { tokenId: bandit.id, statusId: "invisible", active: false });
      ctx.log(`invisible : ${JSON.stringify({ asked: d.asked.length, targets: d.targets, error: d.error })}`);
      ctx.expect(!d.asked.length, `le Bandit Invisible (Alara ne le voit pas) : pas de question (${d.asked.length})`);
    }

    // --- Power Word Pain -------------------------------------------------------------------------------------------------------------------
    const pwp = (await lend(ctx, bramo, aun("spells", "aunPowerWordPaww"))).itemId;
    await pause(800);
    const word = async target => {
      await ctx.setHp(target, target === bandit ? 300 : 27);
      const hp0 = await ctx.hp(target);
      const u = await ctx.use({ tokenId: bramo.id, itemId: pwp, activityId: PWP_CAST, consume: false, targetTokenIds: [target.id] }).catch(err => ({ error: err.message }));
      // A damage activity waits for the card's damage click (api.mcp.rollCard).
      if ( u?.usageMessageId ) await ctx.engine("rollCard", { messageId: u.usageMessageId }).catch(() => null);
      if ( u?.usageMessageId ) await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(2000);
      return { error: u?.error ?? null, lost: hp0 - (await ctx.hp(target)), effect: (await ctx.effectsFrom(target, PWP_EFFECT)).some(e => !e.disabled) };
    };
    const onBandit = await word(bandit);
    const onMage = await word(mage);
    ctx.log(`Power Word Pain : ${JSON.stringify({ onBandit, onMage })}`);
    ctx.expect((onBandit.lost > 0) && !onBandit.effect, "sur le Bandit (300 PV) : les dégâts, pas d'effet");
    ctx.expect((onMage.lost > 0) && onMage.effect, "sur le Magicien (27 PV) : les dégâts et l'effet");
    await ctx.setHp(mage, 27);
    await setSlots(ctx, mage, { spell1: 2 });
    const slots = async () => script(`return canvas.tokens.get(args.t)?.actor?.system.spells.spell1.value ?? null;`, { t: mage.id });
    const missile = await ctx.itemId(mage.id, "magic-missile");
    const frost = await ctx.itemId(mage.id, "ray-of-frost");
    await ctx.startCombat([mage, fighter, bandit]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const combat = await state();
    for ( const [tok, init] of [[mage, 20], [fighter, 15], [bandit, 5]] ) {
      const c = combat.combatants.find(x => x.tokenId === tok.id);
      if ( c ) await ctx.call("set-initiative", { combatantId: c.id, value: init, combatId: ctx.ownCombat });
    }
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const turnOf = async token => {
      for ( let i = 0; (i < 6) && ((await current()) !== token.id); i++ ) { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1300); }
      return (await current()) === token.id;
    };
    /** The Magicien casts `itemId` at the Bandit, the save to cast (if any) forced to `face`: the gate's card, the slots, the action. */
    const castUnder = async (itemId, face) => {
      await rig(face, 1);
      const since = await ctx.lastMessageId();
      const u = await ctx.use({ tokenId: mage.id, itemId, consume: true, targetTokenIds: [bandit.id] }).catch(err => ({ error: err.message }));
      await pause(3000);
      if ( u?.usageMessageId ) await ctx.engine("rollCard", { messageId: u.usageMessageId }).catch(() => null);
      await pause(1500);
      await unrig();
      const gate = (await ctx.messagesSince(since)).map(m => m.flags?.["dnd5e-combat"]?.gate).find(g => g?.kind === "spellFailure") ?? null;
      return { error: u?.error ?? null, used: !!u?.usageMessageId, gate, slots: await slots(), budget: await ctx.engine("budget", { tokenId: mage.id }).catch(() => null) };
    };
    if ( await turnOf(mage) ) {
      const s0 = await slots();
      const lost = await castUnder(missile, 1);
      ctx.log(`Projectile magique, JS Con ratée : ${JSON.stringify({ ...lost, budget: lost.budget && { action: lost.budget.action } })}`);
      ctx.expect(lost.gate?.failed === true, `sauvegarde de Constitution ratée : la carte « perdu » (${JSON.stringify(lost.gate)})`);
      ctx.expect(lost.slots === s0, `aucun emplacement dépensé (${s0} → ${lost.slots})`);
      ctx.expect(lost.budget?.action === 0, `l'action est perdue (${lost.budget?.action})`);
      // The end of the Magicien's turn: the repeated Con save, failed.
      await rig(1, 1);
      await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(8000);
      await unrig();
      await turnOf(mage);
      const effect = (await ctx.effectsFrom(mage, PWP_EFFECT)).some(e => !e.disabled);
      if ( ctx.expect(effect, "fin de tour, JS Con ratée : l'effet reste") ) {
        const made = await castUnder(missile, 20);
        ctx.log(`Projectile magique, JS Con réussie : ${JSON.stringify({ ...made, budget: made.budget && { action: made.budget.action } })}`);
        ctx.expect(made.gate?.failed === false, "sauvegarde réussie : le sort part (carte « lancé malgré »)");
        ctx.expect(made.slots === s0 - 1, `l'emplacement est dépensé (${s0} → ${made.slots})`);
        await rig(1, 1);
        await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(8000);
        await unrig();
        await turnOf(mage);
        const cantrip = await castUnder(frost, 1);
        ctx.log(`Rayon de givre, JS Con ratée : ${JSON.stringify({ gate: cantrip.gate, used: cantrip.used })}`);
        ctx.expect(cantrip.gate?.failed === true, "un tour de magie aussi : la sauvegarde, ratée, le sort perdu");
        // The end of the Magicien's turn: the repeated Con save, made.
        await rig(20, 1);
        await ctx.call("next-turn", { combatId: ctx.ownCombat });
        let ended = false;
        for ( const stop = Date.now() + 15000; !ended && (Date.now() < stop); ) {
          await pause(1000);
          ended = !(await ctx.effectsFrom(mage, PWP_EFFECT)).some(e => !e.disabled);
        }
        await unrig();
        ctx.expect(ended, "45 — fin de tour, sauvegarde de Constitution réussie : l'effet finit");
        if ( ended && (await turnOf(mage)) ) {
          const free = await castUnder(frost, 1);
          ctx.expect(!free.gate && free.used, `l'effet fini : plus de sauvegarde pour lancer (${JSON.stringify(free.gate)})`);
        }
      }
    }
    await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
    ctx.ownCombat = null;
    await ctx.removeEffectsFrom(mage, PWP_EFFECT).catch(() => {});

    // --- Uncertain Footing -----------------------------------------------------------------------------------------------------------------
    const footing = (await lend(ctx, bramo, aun("spells", "aunUncertainForz"))).itemId;
    await pause(800);
    const walk = async () => script(`const a = canvas.tokens.get(args.t)?.actor; return { walk: a?.system.attributes.movement.walk ?? null };`, { t: fighter.id });
    const w0 = await walk();
    await rig(1, 1);
    const fu = await ctx.use({ tokenId: bramo.id, itemId: footing, activityId: FOOTING, consume: false, targetTokenIds: [fighter.id] }).catch(err => ({ error: err.message }));
    if ( fu?.usageMessageId ) await ctx.settle(fu.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
    await unrig();
    await pause(2000);
    const hampered = (await ctx.effectsFrom(fighter, "uncertain-footing")).some(e => !e.disabled);
    const w1 = await walk();
    ctx.log(`Uncertain Footing : ${JSON.stringify({ error: fu?.error ?? null, hampered, walk: [w0, w1] })}`);
    ctx.expect(hampered, "sauvegarde d'Intelligence ratée : l'effet sur le Guerrier");
    ctx.expect(w1.walk === Math.floor(w0.walk / 2) || w1.walk === w0.walk / 2, `sa Vitesse divisée par deux (${w0.walk} → ${w1.walk})`);
    await ctx.startCombat([fighter, bandit]);
    const dash = await ctx.itemId(fighter.id, "dnd5e-combat-dash");
    const combat2 = await state();
    for ( const [tok, init] of [[fighter, 20], [bandit, 5]] ) {
      const c = combat2.combatants.find(x => x.tokenId === tok.id);
      if ( c ) await ctx.call("set-initiative", { combatantId: c.id, value: init, combatId: ctx.ownCombat });
    }
    if ( hampered && (await turnOf(fighter)) ) {
      const known = await openDialogs(ctx);
      const refused = ctx.use({ tokenId: fighter.id, itemId: dash, usageConfig: { "dnd5e-combat": { confirmed: false } } }).catch(err => ({ error: err.message }));
      const win = await answerChoice(ctx, /Dash|Foncer/i, () => null, { ms: 12000, known });
      await refused;
      await pause(1200);
      const b1 = await ctx.engine("budget", { tokenId: fighter.id }).catch(() => null);
      ctx.log(`Foncer refusé : ${JSON.stringify({ window: win && { title: win.title, text: win.text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 200), buttons: win.buttons }, dashed: b1?.dashed })}`);
      ctx.expect(!!win && /can't take the Dash|ne pouvez pas|Foncer/i.test(win.text), "Foncer : la fenêtre de refus (vous ne pouvez pas prendre l'action Foncer)");
      ctx.expect(b1?.dashed === false, "fenêtre fermée : pas de Foncer");
      await ctx.use({ tokenId: fighter.id, itemId: dash }).catch(err => ({ error: err.message }));
      await pause(1500);
      const b2 = await ctx.engine("budget", { tokenId: fighter.id }).catch(() => null);
      ctx.expect(b2?.dashed === true, "forcé : l'action Foncer est prise");
      await ctx.removeEffectsFrom(fighter, "uncertain-footing");
      await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1200);
      if ( await turnOf(fighter) ) {
        const known2 = await openDialogs(ctx);
        const free = ctx.use({ tokenId: fighter.id, itemId: dash, usageConfig: { "dnd5e-combat": { confirmed: false } } }).catch(err => ({ error: err.message }));
        const win2 = await answerChoice(ctx, /Dash|Foncer/i, () => null, { ms: 6000, known: known2 });
        await free;
        await pause(1200);
        const b3 = await ctx.engine("budget", { tokenId: fighter.id }).catch(() => null);
        ctx.expect(!win2 && (b3?.dashed === true), `l'effet fini : Foncer sans fenêtre (${win2?.title ?? "aucune fenêtre"}, dashed ${b3?.dashed})`);
      }
    }

    const errors = await errorsOf();
    ctx.expect(!errors, `aucune erreur dans la console du MJ${errors ? ` — ${errors}` : ""}`);
  }
};
