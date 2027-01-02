/**
 * Shared steps of the scenarios « a creature's own teleport » (journal §884): a creature imported from its compendium as a GM does, on
 * its turn in the « Arène des refus », uses its feature from the bar with real pointer and key events (tools/lib/spell-cancel-page.mjs)
 * on the GM's client or on the player's who owns it.
 */
import { setUp } from "./aiacos-review.mjs";
import { PROBE, costsOf, pause } from "./spell-cancel-page.mjs";

/** GM side: imports the creature (Babele and dnd5e at work, as from the compendium window), places it; gives its feature as the Core reads it. */
const IMPORT = String.raw`
const pack = game.packs.get(args.pack);
if ( !pack?.index.has(args.id) ) return { missing: true };
const actor = await game.actors.importFromCompendium(pack, args.id, { "ownership.default": 3 }, { renderSheet: false });
const data = await actor.getTokenDocument({ x: args.x, y: args.y, hidden: false, disposition: args.disposition ?? 1 });
const [token] = await canvas.scene.createEmbeddedDocuments("Token", [data.toObject()]);
const scripts = "/modules/dnd5e-combat/scripts/";
const { selfTeleportOf } = await import(scripts + "runtime/movement/teleport.mjs");
const { identifierOf } = await import(scripts + "adapter/content/content.mjs");
const item = token.actor.items.find(i => (i.type === "feat") && args.features.some(f => identifierOf(i).id?.startsWith(f)) && i.system.activities?.size);
return { actor: actor.id, token: token.id, name: token.name, width: token.width, item: item?.id ?? null, itemName: item?.name ?? null,
  identifier: item ? identifierOf(item).id : null, original: !!item?.flags?.babele?.originalPayload?.description,
  activities: (item?.system.activities?.contents ?? []).map(a => ({ id: a.id, type: a.type, rule: selfTeleportOf(a) })) };`;

/** Page side: the near-space choice, a click on a space, then the button of the window that refuses it (`press`: null, no window expected). */
export const NEAR = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (read, ms) => { for ( const stop = Date.now() + ms; Date.now() < stop; await wait(100) ) { const v = read(); if ( v ) return v; } return null; };
  const { handleNearSpace, teleportClick } = await import("/modules/dnd5e-combat/scripts/runtime/movement/teleport.mjs");
  const doc = canvas.tokens.get(args.token).document, from = { x: doc._source.x, y: doc._source.y };
  const out = { asked: false };
  const going = handleNearSpace({ token: doc.uuid, distance: 30, units: "ft", mustMove: true, item: "Near space" }).then(r => { out.answer = r; out.ended = true; }, err => { out.error = err.message; out.ended = true; });
  out.taken = !!(await until(() => canvas.tokens._movementPlanningContext && teleportClick(args.at), 3000));
  const open = () => [...foundry.applications.instances.values()].find(a => a.rendered && a.element?.classList?.contains("dnd5e-combat-legality"));
  const app = await until(() => open() ?? (out.ended ? "ended" : null), 2500);
  if ( app && (app !== "ended") ) {
    out.asked = true;
    await wait(300);
    app.element.querySelector('button[data-action="' + args.press + '"]')?.click();
  }
  if ( args.press === "cancel" ) {   // given up: the aim opens again, left by Escape's own way
    await until(() => !open() && canvas.tokens._movementPlanningContext, 1500);
    canvas.tokens._cancelMovementPlanning?.();
  }
  await Promise.race([going, wait(2000)]);
  await wait(600);
  return { ...out, cols: (doc._source.x - from.x) / canvas.grid.size, rows: (doc._source.y - from.y) / canvas.grid.size };`;

/**
 * The stage: the arena, the import of a creature, its turn, and the use of its feature by either side.
 * @returns {Promise<object|null>}  null when the arena is missing.
 */
export async function creatureStage(ctx, { settings={} }={}) {
  const k = await setUp(ctx, ["Mage des refus", "Mannequin des refus"], { settings: { reactionPrompts: "off", ...settings } });
  if ( !k ) return null;
  const [mage, dummy] = k.tokens;
  const g = k.grid;
  // A paused game refuses every move of a player (core): the scenario plays unpaused.
  const paused = await k.gm(`const was = game.paused; if ( was ) await game.togglePause(false, { broadcast: true }); return was;`);
  if ( paused ) ctx.restore(() => k.gm(`if ( !game.paused ) await game.togglePause(true, { broadcast: true }); return true;`));
  const home = await ctx.position(mage);
  const actors = [];
  ctx.restore(() => k.gm(`const gone = args.actors.filter(id => game.actors.has(id)); if ( gone.length ) await Actor.deleteDocuments(gone); return true;`, { actors }));
  /** `cols`, `rows`: squares from the Mage's own. */
  const bring = async (pack, id, { cols=8, rows=0, features=["teleport", "fey-step", "mm-balor-teleport"], disposition }={}) => {
    const c = await k.gm(IMPORT, { pack, id, features, disposition, x: home.x + (cols * g), y: home.y + (rows * g) });
    if ( c?.actor ) actors.push(c.actor);
    return c;
  };
  const leave = async c => {
    if ( ctx.ownCombat ) await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
    ctx.ownCombat = null;
    await k.gm(`if ( canvas.scene.tokens.has(args.token) ) await canvas.scene.deleteEmbeddedDocuments("Token", [args.token]);
      if ( game.actors.has(args.actor) ) await game.actors.get(args.actor).delete(); return true;`, { token: c.token, actor: c.actor });
  };
  const launched = async args => {
    await k.gm(`globalThis.__dasProbe = { done: false };
      (async () => { ${PROBE} })().then(result => { globalThis.__dasProbe = { done: true, result }; },
        err => { globalThis.__dasProbe = { done: true, result: { error: String(err?.message ?? err).slice(0, 200) } }; });
      return true;`, args);
    for ( const stop = Date.now() + 60000; Date.now() < stop; await pause(800) ) {
      const state = await k.gm("return globalThis.__dasProbe ?? null;").catch(() => null);
      if ( state?.done ) return state.result;
    }
    return { error: "the probe did not come back in 60 seconds" };
  };
  /**
   * The creature uses its feature. `steps`: those of PROBE. Gives what was seen, what it cost (words), and how many squares it moved.
   */
  const use = async (side, c, steps, { settle=1500, item=c.item, how="bar", activityType=null, watch=[] }={}) => {
    const args = { scene: k.sceneId, token: c.token, item, how, activityType, slot: null, steps, watch: [c.token, dummy.id, mage.id, ...watch], settings: {}, alone: true, settle, panDx: 3 * g };
    const r = await ((side === "gm") ? launched(args) : ctx.asPlayer(PROBE, args)).catch(err => ({ error: String(err?.message ?? err).slice(0, 200) }));
    if ( !r || r.error ) return { error: r?.error ?? "no answer", seen: [], costs: [] };
    const [bx, by] = r.before.place.split(",").map(Number), [ax, ay] = r.after.place.split(",").map(Number);
    // The cards of the use alone: its save, played on it, writes a roll message that names the item too.
    const fresh = r.after.cards.filter(id => !r.before.cards.includes(id));
    if ( fresh.length ) {
      const usages = await k.gm(`return args.ids.filter(id => game.messages.get(id)?.type === "usage");`, { ids: fresh });
      r.after.cards = r.after.cards.filter(id => !fresh.includes(id) || usages.includes(id));
    }
    const names = { [c.token]: c.name, [dummy.id]: "Mannequin", [mage.id]: "Mage" };
    return { ...r, costs: costsOf(r.before, r.after, { names }), jump: { cols: (ax - bx) / g, rows: (ay - by) / g } };
  };
  /** What a use showed, in words, for the line of a check that fails. */
  const told = r => ` [saw: ${(r.seen ?? []).join(" > ") || "nothing"}; ${[...(r.costs ?? []), ...(r.notes ?? []), r.neighbourPicker ? `a third-party destination picker set aside (${r.neighbourPicker})` : null, r.returned ? `returned ${r.returned}` : null, r.left ? `left ${r.left}` : null, r.error].filter(Boolean).join("; ")}${(r.said ?? []).length ? `; console: ${r.said.slice(-6).join(" | ")}` : ""}]`;
  /** The centre of the square `cols`, `rows` away from the creature's own top-left square. */
  const square = async (c, cols, rows=0) => {
    const at = await k.gm(`const t = canvas.scene.tokens.get(args.id); return { x: t.x, y: t.y };`, { id: c.token });
    return { x: at.x + ((cols + 0.5) * g), y: at.y + ((rows + 0.5) * g) };
  };
  const token = c => ({ id: c.token, name: c.name, actorId: c.actor });
  /** Puts a token `cols`, `rows` squares from a creature's own corner. */
  const at = async (t, c, cols, rows) => {
    await k.gm(`const c = canvas.scene.tokens.get(args.c); await canvas.scene.tokens.get(args.id).update({ x: c.x + args.dx, y: c.y + args.dy }, { animate: false, teleport: true }); return true;`,
      { id: t.id, c: c.token, dx: cols * g, dy: rows * g });
    await pause(400);
  };
  /** Makes a creature one that can be mounted: a lent item whose rule sits in the world's overlay. */
  const MOUNT_ID = "trial-mount-884";
  let lentMount = false;
  const lendMount = async c => {
    if ( !lentMount ) {
      const { before } = await ctx.engine("overrideContent", { identifier: MOUNT_ID, entry: { mount: {} } });
      ctx.restore(() => ctx.engine("overrideContent", { identifier: MOUNT_ID, entry: before }));
      lentMount = true;
    }
    await k.gm(`await canvas.scene.tokens.get(args.id).actor.createEmbeddedDocuments("Item", [{ name: "Trial: mount", type: "feat", system: { identifier: args.key } }]); return true;`, { id: c.token, key: MOUNT_ID });
  };
  const dummyHome = await ctx.position(dummy);
  /** Did this use cost exactly one action, or one bonus action? */
  const spent = (r, cost) => {
    const line = (r.costs ?? []).find(l => l.startsWith("turn budget: ")) ?? "";
    const key = (cost === "bonus") ? /\bbonus\w*/i : /\baction\w*/i;
    const keys = line.slice("turn budget: ".length).split(/, (?=\w+ )/).map(p => p.split(" ")[0]);
    return keys.some(w => key.test(w)) && ((cost === "bonus") || !keys.some(w => /^bonus/i.test(w)));
  };
  /** One attack roll of the creature, on the GM's client: was it made with Advantage? */
  const attack = async (c, itemId, target) => {
    const u = await k.use(token(c), itemId, null, [target], {}, { wait: 1200 });
    return k.gm(`const m = game.messages.contents.slice(-12).reverse().find(m => (m.type === "attack") && (m.speaker.token === args.id));
      const roll = m?.rolls?.[0]; return { made: !!roll, advantage: roll?.hasAdvantage ?? null, formula: roll?.formula ?? null, error: args.error };`, { id: c.token, error: u.error ?? null });
  };
  /** A wall just west of the creature, over three rows; removed with `false`. `glass`: it stops a move, not the sight. */
  let walls = [];
  const wall = async (c, up, { glass=false }={}) => {
    if ( walls.length ) await k.gm(`await canvas.scene.deleteEmbeddedDocuments("Wall", args.ids.filter(id => canvas.scene.walls.has(id))); return true;`, { ids: walls });
    walls = [];
    if ( up ) walls = await k.gm(`const t = canvas.scene.tokens.get(args.id), g = args.g;
      const x = t.x - g; return (await canvas.scene.createEmbeddedDocuments("Wall", [{ c: [x, t.y - (3 * g), x, t.y + (4 * g)], ...(args.glass ? { sight: 0, light: 0 } : {}) }])).map(w => w.id);`, { id: c.token, g, glass });
    await pause(800);
  };
  ctx.restore(() => walls.length ? wall(null, false) : null);
  const darkness = () => k.gm(`return { regions: canvas.scene.regions.size - args.regions, negative: canvas.scene.lights.filter(l => l.config.negative).length - args.negative };`, base);
  const base = await k.gm(`return { regions: canvas.scene.regions.size, negative: canvas.scene.lights.filter(l => l.config.negative).length };`);
  return { ...k, mage, dummy, home, bring, leave, use, told, square, at, spent, lendMount, attack, wall, darkness,
    beside: (t, c) => at(t, c, 1, 0), away: t => k.put(t, dummyHome.x, dummyHome.y), turn: c => k.fight([token(c), dummy]),
    /** A legendary action is taken on someone else's turn. */
    othersTurn: c => k.fight([dummy, token(c)]) };
}
