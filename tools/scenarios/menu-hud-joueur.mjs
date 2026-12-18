/**
 * Issue #460, spec MENU.md MNU-32, MNU-51, MNU-11 (step 4): the Token HUD column for a player, on a real player client (« claude
 * player », who owns the Wizard). The player's own user settings are set in the player's page (they are per user):
 *  1. on their own token, the column shows the controls of their own Token HUD — never scene level, lock or visibility, configure
 *     only with the right to configure a token — even with every box ticked;
 *  2. on a token they do not own (whose Token HUD they may not open): no column;
 *  3. from the column, on their own token: target on and off, Prone set and removed through the statuses palette, elevation +5 and
 *     back, entering a combat the GM started and leaving it;
 *  4. « Menu only with Shift » on, real pointer events on the board: a plain right-click on their own token opens Foundry's Token
 *     HUD, Shift + right-click opens the menu with the column (their token has no other entry).
 * Restored: the player's settings, the Wizard's target, Prone, elevation and combat, the menu and the HUD closed.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const KEYS = ["actorMenuHud", "actorMenuShiftOnly", "actorMenuHudElevation", "actorMenuHudLevels", "actorMenuHudSort", "actorMenuHudLock",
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
    palette: column?.querySelector(":scope > .hud-palette")?.dataset.palette ?? null,
    token: doc && { targeted: !!doc.object?.isTargeted, prone: doc.actor.statuses.has("prone"), elevation: doc._source.elevation,
      combat: !!doc.inCombat }, canConfigure: game.user.can("TOKEN_CONFIGURE"),
    hud: (canvas.hud.token?.rendered && canvas.hud.token.object) ? canvas.hud.token.object.id : null, paused: game.paused,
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

/** Player page: real pointer events — hover its own token, right press and release, `args.shift` held. */
const RIGHT = `${LIB}
document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
canvas.hud.token?.close?.();
await pause(150);
canvas.tokens.releaseAll();
const me = canvas.tokens.get(args.token);
me.control({ releaseOthers: true });
const view = canvas.app.view;
const at = canvas.clientCoordinatesFromCanvas(me.center);
const base = { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, pointerId: 1, pointerType: "mouse", isPrimary: true, shiftKey: !!args.shift };
view.dispatchEvent(new PointerEvent("pointermove", { ...base, clientX: 5, clientY: 5, button: -1, buttons: 0 }));
await pause(80);
view.dispatchEvent(new PointerEvent("pointermove", { ...base, button: -1, buttons: 0 }));
await pause(150);
const hover = canvas.tokens.hover?.id ?? null;
view.dispatchEvent(new PointerEvent("pointerdown", { ...base, button: 2, buttons: 2 }));
await pause(60);
view.dispatchEvent(new PointerEvent("pointerup", { ...base, button: 2, buttons: 0 }));
await pause(400);
return { hover, ...READ() };`;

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
    const all = Object.fromEntries(KEYS.map(key => [key, key !== "actorMenuShiftOnly"]));
    const setup = await player(SETUP, { settings: all });
    ctx.log(`player: ${setup?.user}; owns the Wizard: ${setup?.own}`);
    if ( !ctx.expect(setup?.own === true, "the player owns the Wizard") ) return;
    const elevation0 = mage.elevation ?? 0;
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
      await ctx.call("set-status", { tokenId: mage.id, statusId: "prone", active: false }).catch(() => {});
      await ctx.call("update-scene-object", { type: "Token", objectId: mage.id, data: { elevation: elevation0 } }).catch(() => {});
      if ( ctx.ownCombat ) await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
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
    const core = await player(CORE_HUD, { text: "+5" });
    ctx.log(`Foundry's Token HUD, « +5 »: ${JSON.stringify({ disabled: core.coreDisabled, paused: core.paused, elevation: core.token?.elevation })}`);
    if ( core.token?.elevation !== elevation0 ) await player(CORE_HUD, { text: String(elevation0) });
    r = await player(OPEN, { target: mage.id });
    r = await player(CLICK, { control: "elevation", text: "+5", wait: 1500 });
    ctx.log(`the column, « +5 »: ${JSON.stringify({ field: r.elevationField, paused: r.paused, elevation: r.token?.elevation })}`);
    // The result itself is the engine's height rules (§238) for this creature: the same for both, whatever it is.
    ctx.expect(r.token?.elevation === core.token?.elevation, `elevation « +5 »: as Foundry's Token HUD (${elevation0} → ${r.token?.elevation}, HUD: ${core.token?.elevation})`);
    if ( r.token?.elevation !== elevation0 ) await player(CLICK, { control: "elevation", text: String(elevation0), wait: 1500 });
    await ctx.startCombat([foe]);
    await pause(1500);
    r = await player(OPEN, { target: mage.id });
    r = await player(CLICK, { control: "combat", wait: 1500 });
    ctx.log(`combat as a player: ${JSON.stringify(r.token)}`);
    ctx.expect(r.token?.combat, "combat (the GM's combat exists): the player's token joins it");
    r = await player(CLICK, { control: "combat", wait: 1500 });
    ctx.expect(!r.token?.combat, "combat again: it leaves");

    // 4. « Menu only with Shift », real pointer events on their own token. First with the setting off, as before this page: the
    // plain right-click on one's own token with no menu entry goes to Foundry too.
    r = await player(RIGHT, { shift: false });
    ctx.log(`setting off, plain right-click on their own token: ${JSON.stringify({ hover: r.hover, menu: r.menu, hud: r.hud })}`);
    await player(SETUP, { settings: { actorMenuShiftOnly: true } });
    r = await player(RIGHT, { shift: false });
    ctx.expect((r.hover === mage.id) && !r.menu && (r.hud === mage.id), `setting on, plain right-click on their own token: Foundry's Token HUD (${JSON.stringify({ hover: r.hover, menu: r.menu, hud: r.hud })})`);
    r = await player(RIGHT, { shift: true });
    ctx.expect(r.menu && r.column, `Shift + right-click on their own token: the menu with the column (${JSON.stringify({ hover: r.hover, menu: r.menu, column: r.column })})`);
    }
  }
};
