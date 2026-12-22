/**
 * VIS-112 to VIS-114 (2026-12-22): the Search roll waits for a neighbour's bar. The scenario plays the neighbour: a listener on
 * `dnd5e-combat.beforeSearch` shows the engine's timer above the searcher and pushes its wait; moving interrupts it. The installed
 * neighbours' waits and reasons against a Search (a delay between two) are left out (registered last, the listeners empty the lists first).
 *  1. to the end: bar complete → roll → result (`searched`, and a hidden enemy found only then);
 *  2. the token moves: no roll, no `searched`, the enemy still hidden;
 *  3. a second Search during the bar: one roll;
 *  4. no wait: the roll comes at once;
 *  5. to the end again, from a real PLAYER client.
 * On a temporary scene with test actors, all deleted; the viewed scene and `passivePerception` restored.
 */
const CORE = "dnd5e-combat";
const SECONDS = 2;

/** Plays one Search on this client and reads what happens, in order: `[{ t, what }]` (ms since the use). */
const PLAY = `
  const A = args;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms) => { for ( const end = Date.now() + ms; !test() && (Date.now() < end); ) await wait(50); return !!test(); };
  if ( canvas.scene?.id !== A.scene ) await game.scenes.get(A.scene).view();
  await until(() => canvas.ready && (canvas.scene?.id === A.scene) && canvas.tokens.get(A.token), 10000);
  const api = game.modules.get("${CORE}").api;
  const actor = game.actors.get(A.actor), token = canvas.scene.tokens.get(A.token), foe = canvas.scene.tokens.get(A.foe);
  canvas.tokens.get(A.token).control({ releaseOthers: true });
  const start = Date.now(), log = [], mark = what => log.push({ t: Date.now() - start, what });
  const hidden = () => foe.actor.effects.some(e => e.getFlag("${CORE}", "hidden"));
  const hooks = [];
  const on = (name, fn) => hooks.push([name, Hooks.on(name, fn)]);
  on("createChatMessage", m => { if ( m.rolls?.length && (m.speaker?.actor === A.actor) ) mark("roll"); });
  on("${CORE}.searched", d => { if ( d.actor.id === A.actor ) mark("searched"); });
  on("deleteActiveEffect", e => { if ( e.parent?.id === foe.actor.id ) mark("found"); });
  on("${CORE}.useIssues", ({ basicAction, reasons }) => { if ( basicAction === "search" ) reasons.length = 0; });
  on("${CORE}.beforeSearch", ({ token: searcher, waits }) => {
    waits.length = 0;
    if ( !A.bar ) return;
    mark("bar starts");
    const timer = api.ui.timer({ token: searcher, seconds: A.seconds, label: "Search" });
    const x = searcher._source.x;
    let moved = false;
    const watch = setInterval(() => { if ( searcher._source.x !== x ) { moved = true; timer.stop(); } }, 50);
    waits.push(timer.done.then(() => { clearInterval(watch); mark(moved ? "bar interrupted" : "bar complete"); return !moved; }));
  });
  try {
    const item = actor.items.get(A.search);
    item.use({}, { configure: false });
    if ( A.act ) await until(() => log.some(l => l.what === "bar starts"), 4000);
    if ( A.act ) await wait(600);
    if ( A.act === "move" ) await token.update({ x: token._source.x - 100 }, { animate: false });
    if ( A.act === "again" ) item.use({}, { configure: false });
    await until(() => log.some(l => ["searched", "bar interrupted"].includes(l.what)), 8000);
    await wait(1200);
    return { log, hidden: hidden() };
  } finally { for ( const [name, id] of hooks ) Hooks.off(name, id); }`;

export default {
  name: "Search — the roll comes when a neighbour's bar is complete, none when it is interrupted (spec VIS-112 to VIS-114)",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => {
      const r = await ctx.call("run-script", { code, args, waitMs: 25000 });
      if ( r?.result === undefined ) throw new Error(`script: ${JSON.stringify(r).slice(0, 300)}`);
      return r.result;
    };
    // Passive Perception off: only the Search may find the hidden enemy.
    const passive = await ctx.engine("setting", { key: "passivePerception", value: "off" });
    ctx.restore(() => ctx.engine("setting", { key: "passivePerception", value: passive.before }));
    const s = await gm(`
      const previous = canvas.scene?.id ?? null;
      const owner = game.users.find(u => u.active && !u.isGM);
      const scene = await Scene.create({ name: "DAS search bar (test)", width: 2000, height: 1500, padding: 0, grid: { size: 100, distance: 5 },
        tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 } });
      // Viewed before the tokens are made: a token takes the level of the scene on screen.
      await scene.view();
      for ( let i = 0; i < 40 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      const own = owner ? { default: 0, [owner.id]: 3 } : { default: 0 };
      const actor = await Actor.implementation.create({ name: "Search bar tester", type: "character", ownership: own, system: { skills: { prc: { bonuses: { check: "+40" } } } } });
      if ( !actor.items.some(i => i.flags?.["${CORE}"]?.basicAction === "search") ) await actor.createEmbeddedDocuments("Item", [game.modules.get("${CORE}").api.basics.data("search")]);
      const foe = await Actor.implementation.create({ name: "Search bar foe", type: "npc" });
      const place = async (a, x, disposition) => (await scene.createEmbeddedDocuments("Token", [{ ...(await a.getTokenDocument({ x, y: 500 })).toObject(), actorLink: true, disposition }]))[0].id;
      const token = await place(actor, 600, 1), foeToken = await place(foe, 1000, -1);
      return { previous, scene: scene.id, actor: actor.id, foeActor: foe.id, token, foe: foeToken, owner: owner?.id ?? null,
        search: actor.items.find(i => i.flags?.["${CORE}"]?.basicAction === "search")?.id ?? null };`);
    ctx.restore(() => gm(`
      if ( args.previous ) await game.scenes.get(args.previous)?.view();
      await game.scenes.get(args.scene)?.delete();
      for ( const id of [args.actor, args.foeActor] ) await game.actors.get(id)?.delete();
      return true;`, s));
    ctx.expect(!!s.search && !!s.owner, `test scene, a character owned by a player, with Search (${JSON.stringify(s)})`);

    /** The foe hides (DC 10), the searcher goes back to its square. */
    const reset = () => gm(`
      const scene = game.scenes.get(args.scene), foe = game.actors.get(args.foeActor);
      await foe.deleteEmbeddedDocuments("ActiveEffect", foe.effects.map(e => e.id));
      await foe.createEmbeddedDocuments("ActiveEffect", [{ name: "Hidden", img: "icons/svg/mystery-man.svg", flags: { "${CORE}": { hidden: { dc: 10 } } } }]);
      await scene.tokens.get(args.token).update({ x: 600 }, { animate: false });
      return true;`, s);
    const order = r => r.log.map(l => l.what).filter(w => w !== "found").join(" > ");
    const at = (r, what) => r.log.find(l => l.what === what)?.t ?? null;
    const full = (r, who) => {
      ctx.log(`${who}: ${JSON.stringify(r)}`);
      ctx.expect(order(r) === "bar starts > bar complete > roll > searched", `${who}: bar complete, then the roll, then the result (${order(r)})`);
      ctx.expect((at(r, "roll") - at(r, "bar starts")) >= (SECONDS * 1000) - 100, `${who}: the roll comes after the ${SECONDS} s of the bar (${at(r, "roll") - at(r, "bar starts")} ms)`);
      ctx.expect((at(r, "found") >= at(r, "roll")) && (at(r, "found") !== null) && !r.hidden, `${who}: the hidden enemy is found after the roll (${at(r, "found")} ms)`);
    };

    await reset();
    full(await gm(PLAY, { ...s, bar: true, seconds: SECONDS }), "GM");

    await reset();
    let r = await gm(PLAY, { ...s, bar: true, seconds: SECONDS, act: "move" });
    ctx.expect((order(r) === "bar starts > bar interrupted") && r.hidden, `moved: no roll, no result, the enemy still hidden (${order(r)}, hidden ${r.hidden})`);

    await reset();
    r = await gm(PLAY, { ...s, bar: true, seconds: SECONDS, act: "again" });
    ctx.expect(order(r) === "bar starts > bar complete > roll > searched", `a second Search during the bar: one bar, one roll (${order(r)})`);

    await reset();
    r = await gm(PLAY, { ...s, bar: false });
    ctx.expect((order(r) === "roll > searched") && !r.hidden, `no wait asked: the roll at once (${order(r)}, ${at(r, "roll")} ms)`);

    await reset();
    full(await ctx.asPlayer(PLAY, { ...s, bar: true, seconds: SECONDS }), "player");
  }
};
