/**
 * Arcana Unleashed, bench campaign C3 (lot 9 6a, check 1; family 4; lot 9 §4; theme D, check 23): divination that bends a d20.
 *  6a-1. Divination Adept, Prescient Intervention (`allyAttacks` / `enemyAttacks` / `allySaves` / `enemySaves`, 60 feet): the Guerrier (an
 *        ally of the Magicien) attacks the Bandit — the Magicien's reaction, the attack has Advantage, the feat's use and the Reaction
 *        spent; the Bandit attacks the Guerrier — Disadvantage; the Mage's Command on the Guerrier — the save has Advantage; the
 *        Guerrier's Command on the Bandit — Disadvantage. Use spent: no reaction. The Guerrier's Command on two enemies, the first
 *        declined: the Magicien is not asked for the second, the use is kept. (Bramo, a gnome, has Advantage on Wisdom saves of his
 *        own: not used as a second ally.)
 *  Family 4. Moment of Prescience: the Magicien fails a save (forced 1) — the question, the d20 becomes a 20; second use, the Bandit
 *        hits the Magicien (forced 19) — the reaction with the 8th-level slot, the slot spent, the attack misses; no 8th-level slot —
 *        no reaction, the hit stands. The Magicien's 1st-level slots are set to 0 (Shield would be the first reaction).
 *  Lot 9 §4. Diviner Foresight: the Diviner Archmage carries Foresight (its effect's origin is the system's SRD spell) — read by
 *        `attackReasons`: Advantage on its attacks, Disadvantage on those against it.
 *  23. Arcanist's Bestiary: played in C2 (`arcana-c2-objets`), not repeated here.
 * Arène de test: Magicien, Bramo, Guerrier, Mage, Bandit; the Diviner Archmage (the module's actor) cast for the scenario. Needs the
 * module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`.
 * Remis en état : items prêtés, positions, PV, emplacements, effets de Command, combat, Diviner Archmage.
 */
import { answerChoice, aun, available, lend, openDialogs, setSlots } from "../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const COMMAND = "Compendium.dnd-players-handbook.spells.Item.phbsplCommand000";
const ARCHMAGE = "Compendium.dnd-arcana-unleashed.actors.Actor.aunDivinerArchma";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const accept = buttons => buttons[1]?.action ?? null;
/** The reaction window's "Do not react" (adapter/engine/reactions.mjs: the options first, then `none`). */
const refuse = buttons => buttons.find(b => b.action === "none")?.action ?? null;
const AUTO = { [MODULE_ID]: { autoReact: "first" } };

export default {
  name: "Arcana Unleashed C3 — divination : Divination Adept, Moment of Prescience, Diviner Foresight",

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
      for ( const t of all ) {
        await ctx.removeEffectsFrom(t, "command").catch(() => {});
        await ctx.removeEffectsNamed(t, /^(Command|Injonction)/i).catch(() => {});
      }
    };
    ctx.restore(async () => {
      await clean();
      for ( const t of all ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp?.value ?? h.hp).catch(() => {});
      }
    });
    const script = async (code, args) => (await ctx.call("run-script", { code, args }))?.result;
    const attackOf = tok => script(`const a = canvas.tokens.get(args.t)?.actor;
      return a?.items.find(i => (i.type === "weapon") && [...(i.system.activities ?? [])].some(x => x.type === "attack"))?.id ?? null;`, { t: tok.id });
    const reactionLeft = async tok => (await ctx.engine("budget", { tokenId: tok.id }).catch(() => null))?.reaction;
    const resetReaction = tok => script(`const c = game.combats.get(args.c)?.combatants.find(x => x.tokenId === args.t);
      if ( c ) await c.unsetFlag("dnd5e-combat", "turn"); return true;`, { c: ctx.ownCombat, t: tok.id }).catch(() => {});
    const itemSpent = (tok, itemId) => script(`return canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.system.uses?.spent ?? null;`, { t: tok.id, i: itemId });
    // A rig left over by a roll that drew fewer dice than rigged (a save without the expected Advantage) would set a later die:
    // the core's own generator is put back before each rig.
    const rig = async (face, count) => {
      await script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`, {});
      await ctx.engine("rigD20", { face, count });
    };
    ctx.restore(() => script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`, {}).catch(() => {}));
    const modeOf = m => m?.rolls?.[0]?.options?.advantageMode ?? null;

    /** `attacker` attacks `target` (its d20 forced to `face`, `count` draws); the target line, the roll's mode and the cards. */
    const attack = async (attacker, target, { face=10, count=2, usageConfig=AUTO }={}) => {
      const itemId = await attackOf(attacker);
      await ctx.setHp(target, 999);
      if ( face ) await rig(face, count);
      const since = await ctx.lastMessageId();
      const u = await ctx.use({ tokenId: attacker.id, itemId, activityType: "attack", targetTokenIds: [target.id], usageConfig });
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(1500);
      const msgs = await ctx.messagesSince(since);
      const t = r?.targets?.find(x => x.name === target.name);
      const roll = msgs.find(m => m.type === "attack")?.rolls?.[0];
      const d20 = roll ? (JSON.stringify(roll).match(/"result":(\d+)/g) ?? []).map(x => Number(x.split(":")[1])) : null;
      return { t, mode: modeOf(msgs.find(m => m.type === "attack")), total: r?.attack?.roll?.total ?? null, d20, msgs };
    };
    /** `caster` casts Command (lent) on `targets`; each target's save mode. `re`/`pick`: a question answered on the way. */
    const command = async (caster, itemId, targets, { usageConfig=AUTO, face=10, count=4, asks=[] }={}) => {
      await clean();
      await pause(500);
      const known = await openDialogs(ctx);
      if ( face ) await rig(face, count);
      const since = await ctx.lastMessageId();
      const u = await ctx.use({ tokenId: caster.id, itemId, consume: false, targetTokenIds: targets.map(t => t.id), usageConfig });
      const asked = [];
      for ( const { re, pick, ms=12000 } of asks ) asked.push(await answerChoice(ctx, re, pick, { ms, known }));
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 60000 }).catch(() => null);
      await pause(2000);
      const msgs = await ctx.messagesSince(since);
      const modes = Object.fromEntries(targets.map(t => [t.name, modeOf(msgs.find(m => (m.type === "save") && (m.alias === t.name)))]));
      return { asked, modes, r, msgs };
    };

    await place(wizard, 0, 0);
    await place(bramo, 0, 2);
    await place(fighter, 2, 0);
    await place(bandit, 3, 0);
    await place(mage, 6, 0);
    await pause(1000);
    await ctx.startCombat(all);

    // 6a-1. Divination Adept.
    const adept = (await lend(ctx, wizard, aun("feats", "aunDivinationAde"))).itemId;
    const resetAdept = async () => {
      await resetReaction(wizard);
      await ctx.call("upsert-actor-item", { actorId: wizard.actorId, itemData: { "system.uses.spent": 0 }, match: { path: "_id", value: adept } });
    };
    await resetAdept();
    const a1 = await attack(fighter, bandit);
    ctx.log(`allié attaque : ${JSON.stringify({ reaction: a1.t?.reaction, mode: a1.mode })}`);
    ctx.expect(/Prescient|Divination/i.test(String(a1.t?.reaction ?? "")) || (a1.mode === 1), `le Guerrier attaque le Bandit : la réaction du Magicien est prise (${a1.t?.reaction ?? "aucune"})`);
    ctx.expect(a1.mode === 1, `l'attaque du Guerrier a l'Avantage (mode ${a1.mode})`);
    ctx.expect((await itemSpent(wizard, adept)) === 1, "l'utilisation de Divination Adept est dépensée");
    ctx.expect((await reactionLeft(wizard)) === 0, "la Réaction du Magicien est dépensée");

    await resetAdept();
    const a2 = await attack(bandit, fighter);
    ctx.log(`ennemi attaque : ${JSON.stringify({ reaction: a2.t?.reaction, mode: a2.mode })}`);
    ctx.expect(a2.mode === -1, `le Bandit attaque le Guerrier : Désavantage (mode ${a2.mode})`);

    const lentCommand = (await lend(ctx, mage, COMMAND, { system: { method: "atwill" } })).itemId;
    await resetAdept();
    const s1 = await command(mage, lentCommand, [fighter]);
    ctx.log(`sauvegarde d'un allié : ${JSON.stringify(s1.modes)}`);
    ctx.expect(s1.modes.Guerrier === 1, `Command du Mage sur le Guerrier : sa sauvegarde a l'Avantage (mode ${s1.modes.Guerrier})`);

    const ownCommand = (await lend(ctx, fighter, COMMAND, { system: { method: "atwill" } })).itemId;
    await resetAdept();
    const s2 = await command(fighter, ownCommand, [bandit]);
    ctx.log(`sauvegarde d'un ennemi : ${JSON.stringify(s2.modes)}`);
    ctx.expect(s2.modes.Bandit === -1, `Command du Guerrier sur le Bandit : sa sauvegarde a le Désavantage (mode ${s2.modes.Bandit})`);
    ctx.expect((await itemSpent(wizard, adept)) === 1, "l'utilisation est dépensée (sauvegarde)");

    // Use spent: nothing offered.
    await resetReaction(wizard);
    const a3 = await attack(fighter, bandit);
    ctx.expect(a3.mode !== 1 && !/Prescient|Divination/i.test(String(a3.t?.reaction ?? "")), `utilisation dépensée : pas de réaction, pas d'Avantage (mode ${a3.mode}, ${a3.t?.reaction ?? "aucune"})`);

    // Declined once: not asked again for the other saves of the same request (the Guerrier's Command on the Bandit and the Mage).
    await resetAdept();
    const re = /^(Reaction|Réaction) — .*(saving throw|jet de sauvegarde)/i;
    const s3 = await command(fighter, ownCommand, [bandit, mage], { usageConfig: { [MODULE_ID]: { autoReact: null } }, asks: [{ re, pick: refuse, ms: 15000 }, { re, pick: refuse, ms: 6000 }] });
    ctx.log(`refus : ${JSON.stringify(s3.asked.map(a => a && { title: a.title, buttons: a.buttons, answered: a.answered }))} ; ${JSON.stringify(s3.modes)}`);
    ctx.expect(!!s3.asked[0], "Command sur deux ennemis : la question vient pour le premier");
    ctx.expect(!s3.asked[1], `refusée une fois : pas de question pour le second (${s3.asked[1]?.title ?? "aucune"})`);
    ctx.expect((s3.modes.Bandit !== -1) && (s3.modes.Mage !== -1), `refusée : aucune sauvegarde n'a le Désavantage (${JSON.stringify(s3.modes)})`);
    ctx.expect((await itemSpent(wizard, adept)) === 0, "refusée : l'utilisation n'est pas dépensée");
    await ctx.call("remove-embedded-item", { documentType: "Actor", id: wizard.actorId, itemId: adept });
    await ctx.call("remove-embedded-item", { documentType: "Actor", id: fighter.actorId, itemId: ownCommand });
    await pause(800);

    // Family 4. Moment of Prescience.
    const moment = (await lend(ctx, wizard, aun("spells", "aunMomentofPrehK"))).itemId;
    await setSlots(ctx, wizard, { spell1: 0, spell8: 1 });
    const slot8 = () => script(`return canvas.tokens.get(args.t)?.actor?.system.spells.spell8?.value ?? null;`, { t: wizard.id });
    await resetReaction(wizard);
    const m1 = await command(mage, lentCommand, [wizard], { usageConfig: {}, face: 1, count: 1, asks: [{ re: /Moment of Prescience/i, pick: accept, ms: 15000 }] });
    const bonus = m1.msgs.find(m => m.flags?.[MODULE_ID]?.rollBonus?.item === "moment-of-prescience")?.flags[MODULE_ID].rollBonus;
    ctx.log(`Moment of Prescience, 1re utilisation : ${JSON.stringify(m1.asked[0] && { title: m1.asked[0].title, text: m1.asked[0].text.slice(0, 160) })} ; ${JSON.stringify(bonus)}`);
    ctx.expect(!!m1.asked[0], "sauvegarde ratée (1 naturel) : Moment of Prescience proposé");
    ctx.expect(bonus?.reroll?.new !== undefined ? (bonus.reroll.new - bonus.reroll.old === 19) : /20/.test(JSON.stringify(bonus ?? {})), `le d20 devient un 20 (${JSON.stringify(bonus?.reroll ?? bonus)})`);
    ctx.expect((await slot8()) === 0, "l'emplacement du 8e niveau est dépensé (1re utilisation)");
    await clean();

    await setSlots(ctx, wizard, { spell1: 0, spell8: 1 });
    await resetReaction(wizard);
    // Three rigged draws: a die is drawn before this first attack on the Magicien (not the attack roll), seen on the bench 2026-12-05.
    const m2 = await attack(bandit, wizard, { face: 19, count: 3 });
    ctx.log(`Moment of Prescience, 2e utilisation : ${JSON.stringify({ reaction: m2.t?.reaction, hit: m2.t?.hit, total: m2.total, d20: m2.d20, ac: m2.t?.ac })}`);
    ctx.expect(/Moment of Prescience/i.test(String(m2.t?.reaction ?? "")), `le Bandit touche le Magicien : Moment of Prescience en réaction (${m2.t?.reaction ?? "aucune"})`);
    ctx.expect(m2.t?.hit === false, "l'attaque rate");
    ctx.expect((await slot8()) === 0, "l'emplacement du 8e niveau est dépensé");
    await resetReaction(wizard);
    const m3 = await attack(bandit, wizard, { face: 19, count: 1 });
    ctx.expect(!/Moment of Prescience/i.test(String(m3.t?.reaction ?? "")) && (m3.t?.hit === true), `sans emplacement du 8e niveau : pas de réaction, le coup porte (${m3.t?.reaction ?? "aucune"}, ${m3.t?.hit ? "touché" : "raté"})`);
    await ctx.call("remove-embedded-item", { documentType: "Actor", id: wizard.actorId, itemId: moment });

    // Lot 9 §4. Diviner Foresight.
    const cast = await ctx.cast({ "Diviner Archmage": ARCHMAGE }, { near: "Bandit", disposition: -1 });
    const arch = cast["Diviner Archmage"];
    if ( ctx.expect(!!arch, "le Diviner Archmage est posé") ) {
      const effects = (await ctx.effects(arch)).map(e => e.name);
      ctx.log(`Diviner Archmage, effets : ${JSON.stringify(effects)}`);
      const burst = await attackOf(arch);
      const out = await ctx.engine("attackReasons", { attackerId: arch.id, targetId: fighter.id, itemId: burst });
      ctx.log(`Archmage → Guerrier : ${JSON.stringify(out)}`);
      ctx.expect((out?.advantage ?? []).some(r => /foresight|Prémonition/i.test(r)), `Foresight : le Diviner Archmage attaque avec l'Avantage (${JSON.stringify(out?.advantage)})`);
      const sword = await attackOf(fighter);
      const inn = await ctx.engine("attackReasons", { attackerId: fighter.id, targetId: arch.id, itemId: sword });
      ctx.log(`Guerrier → Archmage : ${JSON.stringify(inn)}`);
      ctx.expect((inn?.disadvantage ?? []).some(r => /foresight|Prémonition/i.test(r)), `Foresight : on l'attaque avec le Désavantage (${JSON.stringify(inn?.disadvantage)})`);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
