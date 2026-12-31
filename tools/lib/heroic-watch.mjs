/**
 * For the scenarios of ROL-190 (a check the engine rolls and judges itself waits for the Heroic Inspiration window): on one client, forces
 * the next d20s, notes the lines the engine logs with their time, and holds the window open for a while before it is answered.
 * Used by the `heroic-before-verdict-*` scenarios.
 */
export const HOLD_MS = 2000;
export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
export const show = v => JSON.stringify(v);

/**
 * `args`: `faces` (the next d20s), `pattern` (the log lines to note), `answer` (`pick0` keeps the roll, `pick1` rerolls the die, null
 * leaves the window alone), `leave` (the page leaves the game instead of answering), `hold` (how long the window stays open first, ms).
 */
export const WATCH = `
  window.__dasLate?.stop?.();
  const job = window.__dasLate = { window: null, during: null, answered: null, closed: null, lines: [] };
  const wanted = new RegExp(args.pattern);
  const faces = [...(args.faces ?? [])];
  const dice = CONFIG.Dice.randomUniform, write = console.log;
  if ( faces.length ) CONFIG.Dice.randomUniform = () => { const f = faces.shift(); if ( !faces.length ) CONFIG.Dice.randomUniform = dice; return 1 - ((f - 0.5) / 20); };
  console.log = (...a) => { const t = a.map(String).join(" "); if ( /dnd5e-combat/.test(t) && wanted.test(t) ) job.lines.push({ at: Date.now(), text: t.slice(0, 200) }); return write.apply(console, a); };
  const seen = new Set(foundry.applications.instances.keys());
  const timer = setInterval(() => { for ( const [id, app] of foundry.applications.instances ) {
    if ( seen.has(id) || !app.rendered ) continue;
    // dnd5e's own roll window (climbing): validated as it is, as the player would.
    if ( app.constructor.name.endsWith("RollConfigurationDialog") ) { seen.add(id); app.element.querySelector('button[data-action="normal"], button[data-action="roll"]')?.click(); }
    if ( !app.element?.classList.contains("dnd5e-combat-heroic") ) continue;
    seen.add(id);
    job.window = { at: Date.now(), text: app.element.textContent.replace(/\\s+/g, " ").trim().slice(0, 200) };
    const closing = setInterval(() => { if ( !foundry.applications.instances.has(id) ) { clearInterval(closing); job.closed = Date.now(); } }, 100);
    setTimeout(() => {
      job.answered = Date.now();
      if ( args.leave ) return game.socket.disconnect();
      if ( args.answer ) app.element.querySelector('button[data-action="' + args.answer + '"]')?.click();
    }, args.hold ?? ${HOLD_MS});
  } }, 100);
  job.stop = () => { clearInterval(timer); console.log = write; CONFIG.Dice.randomUniform = dice; };
`;

/** What the client saw so far. `args.stop`: its watcher is taken off. */
export const READ = `const job = window.__dasLate; if ( !job ) return null;
  if ( args.stop ) { job.stop(); delete window.__dasLate; }
  return { window: job.window, answered: job.answered, closed: job.closed, lines: job.lines };`;

/** Imports an engine file on the page: `await engine("runtime/…")`. */
export const ENGINE = `const engine = path => import(new URL("modules/dnd5e-combat/scripts/" + path, location.origin + foundry.utils.getRoute("/")).href);`;

/** The clients and the settings of these scenarios: the GM's page, the player's page, the Heroic Inspiration of an actor. */
export async function heroicStage(ctx, { settings=[] }={}) {
  const gm = async (code, args={}) => {
    const r = await ctx.call("run-script", { code, args, waitMs: 25000 });
    if ( r?.result === undefined ) throw new Error(`script: ${show(r).slice(0, 300)}`);
    return r.result;
  };
  const player = (code, args={}) => ctx.asPlayer(code, args);
  const set = (key, value) => ctx.engine("setting", { key, value });
  for ( const [key, value] of [["heroicInspiration", "on"], ["combatWindowSeconds", 20], ["combatWindowUnlimited", false], ...settings] ) {
    const { before } = await set(key, value);
    ctx.restore(() => set(key, before));
  }
  await player(`if ( canvas.scene?.id !== args.scene ) await game.scenes.get(args.scene).view(); return true;`, { scene: (await ctx.scene()).sceneId });
  const mode = await player(`const b = game.settings.get("dnd5e-combat", "heroicInspiration"); await game.settings.set("dnd5e-combat", "heroicInspiration", "on"); return b;`);
  ctx.restorePlayer(`window.__dasLate?.stop?.(); delete window.__dasLate; await game.settings.set("dnd5e-combat", "heroicInspiration", args.mode); return true;`, { mode });
  ctx.restore(() => gm(`window.__dasLate?.stop?.(); delete window.__dasLate; return true;`));
  const inspired = actor => gm(`return !!game.actors.get(args.actor).system.attributes.inspiration;`, { actor });
  const inspire = (actor, on) => gm(`await game.actors.get(args.actor).update({ "system.attributes.inspiration": args.on }); return true;`, { actor, on });

  /**
   * One check. `rolls` and `judges`: the client that rolls the die and the one that logs the verdict (`gm` or `player`); the window is the
   * player's. `start` launches the check. Returns what the player saw and the verdict's lines.
   */
  const play = async ({ pattern, faces, answer="pick0", leave=false, hold=HOLD_MS, rolls, judges, start, ms=45000 }) => {
    const on = async (client, opts) => client(`${WATCH} return true;`, { pattern, faces: [], answer: null, ...opts });
    await on(gm, { faces: (rolls === gm) ? faces : [] });
    await on(player, { faces: (rolls === player) ? faces : [], answer, leave, hold });
    await start();
    let verdict = null;
    for ( const stop = Date.now() + ms; Date.now() < stop; await pause(400) ) {
      verdict = await judges(READ, {});
      const mine = await player(READ, {});
      if ( verdict?.lines.length && (mine?.closed || leave || (!mine?.window && (Date.now() > verdict.lines[0].at + 4000))) ) break;
    }
    await pause(600);
    const mine = await player(READ, { stop: true });
    const other = await gm(READ, { stop: true });
    return { ...mine, lines: ((judges === gm) ? other : mine)?.lines ?? [] };
  };
  /** The verdict came after the player's answer (or after the end of the delay), and it is the one expected. */
  const expectVerdict = (label, r, { verdict, unanswered=null }) => {
    ctx.log(`${label}: ${show(r)}`);
    ctx.expect(!!r.window, `${label}: the Heroic Inspiration window opens on the player's page`);
    const from = unanswered ? (r.window?.at + ((unanswered - 1) * 1000)) : r.answered;
    const line = r.lines[0];
    ctx.expect(!!line && !!from && (line.at >= from), `${label}: nothing is judged while the window is open (verdict ${line && from ? line.at - from : "?"} ms after the ${unanswered ? "end of the delay" : "answer"})`);
    ctx.expect((r.lines.length === 1) && verdict.test(line?.text ?? ""), `${label}: one verdict, on the die that is kept (${r.lines.map(l => l.text).join(" | ") || "none"})`);
  };
  const part = async (label, fn) => { try { await fn(label); } catch(err) { ctx.expect(false, `${label}: ${err.message}`); } };
  return { gm, player, set, inspired, inspire, play, expectVerdict, part };
}
