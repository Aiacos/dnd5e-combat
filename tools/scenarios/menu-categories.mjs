/**
 * Spec MENU.md MNU-80 to MNU-83: the categories of the context menu. The menus are opened for real in the GM page; two test
 * neighbours add entries through the hooks (one with `group`, one without), after the installed neighbours' are removed.
 *  1. Another creature's menu, a token in hand: the engine's categories, a line between two, none first, last or doubled; the
 *     neighbour's group in one piece although pushed around others; its entry in the engine's `gm` joins the GM tools; the entry
 *     without a group stays after them and draws no line; « Token HUD » then « Bug report… » come last (MNU-84); the lines are not focusable, every entry is;
 *     Each hidden by its setting (MNU-110, MNU-111): « Token HUD », « Request a roll », « Bug report… » leave, the rest stays;
 *  2. Shift shows the offensive actions: still sound; on a creature made friendly, the hint line is last with no line before it;
 *  3. the quick-conditions drawer stays the last child, and the Token HUD column the first;
 *  4. a cell: a neighbour without group before the engine's move entries, no line; with a group, one line;
 *  5. a door: open… then the GM's lock, a line between them;
 *  6. `api.ui.tokenMenu` / `groundMenu` / `doorMenu`: the same labels in the same order, with `group`.
 * Restored: the target's disposition, the placed door, the selected tokens, the menu, the hooks, the HUD column setting.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Opens the menu of `A.target` / `A.point` / `A.wallId` with the probes `A.probes`, and reads it as drawn. */
const READ = `
const pause = ms => new Promise(r => setTimeout(r, ms));
const api = game.modules.get("dnd5e-combat").api.ui;
document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
canvas.tokens.releaseAll();
if ( A.me ) canvas.tokens.get(A.me).control({ releaseOthers: true });
await pause(100);
const hook = "dnd5e-combat." + (A.target ? "tokenMenu" : A.wallId ? "doorMenu" : "groundMenu");
// Registered last: the entries of the installed neighbours (without a group, or alone in the list) go.
const id = Hooks.on(hook, entries => {
  if ( A.target ) { for ( let i = entries.length - 1; i >= 0; i-- ) if ( !entries[i].group ) entries.splice(i, 1); }
  else entries.length = 0;
  for ( const p of A.probes ?? [] ) entries.push({ icon: "fa-solid fa-flask", label: p.label, run: () => {}, ...(p.group ? { group: p.group } : {}) });
});
const read = menu => menu ? [...menu.children].map(c => c.tagName === "BUTTON" ? { label: c.textContent.trim() }
  : c.getAttribute("role") === "separator" ? { line: true, focusable: c.tabIndex >= 0, height: c.getBoundingClientRect().height, color: getComputedStyle(c).backgroundColor }
  : { other: c.className }) : null;
const out = {};
try {
  if ( A.target ) {
    out.api = api.tokenMenu(canvas.tokens.get(A.target)).map(e => ({ label: e.label, group: e.group ?? null }));
    out.menu = read(api.showTokenMenu(canvas.tokens.get(A.target)));
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift", shiftKey: true, bubbles: true }));
    await pause(80);
    out.shift = read(document.querySelector(".dnd5e-combat-menu"));
    document.dispatchEvent(new KeyboardEvent("keyup", { key: "Shift", bubbles: true }));
    await pause(80);
    out.released = read(document.querySelector(".dnd5e-combat-menu"));
    const buttons = [...document.querySelectorAll(".dnd5e-combat-menu > button")];
    out.keyboard = buttons.every(b => { b.focus(); return document.activeElement === b; });
  }
  else {
    const wall = A.wallId ? canvas.walls.get(A.wallId) : null;
    out.api = (wall ? api.doorMenu(A.wallId) : api.groundMenu(A.point)).map(e => ({ label: e.label, group: e.group ?? null }));
    const where = wall ? { x: (wall.document.c[0] + wall.document.c[2]) / 2, y: (wall.document.c[1] + wall.document.c[3]) / 2 } : A.point;
    await canvas.animatePan({ x: where.x, y: where.y, duration: 0 });
    try { ui.controls.activate({ control: "tokens", tool: "select" }); } catch(err) { console.warn(err); }
    await pause(150);
    const at = canvas.clientCoordinatesFromCanvas(where);
    const base = { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, pointerId: 1, pointerType: "mouse", isPrimary: true };
    const view = canvas.app.view;
    view.dispatchEvent(new PointerEvent("pointermove", { ...base, clientX: 5, clientY: 5, button: -1, buttons: 0 }));
    await pause(80);
    view.dispatchEvent(new PointerEvent("pointermove", { ...base, button: -1, buttons: 0 }));
    await pause(200);
    // A page that stalls between the press and the release makes a long press, which opens no menu (over 350 ms, ui/pointer-mouse.mjs):
    // that gesture alone is made again. Any other empty menu stays a failure, with what the gesture was in "out.gesture".
    out.gesture = [];
    for ( let n = 0; n < 3; n++ ) {
      const pressed = Date.now();
      view.dispatchEvent(new PointerEvent("pointerdown", { ...base, button: 2, buttons: 2 }));
      await pause(60);
      const state = { hover: canvas.tokens.hover?.name ?? null, tool: ui.controls.tool?.name, tokens: canvas.tokens.active, controlled: canvas.tokens.controlled.length };
      view.dispatchEvent(new PointerEvent("pointerup", { ...base, button: 2, buttons: 0 }));
      const press = Date.now() - pressed;
      await pause(300);
      out.menu = read(document.querySelector(".dnd5e-combat-menu"));
      out.gesture.push({ press, ...state });
      if ( out.menu || (press <= 350) ) break;
    }
  }
} finally {
  Hooks.off(hook, id);
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
}
return out;
`;

/** The menu as text: labels, "|" for a line, "[class]" for anything else. */
const text = menu => (menu ?? []).map(c => (c.line ? "|" : c.other ? `[${c.other}]` : c.label)).join(" · ");
/** How the right-clicks were made, when no menu came or one had to be made again. */
const gesture = r => ((r.menu && (r.gesture.length === 1)) ? "" : ` — right-clicks: ${JSON.stringify(r.gesture)}`);
/** Are the lines sound: never first, last or doubled among the entries (the column, the hint and the drawer set aside)? */
function sound(menu) {
  const core = (menu ?? []).filter(c => c.line || c.label);
  return core.length > 0 && !core[0].line && !core.at(-1).line && core.every((c, i) => !c.line || !core[i + 1]?.line);
}
const labels = menu => (menu ?? []).filter(c => c.label).map(c => c.label);
/** How many lines the groups of the API entries call for. */
const changes = api => api.map(e => e.group).filter(Boolean).filter((g, i, all) => i && (g !== all[i - 1])).length;

export default {
  name: "menu — the entries come in categories, with a line between two (spec MNU-80 to MNU-83)",

  async run(ctx) {
    await ctx.scene();
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `const A = ${JSON.stringify(args)};\n${code}`, waitMs: 30000 }))?.result;
    const tokens = await script(`return canvas.tokens.placeables.filter(t => t.actor && t.visible && !t.actor.statuses.has("dead")).map(t => ({ id: t.id, type: t.actor.type, disposition: t.document.disposition, x: t.center.x, y: t.center.y }));`);
    const me = tokens.find(t => t.type === "character") ?? tokens[0];
    const target = tokens.find(t => (t.id !== me?.id) && (t.type === "npc")) ?? tokens.find(t => t.id !== me?.id);
    if ( !me || !target ) throw new Error("the scene needs two tokens");
    ctx.restore(() => script(`document.querySelector(".dnd5e-combat-menu")?.remove(); canvas.tokens.releaseAll(); return true;`).catch(() => {}));
    const hud = await ctx.engine("setting", { key: "actorMenuHud", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "actorMenuHud", value: hud.before }));

    // MNU-84: the last category, after every other entry.
    const words = await script(`return ["DND5ECOMBAT.Menu.Hud", "DND5ECOMBAT.Debogueur.Menu"].map(k => game.i18n.localize(k));`);
    const closes = menu => JSON.stringify(labels(menu).slice(-2)) === JSON.stringify(words);

    // 1. Another creature's menu.
    const probes = [{ label: "T1", group: "das-test" }, { label: "OLD" }, { label: "GM+", group: "gm" }, { label: "T2", group: "das-test" }];
    let r = await script(READ, { me: me.id, target: target.id, probes });
    ctx.log(text(r.menu));
    ctx.expect(sound(r.menu), "token: no line first, last or doubled");
    const lines = r.menu.filter(c => c.line);
    ctx.expect((lines.length >= 3) && (lines.length === changes(r.api)), `token: one line per change of category (${lines.length} / ${changes(r.api)})`);
    ctx.expect(lines.every(l => !l.focusable && (l.height >= 1) && !/^rgba\(.*, 0\)$|transparent/.test(l.color)), `the lines are drawn and the keyboard skips them (${JSON.stringify(lines[0])})`);
    ctx.expect(r.keyboard === true, "every entry takes the keyboard focus");
    const flat = text(r.menu);
    ctx.expect(flat.includes("| · T1 · T2"), "the neighbour's category in one piece, a line before it");
    const gm = r.api.filter(e => e.group === "gm").map(e => e.label);
    ctx.expect((gm.length > 1) && (gm.at(-1) === "GM+"), `an entry of a neighbour joins the GM tools (${JSON.stringify(gm)})`);
    ctx.expect(labels(r.menu).includes("OLD") && !flat.includes("| · OLD"), "the entry without a category draws no line");
    ctx.expect(JSON.stringify(r.api.map(e => e.label)) === JSON.stringify(labels(r.menu)), "api.ui.tokenMenu: the menu's order");
    ctx.expect(closes(r.menu), `« ${words.join(" », « ")} » come last, after the neighbours' entries (${JSON.stringify(labels(r.menu).slice(-3))})`);
    ctx.expect(r.api.find(e => e.label === "OLD").group === null, "api.ui.tokenMenu: no `group` on that entry");

    // MNU-110, MNU-111: what the settings hide.
    const whole = labels(r.menu);
    const roll = await script(`return game.i18n.localize("DND5ECOMBAT.JetGroupe.Menu");`);
    for ( const [key, label] of [["tokenHudMenu", words[0]], ["groupRollMenu", roll], ["debugMenu", words[1]]] ) {
      const { before } = await ctx.engine("setting", { key, value: false });
      ctx.restore(() => ctx.engine("setting", { key, value: before }));
      const { menu } = await script(READ, { me: me.id, target: target.id, probes });
      ctx.expect(whole.includes(label) && (JSON.stringify(labels(menu)) === JSON.stringify(whole.filter(l => l !== label))) && sound(menu), `${key} off: « ${label} » alone is gone (${JSON.stringify(labels(menu).slice(-4))})`);
      await ctx.engine("setting", { key, value: true });
    }

    // 2, 3. Shift, the hint line, the drawer and the column.
    ctx.expect(sound(r.shift) && sound(r.released), `Shift pressed, then released: still sound (${text(r.shift)})`);
    ctx.expect(text(r.released) === text(r.menu), "Shift released: the first menu again");
    const kinds = r.menu.map(c => (c.line ? "line" : c.other ?? "entry"));
    ctx.expect(/quick-conditions/.test(kinds.at(-1)), `the quick-conditions drawer stays last (${kinds.at(-1)})`);
    ctx.expect(/hud-column/.test(kinds[0]), `the Token HUD column stays first (${kinds[0]})`);
    // The hint line is drawn on a creature that is not hostile: the target takes the side of the token in hand.
    const side = disposition => script(`await canvas.scene.tokens.get(A.id).update({ disposition: A.disposition }); return true;`, { id: target.id, disposition });
    ctx.restore(() => side(target.disposition));
    await side(me.disposition);
    r = await script(READ, { me: me.id, target: target.id, probes });
    ctx.expect(closes(r.menu) && closes(r.shift), "a friendly target, Shift released or held: they still come last, before the hint");
    const calm = r.menu.map(c => (c.line ? "line" : c.other ?? "entry"));
    const hint = calm.indexOf("hint");
    ctx.expect(hint > 0, `a friendly target: the Shift hint is drawn (${text(r.menu)})`);
    ctx.expect((calm[hint - 1] === "entry") && !calm.slice(hint).some(k => (k === "entry") || (k === "line")), "the Shift hint after every entry, no line before or after it");
    ctx.expect(sound(r.menu) && sound(r.shift) && (labels(r.shift).length > labels(r.menu).length), `Shift adds the offensive actions, the lines still sound (${text(r.shift)})`);
    ctx.expect(text(r.released) === text(r.menu), "friendly target, Shift released: the calm menu again");
    await side(target.disposition);

    r = await script(READ, { me: me.id, target: me.id, probes });
    ctx.expect(sound(r.menu) && closes(r.menu), `one's own token: they come last too (${text(r.menu)})`);

    // 4. A cell.
    const grid = await ctx.gridSize();
    const step = (typeof grid === "number") ? grid : (grid?.size ?? 100);
    const spots = [[3, 0], [-3, 0], [0, 3], [0, -3], [3, 3], [-3, -3], [5, 5], [-5, -5]].map(([dx, dy]) => ({ x: me.x + (dx * step), y: me.y + (dy * step) }));
    const clear = d => p => tokens.every(t => Math.hypot(t.x - p.x, t.y - p.y) > step * d);
    const point = spots.find(clear(1.5));
    if ( !point ) throw new Error("no free cell near the token");
    r = await script(READ, { me: me.id, point, probes: [{ label: "OLD" }] });
    ctx.expect((labels(r.menu)[0] === "OLD") && (labels(r.menu).length > 1) && !r.menu.some(c => c.line), `cell, a neighbour without category: as before (${text(r.menu)})${gesture(r)}`);
    r = await script(READ, { me: me.id, point, probes: [{ label: "T1", group: "das-test" }] });
    ctx.expect(text(r.menu).startsWith("T1 · | · ") && (r.menu.filter(c => c.line).length === 1), `cell, with a category: one line (${text(r.menu)})${gesture(r)}`);
    ctx.expect(JSON.stringify(r.api.map(e => e.label)) === JSON.stringify(labels(r.menu)) && r.api.slice(1).every(e => e.group === "move"),
      `api.ui.groundMenu: the same, « move » (${JSON.stringify(r.api)})`);

    // 5. A door.
    const doorSpot = spots.filter(p => p !== point).find(clear(2));
    if ( !doorSpot ) throw new Error("no spot for a door");
    const created = await ctx.call("create-walls", { walls: [{ c: [doorSpot.x, doorSpot.y - (step / 2), doorSpot.x, doorSpot.y + (step / 2)], preset: "door" }] });
    const wallId = created?.walls?.[0]?.id ?? created?.walls?.[0]?._id ?? null;
    if ( !wallId ) throw new Error(`door not created (${JSON.stringify(created).slice(0, 200)})`);
    ctx.restore(() => ctx.call("delete-scene-object", { type: "Wall", objectId: wallId }).catch(() => {}));
    await pause(800);
    r = await script(READ, { me: me.id, wallId, probes: [{ label: "T1", group: "das-test" }] });
    ctx.expect(sound(r.menu) && (r.menu.filter(c => c.line).length === 2) && (JSON.stringify([...new Set(r.api.map(e => e.group))]) === '["door","das-test","gm"]'),
      `door: open, the neighbour's, then the GM's lock, a line between each (${text(r.menu)})${gesture(r)}`);
    ctx.expect(JSON.stringify(r.api.map(e => e.label)) === JSON.stringify(labels(r.menu)), "api.ui.doorMenu: the menu's order");
    r = await script(READ, { me: null, wallId, probes: [] });
    ctx.expect((labels(r.menu).length === 1) && !r.menu.some(c => c.line), `door, no token in hand: « Lock » alone, no line (${text(r.menu)})${gesture(r)}`);
  }
};
