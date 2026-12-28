/**
 * Click-to-move against Foundry's « Left Click to Release » (`core.leftClickRelease`, a client setting, off by default): with both on, a
 * left click on a free square used to deselect the token at the press, so that the release found no token to move, without a word
 * (reported on Discord; issue #43, MOV-184). Real pointer events on the board, the « Magicien » of the « Arène de test », on the GM's
 * client then on a real player's client. On each, out of combat:
 *  1. contrast, Foundry's setting off: the click walks the token to the square, and it stays selected;
 *  2. both on: the click walks it there too, and it stays selected;
 *  3. both on, Ctrl + click (never an order of the engine): Foundry's own click, the token is deselected and does not move;
 *  4. Foundry's setting on, click-to-move off: Foundry's own click, the token is deselected and does not move.
 *  5. both on, a press that moves away (a drag): Foundry's selection box, which ends round the token: selected, no move;
 *  6. both on, a press that lasts: Foundry's ping, no move.
 * Then in combat, on each: 7. both on, click-to-move « in combat only »: the click walks it, still selected, 10 ft spent.
 * Put back: the fight, the settings of both clients, the token's place, the pause.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const SETTINGS = `const before = {};
for ( const [id, value] of Object.entries(args.values) ) {
  const [ns, key] = id.split("/");
  before[id] = game.settings.get(ns, key);
  if ( before[id] !== value ) await game.settings.set(ns, key, value);
}
return before;`;

/** Both on, a token in hand: a drag from `args.point` to `args.to` (a box round the token), or a press held `args.hold` ms; what came of it. */
const PRESS = `
const wait = ms => new Promise(r => setTimeout(r, ms));
const view = canvas.app.view, token = canvas.tokens.get(args.tokenId), controls = canvas.controls;
canvas.tokens.activate();
ui.controls.activate({ control: "tokens", tool: "select" });
token.control({ releaseOthers: true });
await canvas.animatePan({ ...args.point, duration: 0 });
await wait(400);
const base = { bubbles: true, cancelable: true, pointerId: 1, pointerType: "mouse", isPrimary: true };
const send = (type, at, button, buttons) => view.dispatchEvent(new PointerEvent(type, { ...base, clientX: at.x, clientY: at.y, button, buttons }));
const at = canvas.clientCoordinatesFromCanvas(args.point), from = { x: token.document._source.x, y: token.document._source.y };
let pings = 0, box = 0;
const longPress = controls._onLongPress, drawSelect = controls.drawSelect;
controls._onLongPress = function(...rest) { pings++; return longPress.apply(this, rest); };
controls.drawSelect = function(...rest) { box++; return drawSelect.apply(this, rest); };
try {
  send("pointermove", { x: 5, y: 5 }, -1, 0);
  await wait(120);
  send("pointermove", at, -1, 0);
  await wait(300);
  send("pointerdown", at, 0, 1);
  let end = at;
  if ( args.to ) {
    end = canvas.clientCoordinatesFromCanvas(args.to);
    for ( let i = 1; i <= 8; i++ ) {
      await wait(40);
      send("pointermove", { x: at.x + ((end.x - at.x) * i / 8), y: at.y + ((end.y - at.y) * i / 8) }, -1, 1);
    }
    await wait(60);
  }
  else await wait(args.hold);
  send("pointerup", end, 0, 0);
  await wait(900);
}
finally { delete controls._onLongPress; delete controls.drawSelect; }
return { pings, box, after: token.controlled, dx: token.document._source.x - from.x, dy: token.document._source.y - from.y };`;

/** Points at `args.point`, clicks it, and tells what was selected before the press, after it and after the release, and the token's place. */
const CLICK = `
const wait = ms => new Promise(r => setTimeout(r, ms));
const view = canvas.app.view, token = canvas.tokens.get(args.tokenId);
canvas.tokens.activate();
ui.controls.activate({ control: "tokens", tool: "select" });
token.control({ releaseOthers: true });
await canvas.animatePan({ ...args.point, duration: 0 });
await wait(400);
const at = canvas.clientCoordinatesFromCanvas(args.point);
const base = { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, pointerId: 1, pointerType: "mouse", isPrimary: true, ctrlKey: !!args.ctrl };
view.dispatchEvent(new PointerEvent("pointermove", { ...base, clientX: 5, clientY: 5, button: -1, buttons: 0 }));
await wait(120);
view.dispatchEvent(new PointerEvent("pointermove", { ...base, button: -1, buttons: 0 }));
await wait(400);
const path = token._plannedMovement[game.user.id]?.foundPath?.length ?? 0;
const from = { x: token.document._source.x, y: token.document._source.y };
let atPress, held;
// A press of more than 350 ms is Foundry's ping, not an order: on a loaded machine, one that lasted too long is done again.
for ( let n = 0; n < 3; n++ ) {
  token.control({ releaseOthers: true });
  const since = Date.now();
  view.dispatchEvent(new PointerEvent("pointerdown", { ...base, button: 0, buttons: 1 }));
  atPress = token.controlled;
  await wait(60);
  view.dispatchEvent(new PointerEvent("pointerup", { ...base, button: 0, buttons: 0 }));
  held = Date.now() - since;
  if ( held < 330 ) break;
  await wait(600);
}
let still = 0, last = "";
for ( let i = 0; (i < 60) && (still < 10); i++ ) {
  await wait(100);
  const now = [token.document.x, token.document.y].join();
  still = ((now === last) && (i > 8)) ? still + 1 : 0;
  last = now;
}
return { path, atPress, held, after: token.controlled, dx: token.document._source.x - from.x, dy: token.document._source.y - from.y,
  release: game.settings.get("core", "leftClickRelease"), move: game.settings.get("dnd5e-combat", "clickToMove"), gm: game.user.isGM };`;

export default {
  name: "click-move-deselect — click-to-move with Foundry's « Left Click to Release » on, GM and player (issue #43)",
  players: true,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Magicien") ) { ctx.log("Magicien missing: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const gm = (code, args={}) => ctx.call("run-script", { code, args, waitMs: 20000 }).then(r => r?.result);
    const who = await ctx.asPlayer("return { owner: !!game.actors.get(args.a)?.isOwner, gm: game.user.isGM, paused: game.paused };", { a: mage.actorId });
    if ( !ctx.expect(who?.owner && !who.gm, `a player's client, owner of the Magicien (${JSON.stringify(who)})`) ) return;
    if ( who.paused ) {
      await gm("game.togglePause(false, { broadcast: true }); return true;");
      ctx.restore(() => gm("game.togglePause(true, { broadcast: true }); return true;"));
    }
    const grid = await ctx.gridSize();
    const home = await ctx.position(mage);
    const place = () => gm(`const t = canvas.scene.tokens.get(args.id); await t.move({ x: args.x, y: args.y, action: "displace" }, { animate: false });
      await t.clearMovementHistory?.(); return true;`, { id: mage.id, x: home.x, y: home.y });
    ctx.restore(place);

    const values = (release, move) => ({ "core/leftClickRelease": release, "dnd5e-combat/clickToMove": move });
    const gmBefore = await gm(SETTINGS, { values: values(false, "always") });
    ctx.restore(() => gm(SETTINGS, { values: gmBefore }));
    const playerBefore = await ctx.asPlayer(SETTINGS, { values: values(false, "always") });
    ctx.restorePlayer(SETTINGS, { values: playerBefore });   // while the page is open: its profile keeps a client setting

    const point = { x: home.x + (2.5 * grid), y: home.y + (grid / 2) };
    const pages = [["GM", gm], ["player", (code, args) => ctx.asPlayer(code, args)]];
    for ( const [side, page] of pages ) {
      const click = async (release, move, ctrl=false) => {
        await place();
        await page(SETTINGS, { values: values(release, move) });
        await pause(500);
        return page(CLICK, { tokenId: mage.id, point, ctrl });
      };
      const walked = r => (r?.dx === 2 * grid) && (r.dy === 0) && r.after;
      const released = r => (r?.dx === 0) && (r.dy === 0) && !r.after;

      const off = await click(false, "always");
      ctx.expect(walked(off), `${side} 1. Foundry's setting off: it walks, still selected (${JSON.stringify(off)})`);
      const both = await click(true, "always");
      ctx.expect(walked(both), `${side} 2. both on: it walks, still selected (${JSON.stringify(both)})`);
      const ctrl = await click(true, "always", true);
      ctx.expect(released(ctrl), `${side} 3. both on, Ctrl + click: Foundry deselects it, no move (${JSON.stringify(ctrl)})`);
      const none = await click(true, "off");
      ctx.expect(released(none), `${side} 4. click-to-move off: Foundry deselects it, no move (${JSON.stringify(none)})`);

      await place();
      await page(SETTINGS, { values: values(true, "always") });
      await pause(500);
      const drag = await page(PRESS, { tokenId: mage.id, point, to: { x: home.x - (0.4 * grid), y: home.y + (1.4 * grid) } });
      ctx.expect(drag?.box && drag.after && !drag.dx && !drag.dy, `${side} 5. a drag: Foundry's selection box, round the token, no move (${JSON.stringify(drag)})`);
      const ping = await page(PRESS, { tokenId: mage.id, point, hold: 1100 });
      ctx.expect((ping?.pings === 1) && !ping.dx && !ping.dy, `${side} 6. a press that lasts: Foundry's ping, no move (${JSON.stringify(ping)})`);
    }

    for ( const [side, page] of pages ) {
      await place();
      await ctx.startCombat([mage]);
      await pause(1500);
      await page(SETTINGS, { values: values(true, "combat") });
      await pause(300);
      const fight = await page(CLICK, { tokenId: mage.id, point });
      const spent = (await ctx.engine("movement", { tokenId: mage.id }))?.combat?.spent;
      ctx.expect((fight?.dx === 2 * grid) && !fight.dy && fight.after && (spent === 10), `${side} 7. in combat: it walks, still selected, 10 ft spent (${spent}, ${JSON.stringify(fight)})`);
      await gm("await game.combat?.delete(); return true;");
      await pause(800);
    }
  }
};
