/**
 * Shared by the scenarios of a help whose cast does not happen (guidance-refused-d4, guidance-counterspelled, refused-aid-inspiration-request):
 * the scripts run on the caster's client (a Search, dnd5e's check window), the GM's scripts, and a watcher that answers the GM's windows.
 */
export const CORE = "dnd5e-combat";

/** On this client: watches the windows and answers them. `args.answer`: the button of the engine's « use anyway » window. */
const COMMON = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms) => { for ( const end = Date.now() + ms; !test() && (Date.now() < end); ) await wait(50); return !!test(); };
  await until(() => game.scenes.has(args.scene), 10000);
  if ( canvas.scene?.id !== args.scene ) await game.scenes.get(args.scene).view();
  await until(() => canvas.ready && (canvas.scene?.id === args.scene) && canvas.tokens.get(args.token), 10000);
  const plain = t => String(t).replace(/\\s+/g, " ").trim();
  const actor = game.actors.get(args.actor), known = new Set(game.messages.keys()), legality = [], seen = new Set();
  const answerLegality = () => { for ( const [id, app] of foundry.applications.instances ) {
    if ( seen.has(id) || !app.element?.querySelector('button[data-action="go"]') ) continue;
    const button = app.element.querySelector('button[data-action="' + args.answer + '"]');
    if ( !button ) continue;
    seen.add(id); legality.push(plain(app.element.textContent)); button.click();
  }
  // The caster's own saving throw against a Counterspell, when it is asked on this client.
  for ( const [id, app] of foundry.applications.instances ) {
    if ( seen.has(id) || (app.config?.subject !== actor) || (app.config?.ability !== "con") || app.config?.skill ) continue;
    const button = app.element?.querySelector('button[data-action="normal"]');
    if ( button ) { seen.add(id); button.click(); }
  } };
  const cards = async () => { const out = []; for ( const m of game.messages ) if ( !known.has(m.id) && m.visible ) out.push(plain((await m.renderHTML()).textContent)); return out; };
`;

/** One Search, the die whose button holds `args.pick` chosen. */
export const SEARCH = `${COMMON}
  canvas.tokens.get(args.token).control({ releaseOthers: true });
  const title = game.i18n.localize("DND5ECOMBAT.FouilleDe.Titre"), windows = [], hooks = [];
  let searched = null;
  const on = (name, fn) => hooks.push([name, Hooks.on(name, fn)]);
  on("${CORE}.useIssues", ({ basicAction, reasons }) => { if ( basicAction === "search" ) reasons.length = 0; });
  on("${CORE}.beforeSearch", ({ waits }) => { waits.length = 0; });
  on("${CORE}.searched", d => { if ( d.actor.id === args.actor ) { searched = { total: d.total, die: d.die }; d.alsoFound.length = 0; } });
  const watch = setInterval(() => {
    answerLegality();
    for ( const [id, app] of foundry.applications.instances ) {
      if ( seen.has(id) || (app.options?.window?.title !== title) || !app.element?.querySelector("button[data-action]") ) continue;
      seen.add(id); windows.push(plain(app.element.textContent));
      const button = [...app.element.querySelectorAll('button[data-action^="pick"]')].find(b => b.textContent.includes(args.pick));
      if ( button ) button.click(); else app.close();
    }
  }, 150);
  try {
    actor.items.get(args.search).use({}, { configure: false });
    await until(() => searched, 45000);
    await wait(2500);
    return { gm: game.user.isGM, windows, legality, searched, cards: await cards(), effects: actor.effects.map(e => e.name), concentrating: actor.statuses.has("concentrating") };
  } finally { clearInterval(watch); for ( const [name, id] of hooks ) Hooks.off(name, id); }`;

/** dnd5e's check window (Perception), the aid `args.kind` (Guidance by default) asked; `args.noRoll`: closed without rolling. */
export const CHECK = `${COMMON}
  const done = actor.rollSkill({ skill: "prc" }, { configure: true });
  let app = null;
  await until(() => (app = Array.from(foundry.applications.instances.values()).find(a => (a.config?.subject === actor) && a.rendered)), 10000);
  if ( !app ) return { error: "no roll window" };
  const aid = () => app.element.querySelector('.dnd5e-combat-aid[data-aid^="' + (args.kind ?? "guidance") + '."]');
  await until(aid, 5000);
  if ( !aid() ) { app.close(); return { error: "aid not offered" }; }
  const watch = setInterval(answerLegality, 150);
  try {
    const settled = () => ["granted", "refused"].includes(aid()?.dataset.status);
    aid().click();
    await until(() => legality.length || settled(), 8000);
    const since = Date.now();
    await until(settled, 20000);
    const waited = Date.now() - since, status = aid()?.dataset.status ?? null, text = plain(aid()?.textContent ?? "");
    if ( args.noRoll ) return { gm: game.user.isGM, legality, status, text, waited, effects: actor.effects.map(e => e.name) };
    const roll = app.element.querySelector('button[data-action="normal"]');
    await until(() => !roll.disabled, 3000);
    app.element.querySelector('button[data-action="normal"]').click();
    const rolls = await done;
    await wait(1000);
    return { gm: game.user.isGM, legality, status, text, waited, formula: rolls?.[0]?.formula ?? null, effects: actor.effects.map(e => e.name) };
  } finally { clearInterval(watch); if ( app.rendered ) await app.close(); }`;

/** The GM's side: `gm` (a short script, `s` given in its `args`), `asGM` (a long one), and the watcher of the windows. */
export function gmSide(ctx, s) {
  const gm = async (code, extra) => {
    const r = await ctx.call("run-script", { code, args: { ...s, ...extra }, waitMs: 25000 });
    if ( r?.result === undefined ) throw new Error(`script: ${JSON.stringify(r).slice(0, 300)}`);
    return r.result;
  };
  /** A long script on the GM's client: started, then read until it is over (one call may not last more than 30 s). */
  const asGM = async (code, extra) => {
    await gm(`const job = globalThis.dasGuidanceJob = { done: false };
      (async () => { ${code} })().then(v => { job.value = v; }, e => { job.value = { error: e.message }; }).finally(() => { job.done = true; });
      return true;`, extra);
    for ( let i = 0; i < 40; i++ ) {
      const job = await gm(`await new Promise(r => setTimeout(r, 2000)); return globalThis.dasGuidanceJob;`);
      if ( job.done ) return job.value;
    }
    throw new Error("the GM's client did not finish");
  };
  /** Answers the GM's windows from now on with the first of these buttons that they have. */
  const answerWindows = actions => gm(`const seen = new Set(foundry.applications.instances.keys()), texts = [];
    clearInterval(globalThis.dasGuidanceWatch?.timer);
    const timer = setInterval(() => { for ( const [id, app] of foundry.applications.instances ) {
      const button = seen.has(id) ? null : args.actions.map(a => app.element?.querySelector('button[data-action="' + a + '"]')).find(Boolean);
      if ( button ) { seen.add(id); texts.push(button.dataset.action + ": " + app.element.textContent.replace(/\\s+/g, " ").trim()); button.click(); } } }, 200);
    globalThis.dasGuidanceWatch = { timer, texts }; return true;`, { actions });
  /** Stops it; the windows answered, and the effects of this actor. */
  const windowsAnswered = actorId => gm(`const w = globalThis.dasGuidanceWatch; clearInterval(w.timer);
    return { texts: w.texts, effects: game.actors.get(args.actorId)?.effects.map(e => e.name) ?? [] };`, { actorId });
  const put = (actorId, effect) => gm(`const [e] = await game.actors.get(args.actorId).createEmbeddedDocuments("ActiveEffect", [args.effect]); return e.id;`, { actorId, effect });
  const drop = (actorId, id) => gm(`await game.actors.get(args.actorId).effects.get(args.id)?.delete(); return true;`, { actorId, id });
  const fixSettings = async pairs => {
    for ( const [key, value] of pairs ) {
      const r = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: r.before }));
    }
  };
  /** Puts back the GM's client: the viewed scene, the test scene and actors (`s.previous`, `s.scene`, `s.all`). */
  const cleanUp = () => gm(`
    clearInterval(globalThis.dasGuidanceWatch?.timer); delete globalThis.dasGuidanceWatch; delete globalThis.dasGuidanceJob;
    if ( args.previous ) await game.scenes.get(args.previous)?.view();
    await game.scenes.get(args.scene)?.delete();
    await Actor.deleteDocuments(args.all.filter(id => game.actors.has(id)));
    return true;`);
  return { gm, asGM, answerWindows, windowsAnswered, put, drop, fixSettings, cleanUp };
}

/** For the GM's set-up scripts: a temporary scene, viewed, and `place(actor, x, y, disposition)`. */
export const NEW_SCENE = `
  const previous = canvas.scene?.id ?? null;
  const scene = await Scene.create({ name: args.sceneName, width: 2400, height: 1500, padding: 0, grid: { size: 100, distance: 5, units: "ft" },
    tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, navigation: true });
  await scene.view();
  for ( let i = 0; i < 40 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
  const place = async (a, x, y, disposition) => (await scene.createEmbeddedDocuments("Token", [{ ...(await a.getTokenDocument({ x, y })).toObject(), actorLink: true, disposition }]))[0].id;
  const spellNamed = async name => {
    const pack = game.packs.get("dnd-players-handbook.spells");
    const entry = pack && (await pack.getIndex()).find(e => [e.name, e.originalName].includes(name));
    return entry ? { ...(await fromUuid("Compendium.dnd-players-handbook.spells.Item." + entry._id)).toObject(), "system.method": "atwill" } : null;
  };`;
