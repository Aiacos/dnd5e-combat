/**
 * A rider is drawn above its mount: before, the mount covered its rider wherever the pointer went and no aim could reach the rider.
 * On the GM's client and on a real player's client (« claude player », the Wizard in hand), with real pointer events. Nothing is
 * rolled: the use the engine launches is recorded and stopped.
 *  1. a rider mounts a Large mount: its draw order goes above the mount's, the one it had is kept;
 *  2. the Wizard aims a ranged attack at the centre of the pair: the rider is hovered and targeted, GM and player; at a corner of
 *     the mount that the rider does not cover: the mount;
 *  3. the rider's draw order pushed below by hand: it comes back above; the mount brought above by hand: the rider goes above again;
 *     the real keys on the GM's client: « ] » on the mount, then Ctrl+Z twice — the first undoes the key, the second what came before
 *     it (our own writes are not in the undo history); the menu's « front or back » on the mount: front, then back;
 *  4. the mount walks: the rider still sits on it, above;
 *  5. a pair mounted before this rule (the rider written back below, silently): the next walk puts it right;
 *  6. dismount: the rider gets back the draw order it had;
 *  7. back in the saddle with a kept order left from elsewhere: it is forgotten; the mount falls Prone: the rider gets its order back;
 *  8. a pair as an older world holds it, then the GM's client reloaded: put right when the world loads;
 *  9. the mount removed: the rider gets its order back.
 * Not played: a player moving the pair (the draw order is written by the active GM whoever moves, as in 4).
 * Restored: the placed tokens, the lent item and its rule, the targets, the pause.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const MOUNT_ID = "trial-mount-das";

/** Page side, either client: real pointer events, what the client shows, the use the engine launches (recorded, then stopped). */
const TOOLS = String.raw`
const pause = ms => new Promise(r => setTimeout(r, ms));
const view = canvas.app.view;
const api = game.modules.get("dnd5e-combat").api;
const client = p => canvas.clientCoordinatesFromCanvas(p);
const mk = (type, at, o={}) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, pointerId: 1, pointerType: "mouse", isPrimary: true, button: -1, buttons: 0, ...o });
const hoverAt = async p => {
  view.dispatchEvent(mk("pointermove", { x: 5, y: 5 }));
  await pause(150);
  const at = client(p);
  view.dispatchEvent(mk("pointermove", at));
  await pause(300);
  view.dispatchEvent(mk("pointermove", { x: at.x + 1, y: at.y }));
  await pause(350);
};
const clickAt = async (p, button=0) => {
  const at = client(p);
  view.dispatchEvent(mk("pointerdown", at, { button, buttons: button === 2 ? 2 : 1 }));
  await pause(60);
  view.dispatchEvent(mk("pointerup", at, { button, buttons: 0 }));
  await pause(800);
};
const clearTargets = () => { for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false }); };
if ( !window.dasRider ) {
  window.dasRider = { uses: [] };
  // The GM's client answers « do not react » for the creatures it plays: a use is never left waiting for a reaction.
  if ( game.user.isGM ) window.dasRider.sweeper = setInterval(() => {
    for ( const app of foundry.applications.instances.values() ) {
      if ( !app.rendered || !(app instanceof foundry.applications.api.DialogV2) ) continue;
      if ( !/^R[ée]action/.test(String(app.title ?? app.options?.window?.title ?? "")) ) continue;
      const no = [...app.element.querySelectorAll("button")].find(b => /do not react|ne pas r/i.test(b.textContent));
      if ( no ) no.click(); else app.close();
    }
  }, 250);
  window.dasRider.hook = Hooks.on("dnd5e.preUseActivity", activity => {
    window.dasRider.uses.push({ item: activity.item?.name ?? null, targets: [...game.user.targets].map(t => t.document.name) });
    return false;
  });
}`;

/** Opens the aim of the Wizard's ranged attack, brings the pointer over `A.point`, clicks: who was hovered, who the use takes. */
const AIM = String.raw`
if ( canvas.scene?.id !== A.scene ) { await game.scenes.get(A.scene)?.view(); await pause(3500); }
for ( const app of [...foundry.applications.instances.values()] ) if ( app.rendered && app.hasFrame ) await app.close().catch(() => {});
canvas.tokens.activate();
await canvas.animatePan({ x: A.centre.x, y: A.centre.y, scale: 1.2, duration: 0 });
clearTargets();
const token = canvas.tokens.get(A.mage);
token.control({ releaseOthers: true });
window.dasRider.uses.length = 0;
const activity = token.actor.items.get(A.attack.item).system.activities.get(A.attack.activity);
activity.use({ consume: false }, { configure: false }, {}).catch(() => null);
for ( let i = 0; (i < 40) && !api.ui.targeting(); i++ ) await pause(100);
const opened = !!api.ui.targeting();
await hoverAt(A.point);
const hovered = canvas.tokens.hover?.document.name ?? null;
const drawn = canvas.tokens.objects.children.filter(t => A.ids.includes(t.id)).map(t => t.document.name);
if ( opened ) await clickAt(A.point);
for ( let i = 0; (i < 56) && opened && !api.ui.targeting() && !window.dasRider.uses.length; i++ ) await pause(250);
await pause(300);
const out = { opened, hovered, drawn, use: window.dasRider.uses[0] ?? null };
if ( api.ui.targeting() ) await clickAt(A.point, 2);
clearTargets();
view.dispatchEvent(mk("pointermove", { x: 5, y: 5 }));
await pause(250);
return out;`;

const TEARDOWN = String.raw`
if ( window.dasRider ) { Hooks.off("dnd5e.preUseActivity", window.dasRider.hook); clearInterval(window.dasRider.sweeper); delete window.dasRider; }
clearTargets();
return true;`;

/** GM page: a 2×2 block with free squares around it, 3 to 7 squares from the Wizard and in its sight. */
const FREE_BLOCK = String.raw`
const me = canvas.tokens.get(A.mage);
const size = canvas.grid.size;
const others = canvas.tokens.placeables.filter(t => t !== me);
const rect = canvas.dimensions.sceneRect;
const backends = CONFIG.Canvas.polygonBackends;
const free = (x, y) => {
  const c = { x: x + (size / 2), y: y + (size / 2) };
  return rect.contains(c.x, c.y) && !others.some(t => t.bounds.pad(size / 4).contains(c.x, c.y))
    && !backends.sight.testCollision(me.center, c, { type: "sight", mode: "any" }) && !backends.move.testCollision(me.center, c, { type: "move", mode: "any" });
};
for ( let r = 3; r <= 7; r++ ) for ( let dx = -r; dx <= r; dx++ ) for ( let dy = -r; dy <= r; dy++ ) {
  if ( Math.max(Math.abs(dx), Math.abs(dy)) !== r ) continue;
  const x = me.document.x + (dx * size), y = me.document.y + (dy * size);
  let ok = true;
  // The block, a free column on each side for the rider to stand before it mounts, and two more squares to the right for the walk.
  for ( let i = -1; (i <= 4) && ok; i++ ) for ( let j = -1; (j <= 2) && ok; j++ ) if ( !free(x + (i * size), y + (j * size)) ) ok = false;
  if ( ok ) return { x, y, size };
}
return null;`;

/** GM page: the mount (2×2) and its rider beside it, from a creature of the world; the Wizard's ranged attack. */
const BUILD = String.raw`
const actor = game.actors.get(A.actorId);
const make = async (name, x, y, side, tint) => {
  const data = (await actor.getTokenDocument({ actorLink: false, hidden: false, disposition: -1, displayName: 50, name, x, y, width: side, height: side,
    elevation: 0, "texture.tint": tint })).toObject();
  const [doc] = await canvas.scene.createEmbeddedDocuments("Token", [data]);
  await pause(600);
  return doc.id;
};
const mount = await make("Mount", A.at.x, A.at.y, 2, "#ff9090");
const rider = await make("Rider", A.at.x - A.at.size, A.at.y, 1, "#90ff90");
const mage = canvas.tokens.get(A.mage).actor;
let attack = null;
for ( const item of mage.items ) for ( const a of (item.system.activities ?? []) ) {
  if ( (a.type !== "attack") || (a.attack?.type?.value !== "ranged") && !(Number(a.range?.value) > 5) ) continue;
  if ( !attack || ((item.type === "weapon") && (attack.type !== "weapon")) ) attack = { item: item.id, activity: a.id, name: item.name, type: item.type };
}
return { mount, rider, attack };`;

/** GM page, real key events: « ] » with the mount in hand, then Ctrl+Z twice. Draw orders and the length of the undo history. */
const KEYS = String.raw`
const pause = ms => new Promise(r => setTimeout(r, ms));
const press = async (code, o={}) => {
  for ( const type of ["keydown", "keyup"] ) { document.body.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true, ...o })); await pause(80); }
  await pause(1500);
};
const read = () => ({ mount: canvas.scene.tokens.get(A.mount).sort, rider: canvas.scene.tokens.get(A.rider).sort, history: canvas.tokens.history.length });
canvas.tokens.activate();
document.activeElement?.blur?.();
canvas.tokens.get(A.mount).control({ releaseOthers: true });
await pause(300);
const before = read();
await press("BracketRight");
const front = read();
await press("KeyZ", { ctrlKey: true });
const undone = read();
await press("KeyZ", { ctrlKey: true });
const older = read();
canvas.tokens.releaseAll();
return { before, front, undone, older };`;

/** GM page: the menu's « front or back » control on the mount, twice. The pair's draw orders against the other tokens' each time. */
const FRONT_BACK = String.raw`
const pause = ms => new Promise(r => setTimeout(r, ms));
const { sortFrontOrBack } = await import("/modules/dnd5e-combat/scripts/runtime/table/hud-actions.mjs");
const read = () => {
  const others = canvas.scene.tokens.filter(t => ![A.mount, A.rider].includes(t.id)).map(t => t.sort);
  return { mount: canvas.scene.tokens.get(A.mount).sort, rider: canvas.scene.tokens.get(A.rider).sort, top: Math.max(...others), bottom: Math.min(...others) };
};
const steps = [];
for ( let i = 0; i < 2; i++ ) { await sortFrontOrBack(canvas.scene.tokens.get(A.mount)); await pause(1200); steps.push(read()); }
return steps;`;

/** GM page: the pair as the scene holds it. */
const PAIR = String.raw`
const read = id => { const d = canvas.scene.tokens.get(id); return d ? { sort: d.sort, x: d._source.x, y: d._source.y, kept: d.getFlag("dnd5e-combat", "sortBeforeMount") ?? null,
  mountedOn: d.getFlag("dnd5e-combat", "mountedOn") ?? null } : null; };
return { rider: read(A.rider), mount: read(A.mount) };`;

export default {
  name: "mount — a rider is drawn above its mount: an aim at the centre of the pair reaches the rider, GM and player",
  players: true,

  async run(ctx) {
    const { sceneId } = await ctx.scene();
    const script = async (code, args={}) => {
      const r = await ctx.call("run-script", { code: `const A = ${JSON.stringify(args)};\n${code}`, waitMs: 30000 });
      if ( r?.error ) throw new Error(r.error);
      return r?.result;
    };
    const player = (code, args={}) => ctx.asPlayer(`const A = args;\n${code}`, args);
    const mage = await ctx.token("Magicien");

    const at = await script(FREE_BLOCK, { mage: mage.id });
    if ( !at ) { ctx.log("no free block in the Wizard's sight: not applicable"); return; }
    const actorId = await script(`return canvas.scene.tokens.find(t => (t.actor?.type === "npc") && (t.disposition === -1) && game.actors.has(t.actorId))?.actorId ?? game.actors.find(a => a.type === "npc")?.id ?? null;`);
    if ( !actorId ) throw new Error("no creature actor in the world");
    const paused = await script("const was = game.paused; if ( was ) game.togglePause(false, { broadcast: true }); return was;");
    ctx.restore(() => (paused ? script("game.togglePause(true, { broadcast: true }); return true;") : null));

    // The creature can be mounted by anyone the scenario forces on it: a lent item whose rule is set in the world's overlay.
    await ctx.call("upsert-actor-item", { actorId, itemData: { name: "Trial: mount", type: "feat", img: "icons/svg/upgrade.svg", system: { identifier: MOUNT_ID } },
      match: { path: "system.identifier", value: MOUNT_ID } });
    ctx.restore(() => script(`const a = game.actors.get(A.actorId); const ids = a.items.filter(i => i.system?.identifier === A.id).map(i => i.id); if ( ids.length ) await a.deleteEmbeddedDocuments("Item", ids); return true;`,
      { actorId, id: MOUNT_ID }).catch(() => {}));
    const { before } = await ctx.engine("overrideContent", { identifier: MOUNT_ID, entry: { mount: {} } });
    ctx.restore(() => ctx.engine("overrideContent", { identifier: MOUNT_ID, entry: before }).catch(() => {}));

    const built = await script(TOOLS + BUILD, { actorId, at, mage: mage.id });
    const ids = [built.mount, built.rider];
    ctx.restore(async () => {
      await ctx.engine("mount", { action: "dismount", tokenId: built.rider }).catch(() => {});
      await script(`await canvas.scene.deleteEmbeddedDocuments("Token", A.ids.filter(id => canvas.scene.tokens.has(id))); return true;`, { ids }).catch(() => {});
    });
    ctx.restore(() => script(TOOLS + TEARDOWN).catch(() => {}));
    ctx.restorePlayer(`const A = args;\n${TOOLS}${TEARDOWN}`, {});
    if ( !ctx.expect(!!built.attack, `the Wizard has a ranged attack (${built.attack?.name ?? "none"})`) ) return;
    const pair = () => script(PAIR, { rider: built.rider, mount: built.mount });
    const start = await pair();

    // --- 1. Mounting ------------------------------------------------------------------------------------------------------
    const up = await ctx.engine("mount", { action: "mount", tokenId: built.rider, targetId: built.mount }, { timeoutMs: 60000 });
    await pause(1200);
    let p = await pair();
    ctx.expect((up.done === true) && (p.rider.mountedOn === built.mount), "the rider mounts");
    ctx.expect((p.rider.x === p.mount.x + (at.size / 2)) && (p.rider.y === p.mount.y + (at.size / 2)), "the rider sits at the centre of its Large mount");
    ctx.expect(p.rider.sort > p.mount.sort, `the rider's draw order is above its mount's (rider ${p.rider.sort}, mount ${p.mount.sort})`);
    ctx.expect(p.rider.kept === start.rider.sort, `the draw order it had is kept (${p.rider.kept}, it was ${start.rider.sort})`);

    // --- 2. Aiming at the pair, GM and player -------------------------------------------------------------------------------
    const centre = { x: at.x + at.size, y: at.y + at.size };
    const corner = { x: at.x + (at.size * 0.2), y: at.y + (at.size * 0.2) };
    const aim = { scene: sceneId, mage: mage.id, attack: built.attack, ids, centre };
    const home = { x: mage.x, y: mage.y };
    const back = () => script(`const d = canvas.scene.tokens.get(A.mage); if ( (Math.abs(d._source.x - A.home.x) > 1) || (Math.abs(d._source.y - A.home.y) > 1) ) { await d.update(A.home, { animate: false, teleport: true }); await new Promise(r => setTimeout(r, 900)); } return true;`,
      { mage: mage.id, home });
    ctx.restore(() => back().catch(() => {}));
    for ( const [who, run] of [["GM", (code, args) => script(TOOLS + code, args)], ["player", (code, args) => player(TOOLS + code, args)]] ) {
      const onRider = await run(AIM, { ...aim, point: centre });
      await back();
      ctx.expect(onRider.opened, `${who}: the aim of ${built.attack.name} opens`);
      ctx.expect(onRider.hovered === "Rider", `${who}: at the centre of the pair the rider is hovered (${onRider.hovered}; drawn ${onRider.drawn.join(" < ")})`);
      ctx.expect((onRider.use?.targets ?? []).join() === "Rider", `${who}: the click targets the rider (${JSON.stringify(onRider.use)})`);
      const onMount = await run(AIM, { ...aim, point: corner });
      await back();
      ctx.expect(onMount.hovered === "Mount", `${who}: at a corner the rider does not cover, the mount is hovered (${onMount.hovered})`);
      ctx.expect((onMount.use?.targets ?? []).join() === "Mount", `${who}: the click there targets the mount (${JSON.stringify(onMount.use)})`);
    }

    // --- 3. A draw order changed by hand ------------------------------------------------------------------------------------
    await script(`await canvas.scene.tokens.get(A.rider).update({ sort: A.sort }); return true;`, { rider: built.rider, sort: p.mount.sort - 5 });
    await pause(1200);
    p = await pair();
    ctx.expect(p.rider.sort > p.mount.sort, `pushed below by hand, the rider comes back above (rider ${p.rider.sort}, mount ${p.mount.sort})`);
    await script(`await canvas.scene.tokens.get(A.mount).update({ sort: A.sort }); return true;`, { mount: built.mount, sort: p.rider.sort + 5 });
    await pause(1200);
    p = await pair();
    ctx.expect(p.rider.sort > p.mount.sort, `the mount brought above by hand, the rider goes above again (rider ${p.rider.sort}, mount ${p.mount.sort})`);
    ctx.expect(p.rider.kept === start.rider.sort, `the draw order kept is still the first one (${p.rider.kept})`);

    const keys = await script(KEYS, { rider: built.rider, mount: built.mount });
    ctx.expect((keys.front.mount > keys.before.mount) && (keys.front.rider > keys.front.mount), `« ] » on the mount: it comes to the front, its rider above it (mount ${keys.before.mount} → ${keys.front.mount}, rider ${keys.front.rider})`);
    ctx.expect(keys.front.history === keys.before.history + 1, `one thing to undo, the key's (history ${keys.before.history} → ${keys.front.history})`);
    ctx.expect((keys.undone.mount === keys.before.mount) && (keys.undone.history === keys.before.history), `Ctrl+Z undoes the key (mount ${keys.undone.mount}, history ${keys.undone.history})`);
    ctx.expect(keys.undone.rider > keys.undone.mount, `the rider still above (rider ${keys.undone.rider}, mount ${keys.undone.mount})`);
    ctx.expect((keys.before.history > 0) && (keys.older.history === keys.before.history - 1), `a second Ctrl+Z reaches what came before (history ${keys.older.history})`);
    ctx.expect(keys.older.rider > keys.older.mount, `and the rider is above after it too (rider ${keys.older.rider}, mount ${keys.older.mount})`);
    const turns = await script(FRONT_BACK, { rider: built.rider, mount: built.mount });
    const where = t => ((t.mount > t.top) ? "front" : (t.mount < t.bottom) ? "back" : "between");
    ctx.expect([where(turns[0]), where(turns[1])].sort().join() === "back,front", `the menu's « front or back » on the mount: ${where(turns[0])}, then ${where(turns[1])}`);
    ctx.expect(turns.every(t => t.rider > t.mount), `its rider above it both times (${turns.map(t => `rider ${t.rider}, mount ${t.mount}`).join(" ; ")})`);

    // --- 4. The mount walks ---------------------------------------------------------------------------------------------------
    // A move « by hand », as a drag: a click of movement on a square of the mount's own space would move nothing.
    const seated = q => (q.rider.x === q.mount.x + (at.size / 2)) && (q.rider.y === q.mount.y + (at.size / 2));
    const walk = async () => {
      const from = await pair();
      const cell = (await ctx.engine("mount", { tokenId: built.rider, targetId: built.mount })).target.position.cell;
      await ctx.engine("rawMove", { tokenId: built.mount, cell: { i: cell.i, j: cell.j + 1 }, action: "walk" }, { timeoutMs: 60000 });
      await pause(1500);
      const to = await pair();
      return { ...to, walked: to.mount.x - from.mount.x };
    };
    p = await walk();
    ctx.expect((p.walked === at.size) && seated(p), `the mount walks one square, the rider still sits on it (mount ${p.mount.x}, walked ${p.walked}, rider ${p.rider.x})`);
    ctx.expect(p.rider.sort > p.mount.sort, "and is still drawn above");

    // --- 5. A pair mounted before this rule -----------------------------------------------------------------------------------
    await script(`const d = canvas.scene.tokens.get(A.rider); await d.update({ sort: A.sort }, { "dnd5e-combat": { mountSync: true } }); await d.unsetFlag("dnd5e-combat", "sortBeforeMount"); return true;`,
      { rider: built.rider, sort: p.mount.sort });
    await pause(600);
    const old = await pair();
    ctx.expect((old.rider.sort <= old.mount.sort) && (old.rider.kept === null), `set-up: a pair as an older world holds it, the rider not above (rider ${old.rider.sort}, mount ${old.mount.sort})`);
    p = await walk();
    ctx.expect((p.walked === at.size) && seated(p), `the mount walks one more square with its rider (walked ${p.walked})`);
    ctx.expect(p.rider.sort > p.mount.sort, `that walk puts the rider above (rider ${p.rider.sort}, mount ${p.mount.sort})`);
    ctx.expect(p.rider.kept === old.rider.sort, `and keeps the draw order it had (${p.rider.kept})`);

    // --- 6. Dismounting ---------------------------------------------------------------------------------------------------------
    const kept = p.rider.kept;
    const down = await ctx.engine("mount", { action: "dismount", tokenId: built.rider }, { timeoutMs: 60000 });
    await pause(1200);
    p = await pair();
    ctx.expect((down.done === true) && (p.rider.mountedOn === null), "the rider dismounts");
    ctx.expect((p.rider.sort === kept) && (p.rider.kept === null), `it gets back the draw order it had (${p.rider.sort}, kept ${kept}), and nothing is left on its token`);

    // --- 7. A kept order left from elsewhere, then a fall ------------------------------------------------------------------------
    const QUIET = `{ "dnd5e-combat": { mountSync: true }, isUndo: true }`;
    const remount = async () => {
      const r = await ctx.engine("mount", { action: "mount", tokenId: built.rider, targetId: built.mount }, { timeoutMs: 60000 });
      await pause(1200);
      return r.done === true;
    };
    const own = p.rider.sort;
    await script(`await canvas.scene.tokens.get(A.rider).update({ "flags.dnd5e-combat.sortBeforeMount": 99 }, ${QUIET}); return true;`, { rider: built.rider });
    ctx.expect(await remount(), "set-up: back in the saddle, a kept order (99) left on the rider from elsewhere");
    p = await pair();
    ctx.expect((p.rider.sort > p.mount.sort) && (p.rider.kept === own), `the order kept is the rider's own, the leftover is forgotten (kept ${p.rider.kept}, own ${own})`);
    await ctx.call("set-status", { tokenId: built.mount, statusId: "prone", active: true });
    await pause(2500);
    p = await pair();
    ctx.expect(p.rider.mountedOn === null, "the mount falls Prone: the rider is thrown");
    ctx.expect((p.rider.sort === own) && (p.rider.kept === null), `and gets back the draw order it had (${p.rider.sort}, own ${own})`);
    for ( const tokenId of [built.mount, built.rider] ) await ctx.call("set-status", { tokenId, statusId: "prone", active: false });
    await pause(800);

    // --- 8. A pair of an older world, put right when the world loads --------------------------------------------------------------
    ctx.expect(await remount(), "set-up: back in the saddle");
    p = await pair();
    await script(`const d = canvas.scene.tokens.get(A.rider);
      await d.update({ sort: A.sort, "flags.dnd5e-combat.sortBeforeMount": new foundry.data.operators.ForcedDeletion() }, ${QUIET}); return true;`,
      { rider: built.rider, sort: p.mount.sort - 2 });
    await pause(600);
    const older = await pair();
    ctx.expect((older.rider.sort < older.mount.sort) && (older.rider.kept === null) && (older.rider.mountedOn === built.mount),
      `set-up: the rider below its mount, nothing kept (rider ${older.rider.sort}, mount ${older.mount.sort})`);
    const booted = await ctx.engine("status");
    await ctx.engine("reload").catch(() => null);
    let returned = null;
    for ( const until = Date.now() + 120000; !returned && (Date.now() < until); ) {
      await pause(2000);
      const now = await ctx.engine("status").catch(() => null);
      if ( now?.ready && (now.bootedAt !== booted.bootedAt) ) returned = now;
    }
    if ( !ctx.expect(!!returned, "the GM's client reloaded") ) return;
    await pause(5000);
    p = await pair();
    ctx.expect(p.rider.sort > p.mount.sort, `the world loaded: the rider is above its mount (rider ${p.rider.sort}, mount ${p.mount.sort})`);
    ctx.expect(p.rider.kept === older.rider.sort, `the order it had is kept (${p.rider.kept})`);

    // --- 9. The mount removed ---------------------------------------------------------------------------------------------------------
    await script(`await canvas.scene.deleteEmbeddedDocuments("Token", [A.mount]); return true;`, { mount: built.mount });
    await pause(1500);
    const alone = (await script(PAIR, { rider: built.rider, mount: built.rider })).rider;
    ctx.expect(alone.mountedOn === null, "the mount removed: the rider rides nothing");
    ctx.expect((alone.sort === older.rider.sort) && (alone.kept === null), `and gets back the draw order it had (${alone.sort}, it was ${older.rider.sort})`);
  }
};
