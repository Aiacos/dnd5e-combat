/**
 * Issue #494: questions asked of a player's client, answered in time for their window but after the fixed wait the asking side had. Shared by
 * `late-answers-player` (choices) and `late-answers-rolls-player` (rolls and spaces). A watcher in the player's page finds the window, waits
 * `after` ms from its opening, then answers; the question itself is started in the GM's page and its result read later.
 */
export const MODULE_ID = "dnd5e-combat";
export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** In the player's page: the answer, once the window titled or worded `find` has been open for `after` ms. `act`: code, with `app`. */
const WATCH = act => `
  clearInterval(globalThis.das494?.timer);
  const w = globalThis.das494 = { opened: null, answered: null, title: null, error: null, said: [] };
  const told = new Set(document.querySelectorAll("#notifications .notification"));
  const find = new RegExp(args.find, "i");
  const act = async app => { ${act} };
  w.timer = setInterval(() => {
    for ( const n of document.querySelectorAll("#notifications .notification") ) if ( !told.has(n) ) { told.add(n); w.said.push(n.textContent.trim()); }
    if ( w.answered ) return;
    const app = [...foundry.applications.instances.values()].find(a => a.rendered && find.test((a.title ?? "") + " " + (a.element?.querySelector(".window-content")?.innerText ?? "")));
    if ( app && !w.opened ) { w.opened = Date.now(); w.title = app.title; }
    if ( !app || ((Date.now() - w.opened) < args.after) ) return;
    w.answered = Date.now();
    act(app).catch(err => { w.error = err.message; });
  }, 100);
  return true;`;
const READ = `const w = globalThis.das494; return { title: w.title, opened: !!w.opened, after: w.answered ? w.answered - w.opened : null, error: w.error, said: w.said };`;
const STOP = `clearInterval(globalThis.das494?.timer); delete globalThis.das494; return true;`;

/** Clicks the button whose `data-action` is `action`. */
export const click = action => `app.element.querySelector('button[data-action="${action}"]').click();`;
/** dnd5e's roll window: its normal roll. */
export const ROLL = `(app.element.querySelector('button[data-action="normal"]') ?? app.element.querySelector("button[data-action]")).click();`;

export function lateAnswers(ctx) {
  const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 8000 }))?.result ?? null;
  const kit = {
    gm,
    /** The world settings these cases need, put back at the end; the player's client has the delay. */
    async settings(values) {
      for ( const [key, value] of Object.entries(values) ) {
        const now = (await ctx.engine("setting", { key }))?.now;
        ctx.restore(() => ctx.engine("setting", { key, value: now }).catch(() => {}));
        await ctx.engine("setting", { key, value });
      }
    },
    async delay(seconds) {
      await ctx.engine("setting", { key: "combatWindowSeconds", value: seconds });
      await ctx.asPlayer(`for ( let i = 0; (i < 40) && (game.settings.get("${MODULE_ID}", "combatWindowSeconds") !== args.s); i++ ) await new Promise(r => setTimeout(r, 250)); return true;`, { s: seconds });
    },
    watch: (find, after, act) => ctx.asPlayer(WATCH(act), { find, after }),
    seen: () => ctx.asPlayer(READ),
    /** Starts `code` (an expression giving a promise) in the GM's page; its end is read by `result`. */
    start: (code, args={}) => gm(`const w = globalThis.das494 = { done: false };
      (async () => { ${code} })().then(r => Object.assign(w, { done: true, result: r ?? null }), err => Object.assign(w, { done: true, error: err.message })); return true;`, args),
    /** The result of `start`, waited for `ms` at most; the windows opened on the GM's screen meanwhile (left alone). */
    async result(ms) {
      const windows = new Set();
      for ( const stop = Date.now() + ms; Date.now() < stop; await pause(500) ) {
        const r = await gm(`const open = [...foundry.applications.instances.values()].filter(a => a.rendered && a.element?.classList?.contains("dnd5e-combat-timed")).map(a => a.title);
          return { ...globalThis.das494, open };`);
        for ( const title of r.open ) windows.add(title);
        if ( r.done ) return { ...r, windows: [...windows] };
      }
      return { done: false, windows: [...windows] };
    },
    /** One case: the question, the answer `after` ms from the opening, what both sides have once it is over. */
    async ask({ find, after, act, code, args={}, ms=30000 }) {
      await kit.watch(find, after, act);
      await kit.start(code, args);
      const asked = await kit.result(after + ms);
      let seen = await kit.seen();
      for ( const stop = Date.now() + after + 10000; !seen.after && (Date.now() < stop); await pause(500) ) seen = await kit.seen();
      await pause(2500);   // what the answer does on the player's side, and what it is told
      seen = await kit.seen();
      ctx.log(`  player: ${JSON.stringify(seen)}; asking side: ${JSON.stringify(asked)}`);
      // A window the old code opened at the GM in the player's place.
      await gm(`for ( const a of [...foundry.applications.instances.values()] ) if ( a.element?.classList?.contains("dnd5e-combat-timed") ) await a.close(); return true;`);
      await ctx.asPlayer(STOP);
      return { asked, seen };
    }
  };
  ctx.restorePlayer(STOP);
  ctx.restore(() => gm("delete globalThis.das494; return true;").catch(() => {}));
  return kit;
}
