/**
 * Heroes of Faerun F1, Paladin (Oath of the Noble Genies): Elemental Rebuke (`elemental-rebuke`, premium module `dnd-heroes-faerun`
 * 2.1.1). « Arène de test »: the Paladin (the item lent), the hostile Bandit (300 Hit Points) hits him with the scimitar, the d20 forced.
 *  - an odd damage (strikes repeated until one) halves rounded down;
 *  - hit, « yes »: the Reaction and a use are spent; the damage of the attack is halved (rounded down; also on a critical hit); the
 *    Bandit makes a Dexterity save against the Paladin's spell save DC (forced to fail: he takes 2d10 + Charisma of the type the
 *    Paladin picks in the damage type window, here cold); forced to succeed: half; resistant to the chosen type (fire): half again;
 *  - the contraries: a miss, an attack that is not a roll (a saving throw spell), « no » (nothing spent, full damage), no use left,
 *    Reaction already spent: no question each time;
 *  - the uses: max(1, Charisma modifier): Charisma 10 (modifier 0) gives one.
 * Restores: the lent item, Charisma, the Bandit's resistance, Hit Points, positions, the combat.
 */
import { answerChoice, buttonLike, lend, openDialogs } from "../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const REBUKE = "Compendium.dnd-heroes-faerun.options.Item.hofOngElementalR";
const COMMAND = "Compendium.dnd-players-handbook.spells.Item.phbsplCommand000";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const ASKED = /Elemental Rebuke|Rebuke/i;
const TYPE_WINDOW = /damage type|type de dégâts/i;

export default {
  name: "faerun F1 — Serment des nobles génies : Rebuffade élémentaire (touché, moitié, sauvegarde, type au choix)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const need = ["Paladin", "Bandit", "Mage"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} requis : non applicable`); return; }
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.options");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun absent : non applicable"); return; }
    const paladin = await ctx.token("Paladin");
    const bandit = await ctx.token("Bandit");
    const mage = await ctx.token("Mage");
    const grid = await ctx.gridSize();
    const homes = new Map();
    for ( const t of [paladin, bandit, mage] ) homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
    const home = homes.get(paladin.id);
    const page = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    const { data: bdata } = await ctx.call("get-scene-object", { type: "Token", objectId: bandit.id });
    const max0 = bdata.delta?.system?.attributes?.hp?.max ?? null;
    const dr0 = await page("return [...canvas.tokens.get(args.t).actor.system.traits.dr.value];", { t: bandit.id });
    const cha0 = await page("return canvas.tokens.get(args.t).actor._source.system.abilities.cha.value;", { t: paladin.id });
    ctx.restore(async () => {
      await page("await canvas.tokens.get(args.t).actor.update({ 'system.traits.dr.value': args.dr });", { t: bandit.id, dr: dr0 }).catch(() => {});
      await page("await canvas.tokens.get(args.t).actor.update({ 'system.abilities.cha.value': args.v });", { t: paladin.id, v: cha0 }).catch(() => {});
      await ctx.call("update-scene-object", { type: "Token", objectId: bandit.id,
        data: max0 === null ? { "delta.system.attributes.hp.-=max": null } : { "delta.system.attributes.hp.max": max0 } }).catch(() => {});
      for ( const t of [paladin, bandit, mage] ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp?.value ?? h.hp).catch(() => {});
      }
    });
    const { before: prompts0 } = await ctx.engine("setting", { key: "reactionPrompts", value: "ask" });
    ctx.restore(() => ctx.engine("setting", { key: "reactionPrompts", value: prompts0 }));
    const { before: fixes0 } = await ctx.engine("setting", { key: "dataFixes", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "dataFixes", value: fixes0 }));

    const item = (await lend(ctx, paladin, REBUKE)).itemId;
    const command = (await lend(ctx, mage, COMMAND, { system: { method: "atwill" } })).itemId;
    const scimitar = await ctx.itemId(bandit.id, "scimitar");
    await ctx.call("move-token", { tokenId: bandit.id, x: home.x + grid, y: home.y, elevation: 0 });
    await ctx.call("move-token", { tokenId: mage.id, x: home.x + (4 * grid), y: home.y, elevation: 0 });
    await pause(1000);
    await ctx.startCombat([paladin, bandit, mage]);
    await pause(1500);
    const cb = await ctx.combat(); const live = cb.combat ?? cb.combats?.[0] ?? cb;
    for ( const [t, n] of [[paladin, 20], [bandit, 10], [mage, 5]] ) {
      await ctx.call("set-initiative", { combatantId: live.combatants.find(x => x.tokenId === t.id).id, value: n, combatId: ctx.ownCombat });
    }

    const tough = () => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id, data: { "delta.system.attributes.hp.max": 300, "delta.system.attributes.hp.value": 300 } });
    const setSpent = n => ctx.call("upsert-actor-item", { actorId: paladin.actorId, itemData: { "system.uses.spent": n }, match: { path: "_id", value: item } });
    const usesOf = async () => page("const u = canvas.tokens.get(args.t).actor.items.get(args.i).system.uses; return { max: u.max, spent: u.spent };", { t: paladin.id, i: item });
    const reactionLeft = async () => (await ctx.engine("budget", { tokenId: paladin.id }).catch(() => null))?.reaction;
    const resetReaction = () => ctx.call("run-script", { code: `const c = game.combats.get(args.c)?.combatants.find(x => x.tokenId === args.t);
      if ( c ) await c.unsetFlag("dnd5e-combat", "turn");`, args: { c: ctx.ownCombat, t: paladin.id } }).catch(() => {});
    const fresh = async () => { await setSpent(0); await resetReaction(); await tough(); await ctx.setHp(paladin, 60); await ctx.call("update-actor", { actorId: paladin.actorId, actorData: { "system.attributes.hp.temp": 0 } }).catch(() => {}); await pause(700); };
    const dc = async () => page("return canvas.tokens.get(args.t).actor.system.attributes.spell.dc;", { t: paladin.id });

    /**
     * The Bandit hits the Paladin (attack d20 `attack`): the Rebuke window answered by `pick` (its Bandit save d20 forced to `save`),
     * then the damage type window (`type`). Returns what happened.
     */
    const strike = async ({ attack=19, save=1, pick="yes", type=/Cold|Froid/i }={}) => {
      const known = await openDialogs(ctx);
      const hp0 = await ctx.hp(paladin);
      ctx.log(`PV du Paladin avant : ${hp0}`);
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { face: attack, count: 1 });
      const u = await ctx.use({ tokenId: bandit.id, itemId: scimitar, activityType: "attack", targetTokenIds: [paladin.id], usageConfig: { [MODULE_ID]: { autoReact: "ask" } } });
      const asked = await answerChoice(ctx, ASKED, buttonLike(pick === "yes" ? /Rebuke/i : /^(No|Non|Decline)/i), { ms: 14000, known,
        before: () => ctx.engine("rigD20", { face: save, count: 1 }) });
      let typed = null;
      if ( asked && (pick === "yes") ) typed = await answerChoice(ctx, TYPE_WINDOW, buttonLike(type), { ms: 14000, known });
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 60000 }).catch(() => null);
      await pause(2500);
      const msgs = await ctx.messagesSince(since);
      const target = r?.targets?.find(x => x.name === "Paladin") ?? null;
      const dmgBandit = msgs.find(m => (m.type === "damage") && (m.alias === "Bandit"));
      const dmgPaladin = msgs.find(m => (m.type === "damage") && (m.alias === "Paladin"));
      const dealt = (dmgBandit?.rolls ?? []).reduce((s, x) => s + (x.total ?? 0), 0);
      const rebuke = (dmgPaladin?.rolls ?? []);
      return { asked, typed, target, dealt, lost: hp0 - (await ctx.hp(paladin)), rebukeTotal: rebuke.reduce((s, x) => s + (x.total ?? 0), 0),
        rebukeType: rebuke[0]?.options?.type ?? null, bandit: 300 - (await ctx.hp(bandit)), msgs };
    };

    // Yes, the Bandit fails his save: the attack's damage halved, 2d10 + Charisma of the chosen type, Reaction and use spent.
    await fresh();
    const y = await strike({ save: 1 });
    ctx.log(`Rebuffade, oui : ${JSON.stringify({ asked: y.asked?.title, typed: y.typed?.title, halved: y.target?.halved, dealt: y.dealt, lost: y.lost, rebuke: y.rebukeTotal, type: y.rebukeType, bandit: y.bandit })}`);
    ctx.expect(!!y.asked, "touché : la fenêtre de réaction propose la Rebuffade élémentaire");
    ctx.expect(y.target?.halved === true && y.lost === Math.floor(y.dealt / 2), `les dégâts de l'attaque sont divisés par deux, arrondi inférieur (${y.dealt} → ${y.lost})`);
    ctx.expect(!!y.typed, "la fenêtre du type de dégâts s'ouvre pour le Paladin");
    ctx.expect(y.rebukeType === "cold", `dégâts du type choisi, le froid (${y.rebukeType})`);
    const cha = await page("return canvas.tokens.get(args.t).actor.system.abilities.cha.mod;", { t: paladin.id });
    ctx.expect(y.rebukeTotal >= 2 + cha && y.rebukeTotal <= 20 + cha, `2d10 + Charisme (${y.rebukeTotal}, Charisme ${cha >= 0 ? "+" : ""}${cha})`);
    ctx.expect(y.bandit === y.rebukeTotal, `sauvegarde ratée : le Bandit perd tous les dégâts (${y.bandit} / ${y.rebukeTotal})`);
    const used = await usesOf();
    ctx.expect(used.spent === 1, `une utilisation dépensée (${used.spent}/${used.max})`);
    ctx.expect((await reactionLeft()) === 0, `la Réaction du Paladin est dépensée (${await reactionLeft()})`);
    const saveMsg = y.msgs.find(m => (m.type === "save") && (m.alias === "Bandit"));
    const saveDc = await page("const m = game.messages.get(args.id); return m?.rolls?.[0]?.options?.target ?? m?.system?.dc ?? null;", { id: saveMsg?.id ?? "x" });
    ctx.expect(saveDc === (await dc()), `le Bandit fait sa sauvegarde de Dextérité au DD de sort du Paladin (${saveDc} / ${await dc()})`);

    // The save made: half.
    await fresh();
    const made = await strike({ save: 20 });
    ctx.expect(!!made.asked && made.bandit === Math.floor(made.rebukeTotal / 2), `sauvegarde réussie : la moitié (${made.bandit} / ${made.rebukeTotal})`);

    // Resistant to the chosen type (fire): half of the damage on a failed save.
    await page("await canvas.tokens.get(args.t).actor.update({ 'system.traits.dr.value': ['fire'] });", { t: bandit.id });
    await fresh();
    const res = await strike({ save: 1, type: /Fire|Feu/i });
    ctx.expect(res.rebukeType === "fire" && res.bandit === Math.floor(res.rebukeTotal / 2), `le Bandit résiste au feu : la moitié (${res.bandit} / ${res.rebukeTotal} ${res.rebukeType})`);
    await page("await canvas.tokens.get(args.t).actor.update({ 'system.traits.dr.value': args.dr });", { t: bandit.id, dr: dr0 });

    // An ODD damage: halved and rounded down (the damage dice are not forced: strike again until a hit has an odd total, six tries at most).
    let odd = null;
    for ( let n = 0; (n < 6) && !odd; n++ ) {
      await fresh();
      const r = await strike({ save: 20 });
      ctx.expect(!!r.asked && r.lost === Math.floor(r.dealt / 2), `try ${n + 1}: ${r.dealt} halved is ${r.lost} (rounded down)`);
      if ( r.dealt % 2 === 1 ) odd = r;
    }
    ctx.expect(!!odd && odd.lost === (odd.dealt - 1) / 2, `an odd damage (${odd?.dealt}) loses ${odd?.lost}, rounded down`);

    // A critical hit: halved too.
    await fresh();
    const crit = await strike({ attack: 20, save: 1 });
    ctx.expect(!!crit.asked && crit.target?.halved === true && crit.lost === Math.floor(crit.dealt / 2), `coup critique : divisé par deux (${crit.dealt} → ${crit.lost})`);

    // Contraries.
    await fresh();
    const no = await strike({ pick: "no" });
    ctx.expect(!!no.asked && no.target?.halved !== true && no.lost === no.dealt && no.bandit === 0, `« non » : dégâts entiers (${no.dealt} → ${no.lost}), le Bandit indemne`);
    ctx.expect((await usesOf()).spent === 0 && (await reactionLeft()) === 1, "« non » : ni utilisation ni Réaction dépensée");

    await fresh();
    const miss = await strike({ attack: 1 });
    ctx.expect(!miss.asked, `attaque ratée : pas de question (${miss.asked?.title ?? "aucune"})`);

    await fresh();
    await setSpent((await usesOf()).max);
    const none = await strike({});
    ctx.expect(!none.asked, `plus d'utilisation : pas de question (${none.asked?.title ?? "aucune"})`);

    await fresh();
    const { combatantId, cap, ...turn } = await ctx.engine("budget", { tokenId: paladin.id });
    await ctx.call("run-script", { code: `await game.combats.get(args.c).combatants.get(args.cb).setFlag("dnd5e-combat", "turn", { ...args.turn, reaction: 0 });`, args: { c: ctx.ownCombat, cb: combatantId, turn } });
    const spentReaction = await reactionLeft();
    const noReaction = await strike({});
    ctx.expect((spentReaction === 0) && !noReaction.asked, `Réaction déjà dépensée (${spentReaction}) : pas de question (${noReaction.asked?.title ?? "aucune"})`);

    // Not an attack roll: the Mage casts Command (a saving throw) on the Paladin, who fails: no question.
    await fresh();
    const known = await openDialogs(ctx);
    await ctx.engine("rigD20", { face: 1, count: 1 });
    const u = await ctx.use({ tokenId: mage.id, itemId: command, consume: false, targetTokenIds: [paladin.id], usageConfig: { [MODULE_ID]: { autoReact: "ask" } } });
    const spell = await answerChoice(ctx, ASKED, () => null, { ms: 8000, known });
    await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
    ctx.expect(!spell, `une sauvegarde de sort n'est pas un jet d'attaque : pas de question (${spell?.title ?? "aucune"})`);
    // The GM places Command's effect a moment after the card settles; removing it at once misses it and leaves the Paladin « Command: Approach »
    // (no Bonus Action: the next scenario's Divine Smite is never offered). Wait for it, remove it, and prove it is gone.
    await pause(2500);
    await ctx.removeEffectsNamed(paladin, /^(Command|Injonction)/i).catch(() => {});
    await pause(500);
    const left = await page("return canvas.tokens.get(args.t).actor.effects.filter(e => /^(Command|Injonction)/i.test(e.name)).map(e => e.name);", { t: paladin.id });
    ctx.expect(!left.length, `Command's effect is not left on the Paladin (${left.join(", ") || "none"})`);

    // The uses: max(1, Charisma modifier) — Charisma 10 gives one.
    await page("await canvas.tokens.get(args.t).actor.update({ 'system.abilities.cha.value': 10 });", { t: paladin.id });
    await pause(800);
    ctx.expect((await usesOf()).max === 1, `Charisme 10 (modificateur 0) : une utilisation (${(await usesOf()).max})`);

    await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
    ctx.ownCombat = null;
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
