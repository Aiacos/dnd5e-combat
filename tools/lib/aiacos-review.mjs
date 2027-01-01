/** Shared steps of the review scenarios of Aiacos's content lots (`tools/scenarios/aiacos-*.mjs`): arena, combat, player client. */
import { lend, answerChoice, buttonLike, openDialogs } from "./arcana.mjs";

export const MODULE_ID = "dnd5e-combat";
export const PHB = (pack, id) => `Compendium.dnd-players-handbook.${pack}.Item.${id}`;
export const DMG = id => `Compendium.dnd-dungeon-masters-guide.equipment.Item.${id}`;
export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * The tokens `names` of the scene, and what the scenarios need around them. Restored at the end: combat, concentrations, tokens created,
 * effects added, positions, Hit Points and resources written on the sheets.
 */
export async function setUp(ctx, names, { settings={} }={}) {
  const { tokens, sceneId } = await ctx.scene();
  const missing = names.filter(n => !tokens.some(t => t.name === n));
  if ( missing.length ) { ctx.log(`${missing.join(", ")} missing: not applicable`); return null; }
  const list = await Promise.all(names.map(n => ctx.token(n)));
  const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 25000 }))?.result;
  const tokens0 = tokens.map(t => t.id);
  const before = await gm(`return args.ids.map(id => { const t = canvas.scene.tokens.get(id), a = t.actor, s = a._source.system;
    return { id, x: t.x, y: t.y, elevation: t.elevation, disposition: t.disposition, w: t.width, h: t.height, effects: a.effects.map(e => e.id),
      system: { attributes: { hp: { value: s.attributes.hp.value, temp: s.attributes.hp.temp ?? null } }, ...(s.spells ? { spells: s.spells } : {}) },
      uses: a.items.filter(i => i._source.system.uses).map(i => ({ id: i.id, spent: i._source.system.uses.spent ?? 0 })) }; });`, { ids: list.map(t => t.id) });
  const restore = async () => {
    if ( ctx.ownCombat ) await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
    ctx.ownCombat = null;
    await gm(`if ( CONFIG.Dice.randomUniform !== foundry.dice.MersenneTwister.random ) CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random;
      for ( const b of args.before ) { const a = canvas.scene.tokens.get(b.id)?.actor; if ( a?.concentration?.effects?.size ) await a.endConcentration(); }
      return true;`, { before }).catch(err => ctx.log(`restore: ${err.message}`));
    // What the concentrations held goes by itself; the clean-up below goes on whatever happens.
    await ctx.quiet("concentrations ended, put back").catch(err => ctx.log(`restore: ${err.message}`));
    await gm(`const left = canvas.scene.tokens.filter(t => !args.tokens0.includes(t.id)).map(t => t.id);
      if ( left.length ) await canvas.scene.deleteEmbeddedDocuments("Token", left);
      for ( const b of args.before ) {
        const t = canvas.scene.tokens.get(b.id), a = t?.actor;
        if ( !a ) continue;
        const extra = a.effects.filter(e => !b.effects.includes(e.id)).map(e => e.id);
        if ( extra.length ) await a.deleteEmbeddedDocuments("ActiveEffect", extra);
        await a.update({ system: b.system });
        const uses = b.uses.filter(u => a.items.get(u.id)?._source.system.uses?.spent !== u.spent).map(u => ({ _id: u.id, "system.uses.spent": u.spent }));
        if ( uses.length ) await a.updateEmbeddedDocuments("Item", uses);
        await t.update({ x: b.x, y: b.y, elevation: b.elevation, disposition: b.disposition, width: b.w, height: b.h }, { animate: false, teleport: true });
      }
      return true;`, { before, tokens0 }).catch(err => ctx.log(`restore: ${err.message}`));
  };
  ctx.restore(restore);
  for ( const [key, value] of Object.entries({ automationLevel: "full", successAtCost: false, ...settings }) ) {
    const r = await ctx.engine("setting", { key, value });
    ctx.restore(() => ctx.engine("setting", { key, value: r.before }).catch(() => {}));
  }
  const grid = await ctx.gridSize();
  const put = (t, x, y) => gm(`await canvas.scene.tokens.get(args.id).update({ x: args.x, y: args.y }, { animate: false, teleport: true }); return true;`, { id: t.id, x, y });
  const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
  const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
  /** A combat in the order given, the first creature's turn. */
  const fight = async order => {
    await ctx.startCombat(order);
    for ( const [i, t] of order.entries() ) {
      const c = (await state()).combatants.find(x => x.tokenId === t.id);
      await ctx.call("set-initiative", { combatId: ctx.ownCombat, combatantId: c.id, value: 25 - (4 * i) });
    }
    for ( let i = 0; (i < 6) && ((await current()) !== order[0].id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await ctx.quiet("back to the first creature's turn"); }
    return (await current()) === order[0].id;
  };
  const turnOf = async t => {
    // The turns passed on the way: until their follow-ups are written. The turn asked for: a fixed pause, absences are checked there.
    let now = await current();
    for ( let i = 0; (i < 8) && (now !== t.id); i++ ) {
      await ctx.nextTurn();
      now = await current();
      // Read again once quiet: the engine skips a defeated creature's turn by itself, and may have reached the turn asked for.
      if ( now !== t.id ) { await ctx.quiet("a turn passed on the way"); now = await current(); }
      if ( now === t.id ) await pause(1700);
    }
    return (await current()) === t.id;
  };
  const statuses = t => gm(`return [...(canvas.scene.tokens.get(args.id)?.actor?.statuses ?? [])];`, { id: t.id });
  const rig = (...sequence) => ctx.engine("rigD20", { sequence });
  const unrig = () => gm(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`);
  /** Uses an activity on the GM's client, waits for its resolution when it has one. */
  const use = async (t, itemId, activityId, targets=[], extra={}, { settle=true, wait=1500 }={}) => {
    const u = await ctx.use({ tokenId: t.id, itemId, ...(activityId ? { activityId } : {}), targetTokenIds: targets.map(x => x.id), consume: false, ...extra })
      .catch(err => ({ error: err.message }));
    let r = null;
    if ( settle && u.usageMessageId ) r = await ctx.settle(u.usageMessageId, { timeoutMs: 20000 }).catch(err => ({ unsettled: err.message }));
    await pause(wait);
    return { ...u, r };
  };
  const budget = t => ctx.engine("budget", { tokenId: t.id });
  const noErrors = async () => {
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  };
  return { tokens: list, sceneId, gm, grid, put, state, current, fight, turnOf, statuses, rig, unrig, use, budget, noErrors, lend: (t, uuid, o) => lend(ctx, t, uuid, o).then(r => r.itemId) };
}

/** The player client on the scene; true when it owns the token. */
export async function playerReady(ctx, sceneId, token) {
  const who = await ctx.asPlayer(`const scene = game.scenes.get(args.scene);
    if ( canvas.scene?.id !== scene.id ) await scene.view();
    const drawn = () => canvas.ready && !canvas.loading && (canvas.scene?.id === scene.id) && !!canvas.tokens.get(args.t)?.mesh;
    for ( const stop = Date.now() + 15000; !drawn(); await new Promise(r => setTimeout(r, 100)) ) {
      if ( Date.now() > stop ) throw new Error("waited 15 s in vain for: the player's canvas showing the scene and the token");
    }
    return { gm: game.user.isGM, owner: !!canvas.tokens.get(args.t)?.actor?.isOwner, activeGM: !!game.users.activeGM };`, { scene: sceneId, t: token.id });
  return ctx.expect(!who.gm && who.owner && who.activeGM, `a player client owning ${token.name}, a GM connected`);
}

/** The player uses an activity, the targets designated, as from the bar (the legality question answered yes). */
export async function playerUse(ctx, token, itemId, activityId, targets=[], { flags={}, wait=3500, nowait=false }={}) {
  const r = await ctx.asPlayer(`
    const pause = ms => new Promise(r => setTimeout(r, ms));
    try {
      const actor = canvas.tokens.get(args.t).actor;
      for ( let i = 0; (i < 20) && !actor.items.get(args.i); i++ ) await pause(250);
      const item = actor.items.get(args.i);
      canvas.tokens.setTargets(args.targets);
      const activity = args.a ? item.system.activities.get(args.a) : item.system.activities.contents[0];
      const going = activity.use({ consume: false, "${MODULE_ID}": { confirmed: true, autoReact: "none", ...args.flags } }, { configure: false }, {});
      if ( args.nowait ) { going.catch(err => console.error(err)); return { started: true }; }
      const u = await going;
      return { message: u?.message?.id ?? null };
    } catch(err) { return { error: String(err?.message ?? err).slice(0, 300) }; }`,
  { t: token.id, i: itemId, a: activityId, targets: targets.map(x => x.id), flags, nowait });
  await pause(wait);
  return r;
}

/** Runs one part of a scenario: an error fails that part only. */
export async function part(ctx, name, fn) {
  ctx.log(`--- ${name}`);
  try { await fn(); }
  catch(err) { ctx.expect(false, `${name}: ${String(err?.message ?? err).slice(0, 300)}`); }
}

/** The formulas and totals of the damage and healing messages since `id`. */
export async function rollsSince(ctx, id, types=["damage", "healing"]) {
  const msgs = (await ctx.messagesSince(id)).filter(m => types.includes(m.type));
  const r = await ctx.call("run-script", { code: `return args.ids.flatMap(id => (game.messages.get(id)?.rolls ?? []).map(r => ({ f: r.formula, t: r.total, d: r.options?.type ?? null, mode: r.options?.advantageMode ?? null, by: game.messages.get(id).alias })));`, args: { ids: msgs.map(m => m.id) } });
  return r?.result ?? [];
}

/** Clicks, on the player's client, the first button whose text matches `yes` in a window whose text matches `re`; gives what it saw. */
export async function answerAtPlayer(ctx, re, yes, ms=15000) {
  for ( const stop = Date.now() + ms; Date.now() < stop; await pause(500) ) {
    const seen = await ctx.asPlayer(`
      const re = new RegExp(args.re, "i"), yes = new RegExp(args.yes, "i");
      const w = [...foundry.applications.instances.values()].find(a => a.rendered && a.element
        && (a.element.matches?.("dialog, .dialog") || a.element.classList?.contains("dnd5e-combat-reaction") || a.element.classList?.contains("das-themed")) && re.test(a.title + " " + a.element.textContent));
      if ( !w ) return null;
      const buttons = [...w.element.querySelectorAll("button")].filter(b => b.dataset.action !== "close");
      const pick = buttons.find(b => yes.test(b.textContent));
      const out = { title: w.title, buttons: buttons.map(b => b.textContent.replace(/\\s+/g, " ").trim()), clicked: pick?.textContent.replace(/\\s+/g, " ").trim() ?? null };
      if ( pick ) pick.click();
      return out;`, { re, yes });
    if ( seen ) return seen;
  }
  return null;
}

/** Runs `act` on the GM's client and answers the first new dialog whose text matches `re` by the button matching `yes`; gives the dialog. */
export async function answering(ctx, act, re, yes, ms=12000) {
  const known = await openDialogs(ctx);
  const going = Promise.resolve().then(act).catch(err => ({ error: err.message }));
  const seen = await answerChoice(ctx, re, buttonLike(yes), { ms, known });
  const out = await going;
  return { seen, out };
}
