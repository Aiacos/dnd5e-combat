/**
 * A requested roll while dnd5e's own roll window is on the player's screen. « Arène des refus », real player client (« claude player »,
 * owner of the Mage des refus, opened by the test bench: `players: true`); Combat UI's roll window is turned off on that client.
 *  1. The window is only open and the GM rolls for the player: the window closes by itself, the GM's roll is the only one.
 *  2. The window is only open and the GM closes the request: the window closes by itself, nothing is rolled.
 *  3. Opposite: the player has validated the window when the GM's roll arrives — once while the window is still closing, once while the
 *     dice are leaving (held back 4 s on their client): the player's roll is not interrupted (its own message is posted), the card keeps
 *     the first result.
 * Restored here, while the player's client is still open: Combat UI's setting, the hooks, the windows; then the cards and rolls.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Player: Combat UI's window off, and the prompts and refusals of each requested roll noted. */
const PREPARE = `
  const key = "darsh-dnd-ui.rollWindow";
  const before = game.settings.settings.has(key) ? game.settings.get("darsh-dnd-ui", "rollWindow") : null;
  if ( before !== null ) await game.settings.set("darsh-dnd-ui", "rollWindow", false);
  window.__dasPrompts = [];
  window.__dasPromptHook = Hooks.on("${MODULE_ID}.groupRollPrompt", prompt => window.__dasPrompts.push(prompt));
  return before;`;

const RESTORE = `
  Hooks.off("${MODULE_ID}.groupRollPrompt", window.__dasPromptHook);
  for ( const a of [...foundry.applications.instances.values()] ) {
    if ( a.constructor?.name?.includes("RollConfigurationDialog") ) await a.close();
  }
  if ( window.__dasEvaluate ) CONFIG.Dice.D20Roll.prototype.evaluate = window.__dasEvaluate;
  for ( const k of ["__dasPrompts", "__dasPromptHook", "__dasEvaluate", "__dasThrown"] ) delete window[k];
  // The default value, not the one found: an earlier scenario may have left it off in this client's profile.
  if ( args.had ) await game.settings.set("darsh-dnd-ui", "rollWindow", true);
  return args.had ? game.settings.get("darsh-dnd-ui", "rollWindow") : null;`;

/** Player: the dnd5e roll windows on screen, and whether the last requested roll was told « taken elsewhere ». */
const SEEN = `
  return { windows: [...foundry.applications.instances.values()].filter(a => a.rendered && a.constructor?.name?.includes("RollConfigurationDialog")).length,
    thrown: !!window.__dasThrown, prompts: window.__dasPrompts.length, taken: window.__dasPrompts.at(-1)?.signal?.aborted ?? null };`;

/** Player: the next d20 takes 4 s to leave, then the open window is validated like a mouse click. */
const VALIDATE = `
  const proto = CONFIG.Dice.D20Roll.prototype;
  window.__dasEvaluate = proto.evaluate;
  window.__dasThrown = false;
  proto.evaluate = async function(...a) {
    proto.evaluate = window.__dasEvaluate;
    window.__dasThrown = true;
    await new Promise(r => setTimeout(r, 4000));
    return window.__dasEvaluate.apply(this, a);
  };
  const app = [...foundry.applications.instances.values()].find(a => a.rendered && a.constructor?.name?.includes("RollConfigurationDialog"));
  const button = app?.element.querySelector('.form-footer button, footer button, nav button, button[type="submit"]');
  button?.click();
  return button?.textContent.trim() ?? null;`;

export default {
  name: "requested roll: dnd5e's window on the player's screen closes when the GM rolls for them, not once the dice are leaving",
  scene: "Arène des refus",
  players: true,

  async run(ctx) {
    const mage = await ctx.token("Mage des refus");
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const who = await ctx.asPlayer("return { gm: game.user.isGM, owner: !!game.actors.get(args.id)?.isOwner, id: game.user.id };", { id: mage.actorId });
    if ( !ctx.expect(!who.gm && who.owner, `a player client that owns the Mage (${JSON.stringify(who)})`) ) return;

    /** Waits for `test(seen)` on the player's client; the last state seen. */
    const until = async (test, ms=12000) => {
      let seen = null;
      for ( const stop = Date.now() + ms; Date.now() < stop; await pause(300) ) {
        seen = await ctx.asPlayer(SEEN, {});
        if ( test(seen) ) break;
      }
      return seen;
    };
    /** Asks for an easy check (nothing to offer after the roll) and waits for dnd5e's window on the player's screen. */
    const ask = async label => {
      const card = await ctx.engine("groupRoll", { tokenIds: [mage.id], type: "check", key: "int", dc: 1, bonus: 10, label, wait: false });
      ctx.restore(() => script(`const ids = game.messages.filter(m => (m.id === args.id) || (m.getFlag("${MODULE_ID}", "groupRollResult") === args.id)).map(m => m.id);
        await ChatMessage.implementation.deleteDocuments(ids); return true;`, { id: card.id }));
      const seen = await until(s => s.windows > 0);
      return { id: card.id, opened: ctx.expect(seen?.windows === 1, `${label}: dnd5e's window is on the player's screen (${JSON.stringify(seen)})`) };
    };
    /** The rolls posted for this card, and who posted them. */
    const rolls = id => script(`return game.messages.filter(m => m.getFlag("${MODULE_ID}", "groupRollResult") === args.id)
      .map(m => ({ id: m.id, player: m.author?.id === args.player, total: m.rolls?.[0]?.total }));`, { id, player: who.id });
    const result = id => script(`return game.messages.get(args.id)?.system?.toObject().targets?.[0]?.result ?? null;`, { id });

    const before = await ctx.asPlayer(PREPARE, {});
    ctx.log(`Combat UI's roll window on the player's client: ${before === null ? "absent" : `was ${before}, off for the scenario`}`);
    try {
      // 1. Only open: the GM rolls for the player.
      const one = await ask("DAS test — window open");
      if ( one.opened ) {
        await ctx.engine("groupRollForce", { id: one.id, tokenId: mage.id });
        const seen = await until(s => s.windows === 0, 6000);
        ctx.expect((seen.windows === 0) && seen.taken, `the GM rolled for them: the window closes by itself (${JSON.stringify(seen)})`);
        const posted = await rolls(one.id);
        ctx.expect((posted.length === 1) && !posted[0].player, `the GM's roll is the only one: ${JSON.stringify(posted)}`);
        if ( seen.windows ) await ctx.asPlayer(`for ( const a of [...foundry.applications.instances.values()] ) if ( a.constructor?.name?.includes("RollConfigurationDialog") ) await a.close(); return true;`, {});
        await pause(500);
      }

      // 2. Only open: the GM closes the request.
      const two = await ask("DAS test — request closed");
      if ( two.opened ) {
        await script(`return game.modules.get("${MODULE_ID}").api.rolls.close(args.id);`, { id: two.id });
        const seen = await until(s => s.windows === 0, 6000);
        ctx.expect(seen.windows === 0, `the GM closed the request: the window closes by itself (${JSON.stringify(seen)})`);
        const posted = await rolls(two.id);
        ctx.expect(posted.length === 0, `nothing is rolled: ${JSON.stringify(posted)}`);
        if ( seen.windows ) await ctx.asPlayer(`for ( const a of [...foundry.applications.instances.values()] ) if ( a.constructor?.name?.includes("RollConfigurationDialog") ) await a.close(); return true;`, {});
        await pause(500);
      }

      // 3. Opposite: validated, at two moments.
      for ( const thrown of [false, true] ) {
        const moment = thrown ? "dice leaving" : "window closing";
        const three = await ask(`DAS test — ${moment}`);
        if ( !three.opened ) continue;
        const button = await ctx.asPlayer(VALIDATE, {});
        ctx.expect(!!button, `${moment}: the player validates the window (« ${button} »)`);
        if ( thrown ) ctx.expect((await until(s => s.thrown, 5000)).thrown, `${moment}: the player's dice are on their way`);
        await ctx.engine("groupRollForce", { id: three.id, tokenId: mage.id });
        const first = await result(three.id);
        const during = await ctx.asPlayer(SEEN, {});
        const early = await rolls(three.id);
        ctx.expect(!!first && (early.length === 1) && !early[0].player, `${moment}: the GM's roll arrives first: ${JSON.stringify(early)}`);
        if ( thrown ) ctx.expect(during.taken === false, `${moment}: the player's roll is not told « taken elsewhere »: ${JSON.stringify(during)}`);
        let posted = early;
        for ( const stop = Date.now() + 10000; (posted.length < 2) && (Date.now() < stop); await pause(400) ) posted = await rolls(three.id);
        ctx.expect(posted.some(r => r.player && Number.isFinite(r.total)), `${moment}: the player's roll goes to its end: ${JSON.stringify(posted)}`);
        await pause(800);
        ctx.expect((await result(three.id)) === first, `${moment}: the card keeps the first result`);
        ctx.expect((await ctx.asPlayer(SEEN, {})).windows === 0, `${moment}: no window left on the player's screen`);
      }
    } finally {
      const now = await ctx.asPlayer(RESTORE, { had: before !== null });
      ctx.expect(now !== false, `Combat UI's roll window back to its default on the player's client (${now})`);
    }
  }
};
