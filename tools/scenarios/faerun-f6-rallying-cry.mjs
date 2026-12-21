/**
 * Heroes of Faerun F6, brick A: Rallying Cry (`purple-dragon-rook`, premium module `dnd-heroes-faerun` 2.1.1), `atInitiative` and `pickTargets.sees`.
 * « Arène de test »: the Guerrier carries the feat; allies Clerc and Paladin (characters), hostile Bandit and Mage.
 * Terms (reading Q2 = A: the bearer is not in the list; the user's decision of 2026-12-17: the use is ASKED, never applied):
 *  - the Guerrier's FIRST Initiative: the list of the creatures he sees within 30 feet opens (the Clerc, the Paladin, the Bandit; not the Mage at 40
 *    feet, not himself), none preticked; ticked characters receive Heroic Inspiration, the Bandit (an NPC: no such field) receives nothing; the use is spent;
 *  - another creature's Initiative: nothing is offered (the Clerc rolls first: the engine's first « offered » line is the Guerrier's);
 *  - the Initiative rolled a second time in the same combat: no offer (said on the engine's line); no use left: no offer; Incapacitated: no offer;
 *  - the list closed with nobody ticked: nothing given, the use is not spent;
 *  - already inspired: nothing more (said on the engine's line); the list is capped at the proficiency bonus (level 4: two, level 7: three);
 *  - the creature behind a wall is not in the list; an Invisible one is not in the list.
 * Restores: levels, uses, Inspiration, statuses, wall, positions, combat.
 */
import { answerChoice, lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes } from "../lib/faerun-f3.mjs";
import { clearLog, waitLine, linesLike } from "../lib/faerun-f6.mjs";

const CRY = /Rallying Cry|Purple Dragon Rook/i;

export default {
  name: "faerun F6 A — Rallying Cry: the list of creatures seen at the first Initiative (atInitiative), Heroic Inspiration given by the GM",

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const { tokens } = await ctx.scene();
    if ( ["Guerrier", "Clerc", "Paladin", "Mage", "Bandit"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Guerrier, Clerc, Paladin, Mage, Bandit required: not applicable"); return; }
    const rook = await ctx.token("Guerrier"); const cleric = await ctx.token("Clerc"); const paladin = await ctx.token("Paladin");
    const mage = await ctx.token("Mage"); const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const page = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    const all = [rook, cleric, paladin, mage, bandit];
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, await ctx.position(t));
    for ( const t of all ) ctx.restore(async () => { const h = homes.get(t.id); await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {}); });
    const home = homes.get(rook.id);
    const place = (t, dx, dy) => ctx.call("move-token", { tokenId: t.id, x: home.x + (dx * grid), y: home.y + (dy * grid), elevation: 0 });
    const types = await page(`return args.ids.map(id => canvas.tokens.get(id).actor.type);`, { ids: [rook, cleric, paladin, bandit].map(t => t.id) });
    ctx.expect(types[1] === "character" && types[2] === "character", `the Clerc and the Paladin are characters (${JSON.stringify(types)})`);

    const actor = await ctx.call("get-actor", { actorId: rook.actorId });
    const cls = (actor.items ?? []).find(i => (i.type === "class") && (i.system?.identifier === "fighter"));
    if ( !ctx.expect(!!cls, "the Guerrier has a Fighter class") ) return;
    const setLevel = n => ctx.call("upsert-actor-item", { actorId: rook.actorId, itemData: { "system.levels": n }, match: { path: "_id", value: cls._id } });
    ctx.restore(() => setLevel(cls.system.levels).catch(() => {}));
    await setLevel(7);
    const proficiency = () => page(`return canvas.tokens.get(args.t).actor.system.attributes.prof;`, { t: rook.id });

    const cry = (await lend(ctx, rook, HOF("hofPurpleDragonR"))).itemId;
    const identifier = await page(`return canvas.tokens.get(args.t).actor.items.get(args.i).system.identifier;`, { t: rook.id, i: cry });
    ctx.expect(identifier === "purple-dragon-rook", `the lent feat reads as purple-dragon-rook (${identifier})`);
    const spent = () => page(`return canvas.tokens.get(args.t).actor.items.get(args.i).system.uses.spent;`, { t: rook.id, i: cry });
    const setSpent = n => page(`await canvas.tokens.get(args.t).actor.items.get(args.i).update({ "system.uses.spent": args.n }); return true;`, { t: rook.id, i: cry, n });
    const inspired = t => page(`return !!canvas.tokens.get(args.t).actor.system.attributes.inspiration;`, { t: t.id });
    const setInspired = (t, v) => page(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.inspiration": args.v }); return true;`, { t: t.id, v });
    const status = (t, id, on) => page(`await canvas.tokens.get(args.t).actor.toggleStatusEffect(args.id, { active: args.on }); return true;`, { t: t.id, id, on });
    for ( const t of [cleric, paladin] ) { const was = await inspired(t); ctx.restore(() => setInspired(t, was).catch(() => {})); }
    for ( const t of [rook, cleric, paladin] ) for ( const s of ["stunned", "invisible"] ) ctx.restore(() => status(t, s, false).catch(() => {}));
    const usedBefore = await spent();
    ctx.restore(() => setSpent(usedBefore).catch(() => {}));

    /** The creature names of a list: the label of each tick box ends with « enemy » or « ally or neutral ». */
    const namesOf = d => (d.fields ?? []).filter(f => /^pick\d+$/.test(f.name ?? "")).map(f => String(f.label ?? "").replace(/ (enemy|ally or neutral)$/, "").trim());
    /** A new combat of these tokens; rends the id of each combatant. */
    const fight = async tokensIn => {
      await ctx.endCombat();
      await ctx.startCombat(tokensIn);
      await pause(1200);
      return page(`return Object.fromEntries(game.combats.get(args.cid).combatants.map(x => [x.tokenId, x.id]));`, { cid: ctx.ownCombat });
    };
    const setInitiative = (ids, t, value) => ctx.call("set-initiative", { combatantId: ids[t.id], value, combatId: ctx.ownCombat });
    /**
     * The Guerrier's Initiative is set; the list that opens is answered by `tick(names)` (the names to tick), or closed when it gives null.
     * Rends the list (`asked`, `names`), the engine's closing line and what it gave.
     */
    const rollRook = async (ids, tick, { ms=15000 }={}) => {
      await clearLog(ctx);
      const before = (await page(`return game.messages.filter(m => m.type === "usage" && m.getAssociatedItem?.()?.id === args.i).length;`, { i: cry }));
      await setInitiative(ids, rook, 18);
      let names = null;
      const asked = await answerChoice(ctx, CRY, (buttons, d) => {
        names = namesOf(d);
        const ticks = tick(names);
        if ( !ticks ) return null;
        return { fields: Object.fromEntries(ticks.map(n => [`pick${names.indexOf(n)}`, true])), button: "ok" };
      }, { ms });
      const settled = await waitLine(ctx, /Initiative offer settled/, { ms: 20000 });
      const cards = (await page(`return game.messages.filter(m => m.type === "usage" && m.getAssociatedItem?.()?.id === args.i).length;`, { i: cry })) - before;
      return { asked, names, settled, cards };
    };
    const reset = async () => { await setSpent(0); for ( const t of [cleric, paladin] ) await setInspired(t, false); };

    await place(rook, 0, 0); await place(cleric, 3, 0); await place(paladin, 3, 2); await place(bandit, 5, 0); await place(mage, 8, 0);
    await pause(1200);

    // ---- The first Initiative: the list, the ticked characters inspired, the use spent -------------------------------------------------
    await reset();
    let ids = await fight([rook, cleric, paladin, bandit, mage]);
    await setInitiative(ids, cleric, 12);   // another creature's Initiative first: it offers nothing
    await pause(1500);
    ctx.expect((await linesLike(ctx, /offered at Initiative to/)).length === 0, "the Clerc's Initiative offers nothing");
    let r = await rollRook(ids, names => names.filter(n => ["Clerc", "Paladin", "Bandit"].includes(n)));
    ctx.log(`rows: ${JSON.stringify(r.names)}; ${r.settled}`);
    ctx.expect(!!r.asked, "the Guerrier's first Initiative: the list opens");
    ctx.expect(r.names?.includes("Clerc") && r.names.includes("Paladin") && r.names.includes("Bandit"), "the Clerc, the Paladin (15 feet) and the Bandit (25 feet) are in the list");
    ctx.expect(!r.names?.includes("Mage"), "the Mage (40 feet away) is not in the list");
    ctx.expect(!r.names?.includes("Guerrier"), "the Guerrier himself is not in the list (reading Q2 = A)");
    const prof = await proficiency();
    ctx.expect(new RegExp(`At most ${prof} creature`).test(r.asked?.text ?? ""), `the list says at most ${prof} (his proficiency bonus): ${(r.asked?.text ?? "").match(/At most \d+[^.]*/)?.[0] ?? "?"}`);
    ctx.expect(/\(\w+, 2 given\)|2 given/.test(r.settled ?? ""), `the engine says it settled the offer, two given (${r.settled})`);
    ctx.expect((await inspired(cleric)) && (await inspired(paladin)), "the Clerc and the Paladin have Heroic Inspiration");
    ctx.expect((await spent()) === 1, `the use is spent (${await spent()} of 1)`);
    ctx.expect(r.cards === 1, `one usage card of Rallying Cry (${r.cards})`);
    const offered = await linesLike(ctx, /offered at Initiative to/);
    ctx.expect(offered.length === 1 && /Guerrier/.test(offered[0]), `exactly one offer was asked, to the Guerrier (${offered.length})`);
    ctx.expect((await linesLike(ctx, /Heroic Inspiration not given to Bandit/)).length === 1, "the Bandit, an NPC, receives nothing (the engine says so)");

    // ---- The Initiative a second time in the same combat: no offer ----------------------------------------------------------------------
    await reset();
    await clearLog(ctx);
    await setInitiative(ids, rook, 9);
    const later = await waitLine(ctx, /not the first Initiative of Guerrier/, { ms: 10000 });
    ctx.expect(!!later, `a second Initiative of the same combat: the engine says nothing is offered (${later ?? "no line"})`);
    ctx.expect((await linesLike(ctx, /offered at Initiative to/)).length === 0 && (await spent()) === 0, "... no list, the use is left");

    // ---- No use left ------------------------------------------------------------------------------------------------------------------
    await setSpent(1);
    ids = await fight([rook, cleric, paladin]);
    await clearLog(ctx);
    await setInitiative(ids, rook, 18);
    const none = await waitLine(ctx, /not offered at Initiative \(no use left/, { ms: 10000 });
    ctx.expect(!!none, `no use left: the engine says nothing is offered (${none ?? "no line"})`);
    ctx.expect((await spent()) === 1 && !(await inspired(cleric)), "... nothing used, nobody inspired");

    // ---- Incapacitated -----------------------------------------------------------------------------------------------------------------
    await reset();
    await status(rook, "stunned", true);
    ids = await fight([rook, cleric, paladin]);
    await clearLog(ctx);
    await setInitiative(ids, rook, 18);
    const stunned = await waitLine(ctx, /not offered at Initiative \(Guerrier is Incapacitated\)/, { ms: 10000 });
    ctx.expect(!!stunned, `Stunned: the engine says nothing is offered (${stunned ?? "no line"})`);
    ctx.expect((await spent()) === 0 && !(await inspired(cleric)), "... the use is left, nobody inspired");
    await status(rook, "stunned", false);

    // ---- The list closed: nobody, the use not spent ---------------------------------------------------------------------------------
    await reset();
    ids = await fight([rook, cleric, paladin]);
    r = await rollRook(ids, () => null);
    ctx.expect(!!r.asked && /not used, 0 given/.test(r.settled ?? ""), `the list closed: the engine says not used, none given (${r.settled})`);
    ctx.expect((await spent()) === 0 && !(await inspired(cleric)) && !(await inspired(paladin)), "... the use is not spent, nobody inspired");

    // ---- Already inspired: nothing more ----------------------------------------------------------------------------------------------
    await reset();
    await setInspired(cleric, true);
    ids = await fight([rook, cleric, paladin]);
    r = await rollRook(ids, names => names.filter(n => n === "Clerc"));
    ctx.expect(/\(used, 0 given\)/.test(r.settled ?? ""), `the Clerc already inspired: the activity was used, none given (${r.settled})`);
    ctx.expect((await linesLike(ctx, /Heroic Inspiration not given to Clerc/)).length === 1, "... and the engine says why");
    ctx.expect((await inspired(cleric)) && (await spent()) === 1, "... the Clerc keeps hers; the use was spent (the activity was used)");

    // ---- The limit: his proficiency bonus (level 4: +2) ------------------------------------------------------------------------------
    await setLevel(4);
    await reset();
    ids = await fight([rook, cleric, paladin, bandit]);
    r = await rollRook(ids, names => names.filter(n => ["Clerc", "Paladin", "Bandit"].includes(n)));
    const prof4 = await proficiency();
    ctx.expect(prof4 === 2 && /At most 2 creature/.test(r.asked?.text ?? ""), `level 4: proficiency ${prof4}, the list says at most 2`);
    const inspiredNow = [await inspired(cleric), await inspired(paladin)].filter(Boolean).length;
    ctx.expect(inspiredNow === 2, `level 4: two creatures at most (${inspiredNow} inspired characters; ${r.settled})`);
    await setLevel(7);

    // ---- What he sees: a wall, then an Invisible creature ------------------------------------------------------------------------------
    await place(paladin, -3, 0);
    const wall = await page(`const g = args.grid; const x = args.x - 0.5 * g;
      const [w] = await canvas.scene.createEmbeddedDocuments("Wall", [{ c: [x, args.y - 3 * g, x, args.y + 4 * g] }]); return w.id;`, { grid, x: home.x, y: home.y });
    ctx.restore(() => page(`await canvas.scene.deleteEmbeddedDocuments("Wall", [args.id]); return true;`, { id: wall }).catch(() => {}));
    await pause(1500);
    await reset();
    ids = await fight([rook, cleric, paladin]);
    r = await rollRook(ids, () => null);
    ctx.log(`rows behind a wall: ${JSON.stringify(r.names)}`);
    ctx.expect(!!r.asked && r.names.includes("Clerc") && !r.names.includes("Paladin"), `the Paladin behind a wall is not in the list, the Clerc is (${JSON.stringify(r.names)})`);
    await page(`await canvas.scene.deleteEmbeddedDocuments("Wall", [args.id]); return true;`, { id: wall });
    await pause(1200);
    await status(cleric, "invisible", true);
    await reset();
    ids = await fight([rook, cleric, paladin]);
    r = await rollRook(ids, () => null);
    ctx.log(`rows with an Invisible Clerc: ${JSON.stringify(r.names)}`);
    ctx.expect(!!r.asked && r.names.includes("Paladin") && !r.names.includes("Clerc"), `an Invisible creature is not in the list (${JSON.stringify(r.names)})`);
    await status(cleric, "invisible", false);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
