/**
 * Issue #470, spec MENU.md MNU-66 to MNU-70: the GM's menu of a token with no token in hand. Real pointer events on the board in
 * the GM page; a probe is added through the hook `tokenMenu`, as a neighbour module does.
 *  1. No token selected, a plain right-click on a creature: the engine takes the press, its menu opens with Observe, Token HUD and
 *     the probe, no attack and no Shift hint; Foundry neither selects the token nor opens its HUD; the hook got `token: null`,
 *     `aggressive: false`; choosing the probe runs it; « Token HUD » selects the token and opens Foundry's HUD on it, whose
 *     Hide button really hides it; Foundry's HUD left open on another token closes when the menu opens;
 *  2. `api.ui.tokenMenu` (`menu` without `tokenId`) returns the same labels;
 *  3. gesture « Shift + right-click »: a plain right-click is Foundry's (selection and HUD), Shift + right-click opens the menu;
 *     gesture « middle click »: a plain right-click is Foundry's;
 *  4. a corpse: the plain right-click opens the menu, whatever the gesture;
 *  5. Ctrl held, another tool: no engine menu; a drag pans the map as far as Foundry's own (gesture « middle click », engine out of
 *     it), a long press selects the token and opens Foundry's HUD, both without the menu; a double right-click opens the sheet; during
 *     a region placement (`attachToToken`), the click skips the placement as in Foundry, no menu;
 *  6. two tokens selected: Foundry's click as before — its HUD opens, no engine menu, the selection stays, the hook is not fired;
 *  7. one token in hand: unchanged (Attack entries on a hostile creature, the hook gets that token);
 *  8. a player with no token in hand: empty API menu, no engine menu on a real right-click on a creature; on their own token,
 *     Foundry's selection and Token HUD.
 * Restored: the gesture, the dead and hidden states, the sheet, the HUD, the menu, the selection, the tool.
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
if ( A.place ) {
  canvas.regions.placeRegion({ name: "DAS 470", shapes: [{ type: "circle", x: token.center.x, y: token.center.y, radius: 200 }] },
    { create: false, allowEmpty: true, attachToToken: true }).catch(err => console.warn(err));
  await pause(300);
  view.dispatchEvent(new PointerEvent("pointermove", { ...base, button: -1, buttons: 0 }));
  await pause(200);
}
const placedBefore = !!canvas.regions._placementContext;
if ( A.hudOn ) { await canvas.hud.token.bind(canvas.tokens.get(A.hudOn)); await pause(200); }
const hover = canvas.tokens.hover?.id ?? null;
const hudBefore = canvas.hud.token?.rendered ? canvas.hud.token.object?.id : null;
const pivot = { x: canvas.stage.pivot.x, y: canvas.stage.pivot.y };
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
  for ( let s = 1; A.drag && (s <= 10); s++ ) {
    view.dispatchEvent(new PointerEvent("pointermove", { ...base, clientX: at.x + (12 * s), clientY: at.y + (8 * s), button: -1, buttons: 2 }));
    await pause(40);
  }
  const end = A.drag ? { clientX: at.x + 120, clientY: at.y + 80 } : {};
  view.dispatchEvent(new PointerEvent("pointerup", { ...base, ...end, button: 2, buttons: 0 }));
  await pause(40);
}
await pause(400);
if ( hook !== null ) Hooks.off("dnd5e-combat.tokenMenu", hook);
const menu = document.querySelector(".dnd5e-combat-menu");
const buttons = menu ? [...menu.querySelectorAll(":scope > button")] : [];
const labels = buttons.map(b => b.textContent.trim());
const hudOf = () => (canvas.hud.token?.rendered && canvas.hud.token.object) ? canvas.hud.token.object.id : null;
const out = { hover, placedBefore, placing: !!canvas.regions._placementContext, hudBefore,
  pan: { x: Math.round(canvas.stage.pivot.x - pivot.x), y: Math.round(canvas.stage.pivot.y - pivot.y) }, taken, menu: !!menu, labels, hint: !!menu?.querySelector(".hint"), seen, hud: hudOf(),
  controlled: canvas.tokens.controlled.map(t => t.id), sheet: !!token.document.sheet?.rendered || !!token.actor?.sheet?.rendered };
if ( A.choose ) {
  buttons.find(b => b.textContent.trim() === A.choose)?.click();
  await pause(700);
  out.after = { ran: window.das470, hud: hudOf(), menu: !!document.querySelector(".dnd5e-combat-menu"), controlled: canvas.tokens.controlled.map(t => t.id) };
  if ( A.hide ) {
    const before = token.document.hidden;
    canvas.hud.token.element?.querySelector('[data-action="visibility"]')?.click();
    for ( let i = 0; (i < 40) && (token.document.hidden === before); i++ ) await pause(50);
    out.after.hidden = [before, token.document.hidden];
  }
}
return out;
`;

export default {
  name: "menu — the GM with no token in hand gets the menu of a token (issue #470)",
  players: true,

  async run(ctx) {
    await ctx.scene();
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `const A = ${JSON.stringify(args)};\n${code}`, waitMs: 30000 }))?.result;
    // Neither a token the GM has hidden: the scenario reads what the HUD's Hide button does, and the scene an earlier scenario left may hold some.
    const creatures = await script(`return canvas.tokens.placeables.filter(t => t.actor && t.visible && ["character", "npc"].includes(t.actor.type)
      && !t.actor.statuses.has("dead") && !t.document.hidden).map(t => ({ id: t.id, type: t.actor.type, disposition: t.document.disposition }));`);
    const me = creatures.find(t => t.type === "character");
    const foe = creatures.find(t => (t.type === "npc") && (t.disposition === -1));
    if ( !me || !foe ) throw new Error(`the scene needs a character and a hostile creature (${JSON.stringify(creatures)})`);
    const words = await script(`return { observe: game.i18n.localize("DND5ECOMBAT.Menu.Observer"), hud: game.i18n.localize("DND5ECOMBAT.Menu.Hud"),
      attack: game.i18n.format("DND5ECOMBAT.Menu.Attaquer", { name: "" }).trim(), gesture: game.settings.get("dnd5e-combat", "${SETTING}"),
      hidden: canvas.tokens.get(A.id).document.hidden };`, { id: foe.id });
    const setGesture = value => script(`await game.settings.set("dnd5e-combat", "${SETTING}", A.value); return true;`, { value });
    const setDead = active => script(`await canvas.tokens.get(A.id).actor.toggleStatusEffect("dead", { active: A.active }); return true;`, { id: foe.id, active });
    const closeAll = () => script(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      await canvas.hud.token?.close?.(); const t = canvas.tokens.get(A.id);
      for ( const s of [t.document.sheet, t.actor?.sheet] ) if ( s?.rendered ) await s.close();
      ui.controls.activate({ control: "tokens", tool: "select" }); canvas.tokens.releaseAll(); return true;`, { id: foe.id });
    ctx.restore(async () => {
      await setGesture(words.gesture).catch(() => {});
      await setDead(false).catch(() => {});
      await script(`if ( canvas.regions._placementContext ) canvas.regions._cancelPlacement();
        await canvas.tokens.get(A.id).document.update({ hidden: A.hidden }); return true;`, { id: foe.id, hidden: words.hidden }).catch(() => {});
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
    r = await click({ choose: words.hud, hide: true });
    ctx.expect((r.after.hud === foe.id) && (r.after.controlled.join() === foe.id), `« Token HUD » selects the token and opens Foundry's HUD on it (${JSON.stringify(r.after)})`);
    ctx.expect(r.after.hidden?.[0] === false && r.after.hidden[1] === true, `its Hide button hides the token (${JSON.stringify(r.after.hidden)})`);
    await script("await canvas.tokens.get(A.id).document.update({ hidden: false }); return true;", { id: foe.id });
    r = await click({ hudOn: me.id });
    ctx.expect((r.hudBefore === me.id) && r.menu && (r.hud === null), `Foundry's HUD left open on another token closes (${r.hudBefore} → ${r.hud})`);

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
    const core = await click({ drag: true });   // the engine out of it: how far Foundry pans, and what it opens
    ctx.expect(!core.taken && (core.pan.x < -20) && (core.pan.y < -10), `Foundry alone: a right-drag from a token pans the map (${JSON.stringify(core.pan)})`);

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
    const near = (a, b) => Math.abs(a - b) <= Math.max(5, Math.abs(b) * 0.25);
    ctx.expect(!r.menu && near(r.pan.x, core.pan.x) && near(r.pan.y, core.pan.y), `a right-drag pans as Foundry alone, no menu (${JSON.stringify(r.pan)} / ${JSON.stringify(core.pan)})`);
    ctx.expect((r.hud === core.hud) && (r.controlled.join() === core.controlled.join()), `… and selects / opens what Foundry does (${JSON.stringify([r.hud, r.controlled, core.hud, core.controlled])})`);
    r = await click({ hold: 700 });
    ctx.expect(!r.menu && (r.hud === foe.id) && (r.controlled.join() === foe.id), `a long press: Foundry's selection and HUD, no menu (${JSON.stringify({ hud: r.hud, controlled: r.controlled })})`);
    r = await click({ place: true });
    ctx.expect(r.placedBefore && (r.hover === foe.id) && !r.taken && !r.menu && !r.placing, `during a region placement: the click is Foundry's (skipped), no menu (${JSON.stringify({ before: r.placedBefore, hover: r.hover, after: r.placing, menu: r.menu })})`);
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

    // MNU-71: « Token HUD » on another token selects it: its Hide button hides that one, not the token that was in hand.
    r = await click({ hold_ids: [me.id], choose: words.hud, hide: true });
    ctx.expect((r.after.hud === foe.id) && (r.after.controlled.join() === foe.id) && (r.after.hidden?.[1] === !r.after.hidden?.[0]),
      `a token in hand, « Token HUD » on another: that one is selected and its Hide button hides it (${JSON.stringify(r.after)})`);
    ctx.expect((await script("return canvas.tokens.get(A.id).document.hidden;", { id: me.id })) === false, "the token that was in hand is not hidden");
    await script("await canvas.tokens.get(A.id).document.update({ hidden: false }); return true;", { id: foe.id });

    // 8. A player with no token in hand.
    const scene = await script("return canvas.scene.id;");
    const player = await ctx.asPlayer(`
      if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene)?.view(); await new Promise(r => setTimeout(r, 3000)); }
      canvas.tokens.releaseAll();
      const api = game.modules.get("dnd5e-combat").api.ui.tokenMenu(canvas.tokens.get(args.target)).length;
      const A = args;
      const click = await (async () => { ${CLICK} })();
      const mine = canvas.tokens.placeables.find(t => t.isOwner && t.actor && t.visible)?.id ?? null;
      const own = mine ? await (async A => { ${CLICK} })({ target: mine, probe: args.probe }) : null;
      await canvas.hud.token?.close?.();
      canvas.tokens.releaseAll();
      return { gm: game.user.isGM, api, mine, own, ...click };`, { scene, target: foe.id, probe: PROBE });
    ctx.expect(!player.gm && (player.api === 0) && !player.menu && !player.taken && !player.seen.length,
      `player: empty API menu, no engine menu, hook not fired (${JSON.stringify({ api: player.api, menu: player.menu, taken: player.taken, hover: player.hover })})`);
    ctx.expect(player.mine && !player.own.taken && !player.own.menu && (player.own.hud === player.mine) && (player.own.controlled.join() === player.mine),
      `player, their own unselected token: Foundry's selection and HUD (${JSON.stringify({ mine: player.mine, menu: player.own?.menu, hud: player.own?.hud })})`);
  }
};
