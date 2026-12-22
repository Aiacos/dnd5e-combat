/**
 * The page side of the scenarios of the context menu's portraits (`menu-portraits-*`, spec MENU.md MNU-101 and after): real pointer
 * events on the board and what the open menu shows. Each string is the body of a function that gets `A` (its arguments), on any client.
 */

/** Reads the open menu: `READ()`. */
export const READ = `
const pause = ms => new Promise(r => setTimeout(r, ms));
const READ = () => {
  const menu = document.querySelector(".dnd5e-combat-menu");
  const strip = menu?.querySelector(":scope > .dnd5e-combat-menu-portraits");
  const box = strip?.getBoundingClientRect();
  const at = menu?.getBoundingClientRect();
  const focused = document.activeElement;
  return { menu: !!menu, html: menu?.outerHTML ?? "", name: menu?.querySelector(":scope > .dnd5e-combat-menu-target")?.textContent ?? null,
    portraits: [...(strip?.querySelectorAll("button") ?? [])].map(b => ({ kind: b.dataset.kind, label: b.getAttribute("aria-label"),
      pressed: b.getAttribute("aria-pressed") === "true", img: b.querySelector("img")?.getAttribute("src") ?? null,
      icon: b.querySelector("i")?.className ?? null, focused: b === focused })),
    group: strip?.getAttribute("aria-label") ?? null,
    strip: box ? { left: box.left, right: box.right, height: box.height, scrolls: strip.scrollHeight > strip.clientHeight + 1 } : null,
    left: at?.left ?? null, top: at?.top ?? null,
    labels: menu ? [...menu.querySelectorAll(":scope > button")].map(b => b.textContent.trim()) : [],
    about: menu ? [...menu.querySelectorAll(":scope > button")].map(b => b.textContent.trim()).find(l => l.startsWith("DAS stack"))?.slice(10) ?? null : null,
    hud: (canvas.hud.token?.rendered && canvas.hud.token.object) ? canvas.hud.token.object.id : null,
    controlled: canvas.tokens.controlled.map(t => t.id) };
};
`;

/**
 * The probe neighbour, for as long as the page lives or until UNPROBE: every token's and door's menu gets one entry that says what it
 * is about and who acts, « DAS stack <target>/<acting token> »; the token `A.quiet` gets no entry at all.
 */
export const PROBE = `
window.dasStackHooks?.forEach(([name, id]) => Hooks.off(name, id));
const add = (entries, about, me) => entries.push({ icon: "fa-solid fa-flask", label: "DAS stack " + about + "/" + (me ?? "none"), run: () => {} });
window.dasStackHooks = [
  ["dnd5e-combat.tokenMenu", Hooks.on("dnd5e-combat.tokenMenu", (entries, { target, token }) => {
    if ( target.id === A.quiet ) entries.length = 0;
    else add(entries, target.id, token?.id);
  })],
  ["dnd5e-combat.doorMenu", Hooks.on("dnd5e-combat.doorMenu", (entries, { wall, token }) => add(entries, wall.id, token?.id))]
];
return true;`;

export const UNPROBE = `
window.dasStackHooks?.forEach(([name, id]) => Hooks.off(name, id));
delete window.dasStackHooks;
document.querySelector(".dnd5e-combat-menu")?.remove();
await canvas.hud.token?.close?.();
canvas.tokens.releaseAll();
return true;`;

/**
 * Right-clicks the point `A.point` of the scene with the tokens `A.hold` selected; `A.edge`: that point brought close to the window's
 * left edge first. Returns the menu, and `taken` (the engine took the press), `hover`, `door` (what Foundry hovers), `stackVisible`
 * (the tokens `A.watch` this client shows).
 */
export const PRESS = `${READ}
const view = canvas.app.view;
document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
await canvas.hud.token?.close?.();
document.querySelector(".dnd5e-combat-menu")?.remove();
canvas.tokens.activate();
ui.controls.activate({ control: "tokens", tool: "select" });
canvas.tokens.releaseAll();
for ( const id of (A.hold ?? []) ) canvas.tokens.get(id)?.control({ releaseOthers: false });
const shift = A.edge ? ((window.innerWidth / 2) - 12) / canvas.stage.scale.x : 0;
await canvas.animatePan({ x: A.point.x + shift, y: A.point.y, duration: 0 });
await pause(650);   // the engine's double right-click window is over, the vision is drawn
const at = canvas.clientCoordinatesFromCanvas(A.point);
const base = { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, pointerId: 1, pointerType: "mouse", isPrimary: true };
view.dispatchEvent(new PointerEvent("pointermove", { ...base, clientX: 5, clientY: 5, button: -1, buttons: 0 }));
await pause(80);
view.dispatchEvent(new PointerEvent("pointermove", { ...base, button: -1, buttons: 0 }));
await pause(200);
const hover = canvas.tokens.hover?.id ?? null;
const door = canvas.walls.hover?.id ?? null;
const down = new PointerEvent("pointerdown", { ...base, button: 2, buttons: 2 });
view.dispatchEvent(down);
await pause(50);
view.dispatchEvent(new PointerEvent("pointerup", { ...base, button: 2, buttons: 0 }));
await pause(400);
return { taken: down.defaultPrevented, hover, door, at: { x: at.x, y: at.y }, gm: game.user.isGM,
  shown: (A.watch ?? []).filter(id => canvas.tokens.get(id)?.visible), ...READ() };`;

/**
 * Everything this client is told from now on, until SPY_OFF: Foundry's notifications and the engine's notices above a token. SPY_READ
 * clicks the entry `A.entry` of the open menu, waits, and returns what was said since the last reading.
 */
export const SPY = `
window.dasSpy ??= { said: [], notify: ui.notifications.notify,
  notice: Hooks.on("dnd5e-combat.notice", ({ text }) => { window.dasSpy.said.push(String(text)); }) };
ui.notifications.notify = function(message, ...rest) { window.dasSpy.said.push(String(message?.message ?? message)); return window.dasSpy.notify.call(this, message, ...rest); };
return true;`;
export const SPY_READ = `
const button = [...document.querySelectorAll(".dnd5e-combat-menu > button")].find(b => b.textContent.trim() === A.entry);
window.dasSpy.said.length = 0;
button?.click();
await new Promise(r => setTimeout(r, A.wait ?? 700));
return { clicked: !!button, said: [...window.dasSpy.said] };`;
export const SPY_OFF = `
if ( window.dasSpy ) { ui.notifications.notify = window.dasSpy.notify; Hooks.off("dnd5e-combat.notice", window.dasSpy.notice); delete window.dasSpy; }
return true;`;

/** Clicks the portrait number `A.pick` of the open menu. */
export const PICK = `${READ}
document.querySelectorAll(".dnd5e-combat-menu-portraits button")[A.pick]?.click();
await pause(250);
return READ();`;

/** Right-clicks the portrait number `A.pick` of the open menu, as a mouse does; `stopped`: the browser's own menu was held back. */
export const PICK_RIGHT = `${READ}
const portrait = document.querySelectorAll(".dnd5e-combat-menu-portraits button")[A.pick];
const box = portrait?.getBoundingClientRect();
const mouse = { bubbles: true, cancelable: true, clientX: box?.x + 5, clientY: box?.y + 5, button: 2, pointerId: 1, pointerType: "mouse", isPrimary: true };
const tooltip = portrait?.dataset.tooltipHtml ?? portrait?.dataset.tooltipText ?? null;
portrait?.dispatchEvent(new PointerEvent("pointerdown", { ...mouse, buttons: 2 }));
portrait?.dispatchEvent(new PointerEvent("pointerup", { ...mouse, buttons: 0 }));
const context = new PointerEvent("contextmenu", { ...mouse, buttons: 0 });
portrait?.dispatchEvent(context);
await pause(500);
return { stopped: context.defaultPrevented, tooltip, ...READ() };`;

/** On the GM's page: places one unlinked token of the actor `A.actorId` per item of `A.tokens` (token data), returns their ids. */
export const PLACE = `
const actor = game.actors.get(A.actorId);
const data = [];
for ( const change of A.tokens ) data.push((await actor.getTokenDocument({ actorLink: false, hidden: false, ...change })).toObject());
const made = await canvas.scene.createEmbeddedDocuments("Token", data);
await new Promise(r => setTimeout(r, 900));
return made.map(t => ({ id: t.id, name: t.name, elevation: t.elevation, img: t.texture.src }));`;

/** On the GM's page: a free square two to four squares from the token `A.near`, in its sight; its corner, its centre and the grid size. */
export const FREE_SQUARE = `
const me = canvas.tokens.get(A.near);
const size = canvas.grid.size;
const others = canvas.tokens.placeables.filter(t => t !== me);
for ( const [dx, dy] of [[2, 0], [0, 2], [-2, 0], [0, -2], [2, 2], [-2, 2], [2, -2], [-2, -2], [3, 0], [0, 3], [-3, 0], [0, -3], [4, 0], [0, 4]] ) {
  const x = me.document.x + (dx * size);
  const y = me.document.y + (dy * size);
  const center = { x: x + (size / 2), y: y + (size / 2) };
  if ( !canvas.dimensions.sceneRect.contains(center.x, center.y) ) continue;
  if ( others.some(t => t.bounds.pad(size / 2).contains(center.x, center.y)) ) continue;
  if ( CONFIG.Canvas.polygonBackends.sight.testCollision(me.center, center, { type: "sight", mode: "any" }) ) continue;
  if ( canvas.walls.doors.some(w => Math.hypot(w.center.x - center.x, w.center.y - center.y) < size * 1.5) ) continue;
  return { x, y, center, size };
}
return null;`;
