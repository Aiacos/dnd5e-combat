/**
 * Read-only probe (summons spec, round 3, point 6): a player's move of Spiritual Weapon on its caster's turn did nothing in
 * `summons-spec-player` (no window, the weapon stayed), with a GM console error in `#createAnimationMovementPath`. Nothing is fixed
 * here; the probe gathers evidence. Arène de test, a real "claude player" client owning the Magicien.
 * In combat, the Magicien's turn, each case moves one token 10 ft and records: the position before and after, what `move()` answered,
 * which hooks ran on the player's and the GM's clients (`preMoveToken` seen AFTER the engine's listener, so missing = the engine or an
 * earlier listener stopped it; `updateToken`, `moveToken`), the engine's logs ("dnd5e-combat |") and every console error with its stack.
 *  A. the player moves Spiritual Weapon 10 ft;
 *  B. the player moves an ordinary summon (Find Familiar's stirge, no concentration) 10 ft;
 *  C. the GM moves Spiritual Weapon 10 ft;
 *  D. the player moves their own Magicien 10 ft.
 * Everything is logged; the only checks are that each case ran. Restored: combat, summoned tokens, positions, ownership, pause.
 */
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const LEGALITY = "dnd5e-combat-legality";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Places a summon activity's first form at one point (GM page), giving the player owner rights on the summoned actor. */
const PLACE = `
const token = canvas.scene.tokens.get(args.caster);
const activity = token.actor.items.get(args.item).system.activities.find(a => a.type === "summon");
await activity.use({ consume: false, create: { summons: false }, "dnd5e-combat": { confirmed: true, autoReact: "none", placeSummons: false } },
  { configure: false });
activity.getPlacement = async () => [{ x: args.x, y: args.y, elevation: 0, rotation: 0 }];
try {
  const created = await activity.placeSummons({ profile: activity.profiles[0]?._id });
  return (created ?? []).map(t => ({ id: t.id, name: t.name }));
} finally { delete activity.getPlacement; }`;

/** Installs a recorder on a client (player or GM): console logs and errors with stacks, window errors, move hooks. */
const RECORD = `
const rec = window.__probe = { logs: [], errors: [], hooks: [] };
const text = a => (a instanceof Error) ? \`\${a.message}\\n\${a.stack}\` : (typeof a === "object" ? (() => { try { return JSON.stringify(a); } catch { return String(a); } })() : String(a));
const wrap = (kind, into) => { const orig = console[kind]; rec["orig_" + kind] = orig;
  console[kind] = (...args) => { try { const s = args.map(text).join(" "); if ( (kind !== "log") || s.includes("dnd5e-combat") ) into.push(\`[\${kind}] \${s}\`.slice(0, 3000)); } catch {} return orig.apply(console, args); }; };
wrap("log", rec.logs); wrap("warn", rec.logs); wrap("error", rec.errors);
rec.onError = ev => rec.errors.push(\`[window] \${text(ev.error ?? ev.message)}\`.slice(0, 3000));
rec.onRejection = ev => rec.errors.push(\`[unhandled] \${text(ev.reason)}\`.slice(0, 3000));
window.addEventListener("error", rec.onError); window.addEventListener("unhandledrejection", rec.onRejection);
const brief = m => m && ({ origin: m.origin && { x: m.origin.x, y: m.origin.y }, destination: m.destination && { x: m.destination.x, y: m.destination.y },
  passed: m.passed?.waypoints?.length, pending: m.pending?.waypoints?.length, cost: [m.history?.cost, m.passed?.cost, m.pending?.cost], method: m.method, autoRotate: m.autoRotate });
rec.ids = [
  ["preMoveToken", Hooks.on("preMoveToken", (doc, movement) => { rec.hooks.push({ hook: "preMoveToken", token: doc.name, movement: brief(movement) }); })],
  ["moveToken", Hooks.on("moveToken", (doc, movement) => { rec.hooks.push({ hook: "moveToken", token: doc.name, movement: brief(movement) }); })],
  ["updateToken", Hooks.on("updateToken", (doc, change) => { if ( ("x" in change) || ("y" in change) ) rec.hooks.push({ hook: "updateToken", token: doc.name, x: change.x, y: change.y }); })]
];
return true;`;

/** Reads and clears the recorder; `stop` removes it. */
const READ = `
const rec = window.__probe; if ( !rec ) return null;
const out = { logs: rec.logs.splice(0), errors: rec.errors.splice(0), hooks: rec.hooks.splice(0) };
if ( args.stop ) {
  for ( const k of ["log", "warn", "error"] ) console[k] = rec["orig_" + k];
  window.removeEventListener("error", rec.onError); window.removeEventListener("unhandledrejection", rec.onRejection);
  for ( const [hook, id] of rec.ids ) Hooks.off(hook, id);
  delete window.__probe;
}
return out;`;

/** Moves a token from this client; answers nothing, reports what `move()` gave back and any legality window. */
const MOVE = `
const doc = canvas.tokens.get(args.id)?.document;
if ( !doc ) return { error: "no token" };
let answered, thrown = null;
try { answered = await Promise.race([doc.move([{ x: args.x, y: args.y, elevation: 0 }]), new Promise(r => setTimeout(() => r("pending after 8 s"), 8000))]); }
catch ( err ) { thrown = \`\${err.message}\\n\${err.stack}\`; }
const app = [...foundry.applications.instances.values()].find(a => a.element?.classList?.contains("${LEGALITY}"));
const windowText = app ? app.element.innerText.replace(/\\s+/g, " ").slice(0, 300) : null;
if ( app ) app.element.querySelector('button[data-action="cancel"]')?.click();
return { answered: (typeof answered === "object") ? String(answered) : answered, thrown, windowText, canMove: doc.canUserModify(game.user, "update"),
  isOwner: doc.isOwner, combatTurn: game.combat?.combatant?.name ?? null };`;

export default {
  name: "probe — a player's in-combat move of Spiritual Weapon: what the move gate got and answered, compared with a summon, the GM and a character",
  players: true,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien and Zombi required: not applicable"); return; }
    const [mage, zombi] = await Promise.all(["Magicien", "Zombi"].map(n => ctx.token(n)));
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 })).result;
    const grid = await ctx.gridSize();
    const who = await ctx.asPlayer(`return { owner: !!game.actors.get(args.a)?.isOwner, gm: game.user.isGM, paused: game.paused, activeGM: game.users.activeGM?.name ?? null };`, { a: mage.actorId });
    if ( !ctx.expect(who?.owner && !who.gm && who.activeGM, `a player client owning the Magicien, a GM connected (${JSON.stringify(who)})`) ) return;
    if ( who.paused ) {
      await gm("game.togglePause(false, { broadcast: true }); return true;");
      ctx.restore(() => gm("game.togglePause(true, { broadcast: true }); return true;"));
    }
    const home = await ctx.position(mage);
    const tokens0 = new Set(tokens.map(t => t.id));
    ctx.restore(async () => {
      await ctx.asPlayer(READ, { stop: true }).catch(() => null);
      await gm(READ, { stop: true }).catch(() => null);
      if ( ctx.ownCombat ) await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
      ctx.ownCombat = null;
      await gm(`const a = canvas.scene.tokens.get(args.id)?.actor; if ( a?.concentration?.effects?.size ) await a.endConcentration(); return true;`, { id: mage.id }).catch(() => {});
      await pause(1500);
      for ( const t of await ctx.liveTokens() ) if ( !tokens0.has(t.id) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
      await ctx.call("move-token", { tokenId: mage.id, x: home.x, y: home.y, elevation: 0 }).catch(() => {});
    });
    const pos = async t => { const r = await ctx.call("get-scene-object", { type: "Token", objectId: t.id }).catch(() => null); return r?.data ? { x: r.data.x, y: r.data.y } : null; };
    const weaponSpell = await ctx.ensureItem(mage, PHB + "phbsplSpiritualW");
    // An ordinary summon without concentration (Summon Beast would end Spiritual Weapon's concentration): Find Familiar's stirge.
    const familiarSpell = await ctx.ensureItem(mage, PHB + "phbsplFindFamili");
    ctx.restore(() => ctx.engine("familiar", { tokenId: mage.id, clear: true }).catch(() => {}));
    const [weapon] = await gm(PLACE, { caster: mage.id, item: weaponSpell, x: home.x + grid, y: home.y + grid }) ?? [];
    await pause(2000);
    const beast = (await ctx.engine("summonAt", { tokenId: mage.id, itemId: familiarSpell, x: home.x - (2 * grid), y: home.y + grid,
      actorUuid: "Actor.mmStirge00000000" }))?.tokens?.[0] ?? null;
    await pause(2500);
    if ( !ctx.expect(!!weapon && !!beast, `the weapon and the beast are placed (${weapon?.name}, ${beast?.name})`) ) return;
    const access = await ctx.asPlayer(`return args.ids.map(id => { const d = canvas.scene.tokens.get(id); return { id, name: d?.name ?? null, onCanvas: !!canvas.tokens.get(id),
      visible: !!canvas.tokens.get(id)?.visible, owner: !!d?.isOwner, canUpdate: !!d?.canUserModify(game.user, "update") }; });`, { ids: [weapon.id, beast.id] });
    ctx.log(`player ownership: ${JSON.stringify(access)}`);

    await ctx.startCombat([mage, zombi]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    for ( const [i, t] of [mage, zombi].entries() ) {
      const cb = (await state()).combatants.find(x => x.tokenId === t.id);
      await ctx.call("set-initiative", { combatId: ctx.ownCombat, combatantId: cb.id, value: 20 - (10 * i) });
    }
    const current = async () => { const s = await state(); return s.combatants?.find(x => x.id === s.currentCombatantId)?.tokenId; };
    for ( let i = 0; (i < 4) && ((await current()) !== mage.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1200); }
    ctx.log(`combatants: ${JSON.stringify((await state()).combatants?.map(c => [c.name, c.initiative]))}`);
    if ( !ctx.expect((await current()) === mage.id, "the Magicien's turn") ) return;

    await ctx.asPlayer(RECORD);
    await gm(RECORD);
    const play = async (label, t, side) => {
      const before = await pos(t);
      if ( !before ) { ctx.log(`${label}: the token is gone before the case`); return { moved: false }; }
      const target = { x: before.x + (2 * grid), y: before.y };
      const run = side === "player" ? code => ctx.asPlayer(code, { id: t.id, ...target }) : code => gm(code, { id: t.id, ...target });
      const answer = await run(MOVE);
      await pause(3000);
      const after = await pos(t);
      const playerSide = await ctx.asPlayer(READ, {});
      const gmSide = await gm(READ, {});
      ctx.log(`${label}: ${JSON.stringify(before)} → ${JSON.stringify(after)} (asked ${JSON.stringify(target)}); move(): ${JSON.stringify(answer)}`);
      ctx.log(`${label}, player client: hooks ${JSON.stringify(playerSide?.hooks)}; engine logs ${JSON.stringify(playerSide?.logs)}; errors ${JSON.stringify(playerSide?.errors)}`);
      ctx.log(`${label}, GM client: hooks ${JSON.stringify(gmSide?.hooks)}; engine logs ${JSON.stringify(gmSide?.logs)}; errors ${JSON.stringify(gmSide?.errors)}`);
      const moved = !!after && (after.x !== before.x);
      ctx.expect(!answer?.error, `${label}: the case ran (${after ? (moved ? "moved" : "did not move") : "token gone"})`);
      return { moved };
    };
    await play("A. player moves Spiritual Weapon 10 ft", weapon, "player");
    await play("B. player moves the familiar 10 ft", beast, "player");
    await play("C. GM moves Spiritual Weapon 10 ft", weapon, "gm");
    await play("D. player moves the Magicien 10 ft", mage, "player");
  }
};
