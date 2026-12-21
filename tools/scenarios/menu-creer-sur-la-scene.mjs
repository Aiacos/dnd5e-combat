/**
 * Spec MENU.md MNU-90 to MNU-95: the GM's « Create on canvas » button. The button is clicked for real in the token tools of the GM
 * page, the squares get real right-clicks; a test neighbour adds, through the hooks, a `create` entry and (when asked) another one.
 *  1. The button is there, beside « Theatre of the mind », and not pressed; a right-click on an empty square opens nothing and the
 *     press is left to Foundry; a square with another entry keeps it, without the `create` one;
 *  2. off, a token in hand: move and jump stay, the `create` entry is absent;
 *  3. off, a door and a token: their `create` entry shows;
 *  4. clicked: pressed, the hook fires `true`, `api.createOnCanvas.active()`; the square's menu has the entry, with a token too;
 *  5. the world setting hides the button: gone, off, the `create` entry gone; shown again: on, as it was;
 *  6. clicked again: off; a player: no button, off, cannot switch it.
 * Restored: the two settings, the placed door, the selected tokens, the menu.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const HELPERS = `
const pause = ms => new Promise(r => setTimeout(r, ms));
const das = game.modules.get("dnd5e-combat").api;
const toolButton = name => document.querySelector(\`#scene-controls-tools button[data-tool="\${name}"]\`);
const readTool = name => { const b = toolButton(name); return b ? { pressed: b.getAttribute("aria-pressed"), tip: b.getAttribute("aria-label") ?? b.dataset.tooltip ?? "",
  color: getComputedStyle(b).color, border: getComputedStyle(b).borderColor, index: [...b.closest("menu").querySelectorAll("button")].indexOf(b) } : null; };
const showTools = async () => { canvas.tokens.activate(); try { ui.controls.activate({ control: "tokens", tool: "select" }); } catch(err) { console.warn(err); } await pause(200); };
`;

const STATE = `${HELPERS}
await showTools();
const seen = [];
const id = Hooks.on("dnd5e-combat.createOnCanvas", active => seen.push(active));
if ( A.click ) { toolButton("das-create")?.click(); await pause(900); }
Hooks.off("dnd5e-combat.createOnCanvas", id);
return { tool: readTool("das-create"), theater: readTool("das-theater"), active: das.createOnCanvas.active(), seen };
`;

/** A right-click on the square `A.point` or the door `A.wallId`, or the menu of `A.target`, with the probes. */
const CLICK = `${HELPERS}
document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
canvas.tokens.releaseAll();
await showTools();
if ( A.me ) canvas.tokens.get(A.me).control({ releaseOthers: true });
await pause(100);
const hook = "dnd5e-combat." + (A.target ? "tokenMenu" : A.wallId ? "doorMenu" : "groundMenu");
const id = Hooks.on(hook, entries => {
  if ( !A.target ) entries.length = 0;   // registered last: the installed neighbours' entries go
  for ( const group of A.probes ) entries.push({ icon: "fa-solid fa-flask", label: "P-" + group, group, run: () => {} });
});
let taken = null;
let api;
try {
  if ( A.target ) {
    api = das.ui.tokenMenu(canvas.tokens.get(A.target));
    das.ui.showTokenMenu(canvas.tokens.get(A.target));
  } else {
    const wall = A.wallId ? canvas.walls.get(A.wallId) : null;
    api = wall ? das.ui.doorMenu(A.wallId) : das.ui.groundMenu(A.point);
    const where = wall ? { x: (wall.document.c[0] + wall.document.c[2]) / 2, y: (wall.document.c[1] + wall.document.c[3]) / 2 } : A.point;
    await canvas.animatePan({ x: where.x, y: where.y, duration: 0 });
    await pause(100);
    const at = canvas.clientCoordinatesFromCanvas(where);
    const base = { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, pointerId: 1, pointerType: "mouse", isPrimary: true };
    const view = canvas.app.view;
    view.dispatchEvent(new PointerEvent("pointermove", { ...base, clientX: 5, clientY: 5, button: -1, buttons: 0 }));
    await pause(80);
    view.dispatchEvent(new PointerEvent("pointermove", { ...base, button: -1, buttons: 0 }));
    await pause(200);
    const down = new PointerEvent("pointerdown", { ...base, button: 2, buttons: 2 });
    view.dispatchEvent(down);
    taken = down.defaultPrevented;
    await pause(60);
    view.dispatchEvent(new PointerEvent("pointerup", { ...base, button: 2, buttons: 0 }));
    await pause(300);
  }
} finally { Hooks.off(hook, id); }
const menu = document.querySelector(".dnd5e-combat-menu");
const labels = menu ? [...menu.querySelectorAll(":scope > button")].map(b => b.textContent.trim()) : null;
document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
return { labels, taken, api: api.map(e => e.label) };
`;

export default {
  name: "menu — the GM's « Create on canvas » button (spec MNU-90 to MNU-95)",
  players: true,

  async run(ctx) {
    await ctx.scene();
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `const A = ${JSON.stringify(args)};\n${code}`, waitMs: 30000 }))?.result;
    const tokens = await script(`return canvas.tokens.placeables.filter(t => t.actor && t.visible).map(t => ({ id: t.id, type: t.actor.type, x: t.center.x, y: t.center.y }));`);
    const me = tokens.find(t => t.type === "character") ?? tokens[0];
    const other = tokens.find(t => t.id !== me?.id);
    if ( !me || !other ) throw new Error("the scene needs two tokens");
    const grid = await ctx.gridSize();
    const step = (typeof grid === "number") ? grid : (grid?.size ?? 100);
    const spots = [[3, 0], [-3, 0], [0, 3], [0, -3], [3, 3], [-3, -3], [5, 5], [-5, -5]].map(([dx, dy]) => ({ x: me.x + (dx * step), y: me.y + (dy * step) }));
    const clear = d => p => tokens.every(t => Math.hypot(t.x - p.x, t.y - p.y) > step * d);
    const point = spots.find(clear(1.5));
    const doorSpot = spots.filter(p => p !== point).find(clear(2));
    if ( !point || !doorSpot ) throw new Error("no free cell near the token");
    const set = (key, value) => ctx.engine("setting", { key, value });
    const shown = await set("createOnCanvasButton", true);
    ctx.restore(() => set("createOnCanvasButton", shown.before));
    const state = await set("createOnCanvas", false);
    ctx.restore(() => set("createOnCanvas", state.before));
    ctx.restore(() => script(`document.querySelector(".dnd5e-combat-menu")?.remove(); canvas.tokens.releaseAll(); return true;`).catch(() => {}));
    const created = await ctx.call("create-walls", { walls: [{ c: [doorSpot.x, doorSpot.y - (step / 2), doorSpot.x, doorSpot.y + (step / 2)], preset: "door" }] });
    const wallId = created?.walls?.[0]?.id ?? created?.walls?.[0]?._id ?? null;
    if ( !wallId ) throw new Error(`door not created (${JSON.stringify(created).slice(0, 200)})`);
    ctx.restore(() => ctx.call("delete-scene-object", { type: "Wall", objectId: wallId }).catch(() => {}));
    await pause(800);
    const click = args => script(CLICK, { me: null, probes: ["create"], ...args });
    const CREATE = "P-create";

    // 1. Off.
    let s = await script(STATE);
    ctx.expect(s.tool && (s.tool.pressed === "false") && !s.active, `the button is there, not pressed (${JSON.stringify(s.tool)})`);
    ctx.expect(s.theater && (s.tool?.index === s.theater.index + 1), `right after « Theatre of the mind » (${s.theater?.index} → ${s.tool?.index})`);
    ctx.expect((s.tool?.color === s.theater?.color) && (s.tool?.border === s.theater?.border), "off, it looks like its neighbour that is off");
    let r = await click({ point });
    ctx.expect((r.labels === null) && !r.taken && !r.api.length, `off, empty square: no menu, press left to Foundry (${JSON.stringify(r)})`);
    r = await click({ point, probes: ["trap", "create"] });
    ctx.expect(JSON.stringify(r.labels) === '["P-trap"]', `off, a square with a trap: its entry alone (${JSON.stringify(r.labels)})`);

    // 2, 3. A token in hand; a door, a token.
    r = await click({ point, me: me.id });
    ctx.expect((r.labels?.length >= 2) && !r.labels.includes(CREATE), `off, a token in hand: move and jump, nothing to create (${JSON.stringify(r.labels)})`);
    const moves = r.labels ?? [];
    r = await click({ wallId });
    ctx.expect(r.labels?.includes(CREATE), `off, a door: the entry shows (${JSON.stringify(r.labels)})`);
    r = await click({ target: other.id });
    ctx.expect(r.labels?.includes(CREATE), "off, a token: the entry shows");

    // 4. On, by a real click on the button.
    s = await script(STATE, { click: true });
    ctx.expect((s.tool?.pressed === "true") && s.active && (JSON.stringify(s.seen) === "[true]"), `clicked: pressed, the hook says on (${JSON.stringify({ pressed: s.tool?.pressed, active: s.active, seen: s.seen })})`);
    r = await click({ point });
    ctx.expect((JSON.stringify(r.labels) === `["${CREATE}"]`) && (JSON.stringify(r.api) === JSON.stringify(r.labels)), `on, empty square: the entry, in the menu and the API (${JSON.stringify(r)})`);
    r = await click({ point, me: me.id });
    ctx.expect(JSON.stringify(r.labels) === JSON.stringify([CREATE, ...moves]), `on, a token in hand: the entry, then move and jump (${JSON.stringify(r.labels)})`);

    // 5. Hidden, then shown again.
    await set("createOnCanvasButton", false);
    await pause(800);
    s = await script(STATE);
    r = await click({ point });
    ctx.expect(!s.tool && s.theater && !s.active && (r.labels === null), `hidden: no button, off, no menu (${JSON.stringify({ tool: s.tool, active: s.active, labels: r.labels })})`);
    await set("createOnCanvasButton", true);
    await pause(800);
    s = await script(STATE);
    ctx.expect((s.tool?.pressed === "true") && s.active, "shown again: on, as it was");

    // 6. Off again; a player.
    const player = await ctx.asPlayer(`
      const das = game.modules.get("dnd5e-combat").api;
      return { gm: game.user.isGM, active: das.createOnCanvas.active(), set: await das.createOnCanvas.set(true),
        tool: "das-create" in (ui.controls.controls.tokens?.tools ?? {}) };`).catch(err => ({ error: String(err) }));
    if ( player?.error ) ctx.log(`player page not available: ${player.error}`);
    else ctx.expect(!player.gm && !player.active && (player.set === false) && !player.tool, `player: no button, off, cannot switch it (${JSON.stringify(player)})`);
    s = await script(STATE, { click: true });
    ctx.expect((s.tool?.pressed === "false") && !s.active && (JSON.stringify(s.seen) === "[false]"), `clicked again: off (${JSON.stringify(s.seen)})`);
  }
};
