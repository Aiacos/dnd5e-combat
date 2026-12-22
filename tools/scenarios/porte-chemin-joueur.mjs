/**
 * MOV-122, MOV-173 — a player's path does not tell a far locked door from a far closed one. From a real player's client
 * (`players: true`), real pointer events on the board, the « Magicien » of the « Arène de test »: a wall across his line three squares
 * away, a door in it on his row, the wall's end a longer way round; the pointer on the square behind the door.
 *  1. in combat, hovering only: the same path drawn, the same cost, the same cursor, for the closed door and for the locked one;
 *  2. in combat, the click: closed, he walks up to the door, it opens, he goes on; locked, he stops in front of it, the handle sounds,
 *     « This door is locked. », and only the movement up to the door is spent;
 *  3. out of combat, the click: the same two walks;
 *  4. opposite, the GM's plan of the same move: through the closed door, round the locked one.
 * Put back: the walls, the tokens' places, the player's settings, the fight, the pause.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const CLOSED = 0, OPEN = 1, LOCKED = 2;

/** The player's page: pointer on `args.point`, what is drawn; then, with `args.click`, a left click, and what happened. */
const POINT = `
const wait = ms => new Promise(r => setTimeout(r, ms));
const view = canvas.app.view, token = canvas.tokens.get(args.tokenId), wall = canvas.walls.get(args.wallId);
canvas.tokens.activate();
token.control({ releaseOthers: true });
await canvas.animatePan({ ...args.point, duration: 0 });
await wait(500);
const at = canvas.clientCoordinatesFromCanvas(args.point);
const base = { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, pointerId: 1, pointerType: "mouse", isPrimary: true };
const said = [], sounds = [], notify = ui.notifications.notify, play = wall._playDoorSound;
ui.notifications.notify = function(message, ...rest) { said.push(String(message?.message ?? message)); return notify.call(this, message, ...rest); };
wall._playDoorSound = function(kind) { sounds.push(kind); return play.call(this, kind); };
let drawn = null, cursor = null;
try {
  view.dispatchEvent(new PointerEvent("pointermove", { ...base, clientX: 5, clientY: 5, button: -1, buttons: 0 }));
  await wait(120);
  view.dispatchEvent(new PointerEvent("pointermove", { ...base, button: -1, buttons: 0 }));
  await wait(500);
  const p = token._plannedMovement[game.user.id];
  const short = list => (list ?? []).map(w => [Math.round(w.x), Math.round(w.y), Math.round((w.cost ?? 0) * 100) / 100]);
  drawn = p ? { path: short(p.foundPath), beyond: short(p.unreachableWaypoints) } : null;
  cursor = [document.body.style.cursor, view.style.cursor, document.body.className].join("|");
  if ( args.click ) {
    // A left press of more than 350 ms is the core's ping, not an order. The first one of a page takes 3 times longer than the next
    // (172 to 194 ms measured, then 62), and more on a loaded machine: a press that lasted too long is done again.
    const x = token.document.x;
    for ( let n = 0; n < 3; n++ ) {
      const since = Date.now();
      view.dispatchEvent(new PointerEvent("pointerdown", { ...base, button: 0, buttons: 1 }));
      await wait(60);
      view.dispatchEvent(new PointerEvent("pointerup", { ...base, button: 0, buttons: 0 }));
      if ( Date.now() - since < 330 ) break;
      await wait(600);
      if ( (token.document.x !== x) || said.length ) break;
    }
    let still = 0, last = "";
    for ( let i = 0; (i < 80) && (still < 12); i++ ) {
      await wait(100);
      const now = [token.document.x, token.document.y, wall.document.ds, said.length].join();
      still = ((now === last) && (i > 10)) ? still + 1 : 0;
      last = now;
    }
  }
}
finally { delete ui.notifications.notify; if ( ui.notifications.notify !== notify ) ui.notifications.notify = notify; delete wall._playDoorSound; }
return { drawn, cursor, said, sounds, ds: wall.document.ds, x: token.document._source.x, y: token.document._source.y,
  locked: game.i18n.localize("DND5ECOMBAT.Porte.Verrouillee") };`;

const SETTINGS = `const before = {};
for ( const [key, value] of Object.entries(args.values) ) { before[key] = game.settings.get("dnd5e-combat", key); if ( before[key] !== value ) await game.settings.set("dnd5e-combat", key, value); }
return before;`;

export default {
  name: "porte-chemin-joueur — a player's path, drawn then walked, is the same to a far closed door and to a far locked one (MOV-122, MOV-173)",
  players: true,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Magicien") ) { ctx.log("Magicien missing: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const gm = (code, args={}) => ctx.call("run-script", { code, args, waitMs: 8000 }).then(r => r?.result);
    const who = await ctx.asPlayer("return { owner: !!game.actors.get(args.a)?.isOwner, gm: game.user.isGM, paused: game.paused };", { a: mage.actorId });
    if ( !ctx.expect(who?.owner && !who.gm, `a player's client, owner of the Magicien (${JSON.stringify(who)})`) ) return;
    if ( who.paused ) {
      await gm("game.togglePause(false, { broadcast: true }); return true;");
      ctx.restore(() => gm("game.togglePause(true, { broadcast: true }); return true;"));
    }
    const settings = await ctx.asPlayer(SETTINGS, { values: { clickToMove: "always", pathPreview: true } });
    ctx.restorePlayer(SETTINGS, { values: settings });   // while his page is open: its profile keeps a client setting

    const grid = await ctx.gridSize();
    const home = await ctx.position(mage);
    const x = home.x + (3 * grid), row = n => home.y + (n * grid);
    const made = await ctx.call("create-walls", { walls: [{ c: [x, row(-4), x, row(0)], preset: "wall" }, { c: [x, row(0), x, row(1)], preset: "door" },
      { c: [x, row(1), x, row(5)], preset: "wall" }] });
    const ids = (made?.walls ?? []).map(w => w.id ?? w._id);
    ctx.restore(async () => { for ( const id of ids ) await ctx.call("delete-scene-object", { type: "Wall", objectId: id }).catch(() => {}); });
    const doorId = (await gm("return canvas.scene.walls.filter(w => args.ids.includes(w.id) && w.door).map(w => w.id);", { ids }))?.[0];
    if ( !ctx.expect(!!doorId, `the wall and its door (${ids.length})`) ) return;

    const place = () => gm(`const t = canvas.scene.tokens.get(args.id); await t.move({ x: args.x, y: args.y, action: "displace" }, { animate: false });
      await t.clearMovementHistory?.(); return true;`, { id: mage.id, x: home.x, y: home.y });
    ctx.restore(place);
    const start = async ds => {
      await place();
      await ctx.call("update-scene-object", { type: "Wall", objectId: doorId, data: { ds } });
      await pause(900);
    };
    const point = { x: home.x + (5.5 * grid), y: home.y + (grid / 2) };
    const at = (ds, click) => start(ds).then(() => ctx.asPlayer(POINT, { tokenId: mage.id, wallId: doorId, point, click }));
    const spent = async () => (await ctx.engine("movement", { tokenId: mage.id }))?.combat;
    const show = r => JSON.stringify(r);
    const squares = r => (r.x - home.x) / grid;

    const clicks = async step => {
      const closed = await at(CLOSED, true);
      const paidClosed = await spent();
      ctx.expect((closed?.ds === OPEN) && (squares(closed) === 5) && !closed.said.length, `${step}. closed: up to the door, it opens, he goes on (${show(closed)})`);
      const locked = await at(LOCKED, true);
      const paid = await spent();
      ctx.expect((locked?.ds === LOCKED) && (squares(locked) === 2) && (locked.y === home.y) && (show(locked.said) === show([locked.locked]))
        && (show(locked.sounds) === show(["test"])), `${step}. locked: he stops in front of it, the handle, one sentence (${show(locked)})`);
      return { paid, paidClosed };
    };

    // 1, 2. In combat.
    await ctx.startCombat([mage]);
    await pause(1500);
    const closed = await at(CLOSED), locked = await at(LOCKED);
    ctx.expect(!!closed?.drawn && (closed.drawn.path.at(-1)[0] === home.x + (2 * grid)), `1. closed, hovering: a path is drawn up to the door (${show(closed)})`);
    ctx.expect((show(locked?.drawn) === show(closed?.drawn)) && (locked?.cursor === closed?.cursor), `1. locked: the same drawing, cost and cursor (${show(locked)})`);
    ctx.expect((closed?.sounds.length === 0) && (locked?.sounds.length === 0) && !locked.said.length, `1. hovering: no sound, nothing said (closed ${show(closed?.sounds)}, locked ${show(locked?.sounds)})`);
    const { paid, paidClosed } = await clicks(2);
    ctx.expect((paid?.spent === 10) && (paidClosed?.spent === 25), `2. movement spent: locked ${show(paid)}, closed ${show(paidClosed)}`);
    await gm("await game.combat?.delete(); return true;");
    await pause(1000);

    // 3. Out of combat.
    await clicks(3);

    // 4. The GM knows.
    const cell = { i: Math.round(home.y / grid), j: Math.round(home.x / grid) + 5 };
    await start(CLOSED);
    const open = await ctx.engine("plan", { tokenId: mage.id, cell });
    await start(LOCKED);
    const round = await ctx.engine("plan", { tokenId: mage.id, cell });
    ctx.expect((open?.door === doorId) && round?.found && !round.door, `4. the GM's plan: through the closed door (${open?.door}), round the locked one (${round?.door ?? "no door"})`);
  }
};
