/**
 * #468 — a requested roll paid with a Luck Point in the roll window (`luckBeforeRoll`), from a real player's client: the point comes back
 * when the GM's roll is the one that counts or the request is closed, once, and only then. Combat UI's roll window is off on that client:
 * dnd5e's own opens. The player's dice are held back while the GM acts, so that both really happen at the same moment.
 *  1. Clicked, the roll counts: one point, Lucky not offered again on a failure; the request closed afterwards: nothing comes back.
 *  2. The GM rolls for them after the click: the point is back, one line says so.
 *  3. The GM closes the request after the click: the same.
 *  4. The line of 2 or 3 deleted from the chat, a point spent since: another requested roll gives nothing back.
 *  5. A payment line and a roll forged by the player's client for a character they do not own: nothing is written on that sheet.
 *  6. The window left open until the delay (`groupRollSeconds`): the roll leaves by itself, plain, nothing spent.
 * Scene, actors, messages, settings and Combat UI's client setting are put back.
 */
import { CORE, PAGE, luckStage, noErrors, pause, show } from "../lib/luck-window.mjs";

/** The lines that say a point came back (the payment that is settled carries the same mark). */
const RETURNED = `game.messages.contents.filter(m => m.getFlag("${CORE}", "luckReturned") && !m.getFlag("${CORE}", "luckSpent")).map(m => m.id)`;

const KEY = `const key = "darsh-dnd-ui.rollWindow"; if ( !game.settings.settings.has(key) ) return null;`;

/** Player: waits for the requested window, clicks the Luck Point; the dice leave when `window.__dasLuck.go` is set (20 s at most). */
const CLICK_HELD = `${PAGE}
  const job = window.__dasLuck = { go: !args.hold, questions: [], thrown: false };
  await until(() => luckButton(windowOf()), 12000);
  const button = luckButton(windowOf());
  if ( !button ) return { error: windowOf() ? "no button" : "no roll window" };
  const proto = CONFIG.Dice.D20Roll.prototype, evaluate = proto.evaluate, dice = CONFIG.Dice.randomUniform, seen = new Set(foundry.applications.instances.keys());
  proto.evaluate = async function(...a) {
    proto.evaluate = evaluate;
    job.thrown = true;
    await until(() => job.go, 20000);
    CONFIG.Dice.randomUniform = () => 0.92;
    try { return await evaluate.apply(this, a); } finally { CONFIG.Dice.randomUniform = dice; }
  };
  job.watch = setInterval(() => { for ( const [id, app] of foundry.applications.instances ) {
    const keep = seen.has(id) ? null : app.element?.querySelector('button[data-action="pick0"]');
    if ( keep ) { seen.add(id); job.questions.push(plain(app.element.querySelector(".window-content")?.textContent)); keep.click(); }
  } }, 150);
  button.click();
  await until(() => job.thrown && (spent() > args.before), 8000);
  return { thrown: job.thrown, spent: spent() };`;

export default {
  name: "Lucky before the roll: the point of a requested roll that does not count comes back, once (#468)",
  players: true,

  async run(ctx) {
    const stage = await luckStage(ctx, "DAS Lucky given back (test)");
    if ( !stage ) return;
    const { s, gm, points } = stage;
    const had = await ctx.asPlayer(`${KEY} await game.settings.set("darsh-dnd-ui", "rollWindow", false); return true;`, {});
    ctx.restorePlayer(`clearInterval(window.__dasLuck?.watch); delete window.__dasLuck; ${KEY} await game.settings.set("darsh-dnd-ui", "rollWindow", true); return true;`);
    ctx.log(`Combat UI on the player's client: ${had ? "its roll window off for the scenario" : "absent"}`);

    /** A request to the player; `before`: the uses spent when it is made. */
    const ask = async label => {
      const before = await points("pc");
      const card = await ctx.engine("groupRoll", { tokenIds: [s.pc.token], type: "skill", key: "prc", dc: 30, label: `DAS test: ${label}`, wait: false });
      return { id: card.id, before };
    };
    const click = (request, hold=true) => ctx.asPlayer(CLICK_HELD, { ...s, ...s.pc, hold, before: request.before });
    const release = () => ctx.asPlayer(`window.__dasLuck.go = true; return true;`, {});
    const close = id => gm(`return game.modules.get("${CORE}").api.rolls.close(args.id);`, { id });
    /** The rolls of a request, the one its card holds, and the lines that say a point came back, once all is settled. */
    const state = async (id, rolls) => {
      let r = null;
      for ( let i = 0; i < 20; i++ ) {
        r = await gm(`const card = game.messages.get(args.id);
          return { rolls: game.messages.contents.filter(m => m.getFlag("${CORE}", "groupRollResult") === args.id).map(m => ({ id: m.id, player: m.author.id === args.player, formula: m.rolls[0]?.formula })),
            held: card?.system.toObject().targets?.[0]?.result ?? null,
            returned: ${RETURNED} };`, { id });
        if ( r.rolls.length >= rolls ) break;
        await pause(700);
      }
      await pause(2500);   // the point comes back in the queue of the cards, after the roll is linked
      const last = await gm(`return ${RETURNED};`);
      return { ...r, returned: last, spent: await points("pc") };
    };

    // 1. The roll counts.
    let request = await ask("Lucky, the roll counts");
    let clicked = await click(request, false);
    let r = await state(request.id, 1);
    const questions = await ctx.asPlayer(`return window.__dasLuck?.questions ?? null;`, {});
    ctx.log(`1: ${show({ clicked, r, questions })}`);
    ctx.expect(!clicked.error && (r.rolls.length === 1) && r.rolls[0].player && /^2d20/.test(r.rolls[0].formula), `1. the player's roll, with Advantage (${show(clicked)}, ${show(r.rolls)})`);
    ctx.expect((r.spent === request.before + 1) && (questions?.length === 0), `1. one point, Lucky not offered again on the failure (${r.spent}, ${show(questions)})`);
    await close(request.id);
    r = await state(request.id, 1);
    ctx.expect((r.spent === request.before + 1) && !r.returned.length, `1. closed after a roll that counts: the point stays spent (${r.spent}, ${show(r.returned)})`);

    // 2 and 3. The GM at the same moment.
    let lines = 0;
    let closed = null;
    for ( const [n, what, act] of [["2", "the GM rolls for them", id => ctx.engine("groupRollForce", { id, tokenId: s.pc.token })], ["3", "the GM closes the request", close]] ) {
      request = await ask(`Lucky, ${what}`);
      clicked = await click(request);
      ctx.expect(clicked.thrown && (clicked.spent === request.before + 1), `${n}. clicked: the point is spent, the dice are leaving (${show(clicked)})`);
      await act(request.id);
      await pause(1000);
      await release();
      r = await state(request.id, (n === "2") ? 2 : 1);
      ctx.log(`${n}: ${show(r)}`);
      const his = r.rolls.find(m => m.player);
      ctx.expect(!!his && (r.held !== his.id), `${n}. ${what}: the player's roll arrives and does not count (${show(r.rolls)}, held ${r.held})`);
      ctx.expect(r.spent === request.before, `${n}. ${what}: the point is back (${request.before} → ${clicked.spent} → ${r.spent})`);
      ctx.expect(r.returned.length === ++lines, `${n}. ${what}: one line says so (${r.returned.length - lines + 1})`);
      if ( n === "3" ) closed = request.id;
    }

    // 4. The lines deleted, a point spent since.
    await gm(`await ChatMessage.implementation.deleteDocuments(args.ids); return true;`, { ids: r.returned });
    await points("pc", 3);
    request = await ask("Lucky, lines deleted");
    await ctx.engine("groupRollForce", { id: request.id, tokenId: s.pc.token });
    r = await state(request.id, 1);
    const payments = await gm(`return game.messages.contents.filter(m => m.getFlag("${CORE}", "luckSpent")).length;`);
    ctx.expect(payments === 3, `4. the three payments are still in the chat (${payments})`);
    ctx.expect((r.spent === 3) && !r.returned.length, `4. the lines deleted, then another requested roll: nothing comes back a second time (3 → ${r.spent}, ${r.returned.length} line(s))`);

    // 5. Forged by the player's client.
    await points("own", 2);
    const uuid = await gm(`const a = game.actors.get(args.own.actor); return { actor: a.uuid, activity: a.items.find(i => i.system.identifier === "lucky").system.activities.get("DEX2YgxfqdMse2bT").uuid };`);
    await ctx.asPlayer(`const roll = await new CONFIG.Dice.D20Roll("1d20", {}, { "${CORE}": { luck: { kind: "check", cancels: false, id: "forgedLuckPoint0" } } }).evaluate();
      const speaker = { actor: args.own.actor, scene: args.scene };
      await ChatMessage.implementation.create({ speaker, content: "DAS test", rolls: [roll], flags: { "${CORE}": { groupRollResult: args.card, groupRollActor: args.uuid.actor } } });
      await ChatMessage.implementation.create({ speaker, content: "DAS test", flags: { "${CORE}": { luckSpent: { roll: "forgedLuckPoint0", activity: args.uuid.activity } } } });
      return true;`, { ...s, card: closed, uuid });
    await pause(3000);
    const own = await points("own");
    ctx.expect(own === 2, `5. a payment forged for another's character: its sheet is not touched (2 → ${own})`);

    // 6. Nobody answers.
    await ctx.engine("setting", { key: "groupRollSeconds", value: 5 });
    await points("pc", 0);
    request = await ask("Lucky, no answer");
    r = await state(request.id, 1);
    ctx.expect((r.rolls.length === 1) && /^1d20/.test(r.rolls[0].formula) && (r.spent === 0), `6. no answer: a plain roll by itself, nothing spent (${show(r.rolls)}, ${r.spent})`);
    await noErrors(ctx);
  }
};
