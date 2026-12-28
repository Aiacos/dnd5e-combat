/**
 * Guidance whose CAST does not happen must give nothing (journal §838 « Known limit », spec VIS-181, ROL-156). Written before its fix:
 * `castOnTargets` does not say whether the spell left, so `runtime/rolls/skill-aid.mjs` reports it as given.
 * Out of combat, on a temporary scene; the searcher's Perception has +5000 so that no total can be mistaken; the foe is out of reach.
 *  1. PLAYER, Search, their own Guidance inside antimagic:
 *     a. « Cancel » in the engine's window: no die;                         b. « Use anyway »: the die (opposite, holds today);
 *     c. no antimagic, but the caster's spells fail (100 %, a test item with Slow's rule): the d100 loses the spell, no die.
 *  2. PLAYER, Search, an ally's Guidance, the ally played by the GM: the GM grants it, then cancels the cast. No die, and the concentration
 *     the ally already held is not ended.
 *  3. GM, Search with a creature that has its own Guidance, inside antimagic, cancelled: no die.
 *  4. PLAYER, then GM: the « Aids » of dnd5e's check window, own Guidance inside antimagic, cancelled: the aid reads refused, no 1d4, and the
 *     roll buttons come back at once (not after the 10 seconds spent waiting for an effect that will not come).
 *  5. PLAYER, check window, an ally's Guidance and the GM answers « Refuse » (opposite, holds today): refused, no 1d4, the spell is not cast.
 * Test actors, scene, settings and the world overlay are put back.
 */
const CORE = "dnd5e-combat";
const FAILS = "test-spells-always-fail";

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
  } };
  const cards = async () => { const out = []; for ( const m of game.messages ) if ( !known.has(m.id) && m.visible ) out.push(plain((await m.renderHTML()).textContent)); return out; };
`;

const SEARCH = `${COMMON}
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

const CHECK = `${COMMON}
  const done = actor.rollSkill({ skill: "prc" }, { configure: true });
  let app = null;
  await until(() => (app = Array.from(foundry.applications.instances.values()).find(a => (a.config?.subject === actor) && a.rendered)), 10000);
  if ( !app ) return { error: "no roll window" };
  const aid = () => app.element.querySelector('.dnd5e-combat-aid[data-aid^="guidance."]');
  await until(aid, 5000);
  if ( !aid() ) { app.close(); return { error: "no Guidance button" }; }
  const watch = setInterval(answerLegality, 150);
  try {
    const settled = () => ["granted", "refused"].includes(aid()?.dataset.status);
    aid().click();
    await until(() => legality.length || settled(), 8000);
    const since = Date.now();
    await until(settled, 20000);
    const waited = Date.now() - since, status = aid()?.dataset.status ?? null, text = plain(aid()?.textContent ?? "");
    const roll = app.element.querySelector('button[data-action="normal"]');
    await until(() => !roll.disabled, 3000);
    app.element.querySelector('button[data-action="normal"]').click();
    const rolls = await done;
    await wait(1000);
    return { gm: game.user.isGM, legality, status, text, waited, formula: rolls?.[0]?.formula ?? null, effects: actor.effects.map(e => e.name) };
  } finally { clearInterval(watch); }`;

export default {
  name: "Guidance not cast (cancelled inside antimagic, or lost) gives no 1d4: Search and check window, player and GM (spec VIS-181, ROL-156)",
  players: true,

  async run(ctx) {
    const s = {};
    const show = v => JSON.stringify(v);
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
    for ( const [key, value] of [["passivePerception", "off"], ["refusalMode", "window"], ["heroicInspiration", "off"]] ) {
      const r = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: r.before }));
    }
    const { before } = await ctx.engine("overrideContent", { identifier: FAILS, entry: { spellFailure: { chance: 100 } } });
    ctx.restore(() => ctx.engine("overrideContent", { identifier: FAILS, entry: before }));

    Object.assign(s, await gm(`
      const owner = game.users.find(u => u.active && !u.isGM);
      const pack = game.packs.get("dnd-players-handbook.spells");
      const entry = pack && (await pack.getIndex()).find(e => [e.name, e.originalName].includes("Guidance"));
      if ( !owner || !entry ) return { missing: true };
      const spell = { ...(await fromUuid("Compendium.dnd-players-handbook.spells.Item." + entry._id)).toObject(), "system.method": "atwill" };
      const previous = canvas.scene?.id ?? null;
      const scene = await Scene.create({ name: "DAS refused Guidance (test)", width: 2400, height: 1500, padding: 0, grid: { size: 100, distance: 5, units: "ft" },
        tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, navigation: true });
      await scene.view();
      for ( let i = 0; i < 40 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      const basics = game.modules.get("${CORE}").api.basics, prc = { skills: { prc: { bonuses: { check: "+5000" } } } };
      const create = async (name, type, { player=false, items=[] }={}) => {
        const a = await Actor.implementation.create({ name, type, ownership: { default: 0, ...(player ? { [owner.id]: 3 } : {}) }, system: prc, items });
        if ( !a.items.some(i => i.flags?.["${CORE}"]?.basicAction === "search") ) await a.createEmbeddedDocuments("Item", [basics.data("search")]);
        return a;
      };
      const pc = await create("Refused Guidance caster", "character", { player: true, items: [spell] });
      const lone = await create("Refused Guidance friend", "character", { player: true });
      const ally = await create("Refused Guidance ally", "character", { items: [spell] });
      const npc = await create("Refused Guidance creature", "npc", { items: [spell] });
      const foe = await create("Refused Guidance foe", "npc", { items: [{ name: "Test: spells always fail", type: "feat", system: { identifier: "${FAILS}" } }] });
      // Each caster is alone (over 25 feet from the others), but the friend and their ally: one Guidance offered in each window.
      const place = async (a, x, y, disposition) => (await scene.createEmbeddedDocuments("Token", [{ ...(await a.getTokenDocument({ x, y })).toObject(), actorLink: true, disposition }]))[0].id;
      const tokens = { pc: await place(pc, 200, 200, 1), lone: await place(lone, 1200, 200, 1), ally: await place(ally, 1300, 200, 1), npc: await place(npc, 200, 1200, -1) };
      await place(foe, 2200, 1300, 0);
      const search = a => a.items.find(i => i.flags?.["${CORE}"]?.basicAction === "search").id;
      const who = (a, token) => ({ actor: a.id, token, search: search(a) });
      return { previous, scene: scene.id, pc: who(pc, tokens.pc), lone: who(lone, tokens.lone), npc: who(npc, tokens.npc), ally: ally.id,
        all: [pc, lone, ally, npc, foe].map(a => a.id), fails: foe.items.find(i => i.system.identifier === "${FAILS}").uuid, spell: pc.items.find(i => i.type === "spell").name };`));
    if ( s.missing ) { ctx.log("no player connected, or no Player's Handbook: not applicable"); return; }
    ctx.restore(() => gm(`
      clearInterval(globalThis.dasGuidanceWatch?.timer); delete globalThis.dasGuidanceWatch; delete globalThis.dasGuidanceJob;
      if ( args.previous ) await game.scenes.get(args.previous)?.view();
      await game.scenes.get(args.scene)?.delete();
      await Actor.deleteDocuments(args.all.filter(id => game.actors.has(id)));
      return true;`));

    const put = (actorId, effect) => gm(`const [e] = await game.actors.get(args.actorId).createEmbeddedDocuments("ActiveEffect", [args.effect]); return e.id;`, { actorId, effect });
    const drop = (actorId, id) => gm(`await game.actors.get(args.actorId).effects.get(args.id)?.delete(); return true;`, { actorId, id });
    const ANTIMAGIC = { name: "Antimagic (test)", img: "icons/svg/aura.svg", statuses: ["antimagic"] };
    const gmCard = (actorId, since) => gm(`const m = game.messages.contents.findLast(m => (m.timestamp >= args.since) && m.rolls?.length && m.blind && (m.speaker?.actor === args.actorId));
      return m ? { formula: m.rolls[0].formula, total: m.rolls[0].total, text: (await m.renderHTML()).textContent.replace(/\\s+/g, " ") } : null;`, { actorId, since });
    const now = () => gm("return Date.now();");
    /** One Search; `run`: the player's client or the GM's. */
    const search = async (label, run, who, answer) => {
      const since = await now();
      const r = await run(SEARCH, { ...s, ...who, pick: s.spell, answer });
      const card = await gmCard(who.actor, since);
      ctx.log(`${label}: ${show({ r, card })}`);
      ctx.expect((r?.windows?.length === 1) && r.windows[0].includes(s.spell), `${label}: the search offers Guidance`);
      return { ...r, card };
    };
    const noDie = (label, r) => {
      ctx.expect(!!r.searched && !r.searched.die, `${label}: no die on the search (die ${show(r.searched?.die)}; roll read by the GM: ${r.card?.formula} = ${r.card?.total})`);
      ctx.expect(!r.effects?.includes("Perception Guidance"), `${label}: no Guidance effect left`);
    };

    let anti = await put(s.pc.actor, ANTIMAGIC);
    let r = await search("1a. player, own Guidance, antimagic, cancelled", ctx.asPlayer, s.pc, "cancel");
    ctx.expect((r.legality?.length === 1), `1a. the engine's window opened on the player's screen (${show(r.legality)})`);
    noDie("1a", r);

    r = await search("1b. the same, « Use anyway »", ctx.asPlayer, s.pc, "go");
    ctx.expect(r.searched?.die?.formula === "1d4", `1b. forced: the 1d4 counts (${show(r.searched)})`);
    await drop(s.pc.actor, anti);

    const failing = await put(s.pc.actor, { name: "Spells always fail (test)", img: "icons/svg/daze.svg", origin: s.fails });
    r = await search("1c. player, own Guidance, lost to a failure chance", ctx.asPlayer, s.pc, "cancel");
    const lost = await gm(`return game.messages.contents.slice(-8).some(m => (m.flags?.["${CORE}"]?.gate?.kind === "spellFailure") || JSON.stringify(m.flags?.["${CORE}"] ?? {}).includes("spellFailure"));`);
    ctx.expect(lost, "1c. the chat says that the spell failed");
    noDie("1c", r);
    await drop(s.pc.actor, failing);

    /** Answers the GM's windows of the ally with the first of these buttons that they have. */
    const allyAnswers = actions => gm(`const seen = new Set(foundry.applications.instances.keys()), texts = [];
      clearInterval(globalThis.dasGuidanceWatch?.timer);
      const timer = setInterval(() => { for ( const [id, app] of foundry.applications.instances ) {
        const button = seen.has(id) ? null : args.actions.map(a => app.element?.querySelector('button[data-action="' + a + '"]')).find(Boolean);
        if ( button ) { seen.add(id); texts.push(button.dataset.action + ": " + app.element.textContent.replace(/\\s+/g, " ").trim()); button.click(); } } }, 200);
      globalThis.dasGuidanceWatch = { timer, texts }; return true;`, { actions });
    const allyState = () => gm(`const w = globalThis.dasGuidanceWatch; clearInterval(w.timer);
      return { texts: w.texts, effects: game.actors.get(args.ally).effects.map(e => e.name) };`);

    anti = await put(s.ally, ANTIMAGIC);
    await put(s.ally, { name: "Concentrating: another spell (test)", img: "icons/svg/statue.svg", statuses: ["concentrating"] });
    await allyAnswers(["yes", "cancel"]);
    r = await search("2. player, an ally's Guidance granted by the GM, cast cancelled", ctx.asPlayer, s.lone, "cancel");
    let ally = await allyState();
    ctx.expect((ally.texts.length === 2) && ally.texts[0].startsWith("yes") && ally.texts[1].startsWith("cancel"), `2. the GM granted it, then cancelled the cast (${show(ally.texts)})`);
    noDie("2", r);
    ctx.expect(ally.effects.includes("Concentrating: another spell (test)"), `2. a cast that did not happen ends no concentration (${show(ally.effects)})`);
    await drop(s.ally, anti);

    anti = await put(s.npc.actor, ANTIMAGIC);
    r = await search("3. GM, a creature's own Guidance, antimagic, cancelled", asGM, s.npc, "cancel");
    ctx.expect(r.gm && (r.legality?.length === 1), `3. the engine's window opened on the GM's screen (${show(r.legality)})`);
    noDie("3", r);

    await put(s.pc.actor, ANTIMAGIC);
    for ( const [label, run, who] of [["4. player", ctx.asPlayer, s.pc], ["4. GM", asGM, s.npc]] ) {
      const c = await run(CHECK, { ...s, ...who, answer: "cancel" });
      ctx.log(`${label}, check window: ${show(c)}`);
      if ( !ctx.expect(!c?.error && (c.legality.length === 1), `${label}: Guidance offered, its cast cancelled (${show(c)})`) ) continue;
      ctx.expect(!/d4/.test(c.formula ?? "d4"), `${label}: no 1d4 in the check (${c.formula})`);
      ctx.expect(c.status === "refused", `${label}: the aid reads refused (${c.status}: ${c.text})`);
      ctx.expect(c.waited < 3000, `${label}: the roll buttons come back at once (${c.waited} ms)`);
    }

    const allyBefore = (await allyState()).effects;
    await allyAnswers(["no"]);
    const c = await ctx.asPlayer(CHECK, { ...s, ...s.lone, answer: "cancel" });
    ally = await allyState();
    ctx.log(`5. player, check window, the ally refuses: ${show({ c, ally })}`);
    ctx.expect(!c?.error && (ally.texts.length === 1) && (c.status === "refused") && !/d4/.test(c.formula ?? "d4") && !c.effects.length,
      `5. the ally's player refuses: refused, no 1d4, no effect (${show(c)})`);
    ctx.expect(show(ally.effects) === show(allyBefore), `5. the ally cast nothing (${show(ally.effects)})`);
  }
};
