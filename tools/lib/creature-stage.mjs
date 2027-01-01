/**
 * A temporary scene with creatures of an installed module, to play their features one by one (review of the content lots #478 and #480).
 * `openStage(ctx, cast)`: `cast` is label -> { uuid, at: [x, y] in squares, disposition }. Returns null when a creature is missing. The scene and
 * the actors are deleted at the end. Nothing here holds a text of a module: creatures and items are named by their ids.
 */
import { TOKENS_DRAWN_SCRIPT } from "./waits.mjs";

const MODULE_ID = "dnd5e-combat";
const G = 100;
export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
export const RHW = id => `Compendium.dnd-ravenloft-horrors-within.actors.Actor.${id}`;
export const MM = id => `Compendium.dnd-monster-manual.actors.Actor.${id}`;

const BUILD = `
  const missing = [];
  for ( const [name, { uuid }] of Object.entries(args.cast) ) if ( !(await fromUuid(uuid).catch(() => null)) ) missing.push(name);
  if ( missing.length ) return { missing };
  const scene = await Scene.implementation.create({ name: "DAS test - creature stage", width: 5000, height: 4000, padding: 0,
    grid: { size: ${G}, distance: 5, units: "ft" }, tokenVision: false, environment: { globalLight: { enabled: true } } });
  const viewed = canvas.scene?.id ?? null, active = game.scenes.active?.id ?? null;
  await scene.activate();
  await scene.view();
  for ( let i = 0; (i < 60) && !(canvas.ready && (canvas.scene === scene)); i++ ) await new Promise(r => setTimeout(r, 200));
  return { scene: scene.id, viewed, active };`;

/** A few creatures at a time: one script may last 30 seconds at most. */
const ADD = `
  const scene = game.scenes.get(args.scene), actors = {}, tokens = {};
  for ( const [name, { uuid, at, disposition }] of Object.entries(args.cast) ) {
    const data = game.actors.fromCompendium(await fromUuid(uuid));
    data.name = "DAS stage " + name;
    const actor = await Actor.implementation.create(data);
    actors[name] = actor.id;
    const doc = await actor.getTokenDocument({ x: at[0] * ${G}, y: at[1] * ${G}, name, actorLink: false, disposition: disposition ?? -1 });
    const [token] = await scene.createEmbeddedDocuments("Token", [doc.toObject()]);
    tokens[name] = token.id;
  }
  return { actors, tokens };`;

const LEAVE = `
  if ( args.active ) await game.scenes.get(args.active)?.activate();
  await game.scenes.get(args.viewed)?.view();
  return true;`;

const CLEAN = `
  await game.scenes.get(args.scene)?.delete();
  const ids = args.actors.filter(id => game.actors.has(id));
  if ( ids.length ) await Actor.implementation.deleteDocuments(ids);
  return true;`;

const READ = `
  const a = canvas.scene.tokens.get(args.t)?.actor;
  if ( !a ) return null;
  const own = a.effects.contents.filter(e => !args.known.includes(e.id));
  return { hp: a.system.attributes.hp.value, temp: a.system.attributes.hp.temp ?? 0, statuses: [...a.statuses],
    effects: own.map(e => ({ id: e.id, name: e.name, active: e.active, statuses: [...e.statuses], mark: e.flags["${MODULE_ID}"]?.mark ?? null,
      source: String(e._stats?.duplicateSource ?? e._stats?.compendiumSource ?? "").split(".").at(-1), duration: e._source.duration })),
    walk: a.system.attributes.movement.walk, dv: [...(a.system.traits.dv?.value ?? [])], dr: [...(a.system.traits.dr?.value ?? [])],
    saveModes: Object.fromEntries(Object.entries(a.system.abilities).map(([k, v]) => [k, v.save?.roll?.mode ?? 0])) };`;

export async function openStage(ctx, cast) {
  const gm = async (code, args={}, waitMs=25000) => (await ctx.call("run-script", { code, args, waitMs }))?.result ?? null;
  const built = await gm(BUILD, { cast }, 30000);
  if ( built?.missing ) { ctx.log(`missing from the compendiums: ${built.missing.join(", ")}: not applicable`); return null; }
  if ( !built?.scene ) { ctx.expect(false, "the temporary scene is built"); return null; }
  built.actors = {}; built.tokens = {};
  ctx.restore(async () => {
    await gm(LEAVE, { viewed: built.viewed, active: built.active }).catch(err => ctx.log(err.message));
    // The last writes on its tokens end before the scene goes; it goes whatever happens.
    await ctx.quiet("last writes on the temporary scene").catch(err => ctx.log(err.message));
    await gm(CLEAN, { scene: built.scene, actors: Object.values(built.actors) });
  });
  const list = Object.entries(cast);
  for ( let i = 0; i < list.length; i += 4 ) {
    const added = await gm(ADD, { scene: built.scene, cast: Object.fromEntries(list.slice(i, i + 4)) }, 30000);
    if ( !ctx.expect(!!added?.tokens, `creatures ${i + 1} to ${Math.min(i + 4, list.length)} are placed`) ) return null;
    Object.assign(built.actors, added.actors); Object.assign(built.tokens, added.tokens);
  }
  await ctx.until("the stage's tokens are drawn", () => gm(TOKENS_DRAWN_SCRIPT, { ids: Object.values(built.tokens) }), { timeoutMs: 15000 });
  await ctx.quiet("the stage is set");
  const known = {};
  for ( const [name, t] of Object.entries(built.tokens) ) known[name] = await gm("return canvas.scene.tokens.get(args.t).actor.effects.map(e => e.id);", { t });
  const token = name => ({ id: built.tokens[name], actorId: built.actors[name], name });

  const stage = {
    gm, built, token,
    /** Hit Points, statuses and the effects received since the scene was built. */
    read: name => gm(READ, { t: built.tokens[name], known: known[name] }),
    /** Removes what a creature received, gives its Hit Points back (`hp`: a chosen total, its maximum raised if need be). */
    async clean(name, hp=null) {
      await gm(`const a = canvas.scene.tokens.get(args.t).actor;
        for ( let i = 0; i < 3; i++ ) {
          const ids = a.effects.filter(e => !args.known.includes(e.id) && (e.name !== "Stage: forced saves")).map(e => e.id);
          if ( !ids.length ) break;
          await a.deleteEmbeddedDocuments("ActiveEffect", ids).catch(() => {});
        }
        const max = a.system.attributes.hp.max;
        await a.update({ "system.attributes.hp.value": args.hp ?? max, "system.attributes.hp.temp": null, ...((args.hp > max) ? { "system.attributes.hp.max": args.hp } : {}) });
        return true;`, { t: built.tokens[name], known: known[name], hp });
    },
    /** Every save of this creature made (+60) or failed (-60); 0: its own. */
    async force(name, bonus) {
      await gm(`const a = canvas.scene.tokens.get(args.t).actor;
        const old = a.effects.filter(e => e.name === "Stage: forced saves").map(e => e.id);
        if ( old.length ) await a.deleteEmbeddedDocuments("ActiveEffect", old);
        if ( args.bonus ) await a.createEmbeddedDocuments("ActiveEffect", [{ name: "Stage: forced saves", img: "icons/svg/downgrade.svg",
          system: { changes: ["str", "dex", "con", "int", "wis", "cha"].map(k => ({ key: "system.abilities." + k + ".bonuses.save", type: "add", value: String(args.bonus) })) } }]);
        return true;`, { t: built.tokens[name], bonus });
    },
    /** One use of an activity, settled. `face`: the d20 of an attack (`dice`: 2 for a roll with Disadvantage). Returns the resolution (null when it does not settle). */
    async use(from, itemId, { type="attack", activityId=null, targets=[], face=null, dice=1, area=null, wait=2500, config=null, consume=false }={}) {
      if ( face ) await ctx.engine("rigD20", { face, count: dice });
      const used = await ctx.use({ tokenId: built.tokens[from], itemId, activityType: type, ...(activityId ? { activityId } : {}), consume,
        targetTokenIds: targets.map(n => built.tokens[n]), ...(area ? { area } : {}), ...(config ? { usageConfig: { [MODULE_ID]: config } } : {}) })
        .catch(err => { ctx.log(`${from}, ${itemId}: ${err.message}`); return null; });
      if ( !used ) return null;
      const r = used.usageMessageId ? await ctx.settle(used.usageMessageId, { timeoutMs: 30000 }).catch(() => null) : null;
      await pause(wait);
      return r;
    },
    /** The creature put on a square, without a walk. */
    async place(name, [x, y]) {
      await gm(`await canvas.scene.tokens.get(args.t).move([{ x: args.x, y: args.y, action: "blink" }], { "${MODULE_ID}": { cleared: true } });
        const t = canvas.scene.tokens.get(args.t);
        if ( (t._source.x !== args.x) || (t._source.y !== args.y) ) await t.update({ x: args.x, y: args.y }, { animate: false, teleport: true, "${MODULE_ID}": { cleared: true } });
        return true;`, { t: built.tokens[name], x: x * G, y: y * G });
      await pause(700);
    },
    /** The creature walks to a square. */
    async walk(name, [x, y]) {
      await gm(`await canvas.scene.tokens.get(args.t).move([{ x: args.x, y: args.y, action: "walk" }]); return true;`, { t: built.tokens[name], x: x * G, y: y * G });
      await pause(2500);
    },
    async current() {
      const s = await ctx.combat();
      const c = s.combat ?? s.combats?.[0] ?? s;
      return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null;
    },
    /** A combat in the order given, on the first one's turn. */
    async fight(names) {
      await ctx.startCombat(names.map(token));
      const s = await ctx.combat();
      const c = s.combat ?? s.combats?.[0] ?? s;
      for ( const [i, n] of names.entries() ) await ctx.call("set-initiative", { combatantId: c.combatants.find(x => x.tokenId === built.tokens[n]).id, value: 30 - (5 * i), combatId: ctx.ownCombat });
      return stage.turnOf(names[0]);
    },
    async turnOf(name, { leave=false }={}) {
      // The turns passed on the way: until their follow-ups are written. The turn asked for: a fixed pause, absences are checked there.
      let now = await stage.current();
      for ( let i = 0; (i < 8) && ((leave && !i) || (now !== built.tokens[name])); i++ ) {
        await ctx.nextTurn();
        now = await stage.current();
        // Read again once quiet: the engine skips a defeated creature's turn by itself, and may have reached the turn asked for.
        if ( now !== built.tokens[name] ) { await ctx.quiet("a turn passed on the way"); now = await stage.current(); }
        if ( now === built.tokens[name] ) await pause(2200);
      }
      return ctx.expect((await stage.current()) === built.tokens[name], `turn of ${name}`);
    },
    /** Advantage mode (-1, 0, 1) of the last attack rolled. */
    mode: () => gm(`const m = game.messages.contents.filter(x => x.rolls?.some(r => (r.constructor.name === "D20Roll") && ("advantageMode" in (r.options ?? {})))
      && ((x.flags.dnd5e?.roll?.type ?? x.system?.type ?? "attack") === "attack")).at(-1); return m?.rolls.find(r => r.constructor.name === "D20Roll").options.advantageMode ?? null;`),
    /**
     * Last line of a scenario: the GM's console, without the status image that the premium content names and does not ship, nor a late write on
     * the scene of an earlier stage, already deleted (logged).
     */
    async done() {
      const text = e => String(e.message ?? e.text ?? ""), other = e => { const id = text(e).match(/The Scene (\w+) does not exist/)?.[1]; return !!id && (id !== built.scene); };
      const all = (await ctx.clientErrors()).filter(e => !/Invalid Asset systems\/black-flag\//.test(text(e))), errors = all.filter(e => !other(e));
      if ( all.length > errors.length ) ctx.log(`${all.length - errors.length} late write(s) on the scene of an earlier stage`);
      ctx.expect(!errors.length, `no error in the GM's console (${JSON.stringify(errors.map(e => e.message ?? e.text ?? e)).slice(0, 600)})`);
    },
    centre: (x, y) => ({ x: x * G, y: y * G })
  };
  return stage;
}

/** Does this state carry an active effect copied from this item effect? */
export const has = (state, effectId) => !!state?.effects.some(e => (e.source === effectId) && e.active);
export const marked = (state, mark) => !!state?.effects.some(e => (e.mark === mark) && e.active);
/** A state in a few words, for the check's label. */
export const said = s => s ? `${s.hp} HP${s.temp ? ` +${s.temp}` : ""}, [${s.effects.map(e => `${e.name}${e.active ? "" : " (off)"}`).join(", ")}], {${s.statuses.join(", ")}}` : "no state";
