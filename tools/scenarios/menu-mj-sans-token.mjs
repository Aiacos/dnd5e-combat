/**
 * Issue #470, spec MENU.md MNU-60 to MNU-65: the GM's menu of a cell and of a door with no token in hand. Real pointer events on
 * the board in the GM page; a door is placed for the scenario, a probe is added through the hooks `groundMenu` / `doorMenu`.
 *  1. No token selected, a plain right-click on a free cell: the menu opens with the probe only (no move, no jump), and the hook
 *     got `token: null` and the clicked point; with no probe nothing opens and the engine does not take the press;
 *  2. a closed door: the menu holds « Lock » only (no open, pick, force), the press is taken, the door did NOT change at the click
 *     (Foundry's instant lock is not played on top); choosing « Lock » locks it; Ctrl + right-click on it is Foundry's quick
 *     unlock, with no menu;
 *  3. an open door: nothing to offer → no menu and the press is left to Foundry; with a probe: the probe alone;
 *  4. `api.ui.groundMenu` / `doorMenu` (`placeMenu` without `tokenId`) return the same labels as the menus;
 *  5. another tool, a dragged right-click, a long press: no menu; two tokens selected count as no token in hand;
 *  6. one token in hand: unchanged (its own entries, the probe gets that token);
 *  7. a player with no token in hand: nothing new (empty API menus, no menu on a right-click).
 * Entries neighbour modules add (DAS · Loot & Trade: « Create a trap here »…) are emptied by a listener that runs last, so the
 * scenario holds whichever neighbours are installed; step 4 keeps them, on both sides of the comparison.
 * « Create on canvas » is on for the whole scenario and the probe is a `create` entry (off: scenario `menu-creer-sur-la-scene`).
 * Restored: that button, the placed door, the selected tokens, the tool, the menu, the view.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const PROBE = "DAS probe 470";

/** Presses and releases `A.button` at a cell (`A.point`) or on the icon of the door `A.wallId`; reads what happened. */
const CLICK = `
const pause = ms => new Promise(r => setTimeout(r, ms));
const view = canvas.app.view;
document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
canvas.hud.token?.close?.();
await pause(150);
canvas.tokens.releaseAll();
for ( const id of (A.hold_ids ?? []) ) canvas.tokens.get(id)?.control({ releaseOthers: false });
if ( A.tool ) { try { ui.controls.activate({ control: "tokens", tool: A.tool }); } catch(err) { console.warn(err); } }
else { canvas.tokens.activate(); try { ui.controls.activate({ control: "tokens", tool: "select" }); } catch(err) { console.warn(err); } }
await pause(100);
const wall = A.wallId ? canvas.walls.get(A.wallId) : null;
const where = wall ? { x: (wall.document.c[0] + wall.document.c[2]) / 2, y: (wall.document.c[1] + wall.document.c[3]) / 2 } : A.point;
if ( wall ) await canvas.animatePan({ x: where.x, y: where.y, duration: 0 });
const at = canvas.clientCoordinatesFromCanvas(where);
const mods = { shiftKey: !!A.shift, ctrlKey: !!A.ctrl, altKey: !!A.alt };
const base = { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, pointerId: 1, pointerType: "mouse", isPrimary: true, ...mods };
view.dispatchEvent(new PointerEvent("pointermove", { ...base, clientX: 5, clientY: 5, button: -1, buttons: 0 }));
await pause(80);
view.dispatchEvent(new PointerEvent("pointermove", { ...base, button: -1, buttons: 0 }));
await pause(200);
const seen = [];
const hooks = [];
for ( const name of ["groundMenu", "doorMenu"] ) {
  hooks.push([\`dnd5e-combat.\${name}\`, Hooks.on(\`dnd5e-combat.\${name}\`, (entries, context) => {
    if ( !A.neighbours ) entries.length = 0;   // registered last: the entries of the installed neighbours are already there
    if ( !A.probe ) return;
    seen.push({ hook: name, token: context.token?.id ?? null, wall: context.wall?.id ?? null, point: context.point ?? null });
    entries.push({ icon: "fa-solid fa-flask", label: A.probe, group: "create", run: () => {} });
  })]);
}
const hoverWall = canvas.walls.hover?.id ?? null;
const ds0 = wall?.document.ds ?? null;
const down = new PointerEvent("pointerdown", { ...base, button: 2, buttons: 2 });
view.dispatchEvent(down);
await pause(A.hold ?? 60);
const dsAtPress = wall?.document.ds ?? null;
if ( A.drag ) view.dispatchEvent(new PointerEvent("pointermove", { ...base, clientX: at.x + 40, clientY: at.y + 40, button: -1, buttons: 2 }));
view.dispatchEvent(new PointerEvent("pointerup", { ...base, clientX: A.drag ? at.x + 40 : at.x, clientY: A.drag ? at.y + 40 : at.y, button: 2, buttons: 0 }));
await pause(300);
for ( const [hook, id] of hooks ) Hooks.off(hook, id);
const menu = document.querySelector(".dnd5e-combat-menu");
const labels = menu ? [...menu.querySelectorAll(":scope > button")].map(b => b.textContent.trim()) : [];
if ( A.choose && menu ) {
  const button = [...menu.querySelectorAll(":scope > button")].find(b => b.textContent.trim() === A.choose);
  button?.click();
  await pause(600);
}
return { hoverWall, taken: down.defaultPrevented, menu: !!menu, labels, seen, ds0, dsAtPress, dsAfter: wall?.document.ds ?? null,
  controlled: canvas.tokens.controlled.length };
`;

export default {
  name: "menu — the GM with no token in hand gets the menu of a cell and of a door (issue #470)",
  players: true,

  async run(ctx) {
    await ctx.scene();
    const creating = await ctx.engine("setting", { key: "createOnCanvas", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "createOnCanvas", value: creating.before }));
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `const A = ${JSON.stringify(args)};\n${code}`, waitMs: 30000 }))?.result;
    const tokens = await script(`return canvas.tokens.placeables.filter(t => t.actor && t.visible).map(t => ({ id: t.id, type: t.actor.type, x: t.center.x, y: t.center.y }));`);
    const me = tokens.find(t => t.type === "character") ?? tokens[0];
    if ( !me ) { ctx.log("no token on the scene: not applicable"); return; }
    const second = tokens.find(t => t.id !== me.id);
    const grid = await ctx.gridSize();
    const step = (typeof grid === "number") ? grid : (grid?.size ?? 100);
    const spots = [[3, 0], [-3, 0], [0, 3], [0, -3], [3, 3], [-3, -3], [5, 5], [-5, -5]].map(([dx, dy]) => ({ x: me.x + (dx * step), y: me.y + (dy * step) }));
    const free = spots.find(p => tokens.every(t => Math.hypot(t.x - p.x, t.y - p.y) > step * 1.5));
    if ( !free ) { ctx.log("no free cell near the token: not applicable"); return; }
    const doorSpot = spots.filter(p => p !== free).find(p => tokens.every(t => Math.hypot(t.x - p.x, t.y - p.y) > step * 2)
      && (Math.hypot(p.x - free.x, p.y - free.y) > step * 2));
    if ( !doorSpot ) { ctx.log("no spot for a door: not applicable"); return; }
    const created = await ctx.call("create-walls", { walls: [{ c: [doorSpot.x, doorSpot.y - (step / 2), doorSpot.x, doorSpot.y + (step / 2)], preset: "door" }] });
    const wallId = created?.walls?.[0]?.id ?? created?.walls?.[0]?._id ?? null;
    if ( !wallId ) throw new Error(`door not created (${JSON.stringify(created).slice(0, 200)})`);
    ctx.restore(async () => {
      await ctx.call("delete-scene-object", { type: "Wall", objectId: wallId }).catch(() => {});
      await script(`document.querySelector(".dnd5e-combat-menu")?.remove(); canvas.tokens.releaseAll(); return true;`).catch(() => {});
    });
    const setState = ds => ctx.call("update-scene-object", { type: "Wall", objectId: wallId, data: { ds } });
    await pause(800);
    const click = async args => { const r = await script(CLICK, { wallId: args.door ? wallId : null, point: free, probe: PROBE, ...args }); await pause(300); return r; };
    ctx.log(`token: ${me.id}; cell ${JSON.stringify(free)}; door ${wallId}`);

    // 1. A free cell, no token in hand.
    let r = await click({ probe: PROBE });
    ctx.expect(r.menu && (r.labels.length === 1) && (r.labels[0] === PROBE), `cell, no token: the probe alone (${JSON.stringify(r.labels)})`);
    ctx.expect(r.seen.some(s => (s.hook === "groundMenu") && (s.token === null) && s.point && (Math.abs(s.point.x - free.x) < step) && (Math.abs(s.point.y - free.y) < step)),
      `the hook got token null and the point (${JSON.stringify(r.seen[0])})`);
    r = await click({ probe: null });
    ctx.expect(!r.menu && !r.taken, `cell, no entry: no menu, press not taken (${JSON.stringify({ menu: r.menu, taken: r.taken })})`);

    // 2. A closed door.
    await setState(0);
    await pause(300);
    r = await click({ door: true, probe: null });
    ctx.expect(r.hoverWall === wallId, `the pointer hovers the door icon (${r.hoverWall})`);
    ctx.expect(r.menu && (r.labels.length === 1) && /lock|verrou/i.test(r.labels[0]) && !/unlock|d[ée]verrou/i.test(r.labels[0]), `closed door, no token: « Lock » only (${JSON.stringify(r.labels)})`);
    ctx.expect(r.taken && (r.dsAtPress === 0) && (r.dsAfter === 0), `the press is taken and the door did not change at the click (${r.dsAtPress} → ${r.dsAfter})`);
    r = await click({ door: true, probe: null, choose: (await script(`return game.i18n.localize("DND5ECOMBAT.Menu.Verrouiller");`)) });
    ctx.expect(r.menu && (r.dsAfter === 2), `choosing « Lock » locks the door (${r.labels} → ds ${r.dsAfter})`);
    r = await click({ door: true, probe: null, ctrl: true });
    ctx.expect(!r.menu && !r.taken && (r.dsAfter === 0), `Ctrl + right-click: Foundry's quick unlock, no menu (taken ${r.taken}, ds ${r.dsAfter})`);

    // 3. An open door.
    await setState(1);
    await pause(300);
    r = await click({ door: true, probe: null });
    ctx.expect(!r.menu && !r.taken && (r.dsAfter === 1), `open door, nothing to offer: no menu, press left to Foundry (${JSON.stringify({ menu: r.menu, taken: r.taken })})`);
    r = await click({ door: true, probe: PROBE });
    ctx.expect(r.menu && (r.labels.length === 1) && (r.labels[0] === PROBE) && r.seen.some(s => (s.hook === "doorMenu") && (s.token === null) && (s.wall === wallId)),
      `open door with a probe: the probe alone, token null (${JSON.stringify(r.labels)})`);

    // 4. The API gives the same entries.
    await setState(0);
    await pause(300);
    r = await click({ door: true, probe: PROBE, neighbours: true });
    const viaApi = await ctx.engine("placeMenu", { wallId, probe: PROBE, probeGroup: "create" });
    ctx.expect(JSON.stringify(viaApi.labels) === JSON.stringify(r.labels), `api.ui.doorMenu = the menu (${JSON.stringify(viaApi.labels)} / ${JSON.stringify(r.labels)})`);
    ctx.expect(viaApi.seen.every(s => s.token === null), "the API hook context has token null");
    r = await click({ probe: PROBE, neighbours: true });
    const ground = await ctx.engine("placeMenu", { x: free.x, y: free.y, probe: PROBE, probeGroup: "create" });
    ctx.expect(JSON.stringify(ground.labels) === JSON.stringify(r.labels), `api.ui.groundMenu = the menu (${JSON.stringify(ground.labels)} / ${JSON.stringify(r.labels)})`);

    // 5. Other tool, drag, long press, two tokens.
    r = await click({ probe: PROBE, tool: "ruler" });
    ctx.expect(!r.menu, "another tool (ruler): no menu");
    r = await click({ probe: PROBE, drag: true });
    ctx.expect(!r.menu, "a dragged right-click: no menu");
    r = await click({ probe: PROBE, hold: 700 });
    ctx.expect(!r.menu, "a long press: no menu");
    if ( second ) {
      r = await click({ probe: PROBE, hold_ids: [me.id, second.id] });
      ctx.expect(r.menu && (r.controlled === 2) && (r.labels.length === 1), `two tokens selected count as no token in hand (${JSON.stringify(r.labels)})`);
    }
    else ctx.log("one token only: the two-token case is not played");

    // 6. One token in hand: unchanged.
    r = await click({ probe: PROBE, hold_ids: [me.id] });
    ctx.expect(r.menu && r.labels.includes(PROBE) && (r.labels.length > 1), `one token in hand: its own entries stay (${JSON.stringify(r.labels)})`);
    ctx.expect(r.seen.some(s => s.token === me.id), "the hook got that token");
    r = await click({ door: true, probe: null, hold_ids: [me.id] });
    ctx.expect(r.menu && (r.labels.length > 1), `door with a token in hand: open / pick entries stay (${JSON.stringify(r.labels)})`);

    // 7. A player with no token in hand gets nothing new.
    const player = await ctx.asPlayer(`
      const api = game.modules.get("dnd5e-combat").api.ui;
      canvas.tokens.releaseAll();
      const wall = canvas.walls.get(args.wallId);
      return { ground: api.groundMenu({ x: args.x, y: args.y }).length, door: wall ? api.doorMenu(args.wallId).length : null, gm: game.user.isGM };`,
      { wallId, x: free.x, y: free.y }).catch(err => ({ error: String(err) }));
    if ( player?.error ) ctx.log(`player page not available: ${player.error}`);
    else ctx.expect(!player.gm && (player.ground === 0) && (player.door === 0 || player.door === null), `player: empty API menus (${JSON.stringify(player)})`);
  }
};
