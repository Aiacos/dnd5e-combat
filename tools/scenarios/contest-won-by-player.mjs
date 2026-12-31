/**
 * ROL-143 on both sides: whoever wins a contest (content key `contest`), a player or the GM, the effect lands on the target, even when that
 * player does not own it. « Arène de test »; « claude player » owns the Magicien, not the Bandit nor the Zombi. The same cases are played on
 * the GM's page (control), then on the player's:
 *  1. the Chain (Athletics against DC 13), then the Rope (Sleight of Hand against DC 10): the Bandit is Bound and Restrained, once;
 *  2. a test item that opposes Insight to Deception, with `exclusive` (the shape of Insightful Fighting): won against the Bandit, it is
 *     marked; won against the Zombi, the Zombi is marked and the Bandit no longer is; lost against the Bandit, nothing changes.
 *  3. Player only, the GM's checks (§472): the request sent by hand with a lost card, or with a contest the GM won, places nothing.
 * Nothing is consumed: a Rope spends a use each time, the GM's part would leave none to the player (dnd5e then stops without a card).
 * The dice are forced. Put back: the items, the content, the effects, Inspiration, the targets.
 */
const CORE = "dnd5e-combat";
const QUERY = `${CORE}.contestWin`;
const GEAR = "Compendium.dnd5e.equipment24.Item.";
const TEST_ID = "test-exclusive-contest";
const TEST_ACTIVITY = "tstExclContest00";
const TEST_EFFECT = "tstExclContestE0";
const MARK = "Test: exclusive contest won";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const show = v => JSON.stringify(v);

/** On either page: the next d20s forced to `faces`, the item used on the target (not awaited), the contest's log lines and errors noted. */
const USE = `
  window.__dasContest?.stop();
  const seen = [], faces = [...args.faces], dice = CONFIG.Dice.randomUniform, write = console.log, error = console.error;
  CONFIG.Dice.randomUniform = () => { const f = faces.shift(); if ( !faces.length ) CONFIG.Dice.randomUniform = dice; return 1 - ((f - 0.5) / 20); };
  console.log = (...a) => { const t = a.map(String).join(" "); if ( / vs .* → |effect applied/.test(t) ) seen.push(t); return write.apply(console, a); };
  console.error = (...a) => { seen.push("ERROR " + a.map(x => x?.message ?? String(x)).join(" ")); return error.apply(console, a); };
  window.__dasContest = { seen, stop: () => { console.log = write; console.error = error; CONFIG.Dice.randomUniform = dice; delete window.__dasContest; } };
  const target = canvas.tokens.get(args.target);
  target.setTarget(true, { releaseOthers: true });
  game.actors.get(args.actor).items.get(args.item).system.activities.get(args.activity)
    .use({ consume: false, "${CORE}": { confirmed: true, autoReact: "none" } }, { configure: false }, {}).catch(e => seen.push("USE " + e.message));
  return { owner: target.actor.isOwner };`;
const SEEN = `const job = window.__dasContest; const seen = [...(job?.seen ?? [])]; job?.stop();
  const windows = [...foundry.applications.instances.values()].filter(a => a.rendered && a.options?.window?.frame).map(a => a.title);
  const notices = [...document.querySelectorAll("#notifications li")].map(li => li.textContent.trim());
  return { seen, ...(windows.length ? { windows } : {}), ...(notices.length ? { notices } : {}) };`;
const UNTARGET = `window.__dasContest?.stop(); for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false }); return true;`;

export default {
  name: "a contest won by a player binds a creature that is not theirs: Chain, Rope, opposed and exclusive; same as the GM",
  players: true,

  async run(ctx) {
    const { sceneId, tokens } = await ctx.scene();
    if ( !["Magicien", "Bandit", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Bandit, Zombi required: not applicable"); return; }
    const [mage, bandit, zombie] = [await ctx.token("Magicien"), await ctx.token("Bandit"), await ctx.token("Zombi")];
    const gm = async (code, args={}) => {
      const r = await ctx.call("run-script", { code, args, waitMs: 20000 });
      if ( r?.result === undefined ) throw new Error(`script: ${show(r).slice(0, 300)}`);
      return r.result;
    };
    const player = (code, args={}) => ctx.asPlayer(code, args);
    await player(`if ( canvas.scene?.id !== args.scene ) await game.scenes.get(args.scene).view(); return true;`, { scene: sceneId });

    // No Heroic Inspiration: no window after the die, it is another scenario's subject (heroic-before-verdict-contest).
    const was = await gm(`const a = game.actors.get(args.id); const w = !!a.system.attributes.inspiration; await a.update({ "system.attributes.inspiration": false }); return w;`, { id: mage.actorId });
    ctx.restore(() => gm(`await game.actors.get(args.id).update({ "system.attributes.inspiration": args.was }); return true;`, { id: mage.actorId, was }));
    const clean = async () => {
      for ( const t of [bandit, zombie] ) await ctx.removeEffectsNamed(t, new RegExp(`^(Bound|${MARK})$`));
      await ctx.removeStatusEffects(bandit, "restrained");
    };
    ctx.restore(clean);
    ctx.restore(() => gm(UNTARGET));
    ctx.restorePlayer(UNTARGET);

    const chain = await ctx.ensureItem(mage, `${GEAR}phbagChain000000`, { byUuid: true });
    const rope = await ctx.ensureItem(mage, `${GEAR}phbagRope0000000`, { byUuid: true });
    const { before } = await ctx.engine("overrideContent", { identifier: TEST_ID, entry: { contest: { skill: "ins", against: ["dec"], effect: TEST_EFFECT, exclusive: true } } });
    ctx.restore(() => ctx.engine("overrideContent", { identifier: TEST_ID, entry: before }));
    const test = await gm(`const [i] = await game.actors.get(args.actor).createEmbeddedDocuments("Item", [args.data], { keepEmbeddedIds: true }); return i.id;`, {
      actor: mage.actorId, data: { name: "Test: exclusive contest", type: "feat", img: "icons/svg/eye.svg",
        effects: [{ _id: TEST_EFFECT, name: MARK, img: "icons/svg/eye.svg", transfer: false }],
        system: { identifier: TEST_ID, activities: { [TEST_ACTIVITY]: { _id: TEST_ACTIVITY, type: "utility", name: "Contest",
          activation: { type: "bonus", value: 1 }, effects: [{ _id: TEST_EFFECT }], target: { affects: { type: "creature", count: "1" } } } } } } });
    ctx.restore(() => gm(`await game.actors.get(args.actor).items.get(args.id)?.delete(); return true;`, { actor: mage.actorId, id: test }));

    const named = async (token, name) => (await ctx.effects(token)).filter(e => e.name === name);
    /** One use, then its card; `until` is polled for 6 s (the effect comes after the card). */
    const use = async (label, on, { item, activity, target, faces, until=null }) => {
      const since = await ctx.lastMessageId();
      const { owner } = await on(USE, { actor: mage.actorId, item, activity, target: target.id, faces });
      let card = null;
      for ( const stop = Date.now() + 15000; !card && (Date.now() < stop); await pause(300) ) card = (await ctx.messagesSince(since)).find(m => m.flags?.[CORE]?.contest) ?? null;
      for ( const stop = Date.now() + (until ? 6000 : 2500); Date.now() < stop; await pause(400) ) if ( until && await until() ) break;
      ctx.log(`${label} (owner of ${target.name}: ${owner}): ${show(await on(SEEN))}`);
      return { owner, card, contest: card?.flags[CORE].contest ?? null };
    };
    const opposed = { item: test, activity: TEST_ACTIVITY };

    /** The three uses, on one page. Returns the lost contest, for the forged request. */
    const side = async (who, on) => {
      await clean();
      for ( const [name, item, activity] of [["Chain", chain, "nkqvEiPdXCyiJ9ub"], ["Rope", rope, "Y0LvyxjfVHNbp4CG"]] ) {
        const r = await use(`${who}, ${name}`, on, { item, activity, target: bandit, faces: [20], until: async () => (await named(bandit, "Bound")).length > 0 });
        if ( who === "player" ) ctx.expect(r.owner === false, `${who}, ${name}: the Bandit is not theirs`);
        ctx.expect(r.contest?.outcome === "win", `${who}, ${name}: the check is won (${show(r.contest)})`);
        const bound = await named(bandit, "Bound");
        ctx.expect((bound.length === 1) && (bound[0].statuses ?? []).includes("restrained"), `${who}, ${name}: the Bandit is Bound and Restrained, once (${bound.length})`);
        await clean();
      }
      const marked = async () => [(await named(bandit, MARK)).length, (await named(zombie, MARK)).length];
      const first = await use(`${who}, opposed, Bandit`, on, { ...opposed, target: bandit, faces: [20, 1], until: async () => (await marked())[0] > 0 });
      ctx.expect((first.contest?.outcome === "win") && (show(await marked()) === "[1,0]"), `${who}, opposed: won, the Bandit is marked (${first.contest?.outcome}, ${show(await marked())})`);
      const second = await use(`${who}, opposed, Zombi`, on, { ...opposed, target: zombie, faces: [20, 1], until: async () => (await marked())[1] > 0 });
      ctx.expect((second.contest?.outcome === "win") && (show(await marked()) === "[0,1]"), `${who}, exclusive: won against the Zombi, the Bandit's mark drops (${second.contest?.outcome}, ${show(await marked())})`);
      const lost = await use(`${who}, opposed, lost`, on, { ...opposed, target: bandit, faces: [1, 20] });
      ctx.expect((lost.contest?.outcome === "lose") && (show(await marked()) === "[0,1]"), `${who}, opposed: lost, nothing placed, nothing removed (${lost.contest?.outcome}, ${show(await marked())})`);
      return { won: first, lost };
    };
    const asGm = await side("GM", gm);
    const asPlayer = await side("player", player);

    // The request typed in the player's console: the usage card is the last one before the contest's own card.
    await clean();
    for ( const [label, { card }] of [["a contest they lost", asPlayer.lost], ["a contest the GM won", asGm.won]] ) {
      const answer = await player(`const all = game.messages.contents, at = all.findIndex(m => m.id === args.card);
        const usage = all.slice(0, at).reverse().find(m => m.getAssociatedActivity?.()?.id === args.activity);
        try { return { usage: !!usage, answer: await game.users.activeGM.query("${QUERY}", { usage: usage?.id, card: args.card }, { timeout: 8000 }) ?? null }; }
        catch(err) { return { usage: !!usage, error: String(err?.message ?? err) }; }`, { card: card?.id ?? card?._id, activity: TEST_ACTIVITY });
      await pause(500);
      ctx.expect(answer.usage && !answer.answer && !answer.error && !(await named(bandit, MARK)).length, `request forged with ${label}: refused, the Bandit is not marked (${show(answer)})`);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
