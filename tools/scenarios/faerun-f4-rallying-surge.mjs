/**
 * Heroes of Faerun F4, step 3: Rallying Surge (`rallying-surge`, premium module `dnd-heroes-faerun` 2.1.1), the Commander's Strike way.
 * « Arène de test »: the Guerrier (raised to Fighter 10, Charisma 14), allies Clerc and Paladin, hostile Bandit (next to the Clerc) and Mage.
 * Terms played: right after the Fighter's Action Surge a list of the ALLIES in the emanation (30 feet) opens, as many as the Charisma modifier;
 * each ally chosen that still has a Reaction gets an attack by that Reaction until the end of the Fighter's turn. PARTIEL: "immediately" is not
 * held, and the move option of the text is not ported.
 *  - Action Surge: the list holds the Clerc and the Paladin only (the Mage at 40 feet and the hostile Bandit inside the emanation are not in it);
 *    another item (Second Wind) opens nothing (read on the engine's own line);
 *  - both chosen: both get the order (budget, card); the Clerc's attack is paid by its Reaction (strict: Reaction 1 to 0, Action untouched, order
 *    spent), a second attack of the Clerc is not paid by a Reaction again; the Paladin does not attack, and on the next creature's turn
 *    (the Fighter's turn ended) its attack is not paid by its Reaction either (the mark lapsed);
 *  - round 2: the Paladin has no Reaction left: chosen, it is not ordered (said on the engine's line, absent from the card).
 * Restores: levels, Charisma, lent items, positions, Hit Points, the combat.
 */
import { answerChoice, lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes, combatWith } from "../lib/faerun-f3.mjs";
import { flushLog, offersSettled, whyNot } from "../lib/faerun-f4.mjs";

export default {
  name: "faerun F4 — Rallying Surge: the allies' attack by Reaction after Action Surge (afterItem, strikes), Reaction strictly spent, lapse, no Reaction",

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const { tokens } = await ctx.scene();
    if ( ["Guerrier", "Clerc", "Paladin", "Mage", "Bandit"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Guerrier, Clerc, Paladin, Mage, Bandit required: not applicable"); return; }
    const fighter = await ctx.token("Guerrier"); const cleric = await ctx.token("Clerc"); const paladin = await ctx.token("Paladin");
    const mage = await ctx.token("Mage"); const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const page = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    const all = [fighter, cleric, paladin, mage, bandit];
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
    for ( const t of all ) ctx.restore(async () => { const h = homes.get(t.id); await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {}); await ctx.setHp(t, h.hp).catch(() => {}); });
    const home = homes.get(fighter.id);
    const place = (t, dx, dy) => ctx.call("move-token", { tokenId: t.id, x: home.x + (dx * grid), y: home.y + (dy * grid), elevation: 0 });
    const actor = await ctx.call("get-actor", { actorId: fighter.actorId });
    const cls = (actor.items ?? []).find(i => (i.type === "class") && (i.system?.identifier === "fighter"));
    if ( !ctx.expect(!!cls, "the Guerrier has a Fighter class") ) return;
    const setLevel = n => ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData: { "system.levels": n }, match: { path: "_id", value: cls._id } });
    ctx.restore(() => setLevel(cls.system.levels).catch(() => {}));
    const chaBefore = await page(`return canvas.tokens.get(args.t).actor._source.system.abilities.cha.value;`, { t: fighter.id });
    const setCha = v => page(`await canvas.tokens.get(args.t).actor.update({ "system.abilities.cha.value": args.v }); return true;`, { t: fighter.id, v });
    ctx.restore(() => setCha(chaBefore));

    await place(fighter, 0, 0); await place(cleric, 3, 0); await place(paladin, 3, 2); await place(mage, 8, 0); await place(bandit, 4, 0);
    await setLevel(10); await setCha(14);
    await pause(1000);
    // The emanation's radius is read from Group Recovery's scale (`@scale.group-recovery.range`): a Banneret has both features.
    await lend(ctx, fighter, HOF("hofPdkGroupRecov"));
    const rally = (await lend(ctx, fighter, HOF("hofPdkRallyingSu"))).itemId;
    const surgeUuid = await page(`const pack = game.packs.get("dnd-players-handbook.classes"); const index = await pack.getIndex({ fields: ["system.identifier"] }); return index.find(e => e.system?.identifier === "action-surge")?.uuid ?? null;`);
    const windUuid = await page(`const pack = game.packs.get("dnd-players-handbook.classes"); const index = await pack.getIndex({ fields: ["system.identifier"] }); return index.find(e => e.system?.identifier === "second-wind")?.uuid ?? null;`);
    if ( !ctx.expect(!!surgeUuid && !!windUuid, "Action Surge and Second Wind found in the Player's Handbook") ) return;
    const surge = (await lend(ctx, fighter, surgeUuid)).itemId;
    await lend(ctx, fighter, windUuid);
    const surgeSpent = n => page(`await canvas.tokens.get(args.t).actor.items.get(args.i).update({ "system.uses.spent": args.n }); return true;`, { t: fighter.id, i: surge, n });

    const clericActor = await ctx.call("get-actor", { actorId: cleric.actorId });
    const weapon = (clericActor.items ?? []).find(i => (i.type === "weapon") && i.system?.equipped
      && Object.values(i.system?.activities ?? {}).some(a => (a.type === "attack") && (a.attack?.type?.value === "melee")));
    if ( !ctx.expect(!!weapon, `the Clerc has an equipped melee weapon (${weapon?.name})`) ) return;
    const paladinActor = await ctx.call("get-actor", { actorId: paladin.actorId });
    const paladinWeapon = (paladinActor.items ?? []).find(i => (i.type === "weapon") && i.system?.equipped
      && Object.values(i.system?.activities ?? {}).some(a => (a.type === "attack") && (a.attack?.type?.value === "melee")));
    if ( !ctx.expect(!!paladinWeapon, `the Paladin has an equipped melee weapon (${paladinWeapon?.name})`) ) return;

    const { turnOf, budgetOf } = await combatWith(ctx, [[fighter, 20], [cleric, 15], [paladin, 10], [bandit, 5], [mage, 3]]);
    ctx.expect(await turnOf(fighter), "the Guerrier's turn");
    const spendReaction = async t => {
      const { combatantId, cap, ...turn } = await ctx.engine("budget", { tokenId: t.id });
      await ctx.call("run-script", { code: `await game.combats.get(args.c).combatants.get(args.cb).setFlag("dnd5e-combat", "turn", { ...args.turn, reaction: 0 });`, args: { c: ctx.ownCombat, cb: combatantId, turn } });
    };

    const namesOf = d => {
      const text = String(d.content ?? d.text ?? "").replace(/\s+/g, " ");
      const rest = text.slice(Math.max(text.lastIndexOf("first ticked."), text.lastIndexOf("reaches.")) + 1).replace(/^[^A-Z]*first ticked\.|^\.?/, "");
      return [...rest.matchAll(/(\S+(?: \S+)*?) (?:enemy|ally or neutral)(?= |$)/g)].map(m => m[1].replace(/^.*ticked\.\s*/, "").trim());
    };
    /** Action Surge by the Guerrier; the list that opens is answered by `tick(names)`. */
    const actionSurge = async tick => {
      await flushLog(ctx);
      await ctx.use({ tokenId: fighter.id, itemId: surge, consume: false });
      let names = null;
      const asked = await answerChoice(ctx, /Rallying Surge|Sursaut de ralliement/i, (buttons, d) => {
        names = namesOf(d);
        const ticks = tick(names);
        if ( !ticks ) return null;
        return { fields: Object.fromEntries(ticks.map(n => [`pick${names.indexOf(n)}`, true])), button: "ok" };
      }, { ms: 15000 });
      if ( !asked ) {
        const open = (await ctx.call("list-dialogs", { dialogsOnly: true, details: true }).catch(() => null))?.windows ?? [];
        ctx.log(`no list seen; windows open: ${JSON.stringify(open.map(w => [w.title, String(w.content ?? w.text ?? "").slice(0, 120)]))}; log: ${JSON.stringify((await ctx.engineLog()).slice(-6))}`);
      }
      const settled = await offersSettled(ctx, /Action Surge|Fougue/i);
      return { asked, names, settled };
    };
    const reactionLines = async name => (await ctx.engineLog()).filter(l => new RegExp(`${name}: reaction \\(`).test(l)).length;
    const strike = async (t, w, name) => {
      const b0 = await ctx.engine("budget", { tokenId: t.id });
      const a = await ctx.use({ tokenId: t.id, itemId: w._id, activityType: "attack", targetTokenIds: [bandit.id] });
      await ctx.settle(a.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(2000);
      return { before: b0, after: await ctx.engine("budget", { tokenId: t.id }) };
    };
    /** An attack that the engine refuses: its window is closed, whatever it says; rends the budget after. */
    const refusedStrike = async (t, w) => {
      const p = ctx.use({ tokenId: t.id, itemId: w._id, activityType: "attack", targetTokenIds: [bandit.id] }).catch(() => null);
      const window = await answerChoice(ctx, /./, null, { ms: 5000 });
      await Promise.race([p, pause(5000)]);
      await pause(1500);
      return { window, budget: await ctx.engine("budget", { tokenId: t.id }) };
    };

    // 1. Round 1: Action Surge, the list, both allies chosen.
    await surgeSpent(0);
    let r = await actionSurge(names => names.filter(n => ["Clerc", "Paladin"].includes(n)));
    ctx.expect(!!r.asked, `Action Surge: the list of allies opens (${JSON.stringify(await whyNot(ctx))})`);
    ctx.log(`rows: ${JSON.stringify(r.names)}`);
    ctx.expect(r.names?.includes("Clerc") && r.names.includes("Paladin"), "the Clerc and the Paladin (within 30 feet) are in the list");
    ctx.expect(!r.names?.includes("Mage"), "the Mage (40 feet away) is not in the list");
    ctx.expect(!r.names?.includes("Bandit"), "the Bandit (an enemy 20 feet away, inside the emanation) is not in the list: allies only");
    ctx.expect(!r.names?.includes("Guerrier"), "the Fighter himself is not in the list");
    ctx.expect(/At most 2/.test(r.asked?.text ?? ""), `Charisma 14: the list says at most 2 (${(r.asked?.text ?? "").match(/At most \d+[^.]*/)?.[0] ?? "?"})`);
    ctx.expect(r.settled === 1, `one offer asked and settled (${r.settled})`);
    await pause(2500);
    const cardTexts = await page(`return game.messages.contents.slice(-8).filter(m => m.flags?.["dnd5e-combat"]?.orderedStrikes).map(m => m.flags["dnd5e-combat"].orderedStrikes);`);
    ctx.expect(JSON.stringify(cardTexts?.[0] ?? []) === JSON.stringify(["Clerc", "Paladin"]), `the card names the Clerc and the Paladin (${JSON.stringify(cardTexts)})`);
    let clericBudget = await ctx.engine("budget", { tokenId: cleric.id });
    let paladinBudget = await ctx.engine("budget", { tokenId: paladin.id });
    ctx.expect(!!clericBudget?.commanded && !!paladinBudget?.commanded, `both allies carry the order (${JSON.stringify([clericBudget?.commanded?.turn, paladinBudget?.commanded?.turn])})`);
    ctx.expect(clericBudget?.reaction === 1 && paladinBudget?.reaction === 1, "the Reactions are still there: nothing is spent by the order");

    // 2. The Clerc's attack is paid by its Reaction, strictly; a second one is not.
    await flushLog(ctx);
    const first = await strike(cleric, weapon);
    ctx.log(`clerc: ${JSON.stringify({ before: [first.before?.action, first.before?.reaction], after: [first.after?.action, first.after?.reaction] })}`);
    ctx.expect(first.before.reaction === 1 && first.after.reaction === 0, `the Clerc's attack is paid by its Reaction (${first.before.reaction} to ${first.after.reaction})`);
    ctx.expect(first.after.action === first.before.action, `its Action is untouched (${first.before.action} to ${first.after.action})`);
    ctx.expect(!first.after.commanded, "the order is spent by the attack");
    ctx.expect((await reactionLines("Clerc")) === 1, `the engine paid one Reaction for the Clerc (${await reactionLines("Clerc")} line)`);
    const second = await refusedStrike(cleric, weapon);
    ctx.expect(second.budget.reaction === 0 && !second.budget.commanded, `a second attack of the Clerc is not ordered again (Reaction ${second.budget.reaction})`);
    ctx.expect((await reactionLines("Clerc")) === 1, `no second Reaction paid for the Clerc (${await reactionLines("Clerc")} line)`);
    if ( second.window ) ctx.log(`second attack: the engine said « ${second.window.title} »`);

    // 3. The mark lapses with the Fighter's turn: the Paladin did not attack, its attack on the Clerc's turn is not paid by its Reaction.
    await ctx.nextTurn(); await pause(2500);
    paladinBudget = await ctx.engine("budget", { tokenId: paladin.id });
    ctx.log(`paladin budget after the Fighter's turn: ${JSON.stringify({ commanded: paladinBudget?.commanded ?? null, reaction: paladinBudget?.reaction })}`);
    await flushLog(ctx);
    const late = await refusedStrike(paladin, paladinWeapon);
    ctx.expect(late.budget.reaction === 1, `after the Fighter's turn the Paladin's attack is not paid by its Reaction (Reaction ${late.budget.reaction})`);
    ctx.expect((await reactionLines("Paladin")) === 0, `no Reaction paid for the Paladin (${await reactionLines("Paladin")} line)`);

    // 4. Round 2: the Paladin has no Reaction left, it is chosen and not ordered. Another item opens nothing.
    ctx.expect(await turnOf(fighter), "round 2: the Guerrier's turn");
    await spendReaction(paladin);
    await surgeSpent(0);
    await flushLog(ctx);
    await ctx.use({ tokenId: fighter.id, identifier: "second-wind", consume: false });
    // Group Recovery (the same Banneret) answers Second Wind: its own list is closed; Rallying Surge must not ask anything.
    const recovery = await answerChoice(ctx, /Group Recovery|Récupération de groupe/i, null, { ms: 15000 });
    const wind = await offersSettled(ctx, /Second Wind|Second souffle/i);
    const rallyOnWind = await answerChoice(ctx, /Rallying Surge|Sursaut de ralliement/i, null, { ms: 1500 });
    ctx.expect(wind === 1 && !!recovery && !rallyOnWind, `Second Wind (another item): only Group Recovery asks, Rallying Surge does not (${wind} offer, Group Recovery ${!!recovery}, Rallying Surge ${!!rallyOnWind})`);
    r = await actionSurge(names => names.filter(n => ["Clerc", "Paladin"].includes(n)));
    ctx.expect(!!r.asked, "round 2: Action Surge opens the list");
    await pause(2500);
    clericBudget = await ctx.engine("budget", { tokenId: cleric.id });
    paladinBudget = await ctx.engine("budget", { tokenId: paladin.id });
    ctx.expect(!!clericBudget?.commanded, "round 2: the Clerc carries the order");
    // The round 1 order lapsed with its turn but stays written in the budget until the ally's own turn: only the turn it was given in counts.
    ctx.expect((paladinBudget?.commanded?.turn !== clericBudget?.commanded?.turn) && (paladinBudget?.reaction === 0),
      `round 2: the Paladin, with no Reaction left, is not ordered this turn (${JSON.stringify(paladinBudget?.commanded?.turn ?? null)} against the Clerc's ${clericBudget?.commanded?.turn})`);
    const said = (await ctx.engineLog()).filter(l => /Paladin has no Reaction left, not ordered/.test(l)).length;
    ctx.expect(said === 1, `the engine says so (${said} line)`);
    const lastCard = await page(`return game.messages.contents.slice(-8).filter(m => m.flags?.["dnd5e-combat"]?.orderedStrikes).pop()?.flags["dnd5e-combat"].orderedStrikes ?? null;`);
    ctx.expect(JSON.stringify(lastCard) === JSON.stringify(["Clerc"]), `the card names the Clerc alone (${JSON.stringify(lastCard)})`);
  }
};
