/**
 * Arcana Unleashed, bench campaign C3 (theme D, check 17; lot 9 6a, check 4): a creature that helps another's failed roll.
 *  17. Arcane Omens, Helpful Premonition (`rollBonus.others`, 30 feet): the Mage's Command fails on the Guerrier (forced natural 1) —
 *      the question comes to the Magicien (the helper), 1d4 added, the Magicien's Reaction spent; the Guerrier 40 feet away, or the
 *      Magicien Blinded (does not see him) — no question.
 *      Reweave Fate (`reroll.advantage`, `others` 60 feet, `then`): read the data's activation; the Guerrier fails — the question comes to
 *      Bramo (the caster), the 7th-level slot is spent, the reroll (forced 20) succeeds and Strengthened Fate's Temporary Hit Points
 *      go to the Guerrier; a reroll that fails again (forced 1) gives none. Bramo 70 feet away: no question.
 *      Who is asked: the helper's actor (`askChoice(helper)`). The bench plays it GM side (no player connected): the routing to the
 *      helper's player is not played here.
 *  6a-4. Spellguard, Defensive Divination: an ally within 5 feet fails a save against magic (Command) — the luck reroll is offered to
 *      the Spellguard; the Spellguard's own failed save against magic — not offered. The Bandit hits the Guerrier (forced 19): the
 *      Spellguard's reaction, the Bandit rerolls, the lower roll stands.
 * Arène de test: Magicien (Arcane Omens), Bramo (Reweave Fate), Guerrier, Mage (Command lent, at will), Bandit; the Spellguard (the
 * module's actor) cast for the scenario. Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`.
 * Remis en état : items prêtés, positions, PV, emplacements, effets de Command et d'Aveuglé, combat, Spellguard.
 */
import { answerChoice, aun, available, buttonLike, lend, openDialogs, setSlots, vitals } from "../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const COMMAND = "Compendium.dnd-players-handbook.spells.Item.phbsplCommand000";
const SPELLGUARD = "Compendium.dnd-arcana-unleashed.actors.Actor.aunSpellguard000";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
/** The first option after the refusal ("No", "Keep"…): accepted. */
const accept = buttons => buttons[1]?.action ?? null;

export default {
  name: "Arcana Unleashed C3 — aide d'autrui : Arcane Omens, Reweave Fate, Spellguard (sauvegarde et coup porté)",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    const need = ["Magicien", "Bramo", "Guerrier", "Mage", "Bandit"];
    if ( !need.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} requis : non applicable`); return; }
    const wizard = await ctx.token("Magicien");
    const bramo = await ctx.token("Bramo");
    const fighter = await ctx.token("Guerrier");
    const mage = await ctx.token("Mage");
    const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const all = [wizard, bramo, fighter, mage, bandit];
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
    const home = homes.get(wizard.id);
    const place = (t, dx, dy) => ctx.call("move-token", { tokenId: t.id, x: home.x + (dx * grid), y: home.y + (dy * grid), elevation: 0 });
    const clean = async () => {
      for ( const t of [fighter, ...(guardToken ? [guardToken] : [])] ) {
        await ctx.removeEffectsFrom(t, "command").catch(() => {});
        await ctx.removeEffectsNamed(t, /^(Command|Injonction)/i).catch(() => {});
      }
      await ctx.call("update-actor", { actorId: fighter.actorId, actorData: { "system.attributes.hp.temp": 0 } }).catch(() => {});
    };
    let guardToken = null;
    ctx.restore(async () => {
      await clean();
      await ctx.call("set-status", { tokenId: wizard.id, statusId: "blinded", active: false }).catch(() => {});
      for ( const t of all ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp?.value ?? h.hp).catch(() => {});
      }
    });
    const command = (await lend(ctx, mage, COMMAND, { system: { method: "atwill" } })).itemId;
    const reactionLeft = async tok => (await ctx.engine("budget", { tokenId: tok.id }).catch(() => null))?.reaction;

    /**
     * The Mage casts Command on `target`, its save forced to a natural `face` (twice: Advantage); the question matching `re` answered
     * by `pick` (`before`: awaited first). Returns the question, the save and the cards since the cast.
     */
    const commandSave = async (target, { face=1, count=1, re=/./, pick=accept, before=null }={}) => {
      await clean();
      await pause(500);
      const known = await openDialogs(ctx);
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { face, count });
      const u = await ctx.use({ tokenId: mage.id, itemId: command, consume: false, targetTokenIds: [target.id] });
      const asked = await answerChoice(ctx, re, pick, { ms: 15000, known, before });
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(2000);
      const msgs = await ctx.messagesSince(since);
      const save = msgs.find(m => (m.type === "save") && (m.alias === target.name));
      return { asked, r, msgs, save, helped: msgs.filter(m => m.flags?.[MODULE_ID]?.rollBonus) };
    };

    await place(wizard, 0, 0);
    await place(bramo, 0, 3);
    await place(fighter, 2, 0);
    await place(mage, 6, 0);
    await place(bandit, 3, 0);
    await pause(1000);
    await ctx.startCombat([wizard, bramo, fighter, mage, bandit]);

    // 17. Arcane Omens.
    const omens = await lend(ctx, wizard, aun("feats", "aunArcaneOmensJK"));
    const o1 = await commandSave(fighter, { re: /Arcane Omens|Helpful Premonition/i });
    ctx.log(`Arcane Omens : ${JSON.stringify(o1.asked)} ; aides : ${JSON.stringify(o1.helped.map(m => m.flags[MODULE_ID].rollBonus))}`);
    ctx.expect(!!o1.asked, "Arcane Omens : la question vient après la sauvegarde ratée du Guerrier");
    const added = o1.helped.find(m => m.flags[MODULE_ID].rollBonus.item === "arcane-omens")?.flags[MODULE_ID].rollBonus.added;
    ctx.expect(Number.isInteger(added) && (added >= 1) && (added <= 4), `1d4 ajouté (${added})`);
    ctx.expect((await reactionLeft(wizard)) === 0, "la Réaction du Magicien est dépensée");
    // Out of reach, then unseen.
    const resetReaction = tok => ctx.call("run-script", { code: `const c = game.combats.get(args.c)?.combatants.find(x => x.tokenId === args.t);
      if ( c ) await c.unsetFlag("dnd5e-combat", "turn");`, args: { c: ctx.ownCombat, t: tok.id } }).catch(() => {});
    const resetOmens = () => ctx.call("upsert-actor-item", { actorId: wizard.actorId, itemData: { "system.uses.spent": 0 }, match: { path: "_id", value: omens.itemId } });
    await resetReaction(wizard);
    await resetOmens();
    await place(fighter, 8, 0);
    await place(mage, 10, 0);
    await pause(1000);
    const o2 = await commandSave(fighter, { re: /Arcane Omens|Helpful Premonition/i, pick: () => null });
    ctx.expect(!o2.asked, `Guerrier à 40 ft du Magicien : pas de question (${o2.asked?.title ?? "aucune"})`);
    await place(fighter, 2, 0);
    await place(mage, 6, 0);
    await ctx.call("set-status", { tokenId: wizard.id, statusId: "blinded", active: true });
    await pause(1000);
    const o3 = await commandSave(fighter, { re: /Arcane Omens|Helpful Premonition/i, pick: () => null });
    ctx.expect(!o3.asked, `Magicien Aveuglé (ne voit pas le Guerrier) : pas de question (${o3.asked?.title ?? "aucune"})`);
    await ctx.call("set-status", { tokenId: wizard.id, statusId: "blinded", active: false });
    await ctx.call("remove-embedded-item", { documentType: "Actor", id: wizard.actorId, itemId: omens.itemId });
    await pause(800);

    // 17. Reweave Fate.
    const reweave = await lend(ctx, bramo, aun("spells", "aunReweaveFate6C"));
    const activation = (await ctx.call("run-script", { code: `const i = canvas.tokens.get(args.t)?.actor?.items.get(args.i);
      return [...(i?.system.activities ?? [])].map(a => a.name + ":" + a.activation?.type);`, args: { t: bramo.id, i: reweave.itemId } }))?.result;
    ctx.log(`Reweave Fate, activations dans la donnée : ${JSON.stringify(activation)}`);
    await setSlots(ctx, bramo, { spell7: 1 });
    const slot7 = async () => (await ctx.call("run-script", { code: `return canvas.tokens.get(args.t)?.actor?.system.spells.spell7?.value ?? null;`, args: { t: bramo.id } }))?.result;
    const reroll20 = () => ctx.engine("rigD20", { face: 20, count: 2 });
    const r1 = await commandSave(fighter, { re: /Reweave Fate/i, before: reroll20 });
    ctx.log(`Reweave Fate : ${JSON.stringify(r1.asked)} ; ${JSON.stringify(r1.helped.map(m => m.flags[MODULE_ID].rollBonus))}`);
    ctx.expect(!!r1.asked, "Reweave Fate : la question vient après la sauvegarde ratée du Guerrier");
    ctx.expect((await slot7()) === 0, "l'emplacement du 7e niveau est dépensé");
    ctx.expect((await reactionLeft(bramo)) === 0, "la Réaction de Bramo est dépensée");
    const tempHp = async () => { let v = 0; for ( const stop = Date.now() + 10000; !(v > 0) && (Date.now() < stop); await pause(500) ) v = (await vitals(ctx, fighter))?.temp; return v; };
    ctx.log(`Reweave Fate, verdict : ${JSON.stringify(r1.r?.targets?.map(t => ({ name: t.name, save: t.save, saved: t.saved, success: t.success })))} ; effets : ${JSON.stringify((await ctx.effects(fighter)).map(e => e.name))}`);
    const thp = await tempHp();
    ctx.expect(thp > 0, `nouveau jet réussi : PV temporaires de Strengthened Fate au Guerrier (${thp})`);
    ctx.expect(!(await ctx.effectsFrom(fighter, "command")).length, "le Guerrier n'est pas sous Command (le nouveau jet tient)");
    // A reroll that fails again.
    await resetReaction(bramo);
    await setSlots(ctx, bramo, { spell7: 1 });
    const reroll1 = () => ctx.engine("rigD20", { face: 1, count: 2 });
    const r2 = await commandSave(fighter, { re: /Reweave Fate/i, before: reroll1 });
    await pause(4000);
    const thp2 = (await vitals(ctx, fighter))?.temp;
    ctx.expect(!!r2.asked && !thp2, `nouveau jet encore raté : pas de PV temporaires (${thp2})`);
    // Out of reach.
    await resetReaction(bramo);
    await setSlots(ctx, bramo, { spell7: 1 });
    await place(bramo, -12, 0);
    await pause(1000);
    const r3 = await commandSave(fighter, { re: /Reweave Fate/i, pick: () => null });
    ctx.expect(!r3.asked, `Bramo à 70 ft du Guerrier : pas de question (${r3.asked?.title ?? "aucune"})`);
    await ctx.call("remove-embedded-item", { documentType: "Actor", id: bramo.actorId, itemId: reweave.itemId });
    await place(bramo, 0, 3);

    // 6a-4. Spellguard, Defensive Divination.
    const cast = await ctx.cast({ "Spellguard": SPELLGUARD }, { near: "Guerrier", disposition: 1 });
    const guard = cast["Spellguard"];
    guardToken = guard;
    if ( !ctx.expect(!!guard, "le Spellguard est posé (allié)") ) return;
    await ctx.call("move-token", { tokenId: guard.id, x: home.x + (2 * grid), y: home.y + grid, elevation: 0 });
    await pause(1500);
    const s1 = await commandSave(fighter, { re: /Spellguard|Defensive Divination/i });
    ctx.log(`Spellguard, sauvegarde du Guerrier : ${JSON.stringify(s1.asked)} ; ${JSON.stringify(s1.helped.map(m => m.flags[MODULE_ID].rollBonus))}`);
    ctx.expect(!!s1.asked, "Spellguard : allié à 5 ft qui rate une sauvegarde contre un sort → la relance est proposée");
    ctx.expect(s1.helped.some(m => m.flags[MODULE_ID].rollBonus.luck), "un d20 relancé, le meilleur gardé (carte « luck »)");
    const s2 = await commandSave(guard, { count: 2, re: /Spellguard|Defensive Divination/i, pick: () => null });
    ctx.expect(!s2.asked, `sa propre sauvegarde ratée contre un sort : pas de question (${s2.asked?.title ?? "aucune"})`);
    await ctx.removeEffectsFrom(guard, "command").catch(() => {});
    // The Bandit hits the Guerrier.
    await ctx.call("run-script", { code: `const c = game.combats.get(args.c); const t = canvas.tokens.get(args.t);
      if ( c && t && !c.combatants.some(x => x.tokenId === t.id) ) await c.createEmbeddedDocuments("Combatant", [{ tokenId: t.id, sceneId: t.scene.id, actorId: t.actor.id }]);`,
    args: { c: ctx.ownCombat, t: guard.id } });
    const scimitar = await ctx.itemId(bandit.id, "scimitar");
    await ctx.setHp(fighter, 999);
    await ctx.engine("rigD20", { face: 19, count: 1 });
    const since = await ctx.lastMessageId();
    const u = await ctx.use({ tokenId: bandit.id, itemId: scimitar, activityType: "attack", targetTokenIds: [fighter.id],
      usageConfig: { [MODULE_ID]: { autoReact: "first" } } });
    const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
    await pause(2000);
    const t = r?.targets?.find(x => x.name === "Guerrier");
    const forced = (await ctx.messagesSince(since)).find(m => m.flags?.[MODULE_ID]?.forcedReroll)?.flags[MODULE_ID].forcedReroll;
    ctx.log(`Spellguard, coup porté : ${JSON.stringify({ reaction: t?.reaction, ac: t?.ac, hit: t?.hit, forced })}`);
    ctx.expect(/Defensive Divination|Spellguard/i.test(String(t?.reaction ?? "")), `la réaction du Spellguard est prise (${t?.reaction ?? "aucune"})`);
    if ( ctx.expect(!!forced, "le Bandit relance son jet") ) {
      const lower = Math.min(forced.from, forced.total);
      ctx.expect(t?.hit === (lower >= t?.ac), `le plus bas des deux jets tient (${forced.from} / ${forced.total} contre CA ${t?.ac} → ${t?.hit ? "touché" : "raté"})`);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
