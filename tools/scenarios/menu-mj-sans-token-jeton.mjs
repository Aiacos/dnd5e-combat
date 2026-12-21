/**
 * Issue #470, spec MENU.md MNU-66 to MNU-70: the GM's menu of a token with no token in hand. Real pointer events on the board in
 * the GM page; a probe is added through the hook `tokenMenu`, as a neighbour module does.
 *  1. No token selected, a plain right-click on a creature: the engine takes the press, its menu opens with Observe, Token HUD and
 *     the probe, no attack and no Shift hint; Foundry neither selects the token nor opens its HUD; the hook got `token: null`,
 *     `aggressive: false`; choosing the probe runs it; choosing « Token HUD » opens Foundry's HUD on that token;
 *  2. `api.ui.tokenMenu` (`menu` without `tokenId`) returns the same labels;
 *  3. gesture « Shift + right-click »: a plain right-click is Foundry's (selection and HUD), Shift + right-click opens the menu;
 *     gesture « middle click »: a plain right-click is Foundry's;
 *  4. a corpse: the plain right-click opens the menu, whatever the gesture;
 *  5. Ctrl held, another tool, a drag, a long press: no engine menu; a double right-click opens the sheet;
 *  6. two tokens selected: Foundry's click as before — its HUD opens, no engine menu, the selection stays, the hook is not fired;
 *  7. one token in hand: unchanged (Attack entries on a hostile creature, the hook gets that token);
 *  8. a player with no token in hand: empty API menu, no engine menu on a real right-click.
 * Restored: the gesture, the dead status, the sheet, the HUD, the menu, the selection, the tool.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const PROBE = "DAS probe 470";
const SETTING = "actorMenuGesture";

/** Right-clicks the token `A.target` (`A.times` times) with `A.hold_ids` selected; reads what happened. Runs on any client. */
const CLICK = `
const pause = ms => new Promise(r => setTimeout(r, ms));
const view = canvas.app.view;
document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
await canvas.hud.token?.close?.();
document.querySelector(".dnd5e-combat-menu")?.remove();
await pause(150);
canvas.tokens.activate();
try { ui.controls.activate({ control: "tokens", tool: A.tool ?? "select" }); } catch(err) { console.warn(err); }
canvas.tokens.releaseAll();
for ( const id of (A.hold_ids ?? []) ) canvas.tokens.get(id)?.control({ releaseOthers: false });
const token = canvas.tokens.get(A.target);
await canvas.animatePan({ x: token.center.x, y: token.center.y, duration: 0 });
await pause(600);   // the engine's double right-click window is over
const at = canvas.clientCoordinatesFromCanvas(token.center);
const base = { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, pointerId: 1, pointerType: "mouse", isPrimary: true,
  shiftKey: !!A.shift, ctrlKey: !!A.ctrl };
view.dispatchEvent(new PointerEvent("pointermove", { ...base, clientX: 5, clientY: 5, button: -1, buttons: 0 }));
await pause(80);
view.dispatchEvent(new PointerEvent("pointermove", { ...base, button: -1, buttons: 0 }));
await pause(200);
const hover = canvas.tokens.hover?.id ?? null;
const seen = [];
const hook = A.probe ? Hooks.on("dnd5e-combat.tokenMenu", (entries, context) => {
  seen.push({ token: context.token?.id ?? null, target: context.target?.id ?? null, aggressive: context.aggressive });
  entries.push({ icon: "fa-solid fa-flask", label: A.probe, run: () => { window.das470 = (window.das470 ?? 0) + 1; } });
}) : null;
window.das470 = 0;
let taken = false;
for ( let i = 0; i < (A.times ?? 1); i++ ) {
  const down = new PointerEvent("pointerdown", { ...base, button: 2, buttons: 2 });
  view.dispatchEvent(down);
  taken = down.defaultPrevented;
  await pause(A.hold ?? 40);
  if ( A.drag ) view.dispatchEvent(new PointerEvent("pointermove", { ...base, clientX: at.x + 40, clientY: at.y + 40, button: -1, buttons: 2 }));
  const end = A.drag ? { clientX: at.x + 40, clientY: at.y + 40 } : {};
  view.dispatchEvent(new PointerEvent("pointerup", { ...base, ...end, button: 2, buttons: 0 }));
  await pause(40);
}
await pause(400);
if ( hook !== null ) Hooks.off("dnd5e-combat.tokenMenu", hook);
const menu = document.querySelector(".dnd5e-combat-menu");
const buttons = menu ? [...menu.querySelectorAll(":scope > button")] : [];
const labels = buttons.map(b => b.textContent.trim());
const hudOf = () => (canvas.hud.token?.rendered && canvas.hud.token.object) ? canvas.hud.token.object.id : null;
const out = { hover, taken, menu: !!menu, labels, hint: !!menu?.querySelector(".hint"), seen, hud: hudOf(),
  controlled: canvas.tokens.controlled.map(t => t.id), sheet: !!token.document.sheet?.rendered || !!token.actor?.sheet?.rendered };
if ( A.choose ) {
  buttons.find(b => b.textContent.trim() === A.choose)?.click();
  await pause(700);
  out.after = { ran: window.das470, hud: hudOf(), menu: !!document.querySelector(".dnd5e-combat-menu") };
}
return out;
`;

export default {
  name: "menu — the GM with no token in hand gets the menu of a token (issue #470)",
  players: true,

  async run(ctx) {
    await ctx.scene();
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `const A = ${JSON.stringify(args)};\n${code}`, waitMs: 30000 }))?.result;
    const creatures = await script(`return canvas.tokens.placeables.filter(t => t.actor && t.visible && ["character", "npc"].includes(t.actor.type)
      && !t.actor.statuses.has("dead")).map(t => ({ id: t.id, type: t.actor.type, disposition: t.document.disposition }));`);
    const me = creatures.find(t => t.type === "character");
    const foe = creatures.find(t => (t.type === "npc") && (t.disposition === -1));
    if ( !me || !foe ) throw new Error(`the scene needs a character and a hostile creature (${JSON.stringify(creatures)})`);
    const words = await script(`return { observe: game.i18n.localize("DND5ECOMBAT.Menu.Observer"), hud: game.i18n.localize("DND5ECOMBAT.Menu.Hud"),
      attack: game.i18n.format("DND5ECOMBAT.Menu.Attaquer", { name: "" }).trim(), gesture: game.settings.get("dnd5e-combat", "${SETTING}") };`);
    const setGesture = value => script(`await game.settings.set("dnd5e-combat", "${SETTING}", A.value); return true;`, { value });
    const setDead = active => script(`await canvas.tokens.get(A.id).actor.toggleStatusEffect("dead", { active: A.active }); return true;`, { id: foe.id, active });
    const closeAll = () => script(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      await canvas.hud.token?.close?.(); const t = canvas.tokens.get(A.id);
      for ( const s of [t.document.sheet, t.actor?.sheet] ) if ( s?.rendered ) await s.close();
      ui.controls.activate({ control: "tokens", tool: "select" }); canvas.tokens.releaseAll(); return true;`, { id: foe.id });
    ctx.restore(async () => {
      await setGesture(words.gesture).catch(() => {});
      await setDead(false).catch(() => {});
      await closeAll().catch(() => {});
    });
    const click = (args={}) => script(CLICK, { target: foe.id, probe: PROBE, ...args });
    const isAttack = label => label.startsWith(words.attack);
    await setGesture("right");

    // 1. No token selected, the default gesture.
    let r = await click({ choose: PROBE });
    ctx.expect(r.hover === foe.id, `the pointer hovers the creature (${r.hover})`);
    ctx.expect(r.taken && r.menu && r.labels.includes(words.observe) && r.labels.includes(words.hud) && r.labels.includes(PROBE),
      `the menu opens with Observe, Token HUD and the probe (${JSON.stringify(r.labels)})`);
    ctx.expect(!r.labels.some(isAttack) && !r.hint, "no attack, no Shift hint");
    ctx.expect((r.hud === null) && !r.controlled.length, `Foundry neither selects nor opens its HUD (${JSON.stringify({ hud: r.hud, controlled: r.controlled })})`);
    ctx.expect(r.seen.length && r.seen.every(s => (s.token === null) && (s.target === foe.id) && (s.aggressive === false)),
      `the hook got token null, the target, aggressive false (${JSON.stringify(r.seen[0])})`);
    ctx.expect((r.after.ran === 1) && !r.after.menu, `the probe runs once and the menu closes (${JSON.stringify(r.after)})`);
    const viaMenu = r.labels;
    r = await click({ choose: words.hud });
    ctx.expect(r.after.hud === foe.id, `« Token HUD » opens Foundry's HUD on that token (${r.after.hud})`);

    // 2. The API gives the same entries (less the probe).
    const api = await ctx.engine("menu", { targetId: foe.id });
    ctx.expect(JSON.stringify(api.labels) === JSON.stringify(viaMenu.filter(l => l !== PROBE)), `api.ui.tokenMenu = the menu (${JSON.stringify(api.labels)})`);

    // 3. The GM's gesture.
    await setGesture("shift");
    r = await click();
    ctx.expect(!r.taken && !r.menu && (r.hud === foe.id) && r.controlled.includes(foe.id), `Shift chosen, plain right-click: Foundry's selection and HUD (${JSON.stringify({ menu: r.menu, hud: r.hud })})`);
    r = await click({ shift: true });
    ctx.expect(r.menu && r.labels.includes(PROBE) && !r.controlled.length, `Shift chosen, Shift + right-click: the menu (${JSON.stringify(r.labels)})`);
    await setGesture("middle");
    r = await click();
    ctx.expect(!r.taken && !r.menu && (r.hud === foe.id), `middle click chosen, plain right-click: Foundry's HUD (${JSON.stringify({ menu: r.menu, hud: r.hud })})`);

    // 4. A corpse is not an actor's token: the plain right-click, whatever the gesture.
    await setDead(true);
    await pause(500);
    r = await click();
    ctx.expect(r.menu && r.labels.includes(PROBE) && (r.hud === null), `a corpse, middle click chosen: the plain right-click opens the menu (${JSON.stringify(r.labels)})`);
    await setDead(false);
    await setGesture("right");
    await pause(500);

    // 5. What stays Foundry's, and the double right-click.
    r = await click({ ctrl: true });
    ctx.expect(!r.menu && !r.taken, "Ctrl + right-click: no engine menu, press left to Foundry");
    r = await click({ tool: "target" });
    ctx.expect(!r.menu && !r.taken, "another tool (target): no engine menu, press left to Foundry");
    r = await click({ drag: true });
    ctx.expect(!r.menu, "a dragged right-click: no menu");
    r = await click({ hold: 700 });
    ctx.expect(!r.menu, "a long press: no menu");
    r = await click({ times: 2 });
    ctx.expect(r.sheet && !r.menu, `a double right-click opens the sheet, no menu left (${JSON.stringify({ sheet: r.sheet, menu: r.menu })})`);
    await closeAll();

    // 6. Two tokens selected.
    r = await click({ hold_ids: [me.id, foe.id] });
    ctx.expect(!r.taken && !r.menu && !r.seen.length && (r.hud === foe.id) && (r.controlled.length === 2) && [me.id, foe.id].every(id => r.controlled.includes(id)),
      `two tokens selected: Foundry's HUD, no engine menu, the selection stays (${JSON.stringify({ taken: r.taken, menu: r.menu, hud: r.hud, controlled: r.controlled.length })})`);

    // 7. One token in hand: unchanged.
    r = await click({ hold_ids: [me.id] });
    ctx.expect(r.menu && r.labels.some(isAttack) && r.seen.every(s => (s.token === me.id) && (s.aggressive === true)),
      `one token in hand: its attacks stay, the hook gets that token (${JSON.stringify(r.labels)})`);

    // 8. A player with no token in hand.
    const scene = await script("return canvas.scene.id;");
    const player = await ctx.asPlayer(`
      if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene)?.view(); await new Promise(r => setTimeout(r, 3000)); }
      canvas.tokens.releaseAll();
      const api = game.modules.get("dnd5e-combat").api.ui.tokenMenu(canvas.tokens.get(args.target)).length;
      const A = args;
      const click = await (async () => { ${CLICK} })();
      return { gm: game.user.isGM, api, ...click };`, { scene, target: foe.id, probe: PROBE });
    ctx.expect(!player.gm && (player.api === 0) && !player.menu && !player.taken && !player.seen.length,
      `player: empty API menu, no engine menu, hook not fired (${JSON.stringify({ api: player.api, menu: player.menu, taken: player.taken, hover: player.hover })})`);
  }
};
