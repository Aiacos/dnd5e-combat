/**
 * Issue #460, spec MENU.md MNU-01 and MNU-10 to MNU-13: the user setting "Opening the DAS menu" (`actorMenuGesture`), its
 * choices right-click and Shift + right-click (the middle click: `menu-clic-milieu`).
 * Real pointer events are dispatched on the board in the GM page (a pointermove to hover the token, then a right press and
 * release), the GM holding one creature token:
 *  1. right-click (as before): a plain right-click on another creature opens the engine's menu; Shift + right-click does not;
 *  2. Shift + right-click: a plain right-click on a creature leaves it to Foundry (its Token HUD opens on that token, no engine menu);
 *     Shift + right-click opens the engine's menu;
 *  3. Shift + right-click, a dead creature (a corpse is loot): the plain right-click still opens the engine's menu;
 *  4. Shift + right-click, a plain right-click on an empty cell still opens the cell's menu;
 *  5. Shift + right-click chosen, Shift + right-click on a creature that is not hostile, with offensive actions hidden: the auto-repeat of the held
 *     Shift does not reveal them; a new press does, and its release hides them again (§16.44 kept).
 * Restored: the setting, the dead status, the menu and the Token HUD closed, the token control.
 */
const SETTING = "actorMenuGesture";

/** Hovers `targetId` (or the scene point `point`) and right-clicks it, `shift` held, with `meId` in hand. What the board shows after. */
const CLICK = `
const pause = ms => new Promise(r => setTimeout(r, ms));
const view = canvas.app.view;
document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
canvas.hud.token?.close?.();
await pause(150);
canvas.tokens.releaseAll();
canvas.tokens.get(A.meId).control({ releaseOthers: true });
const target = A.targetId ? canvas.tokens.get(A.targetId) : null;
const at = canvas.clientCoordinatesFromCanvas(target ? target.center : A.point);
const base = { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, pointerId: 1, pointerType: "mouse", isPrimary: true, shiftKey: !!A.shift };
// The pointer leaves for a far corner of the view first, as a real mouse does between two clicks: a second press at the very same
// spot would find no hovered token (the HUD of the click before took the hover away).
view.dispatchEvent(new PointerEvent("pointermove", { ...base, clientX: 5, clientY: 5, button: -1, buttons: 0 }));
await pause(80);
view.dispatchEvent(new PointerEvent("pointermove", { ...base, button: -1, buttons: 0 }));
await pause(150);
const hover = canvas.tokens.hover?.id ?? null;
view.dispatchEvent(new PointerEvent("pointerdown", { ...base, button: 2, buttons: 2 }));
await pause(60);
view.dispatchEvent(new PointerEvent("pointerup", { ...base, button: 2, buttons: 0 }));
await pause(300);
const menu = document.querySelector(".dnd5e-combat-menu");
const hud = canvas.hud.token;
return { hover, menu: !!menu, entries: menu ? menu.querySelectorAll(":scope > button").length : 0, hint: !!menu?.querySelector(".hint"),
  hud: (hud?.rendered && hud.object) ? hud.object.id : null, controlled: canvas.tokens.controlled.map(t => t.id) };
`;

/** A Shift key event on the open menu (`type` keydown / keyup, `repeat`), then what the menu shows. */
const SHIFT = `
const pause = ms => new Promise(r => setTimeout(r, ms));
document.dispatchEvent(new KeyboardEvent(A.type, { key: "Shift", shiftKey: A.type === "keydown", repeat: !!A.repeat, bubbles: true }));
await pause(100);
const menu = document.querySelector(".dnd5e-combat-menu");
return { menu: !!menu, entries: menu ? menu.querySelectorAll(":scope > button").length : 0, hint: !!menu?.querySelector(".hint") };
`;

/** The creature tokens of the scene: id, name, disposition, actor type, dead or not. */
const TOKENS = `
return canvas.tokens.placeables.filter(t => t.actor && t.visible).map(t => ({ id: t.id, name: t.name, disposition: t.document.disposition,
  type: t.actor.type, dead: t.actor.statuses.has("dead"), x: t.center.x, y: t.center.y }));
`;

export default {
  name: "actor menu: the gesture « Shift + right-click » — plain right-click to Foundry's Token HUD, Shift opens the menu (issue #460)",

  async run(ctx) {
    await ctx.scene();
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `const A = ${JSON.stringify(args)};\n${code}` }))?.result;
    const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
    const all = await script(TOKENS);
    const creatures = all.filter(t => ["character", "npc"].includes(t.type) && !t.dead);
    const me = creatures.find(t => t.type === "character") ?? creatures[0];
    const friend = creatures.find(t => (t !== me) && (t.disposition === me?.disposition));
    const other = creatures.find(t => (t !== me) && (t !== friend)) ?? friend;
    if ( !me || !other ) { ctx.log("fewer than two living creatures on the scene: not applicable"); return; }
    ctx.log(`in hand: ${me.name}; target: ${other.name}; same side: ${friend?.name ?? "none"}`);

    const before = (await ctx.engine("setting", { key: SETTING })).now;
    ctx.restore(async () => {
      await ctx.engine("setting", { key: SETTING, value: before });
      await script(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); canvas.hud.token?.close?.();
        canvas.tokens.releaseAll(); return true;`);
    });
    const click = async (args) => { const r = await script(CLICK, { meId: me.id, ...args }); await pause(500); return r; };

    // 1. Right-click: as before.
    await ctx.engine("setting", { key: SETTING, value: "right" });
    let r = await click({ targetId: other.id });
    ctx.log(`off, plain: ${JSON.stringify(r)}`);
    ctx.expect(r.hover === other.id, `the pointer hovers ${other.name}`);
    ctx.expect(r.menu && (r.entries > 0) && (r.hud !== other.id), "right-click chosen: a plain right-click opens the engine's menu, not the Token HUD");
    r = await click({ targetId: other.id, shift: true });
    ctx.log(`off, Shift: ${JSON.stringify(r)}`);
    ctx.expect(!r.menu, "right-click chosen: Shift + right-click opens no engine menu (left to Foundry)");

    // 2. Shift + right-click.
    await ctx.engine("setting", { key: SETTING, value: "shift" });
    r = await click({ targetId: other.id });
    ctx.log(`on, plain: ${JSON.stringify(r)}`);
    ctx.expect(!r.menu, "Shift + right-click chosen: a plain right-click on a creature opens no engine menu");
    ctx.expect(r.hud === other.id, `Shift + right-click chosen: Foundry's Token HUD opens on ${other.name} (${r.hud})`);
    r = await click({ targetId: other.id, shift: true });
    ctx.log(`on, Shift: ${JSON.stringify(r)}`);
    ctx.expect(r.menu && (r.entries > 0) && (r.hud !== other.id), "Shift + right-click chosen: Shift + right-click opens the engine's menu");
    ctx.expect((r.controlled.length === 1) && (r.controlled[0] === me.id), "the token in hand stays the only one controlled");

    // 3. A corpse keeps its menu.
    const corpse = creatures.find(t => (t !== me) && (t !== friend) && (t.type === "npc")) ?? other;
    ctx.restore(() => script(`const a = canvas.tokens.get(A.id)?.actor; if ( a?.statuses.has("dead") ) await a.toggleStatusEffect("dead", { active: false }); return true;`, { id: corpse.id }));
    await script(`await canvas.tokens.get(A.id).actor.toggleStatusEffect("dead", { active: true, overlay: true }); return true;`, { id: corpse.id });
    await pause(300);
    r = await click({ targetId: corpse.id });
    ctx.log(`on, plain, dead: ${JSON.stringify(r)}`);
    ctx.expect(r.menu && (r.hud !== corpse.id), `Shift + right-click chosen: a plain right-click on a dead creature (${corpse.name}) still opens the engine's menu`);
    await script(`await canvas.tokens.get(A.id).actor.toggleStatusEffect("dead", { active: false }); return true;`, { id: corpse.id });

    // 4. An empty cell keeps its menu: a point three grid squares from the token in hand, away from every token.
    const size = await ctx.gridSize();
    const step = (typeof size === "number") ? size : (size?.size ?? 100);
    const spots = [[3, 0], [-3, 0], [0, 3], [0, -3], [3, 3], [-3, -3]].map(([dx, dy]) => ({ x: me.x + (dx * step), y: me.y + (dy * step) }));
    const free = spots.find(p => all.every(t => Math.hypot(t.x - p.x, t.y - p.y) > step));
    if ( free ) {
      r = await click({ point: free });
      ctx.log(`on, plain, cell: ${JSON.stringify(r)}`);
      ctx.expect(!r.hover && r.menu, "Shift + right-click chosen: a plain right-click on an empty cell still opens the cell's menu");
    }
    else ctx.log("no free cell found near the token in hand: cell case not played");

    // 5. Shift held since the opening does not reveal the hidden offensive actions; a new press does.
    if ( !friend ) { ctx.log("no creature on the same side: Shift-repeat case not played"); return; }
    r = await click({ targetId: friend.id, shift: true });
    ctx.log(`on, Shift, same side: ${JSON.stringify(r)}`);
    if ( !r.menu || !r.hint ) { ctx.log(`${friend.name}'s menu hides no offensive action: Shift-repeat case not played`); return; }
    const calm = r.entries;
    for ( let i = 0; i < 3; i++ ) r = await script(SHIFT, { type: "keydown", repeat: true });
    ctx.expect(r.menu && r.hint && (r.entries === calm), `the auto-repeat of the held Shift reveals nothing (${r.entries} entries, hint ${r.hint})`);
    r = await script(SHIFT, { type: "keyup" });
    ctx.expect(r.menu && r.hint && (r.entries === calm), "its release changes nothing");
    r = await script(SHIFT, { type: "keydown" });
    ctx.expect(r.menu && !r.hint && (r.entries > calm), `a new press reveals the offensive actions (${r.entries} entries)`);
    r = await script(SHIFT, { type: "keyup" });
    ctx.expect(r.menu && r.hint && (r.entries === calm), "and its release hides them again");
  }
};
