/**
 * §638 (Fanarie, Discord 2026-12-06): requested rolls (§242) that stayed in the « GM queue » for good. On the GM client, no player:
 *  1. A line's roll message deleted from the chat (a wrong roll wiped): the line waits again, its dead link is cleared on the card.
 *  2. « Roll for them » on that line now counts: the line is rolled, it leaves the queue (before: the new roll was ignored as a
 *     « second roll », the line stayed waiting forever, and the card button did the same).
 *  3. The GM closes a request nobody will roll (`api.rolls.close`): it leaves the queue, the card says so, a later roll on it does
 *     nothing, closing twice does nothing.
 *  4. The same from the panel: the « Close » button of a group line in the GM queue.
 * Cleans up: the cards and rolls it posted, the panel as it was.
 */
const MODULE_ID = "dnd5e-combat";

/** Shared helpers of both probes (run on the GM client, `args.tokenIds` = tokens of the viewed scene). */
const HELPERS = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const api = game.modules.get("${MODULE_ID}").api;
  const actors = args.tokenIds.map(id => canvas.scene.tokens.get(id)?.actor).filter(Boolean);
  const groupLine = id => api.queue.list().players.find(l => (l.source === "group") && (l.groupRoll === id)) ?? null;
  const card = id => game.messages.get(id);
  const storedResult = (id, actor) => card(id)?.system.toObject().targets.find(t => t.actor === actor.uuid)?.result ?? null;
  const resultMessage = (id, actor) => game.messages.contents.findLast(m => (m.getFlag("${MODULE_ID}", "groupRollResult") === id)
    && (m.getFlag("${MODULE_ID}", "groupRollActor") === actor.uuid));
  const until = async (test, ms=2500) => { for ( let t = 0; t < ms; t += 100 ) { if ( test() ) return true; await wait(100); } return !!test(); };
  const before = new Set(game.messages.keys());
  const cleanUp = async () => {
    const mine = game.messages.contents.filter(m => !before.has(m.id)).map(m => m.id);
    if ( mine.length ) await ChatMessage.implementation.deleteDocuments(mine);
  };
  const out = {};`;

/** Steps 1 and 2: a deleted roll, then rolled again. */
const STALE = `${HELPERS}
  try {
    const done = await api.rolls.request({ actors: [actors[0]], type: "skill", key: "ath", label: "DAS test — stale" });
    const id = done.id;
    const firstRoll = resultMessage(id, actors[0]);
    out.rolledFirst = { done: done.done, linked: !!firstRoll && (storedResult(id, actors[0]) === firstRoll.id) };
    await firstRoll.delete();
    await until(() => storedResult(id, actors[0]) === null);
    await wait(300);
    out.afterDelete = { stored: storedResult(id, actors[0]), waiting: api.rolls.view(id)?.entries[0]?.status, line: !!groupLine(id),
      count: groupLine(id)?.count ?? 0 };
    out.forced = await Promise.race([api.rolls.force(id, actors[0].uuid), wait(8000).then(() => "timeout")]);
    await until(() => !groupLine(id));
    await wait(300);
    const again = resultMessage(id, actors[0]);
    out.afterForce = { isNew: !!again && (again.id !== firstRoll.id), linked: !!again && (storedResult(id, actors[0]) === again.id),
      status: api.rolls.view(id)?.entries[0]?.status, line: !!groupLine(id) };
  } catch(err) {
    out.error = String(err?.stack ?? err);
  } finally { await cleanUp(); }
  return out;`;

/** Steps 3 and 4: the GM closes a stale request, by the API then from the panel. */
const CLOSE = `${HELPERS}
  try {
    if ( typeof api.rolls.close !== "function" ) return { error: "api.rolls.close missing" };
    const other = await api.rolls.request({ actors: [actors[1]], type: "check", key: "int", label: "DAS test — close" });
    const closeId = other.id;
    await resultMessage(closeId, actors[1]).delete();
    await until(() => !!groupLine(closeId));
    out.beforeClose = { line: !!groupLine(closeId) };
    out.closed = await api.rolls.close(closeId);
    await until(() => !groupLine(closeId));
    await wait(300);
    const cardEl = document.querySelector('#chat [data-message-id="' + closeId + '"]');
    out.afterClose = { line: !!groupLine(closeId), closedView: api.rolls.view(closeId)?.closed === true,
      flag: card(closeId)?.getFlag("${MODULE_ID}", "groupRollClosed") === true,
      cardText: cardEl ? (cardEl.querySelector(".das-group-roll__closed")?.textContent.trim() ?? "") : null };
    out.forceClosed = await api.rolls.force(closeId, actors[1].uuid);
    await wait(500);
    out.afterForceClosed = { stored: storedResult(closeId, actors[1]), line: !!groupLine(closeId) };
    out.closeAgain = await api.rolls.close(closeId);

    const third = await api.rolls.request({ actors: [actors[0]], type: "save", key: "wis", label: "DAS test — panel" });
    const panelId = third.id;
    await resultMessage(panelId, actors[0]).delete();
    await until(() => !!groupLine(panelId));
    const wasOpen = !!foundry.applications.instances.get("das-player-waits");
    api.queue.open();
    await wait(600);
    const panel = foundry.applications.instances.get("das-player-waits");
    const button = panel?.element.querySelector('button[data-action="closeRequest"][data-id="group:' + panelId + '"]') ?? null;
    out.panel = { button: !!button, label: button?.textContent.trim() ?? "" };
    button?.click();
    await until(() => !groupLine(panelId));
    await wait(300);
    out.afterPanel = { line: !!groupLine(panelId), closed: api.rolls.view(panelId)?.closed === true };
    if ( !wasOpen ) await panel?.close();
  } catch(err) {
    out.error = String(err?.stack ?? err);
  } finally { await cleanUp(); }
  return out;`;

export default {
  name: "jets-demandes-bloques — a requested roll whose roll was deleted can be rolled again; the GM closes a stale request",

  async run(ctx) {
    const tokens = [];
    for ( const name of ["Guerrier", "Paladin"] ) {
      const t = await ctx.token(name).catch(() => null);
      if ( t ) tokens.push(t);
    }
    if ( tokens.length < 2 ) { ctx.log("Guerrier and Paladin needed: not applicable"); return; }
    const args = { tokenIds: tokens.map(t => t.id) };
    const probe = async code => {
      const r = await ctx.call("run-script", { code, args, waitMs: 30000 });
      const o = r?.result ?? r?.data ?? r;
      ctx.log(JSON.stringify(o));
      return o;
    };

    const a = await probe(STALE);
    if ( ctx.expect(!!a && !a.error, `first probe ran (${a?.error ?? ""})`) ) {
      ctx.expect(a.rolledFirst?.done && a.rolledFirst?.linked, `the GM's roll is linked to its line: ${JSON.stringify(a.rolledFirst)}`);
      ctx.expect((a.afterDelete?.stored === null) && (a.afterDelete?.waiting === "waiting"), `roll deleted: the dead link is cleared, the line waits: ${JSON.stringify(a.afterDelete)}`);
      ctx.expect(a.afterDelete?.line && (a.afterDelete.count === 1), `the waiting line is in the GM queue: ${JSON.stringify(a.afterDelete)}`);
      ctx.expect(a.forced === true, `« Roll for them » rolls: ${a.forced}`);
      ctx.expect(a.afterForce?.isNew && a.afterForce?.linked && (a.afterForce?.status === "rolled"), `the new roll counts: ${JSON.stringify(a.afterForce)}`);
      ctx.expect(a.afterForce?.line === false, `rolled: the line leaves the GM queue: ${JSON.stringify(a.afterForce)}`);
    }

    const b = await probe(CLOSE);
    if ( !ctx.expect(!!b && !b.error, `second probe ran (${b?.error ?? ""})`) ) return;
    ctx.expect(b.beforeClose?.line, "a stale request waits in the queue before it is closed");
    ctx.expect(b.closed === true, `the GM closes it: ${b.closed}`);
    ctx.expect((b.afterClose?.line === false) && b.afterClose?.closedView && b.afterClose?.flag, `closed: out of the queue, marked on the card: ${JSON.stringify(b.afterClose)}`);
    ctx.expect((b.afterClose?.cardText === null) || !!b.afterClose?.cardText, `the card says it is closed: ${JSON.stringify(b.afterClose?.cardText)}`);
    ctx.expect((b.forceClosed === false) && (b.afterForceClosed?.stored === null) && !b.afterForceClosed?.line, `a closed request is not rolled any more: ${b.forceClosed}, ${JSON.stringify(b.afterForceClosed)}`);
    ctx.expect(b.closeAgain === false, `closing twice does nothing: ${b.closeAgain}`);
    ctx.expect(b.panel?.button && !!b.panel?.label, `the GM queue's group line has a close button: ${JSON.stringify(b.panel)}`);
    ctx.expect((b.afterPanel?.line === false) && b.afterPanel?.closed, `the panel button closes the request: ${JSON.stringify(b.afterPanel)}`);
  }
};
