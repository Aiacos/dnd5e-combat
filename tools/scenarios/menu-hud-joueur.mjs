/**
 * Issue #460, spec MENU.md MNU-32, MNU-51, MNU-11 (step 4): the Token HUD column for a player, on a real player client (« claude
 * player », who owns the Wizard). The player's own user settings are set in the player's page (they are per user):
 *  1. on their own token, the column shows the controls of their own Token HUD — never scene level, lock or visibility, configure
 *     only with the right to configure a token — even with every box ticked;
 *  2. on a token they do not own (whose Token HUD they may not open): no column;
 *  3. from the column, on their own token: target on and off, Prone set and removed through the statuses palette; elevation « +5 »
 *     as in Foundry's Token HUD (locked while paused; for a Wizard, DAS's forceable refusal — no flying speed — in both, then
 *     forced from the column); entering a combat the GM started and leaving it;
 *     The GM's change while the menu is open (hit points, elevation) shows in its fields; Enter on an untouched field writes nothing;
 *  4. real pointer events on the board, on their own token: gesture « right-click », a plain right-click opens DAS's menu (one's
 *     own token always has entries, §102); « Shift + right-click », a plain right-click opens Foundry's Token HUD and Shift +
 *     right-click the menu with the column; with no entry at all (neighbours' entries emptied), Shift + right-click opens the column
 *     alone; « middle click » (MNU-14), the middle click opens the menu with the column (the token taken in hand if it was not), and
 *     neither right-click opens DAS's menu.
 *     « right-click, and middle click for the Token HUD » (MNU-17), the middle click opens Foundry's Token HUD on their own token and
 *     nothing on one they do not own.
 * Restored: the player's settings, the Wizard's target, Prone, elevation, movement action and combat, the menu and the HUD closed.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const KEYS = ["actorMenuHud", "actorMenuGesture", "actorMenuHudElevation", "actorMenuHudLevels", "actorMenuHudSort", "actorMenuHudLock",
  "actorMenuHudConfig", "actorMenuHudBars", "actorMenuHudVisibility", "actorMenuHudStatuses", "actorMenuHudMovement", "actorMenuHudTarget",
  "actorMenuHudCombat"];

/** Helpers for the player's page: what the menu's column shows, and the own token's state. */
const LIB = `
const pause = ms => new Promise(r => setTimeout(r, ms));
const READ = () => {
  const menu = document.querySelector(".dnd5e-combat-menu");
  const column = menu?.querySelector(":scope > .hud-column");
  const doc = canvas.tokens.get(args.token)?.document;
  return { user: game.user.name, menu: !!menu, column: !!column,
    controls: column ? [...column.querySelectorAll(":scope > button, :scope > input")].map(e => e.dataset.control) : [],
    palette: column?.querySelector(":scope > .hud-palette")?.dataset.palette ?? null, hudOnly: !!menu?.classList.contains("hud-only"),
    values: column ? Object.fromEntries([...column.querySelectorAll(":scope > input")].map(i => [i.dataset.control, i.value])) : {},
    token: doc && { targeted: !!doc.object?.isTargeted, prone: doc.actor.statuses.has("prone"), elevation: doc._source.elevation,
      combat: !!doc.inCombat, hp: doc.actor.system.attributes?.hp?.value ?? null }, canConfigure: game.user.can("TOKEN_CONFIGURE"),
    hud: (canvas.hud.token?.rendered && canvas.hud.token.object) ? canvas.hud.token.object.id : null, paused: game.paused,
    refusals: [...foundry.applications.instances.values()].filter(a => a.rendered && a.options?.classes?.includes("dnd5e-combat-legality"))
      .map(a => (a.element.querySelector(".window-content li")?.textContent ?? "").trim()),
    elevationField: column?.querySelector("input.elevation") ? { disabled: column.querySelector("input.elevation").disabled } : null };
};
const open = async id => {
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  canvas.hud.token?.close?.();
  await pause(150);
  canvas.tokens.releaseAll();
  canvas.tokens.get(args.token).control({ releaseOthers: true });
  game.modules.get("dnd5e-combat").api.ui.showTokenMenu(canvas.tokens.get(id));
  await pause(250);
};
`;

/** Player page: views the scene, sets this user's settings (`args.settings`), returns the previous values and the tokens. */
const SETUP = `${LIB}
if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene)?.view(); await pause(3000); }
const before = {};
for ( const [key, value] of Object.entries(args.settings) ) {
  before[key] = game.settings.get("dnd5e-combat", key);
  await game.settings.set("dnd5e-combat", key, value);
}
return { user: game.user.name, before, own: canvas.tokens.get(args.token)?.isOwner ?? null };`;

/** Player page: opens the menu of `args.target`, reads it. */
const OPEN = `${LIB} await open(args.target); return READ();`;

/** Player page: opens the menu of its own token, then clicks the column's control `args.control` (or a palette's `args.choice`). */
const CLICK = `${LIB}
if ( !document.querySelector(".dnd5e-combat-menu .hud-column") ) await open(args.token);
if ( args.text !== undefined ) {
  const input = document.querySelector(\`.dnd5e-combat-menu .hud-column input[data-control="\${args.control}"]\`);
  if ( !input ) return { missing: args.control, ...READ() };
  input.value = args.text;
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
} else {
  const sel = (args.choice !== undefined) ? \`.dnd5e-combat-menu .hud-palette button[data-choice="\${args.choice}"]\`
    : \`.dnd5e-combat-menu .hud-column > button[data-control="\${args.control}"]\`;
  const button = document.querySelector(sel);
  if ( !button ) return { missing: args.choice ?? args.control, ...READ() };
  button.click();
}
await pause(args.wait ?? 900);
return READ();`;

/** Player page: Foundry's own Token HUD on its own token — types `args.text` in its elevation field, as a player does there. */
const CORE_HUD = `${LIB}
document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
const me = canvas.tokens.get(args.token);
me.control({ releaseOthers: true });
await canvas.hud.token.bind(me);
await pause(300);
const input = canvas.hud.token.element?.querySelector(\`input[name="elevation"]\`);
if ( !input ) return { missing: "core elevation field", ...READ() };
const disabled = input.disabled;
input.value = args.text;
input.dispatchEvent(new Event("change", { bubbles: true }));
await pause(1500);
const out = { coreDisabled: disabled, ...READ() };
canvas.hud.token.close();
return out;`;

/** Player page: Enter, then leaving the field, in the open column's field `args.control` — its text untouched. */
const ENTER = `${LIB}
const input = document.querySelector(\`.dnd5e-combat-menu .hud-column input[data-control="\${args.control}"]\`);
if ( !input ) return { missing: args.control, ...READ() };
const before = input.value;
input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
input.dispatchEvent(new Event("change", { bubbles: true }));
await pause(1200);
return { before, ...READ() };`;

/** Player page: answers DAS's refusal window (« Use anyway » = `go`, « Cancel » = `cancel`), then reads. */
const ANSWER = `${LIB}
const app = [...foundry.applications.instances.values()].find(a => a.rendered && a.options?.classes?.includes("dnd5e-combat-legality"));
app?.element.querySelector(\`button[data-action="\${args.action}"]\`)?.click();
await pause(args.wait ?? 1200);
return { answered: !!app, ...READ() };`;

/** Player page: real pointer events — hover its own token, right press and release, `args.shift` held. */
const RIGHT = `${LIB}
document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
canvas.hud.token?.close?.();
await pause(150);
canvas.tokens.releaseAll();
const me = canvas.tokens.get(args.token);
// args.free: the token is not taken in hand first (the middle click takes it in hand itself, MNU-14).
if ( !args.free ) me.control({ releaseOthers: true });
// args.button: 2 (right, the default) or 1 (middle).
const button = args.button ?? 2;
const view = canvas.app.view;
const at = canvas.clientCoordinatesFromCanvas(canvas.tokens.get(args.on ?? args.token).center);
const base = { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, pointerId: 1, pointerType: "mouse", isPrimary: true, shiftKey: !!args.shift };
view.dispatchEvent(new PointerEvent("pointermove", { ...base, clientX: 5, clientY: 5, button: -1, buttons: 0 }));
await pause(80);
view.dispatchEvent(new PointerEvent("pointermove", { ...base, button: -1, buttons: 0 }));
await pause(150);
const hover = canvas.tokens.hover?.id ?? null;
// args.quiet: no entry on their own token (as with the Core alone and a calm character) — the hook runs last and empties the list.
const quiet = args.quiet ? Hooks.on("dnd5e-combat.tokenMenu", entries => { entries.length = 0; }) : null;
view.dispatchEvent(new PointerEvent("pointerdown", { ...base, button, buttons: button === 1 ? 4 : 2 }));
await pause(60);
view.dispatchEvent(new PointerEvent("pointerup", { ...base, button, buttons: 0 }));
await pause(400);
if ( quiet ) Hooks.off("dnd5e-combat.tokenMenu", quiet);
return { hover, controlled: canvas.tokens.controlled.map(t => t.id), ...READ() };`;

export default {
  name: "actor menu: the Token HUD column for a player — own token only, their HUD's controls, Shift on their own token (issue #460)",
  players: true,

  async run(ctx) {
    const { sceneId } = await ctx.scene();
    const mage = await ctx.token("Magicien");
    const foe = (await ctx.call("run-script", { code: `return canvas.tokens.placeables.filter(t => (t.actor?.type === "npc") && t.visible
      && !t.actor.statuses.has("dead") && !t.document.hidden).map(t => ({ id: t.id, name: t.name, actorId: t.actor.id }))[0] ?? null;` }))?.result;
    if ( !mage || !foe ) { ctx.log("no Wizard or no other token: not applicable"); return; }
    const base = { scene: sceneId, token: mage.id };
    const player = (code, args={}) => ctx.asPlayer(code, { ...base, ...args });
    const all = Object.fromEntries(KEYS.map(key => [key, (key === "actorMenuGesture") ? "right" : true]));
    const setup = await player(SETUP, { settings: all });
    ctx.log(`player: ${setup?.user}; owns the Wizard: ${setup?.own}`);
    if ( !ctx.expect(setup?.own === true, "the player owns the Wizard") ) return;
    const elevation0 = mage.elevation ?? 0;
    const gm = code => ctx.call("run-script", { code });
    const hp0 = (await gm(`return canvas.tokens.get("${mage.id}")?.actor.system.attributes?.hp?.value ?? null;`))?.result ?? null;
    const action0 = (await ctx.call("run-script", { code: `return canvas.tokens.get("${mage.id}")?.document._source.movementAction ?? null;` }))?.result;
    // The player's settings are put back at the end of run, while the player's client is still open (it closes before ctx.restore).
    const restorePlayer = () => player(`${LIB}
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        canvas.hud.token?.close?.();
        const t = canvas.tokens.get(args.token);
        if ( t?.isTargeted ) t.setTarget(false, { releaseOthers: false });
        for ( const [key, value] of Object.entries(args.before) ) await game.settings.set("dnd5e-combat", key, value);
        canvas.tokens.releaseAll();
        return true;`, { before: setup.before });
    ctx.restore(async () => {
      const fail = what => err => ctx.log(`not restored (${what}): ${err.message}`);
      await ctx.call("set-status", { tokenId: mage.id, statusId: "prone", active: false }).catch(fail("prone"));
      await ctx.call("update-scene-object", { type: "Token", objectId: mage.id, data: { elevation: elevation0, movementAction: action0 } })
        .catch(fail("elevation"));
      if ( hp0 !== null ) await gm(`await canvas.tokens.get("${mage.id}").actor.update({ "system.attributes.hp.value": ${hp0} }); return true;`)
        .catch(fail("hit points"));
      if ( ctx.ownCombat ) await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(fail("combat"));
    });

    try { await play(); }
    finally {
      const back = await restorePlayer().catch(err => ctx.log(`player not restored: ${err.message}`));
      ctx.expect(back === true, "the player's settings are put back");
    }

    async function play() {
    // 1. Own token.
    let r = await player(OPEN, { target: mage.id });
    ctx.log(`own token: ${r.controls.join(", ")} (may configure: ${r.canConfigure})`);
    ctx.expect(r.user !== "claude mj" && r.menu && r.column, "the player's own token: the menu shows the column");
    ctx.expect(!r.controls.some(id => ["levels", "lock", "visibility"].includes(id)), "never scene level, lock or visibility for a player");
    ctx.expect(r.controls.includes("config") === r.canConfigure, "configure only with the right to configure a token");
    ctx.expect(["elevation", "statuses", "movement", "target", "combat"].every(id => r.controls.includes(id)),
      "elevation, statuses, movement, target and combat, as in the player's Token HUD");

    // 2. A token they do not own.
    r = await player(OPEN, { target: foe.id });
    ctx.expect(!r.column, `${foe.name}, not theirs: no column (menu ${r.menu ? "open" : "closed"})`);

    // 3. Controls on their own token.
    await player(OPEN, { target: mage.id });
    r = await player(CLICK, { control: "target" });
    ctx.expect(r.token?.targeted, "target: the player targets their own token");
    r = await player(CLICK, { control: "target" });
    ctx.expect(!r.token?.targeted, "target again: untargeted");
    r = await player(CLICK, { control: "statuses", wait: 300 });
    r = await player(CLICK, { choice: "prone" });
    ctx.expect(r.token?.prone, "statuses palette: Prone set by the player");
    r = await player(CLICK, { choice: "prone" });
    ctx.expect(!r.token?.prone, "Prone removed");
    // The column follows someone else's change: the GM changes the Wizard's hit points and elevation while the player's menu is open;
    // the fields show the new values, and Enter in an untouched field writes nothing back.
    if ( hp0 !== null ) {
      const hpOther = Math.max(1, hp0 - 3);
      r = await player(OPEN, { target: mage.id });
      await gm(`await canvas.tokens.get("${mage.id}").actor.update({ "system.attributes.hp.value": ${hpOther} }); return true;`);
      await gm(`await canvas.tokens.get("${mage.id}").document.update({ elevation: ${elevation0 + 10} }); return true;`);
      await pause(800);
      r = await player(ENTER, { control: "bar1" });
      ctx.expect((r.before === String(hpOther)) && (r.token?.hp === hpOther),
        `changed by the GM, menu open: the hit points field shows ${r.before}, Enter writes nothing (${r.token?.hp}, expected ${hpOther})`);
      r = await player(ENTER, { control: "elevation" });
      ctx.expect((r.before === String(elevation0 + 10)) && (r.token?.elevation === elevation0 + 10),
        `... the elevation field shows ${r.before}, Enter does not move the token back (${r.token?.elevation})`);
      await gm(`await canvas.tokens.get("${mage.id}").document.update({ elevation: ${elevation0} }); return true;`);
      await gm(`await canvas.tokens.get("${mage.id}").actor.update({ "system.attributes.hp.value": ${hp0} }); return true;`);
      await pause(500);
    }
    // Elevation: the column does what the player's own Token HUD does with the same text. Paused, both lock a player's field: checked,
    // then the game is unpaused for the move itself.
    const paused0 = (await ctx.call("run-script", { code: "return game.paused;" }))?.result;
    if ( paused0 ) {
      r = await player(OPEN, { target: mage.id });
      ctx.expect(r.elevationField?.disabled === true, "game paused: the player's elevation field is locked, as in the Token HUD");
      await ctx.call("run-script", { code: "game.togglePause(false, { broadcast: true }); return true;" });
      ctx.restore(() => ctx.call("run-script", { code: "game.togglePause(true, { broadcast: true }); return true;" }));
      await pause(800);
    }
    // A Wizard has no flying speed: DAS's forceable refusal (« Use anyway » / « Cancel ») stops a lift, for Foundry's Token HUD and for
    // the column alike — both move the token the same way. The HUD's one is cancelled, the column's one forced.
    const core = await player(CORE_HUD, { text: "+5" });
    const refusal = core.refusals?.[0] ?? null;
    ctx.log(`Foundry's Token HUD, « +5 »: ${JSON.stringify({ elevation: core.token?.elevation, refusal })}`);
    if ( refusal ) {
      r = await player(ANSWER, { action: "cancel" });
      ctx.expect((r.token?.elevation === elevation0) && !r.refusals.length, "Foundry's Token HUD: the refusal cancelled, the token stays put");
    }
    r = await player(OPEN, { target: mage.id });
    r = await player(CLICK, { control: "elevation", text: "+5", wait: 1500 });
    ctx.expect(((r.refusals?.[0] ?? null) === refusal) && (r.token?.elevation === core.token?.elevation),
      `elevation « +5 » in the column: as Foundry's Token HUD (${elevation0} → ${r.token?.elevation}; refusal: ${r.refusals?.[0] ?? "none"})`);
    if ( r.refusals?.length ) {
      r = await player(ANSWER, { action: "go", wait: 2000 });
      ctx.expect(r.token?.elevation === elevation0 + 5, `« Use anyway »: the column's lift goes through (${r.token?.elevation})`);
    }
    if ( r.token?.elevation !== elevation0 ) {
      r = await player(CLICK, { control: "elevation", text: String(elevation0), wait: 1500 });
      if ( r.refusals?.length ) r = await player(ANSWER, { action: "go", wait: 2000 });
    }
    ctx.expect((r.token?.elevation === elevation0) && !r.refusals?.length, `back to ${elevation0}, no refusal window left open (${r.token?.elevation}; ${JSON.stringify(r.refusals)}; ${r.missing ?? ""})`);
    await ctx.startCombat([foe]);
    await pause(1500);
    r = await player(OPEN, { target: mage.id });
    r = await player(CLICK, { control: "combat", wait: 1500 });
    ctx.log(`combat as a player: ${JSON.stringify(r.token)}`);
    ctx.expect(r.token?.combat, "combat (the GM's combat exists): the player's token joins it");
    r = await player(CLICK, { control: "combat", wait: 1500 });
    ctx.expect(!r.token?.combat, "combat again: it leaves");

    // 4. Real pointer events on their own token. Setting off, as before this page: a plain right-click opens DAS's menu, since one's own
    // token always has entries (bug report, search, Token HUD) — §102.
    r = await player(RIGHT, { shift: false });
    ctx.expect((r.hover === mage.id) && r.menu && r.column && !r.hud, `right-click chosen, plain right-click on their own token: DAS's menu, with the column (${JSON.stringify({ hover: r.hover, menu: r.menu, column: r.column, hud: r.hud })})`);
    await player(SETUP, { settings: { actorMenuGesture: "shift" } });
    r = await player(RIGHT, { shift: false });
    ctx.expect((r.hover === mage.id) && !r.menu && (r.hud === mage.id), `Shift + right-click chosen, plain right-click on their own token: Foundry's Token HUD (${JSON.stringify({ hover: r.hover, menu: r.menu, hud: r.hud })})`);
    r = await player(RIGHT, { shift: true });
    ctx.expect(r.menu && r.column, `Shift + right-click on their own token: the menu with the column (${JSON.stringify({ hover: r.hover, menu: r.menu, column: r.column })})`);
    // MNU-32: no entry at all on their own token (the Core alone, a calm character): Shift + right-click opens the column alone.
    r = await player(RIGHT, { shift: true, quiet: true });
    ctx.expect(r.menu && r.column && r.hudOnly && !r.hud, `no entry: Shift + right-click opens the column alone (${JSON.stringify({ menu: r.menu, column: r.column, hudOnly: r.hudOnly, hud: r.hud })})`);
    r = await player(RIGHT, { shift: false, quiet: true });
    ctx.expect(!r.menu && (r.hud === mage.id), `no entry, plain right-click: Foundry's Token HUD (${JSON.stringify({ menu: r.menu, hud: r.hud })})`);
    // Right-click, no entry: the old rule (§102) — Foundry's Token HUD, the column needs another gesture.
    await player(SETUP, { settings: { actorMenuGesture: "right" } });
    r = await player(RIGHT, { shift: false, quiet: true });
    ctx.expect(!r.menu && (r.hud === mage.id), `right-click chosen, no entry, plain right-click: Foundry's Token HUD (${JSON.stringify({ menu: r.menu, hud: r.hud })})`);
    // MNU-14: middle click chosen — the middle click on their own token opens the menu with the column, even with no entry and with
    // the token not in hand yet (taken in hand first); every right-click on it is Foundry's.
    await player(SETUP, { settings: { actorMenuGesture: "middle" } });
    r = await player(RIGHT, { button: 1 });
    ctx.expect(r.menu && r.column && !r.hud, `middle click chosen, middle click on their own token: the menu with the column (${JSON.stringify({ menu: r.menu, column: r.column, hud: r.hud })})`);
    r = await player(RIGHT, { button: 1, free: true, quiet: true });
    ctx.expect(r.menu && r.column && r.hudOnly && (r.controlled.join() === mage.id), `not in hand, no entry: the middle click takes the token in hand and opens the column alone (${JSON.stringify({ menu: r.menu, hudOnly: r.hudOnly, controlled: r.controlled })})`);
    r = await player(RIGHT, { shift: false });
    ctx.expect(!r.menu && (r.hud === mage.id), `middle click chosen, plain right-click on their own token: Foundry's Token HUD (${JSON.stringify({ menu: r.menu, hud: r.hud })})`);
    r = await player(RIGHT, { shift: true });
    ctx.expect(!r.menu, `middle click chosen, Shift + right-click on their own token: no DAS menu (${JSON.stringify({ menu: r.menu, hud: r.hud })})`);
    // MNU-17: the middle click for Foundry's Token HUD — theirs only.
    await player(SETUP, { settings: { actorMenuGesture: "hud" } });
    r = await player(RIGHT, { button: 1, free: true });
    ctx.expect((r.hover === mage.id) && !r.menu && (r.hud === mage.id) && (r.controlled.join() === mage.id), `middle click for the HUD, on their own token: selected, Foundry's Token HUD (${JSON.stringify({ hover: r.hover, menu: r.menu, hud: r.hud, controlled: r.controlled })})`);
    r = await player(RIGHT, { button: 1, on: foe.id });
    ctx.expect((r.hover === foe.id) && !r.menu && !r.hud && (r.controlled.join() === mage.id), `on ${foe.name}, not theirs: nothing (${JSON.stringify({ hover: r.hover, menu: r.menu, hud: r.hud, controlled: r.controlled })})`);
    r = await player(RIGHT, {});
    ctx.expect(r.menu && !r.hud, `… and the plain right-click still opens DAS's menu (${JSON.stringify({ menu: r.menu, hud: r.hud })})`);
    }
  }
};
