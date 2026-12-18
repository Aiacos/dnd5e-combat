/**
 * Issue #460, spec MENU.md MNU-12, MNU-14 and MNU-15: the gesture « middle click » of the setting "Opening the DAS menu"
 * (`actorMenuGesture`), GM side, and the former box carried over. Real pointer events are dispatched on the board in the GM page,
 * the GM holding one creature token:
 *  1. middle click on another creature: the engine's menu opens (no Token HUD); a middle press held with Shift, or a long middle
 *     press, opens nothing;
 *  2. every right-click on a creature is left to Foundry: a plain one opens its Token HUD, Shift + right-click opens no engine menu;
 *  3. a dead creature (a corpse is loot) and an empty cell keep their plain right-click menu; a middle click on an empty cell opens
 *     nothing;
 *  4. MNU-15: with no gesture stored for the GM and the former box « Menu only with Shift » ticked, the carry-over sets Shift +
 *     right-click and clears the former box; with a gesture already chosen, it changes nothing.
 * Restored: the gesture as it was stored (or not stored), the former box, the dead status, the menu and the Token HUD closed.
 */
const SETTING = "actorMenuGesture";

/** Hovers `targetId` (or the scene point `point`) and presses `button` (1 middle, 2 right) there for `hold` ms, `shift` held. */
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
view.dispatchEvent(new PointerEvent("pointermove", { ...base, clientX: 5, clientY: 5, button: -1, buttons: 0 }));
await pause(80);
view.dispatchEvent(new PointerEvent("pointermove", { ...base, button: -1, buttons: 0 }));
await pause(150);
const hover = canvas.tokens.hover?.id ?? null;
const down = new PointerEvent("pointerdown", { ...base, button: A.button, buttons: A.button === 1 ? 4 : 2 });
view.dispatchEvent(down);
await pause(A.hold ?? 60);
view.dispatchEvent(new PointerEvent("pointerup", { ...base, button: A.button, buttons: 0 }));
await pause(300);
const menu = document.querySelector(".dnd5e-combat-menu");
const hud = canvas.hud.token;
return { hover, taken: down.defaultPrevented, menu: !!menu, entries: menu ? menu.querySelectorAll(":scope > button").length : 0,
  hud: (hud?.rendered && hud.object) ? hud.object.id : null };
`;

/** The GM's stored gesture (null when none is stored) and the former box. */
const STORED = `
const doc = game.settings.storage.get("world").getSetting("dnd5e-combat.${SETTING}", game.userId);
return { stored: doc ? game.settings.get("dnd5e-combat", "${SETTING}") : null, former: game.settings.get("dnd5e-combat", "actorMenuShiftOnly") };
`;

/** Sets the GM's stored gesture (`A.gesture`, or none when null) and the former box (`A.former`), then runs the carry-over if `A.carry`. */
const PREPARE = `
const key = "dnd5e-combat.${SETTING}";
const mine = game.settings.storage.get("world").getSetting(key, game.userId);
if ( A.gesture === null ) await mine?.delete();
else await game.settings.set("dnd5e-combat", "${SETTING}", A.gesture);
await game.settings.set("dnd5e-combat", "actorMenuShiftOnly", A.former);
if ( A.carry ) await (await import("/modules/dnd5e-combat/scripts/ui/actor-menu.mjs")).carryFormerBox();
${STORED}`;

/** The creature tokens of the scene: id, name, disposition, actor type, dead or not. */
const TOKENS = `
return canvas.tokens.placeables.filter(t => t.actor && t.visible).map(t => ({ id: t.id, name: t.name, disposition: t.document.disposition,
  type: t.actor.type, dead: t.actor.statuses.has("dead"), x: t.center.x, y: t.center.y }));
`;

export default {
  name: "actor menu: the gesture « middle click » — the middle click opens the menu, every right-click on an actor is Foundry's (issue #460)",

  async run(ctx) {
    await ctx.scene();
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `const A = ${JSON.stringify(args)};\n${code}` }))?.result;
    const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
    const all = await script(TOKENS);
    const creatures = all.filter(t => ["character", "npc"].includes(t.type) && !t.dead);
    const me = creatures.find(t => t.type === "character") ?? creatures[0];
    const other = creatures.find(t => (t !== me) && (t.disposition !== me?.disposition)) ?? creatures.find(t => t !== me);
    if ( !me || !other ) { ctx.log("fewer than two living creatures on the scene: not applicable"); return; }
    ctx.log(`in hand: ${me.name}; target: ${other.name}`);

    const before = await script(STORED);
    ctx.restore(async () => {
      await script(PREPARE, { gesture: before?.stored ?? null, former: before?.former ?? false });
      await script(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); canvas.hud.token?.close?.();
        canvas.tokens.releaseAll(); return true;`);
    });
    const click = async (args) => { const r = await script(CLICK, { meId: me.id, button: 1, ...args }); await pause(500); return r; };
    await ctx.engine("setting", { key: SETTING, value: "middle" });

    // 1. The middle click on another creature.
    let r = await click({ targetId: other.id });
    ctx.log(`middle: ${JSON.stringify(r)}`);
    ctx.expect(r.hover === other.id, `the pointer hovers ${other.name}`);
    ctx.expect(r.menu && (r.entries > 0) && (r.hud !== other.id), "a middle click on a creature opens the engine's menu");
    ctx.expect(r.taken, "the engine takes the middle press (no browser auto-scroll, nothing else for Foundry)");
    r = await click({ targetId: other.id, shift: true });
    ctx.expect(!r.menu && !r.taken, `Shift + middle click opens nothing (${JSON.stringify({ menu: r.menu, taken: r.taken })})`);
    r = await click({ targetId: other.id, hold: 700 });
    ctx.expect(!r.menu, "a long middle press opens nothing");

    // 2. Every right-click on a creature is Foundry's.
    r = await click({ targetId: other.id, button: 2 });
    ctx.log(`right: ${JSON.stringify(r)}`);
    ctx.expect(!r.menu && (r.hud === other.id), `a plain right-click on ${other.name}: Foundry's Token HUD, no engine menu`);
    r = await click({ targetId: other.id, button: 2, shift: true });
    ctx.expect(!r.menu, "Shift + right-click on a creature: no engine menu");

    // 3. A corpse and an empty cell keep their plain right-click menu; a middle click on a cell opens nothing.
    const corpse = creatures.find(t => (t !== me) && (t !== other) && (t.type === "npc")) ?? other;
    ctx.restore(() => script(`const a = canvas.tokens.get(A.id)?.actor; if ( a?.statuses.has("dead") ) await a.toggleStatusEffect("dead", { active: false }); return true;`, { id: corpse.id }));
    await script(`await canvas.tokens.get(A.id).actor.toggleStatusEffect("dead", { active: true, overlay: true }); return true;`, { id: corpse.id });
    await pause(300);
    r = await click({ targetId: corpse.id, button: 2 });
    ctx.expect(r.menu && (r.hud !== corpse.id), `a plain right-click on a dead creature (${corpse.name}) still opens the engine's menu`);
    await script(`await canvas.tokens.get(A.id).actor.toggleStatusEffect("dead", { active: false }); return true;`, { id: corpse.id });
    const size = await ctx.gridSize();
    const step = (typeof size === "number") ? size : (size?.size ?? 100);
    const spots = [[3, 0], [-3, 0], [0, 3], [0, -3], [3, 3], [-3, -3]].map(([dx, dy]) => ({ x: me.x + (dx * step), y: me.y + (dy * step) }));
    const free = spots.find(p => all.every(t => Math.hypot(t.x - p.x, t.y - p.y) > step));
    if ( free ) {
      r = await click({ point: free, button: 2 });
      ctx.expect(!r.hover && r.menu, "a plain right-click on an empty cell still opens the cell's menu");
      r = await click({ point: free });
      ctx.expect(!r.menu && !r.taken, "a middle click on an empty cell opens nothing");
    }
    else ctx.log("no free cell found near the token in hand: cell cases not played");

    // 4. MNU-15: the former box carried over.
    r = await script(PREPARE, { gesture: null, former: true, carry: true });
    ctx.log(`carry, no gesture stored: ${JSON.stringify(r)}`);
    ctx.expect((r.stored === "shift") && (r.former === false), "the former box ticked, no gesture chosen: Shift + right-click, the former box cleared");
    r = await script(PREPARE, { gesture: "middle", former: true, carry: true });
    ctx.expect((r.stored === "middle") && (r.former === true), `a gesture already chosen: the carry-over changes nothing (${JSON.stringify(r)})`);
  }
};
