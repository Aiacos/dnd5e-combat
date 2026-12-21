/**
 * Heroes of Faerun F4, step 2: Group Recovery (`group-recovery`, premium module `dnd-heroes-faerun` 2.1.1), brick `afterItem`.
 * « Arène de test »: the Guerrier (raised to Fighter 7), allies Clerc and Paladin, hostile Mage and Bandit.
 * Terms: right after the Fighter's own Second Wind, a list of the ALLIES in the emanation is offered (none preticked), as many as the
 * Charisma modifier (at least one); each one chosen regains 1d4 + Fighter levels (a roll for each ally: the Core rolls a heal per target; the sheet's reading A, one shared roll, is not made); once per rest.
 *  - Second Wind: the list opens with the Clerc and the Paladin only (the hostile Mage is 40 feet away, the hostile Bandit 15 feet away: an enemy within range is not in the list either);
 *  - Charisma 10 (modifier 0): two ticked, one healed; Charisma 14 (modifier +2): two ticked, two healed, one 1d4 + 7 roll each;
 *  - the use is spent: a second Second Wind opens nothing; Tactical Mind (a Second Wind use spent on a check) opens nothing either (each « nothing » is
 *    read on the engine's own line « after <item>: N offer(s) asked », not on a delay);
 *  - the list closed with nobody ticked: nobody healed, the use is not spent;
 *  - the Clerc at 40 feet: absent from the list; Fighter 18 (60 feet): present.
 * Restores: levels, Charisma, lent items, positions, Hit Points.
 */
import { answerChoice, lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes } from "../lib/faerun-f3.mjs";
import { flushLog, offersSettled, whyNot } from "../lib/faerun-f4.mjs";

export default {
  name: "faerun F4 — Group Recovery: the list of allies after Second Wind (afterItem), Charisma limit, range, once per rest",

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

    await place(fighter, 0, 0); await place(cleric, 3, 0); await place(paladin, 3, 2); await place(mage, 8, 0); await place(bandit, 3, -2);
    await setLevel(7);
    await pause(1000);
    const recovery = (await lend(ctx, fighter, HOF("hofPdkGroupRecov"))).itemId;
    const usesSpent = () => page(`return canvas.tokens.get(args.t).actor.items.get(args.i).system.uses.spent;`, { t: fighter.id, i: recovery });
    const setSpent = n => page(`await canvas.tokens.get(args.t).actor.items.get(args.i).update({ "system.uses.spent": args.n }); return true;`, { t: fighter.id, i: recovery, n });
    const hpOf = async t => ctx.hp(t);

    /** The creature names of a list's text, in the order of its rows (each row ends with « enemy » or « ally or neutral »). */
    const namesOf = d => {
      const text = String(d.content ?? d.text ?? "").replace(/\s+/g, " ");
      const rest = text.slice(Math.max(text.lastIndexOf("first ticked."), text.lastIndexOf("reaches.")) + 1).replace(/^[^A-Z]*first ticked\.|^\.?/, "");
      return [...rest.matchAll(/(\S+(?: \S+)*?) (?:enemy|ally or neutral)(?= |$)/g)].map(m => m[1].replace(/^.*ticked\.\s*/, "").trim());
    };
    /** Second Wind by the Guerrier; the list that opens is answered by `tick(names)` (the names to tick), or closed when it gives null. */
    const secondWind = async (tick, { ms=12000 }={}) => {
      const since = await ctx.lastMessageId();
      await ctx.use({ tokenId: fighter.id, identifier: "second-wind", consume: false });
      let names = null;
      const asked = await answerChoice(ctx, /Group Recovery|Récupération de groupe/i, (buttons, d) => {
        names = namesOf(d);
        const ticks = tick(names);
        if ( !ticks ) return null;
        return { fields: Object.fromEntries(ticks.map(n => [`pick${names.indexOf(n)}`, true])), button: "ok" };
      }, { ms });
      await pause(2500);
      return { since, asked, names };
    };
    /** Rolls the heal of Group Recovery's card (the card is clicked, as the player would) and waits for the heals to land. */
    const rollRecoveryCard = async () => {
      const id = await page(`return game.messages.contents.filter(m => (m.type === "usage") && (m.getAssociatedItem?.()?.id === args.i)).pop()?.id ?? null;`, { i: recovery });
      if ( !id ) return null;
      await ctx.engine("rollCard", { messageId: id });
      await ctx.settle(id, { timeoutMs: 30000 }).catch(() => null);
      await pause(2500);
      return id;
    };
    const setLow = async () => { for ( const t of [cleric, paladin] ) await ctx.setHp(t, 1); };

    await setLevel(7);
    // 1. Charisma 10 (modifier 0): at most one. Both ticked, one healed.
    await setCha(10); await setLow(); await setSpent(0);
    let r = await secondWind(names => names.filter(n => ["Clerc", "Paladin"].includes(n)));
    ctx.expect(!!r.asked, "Second Wind: the list of allies opens");
    ctx.log(`rows: ${JSON.stringify(r.names)}`);
    ctx.expect(r.names?.includes("Clerc") && r.names.includes("Paladin"), "the Clerc and the Paladin (within 30 feet) are in the list");
    ctx.expect(!r.names?.includes("Mage"), "the Mage (40 feet away) is not in the list");
    ctx.expect(!r.names?.includes("Bandit"), "the Bandit (an enemy 15 feet away, inside the emanation) is not in the list: allies only");
    ctx.expect(/At most 1 creature|Au plus 1/.test(r.asked?.text ?? ""), `Charisma 10: the list says at most 1 (${(r.asked?.text ?? "").match(/At most \d+[^.]*/)?.[0] ?? "?"})`);
    const card = await rollRecoveryCard();
    ctx.expect(!!card, "Group Recovery's card is there");
    let hps = [await hpOf(cleric), await hpOf(paladin)];
    ctx.log(`hp after: ${JSON.stringify(hps)}; spent: ${await usesSpent()}`);
    ctx.expect(hps.filter(h => h > 1).length === 1, `Charisma 10: one of the two ticked allies is healed (${JSON.stringify(hps)})`);
    ctx.expect((await usesSpent()) === 1, "Group Recovery is spent (1 of 1)");

    // 2. Spent: a second Second Wind opens nothing.
    await flushLog(ctx);
    r = await secondWind(() => null, { ms: 2500 });
    let settled = await offersSettled(ctx, /Second Wind|Second souffle/i);
    ctx.expect(settled !== null, `the engine settled the second Second Wind (${settled} offer asked; ${JSON.stringify(await whyNot(ctx))})`);
    ctx.expect(!r.asked, "Group Recovery spent: a second Second Wind opens no list");

    // 3. Charisma 14 (modifier +2): two ticked, two healed, the same total (one roll).
    await setCha(14); await setLow(); await setSpent(0);
    const since3 = await ctx.lastMessageId();
    r = await secondWind(names => names.filter(n => ["Clerc", "Paladin"].includes(n)));
    ctx.expect(/At most 2/.test(r.asked?.text ?? ""), `Charisma 14: the list says at most 2 (${(r.asked?.text ?? "").match(/At most \d+[^.]*/)?.[0] ?? "?"})`);
    await rollRecoveryCard();
    hps = [await hpOf(cleric), await hpOf(paladin)];
    const d4 = await page(`const all = game.messages.contents; const from = all.findIndex(m => m.id === args.since); return all.slice(from + 1).filter(m => m.rolls.some(r => r.dice.some(d => d.faces === 4))).map(m => m.type + '|' + m.rolls.map(r => r.formula + '=' + r.total).join(',') + '|' + m.speaker?.alias + '|' + m.flavor);`, { since: since3 });
    ctx.log(`d4 messages: ${JSON.stringify(d4)}`);
    // Reading B of the sheet, as played: the Core rolls a heal for each target of an activity (not one shared total). Reading A (one roll) would need the
    // heal engine to share a roll, a shared change: reported, not made here.
    ctx.expect(d4.length === 2, `a 1d4 + 7 roll for each ally healed (${d4.length} roll card(s))`);
    ctx.expect(hps.every(h => (h >= 9) && (h <= 12)), `Charisma 14: both allies healed 1d4 + 7 (${JSON.stringify(hps)})`);

    // 4. The list closed with nobody ticked: nobody healed, the use is not spent.
    await setLow(); await setSpent(0);
    r = await secondWind(() => []);
    await pause(1500);
    hps = [await hpOf(cleric), await hpOf(paladin)];
    ctx.expect(!!r.asked && hps.every(h => h === 1) && ((await usesSpent()) === 0), `nobody ticked: nobody healed, the use is not spent (${JSON.stringify(hps)}, spent ${await usesSpent()})`);

    // 5. Tactical Mind (a Second Wind use spent on a check, no healing): no list.
    const tacticalUuid = await page(`const pack = game.packs.get("dnd-players-handbook.classes"); const index = await pack.getIndex({ fields: ["system.identifier"] }); return index.find(e => e.system?.identifier === "tactical-mind")?.uuid ?? null;`);
    if ( ctx.expect(!!tacticalUuid, "Tactical Mind found in the Player's Handbook") ) {
      await lend(ctx, fighter, tacticalUuid);
      await setSpent(0);
      await flushLog(ctx);
      const used = await ctx.use({ tokenId: fighter.id, identifier: "tactical-mind", consume: false }).catch(err => ({ error: err.message }));
      ctx.expect(!!used?.usageMessageId, `Tactical Mind is used (${used?.error ?? "card made"})`);
      settled = await offersSettled(ctx, /Tactical Mind|Esprit tactique/i);
      ctx.expect(settled === 0, `Tactical Mind (another item than Second Wind): no offer asked (${settled})`);
      const asked = await answerChoice(ctx, /Group Recovery|Récupération de groupe/i, () => null, { ms: 1500 });
      ctx.expect(!asked, "Tactical Mind (another use of Second Wind): no list");
    }

    // 6. Range: the Clerc at 40 feet is absent; Fighter 18 (60 feet): present.
    await place(cleric, 8, -2);
    await setLevel(7); await pause(800);
    r = await secondWind(() => null, { ms: 12000 });
    ctx.expect(!!r.asked && !r.names.includes("Clerc") && r.names.includes("Paladin"), `Clerc at 40 feet: absent, the Paladin there (${JSON.stringify(r.names)})`);
    await setLevel(18); await pause(800);
    r = await secondWind(() => null, { ms: 12000 });
    ctx.expect(!!r.asked && r.names.includes("Clerc"), `Fighter 18 (60 feet): the Clerc at 40 feet is in the list (${JSON.stringify(r.names)})`);
  }
};
