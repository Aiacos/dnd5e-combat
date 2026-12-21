/**
 * Issue #460, spec MENU.md MNU-34, MNU-35, MNU-38, MNU-40 (step 3b): the elevation and bar fields and the level and movement-action
 * palettes of the Token HUD column on an actor's context menu, on a scene with levels (Restored Keep). The GM holds the Fighter; the
 * Zombie's menu is opened through the public `api.ui.showTokenMenu`:
 *  1. every 3b box ticked: elevation field, levels palette, bar fields, movement palette, in the Token HUD's order; a press in a field
 *     keeps the menu open;
 *  2. elevation: « +5 » then Enter raises the Zombie by 5 (a HUD move), « -5 » brings it back; « abc » changes nothing;
 *  3. bar 1 (hit points): « -3 » takes 3, the field shows the new value; set back;
 *  4. movement palette: lists « Default (…) » and the actions; choosing « fly » sets it, the palette stays open and marks it; Default
 *     clears it;
 *  5. levels palette: lists the scene's levels, the Zombie's own marked; another level moves it there; back to its own;
 *  6. the Fighter in hand never changes and stays the only one controlled (MNU-33); the open palette stays inside the window (MNU-40).
 * Restored: the settings, the Zombie's elevation, level, movement action and hit points, the menu closed.
 */
const BOXES = ["actorMenuHudElevation", "actorMenuHudLevels", "actorMenuHudBars", "actorMenuHudMovement"];
const OTHERS = ["actorMenuHudSort", "actorMenuHudLock", "actorMenuHudConfig", "actorMenuHudVisibility", "actorMenuHudTarget", "actorMenuHudCombat",
  "actorMenuHudStatuses"];
const SETTINGS = ["actorMenuHud", ...BOXES, ...OTHERS];
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** What the open menu's column shows, and the state of the Zombie and of the Fighter in hand. */
const READ = `
function READ() {
  const menu = document.querySelector(".dnd5e-combat-menu");
  const column = menu?.querySelector(":scope > .hud-column");
  const palette = column?.querySelector(":scope > .hud-palette");
  const doc = canvas.scene.tokens.get(A.targetId);
  const me = canvas.scene.tokens.get(A.meId);
  const p = palette?.getBoundingClientRect();
  const state = d => d && { elevation: d._source.elevation, level: d._source.level, movementAction: d._source.movementAction,
    hp: d.actor?.system.attributes.hp.value, x: d.x, y: d.y };
  return { menu: !!menu, column: !!column,
    controls: column ? [...column.querySelectorAll(":scope > button, :scope > input")].map(e => e.dataset.control) : [],
    fields: column ? Object.fromEntries([...column.querySelectorAll(":scope > input")].map(i => [i.dataset.control, i.value])) : {},
    palette: palette ? { id: palette.dataset.palette, choices: [...palette.querySelectorAll("button")].map(b => ({ id: b.dataset.choice,
      label: b.textContent.trim(), pressed: b.getAttribute("aria-pressed") })),
      inside: (p.left >= 0) && (p.top >= 0) && (p.right <= window.innerWidth) && (p.bottom <= window.innerHeight) } : null,
    token: state(doc), me: state(me), controlled: canvas.tokens.controlled.map(t => t.id) };
}
`;

const OPEN = `
document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
await new Promise(r => setTimeout(r, 100));
canvas.tokens.releaseAll();
canvas.tokens.get(A.meId)?.control({ releaseOthers: true });
game.modules.get("dnd5e-combat").api.ui.showTokenMenu(canvas.tokens.get(A.targetId));
await new Promise(r => setTimeout(r, 200));
return READ();
`;

/** Types `text` in the field `control` of the open column, then Enter (or a change event), waits for the write. */
const TYPE = `
const input = document.querySelector(\`.dnd5e-combat-menu .hud-column input[data-control="\${A.control}"]\`);
if ( !input ) return { missing: true, ...READ() };
input.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
input.value = A.text;
if ( A.enter ) input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
else input.dispatchEvent(new Event("change", { bubbles: true }));
for ( let i = 0; (i < 40) && input.disabled && !A.wasDisabled; i++ ) await new Promise(r => setTimeout(r, 50));
await new Promise(r => setTimeout(r, 900));
return READ();
`;

/** Clicks the column's button `control`, or the choice `choice` of the open palette, waits. */
const CLICK = `
const sel = A.choice !== undefined ? \`.dnd5e-combat-menu .hud-palette button[data-choice="\${A.choice}"]\`
  : \`.dnd5e-combat-menu .hud-column > button[data-control="\${A.control}"]\`;
const button = document.querySelector(sel);
if ( !button ) return { missing: true, ...READ() };
button.click();
await new Promise(r => setTimeout(r, A.wait ?? 300));
return READ();
`;

export default {
  scene: "keep",
  name: "actor menu: Token HUD column, elevation and bar fields, level and movement palettes on the menu's token only (issue #460)",

  async run(ctx) {
    const zombi = await ctx.token("Zombi");
    const guerrier = await ctx.token("Guerrier");
    if ( !zombi || !guerrier ) { ctx.log("no Zombie or Fighter on the scene: not applicable"); return; }
    const args = { meId: guerrier.id, targetId: zombi.id };
    const script = async (code, extra={}) => (await ctx.call("run-script", {
      code: `const A = ${JSON.stringify({ ...args, ...extra })};\n${READ}\n${code}` }))?.result;

    // Restore: settings, then the Zombie as it was.
    const settings0 = {};
    for ( const key of SETTINGS ) settings0[key] = (await ctx.engine("setting", { key })).now;
    const before = (await script("return READ();")).token;
    ctx.log(`Zombie before: ${JSON.stringify(before)}`);
    ctx.restore(async () => {
      for ( const [key, value] of Object.entries(settings0) ) await ctx.engine("setting", { key, value });
      await script(`
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        const d = canvas.scene.tokens.get(A.targetId);
        if ( d._source.level !== A.b.level ) {
          await canvas.scene.moveTokens({ [d.id]: { destination: { level: A.b.level } } }, { method: "hud", animate: false });
          await new Promise(r => setTimeout(r, 500));
        }
        await d.update({ elevation: A.b.elevation, movementAction: A.b.movementAction, x: A.b.x, y: A.b.y }, { animate: false });
        await d.actor.update({ "system.attributes.hp.value": A.b.hp });
        canvas.tokens.releaseAll();
        return true;`, { b: before });
    });

    // 1. The 3b controls only.
    await ctx.engine("setting", { key: "actorMenuHud", value: true });
    for ( const key of OTHERS ) await ctx.engine("setting", { key, value: false });
    for ( const key of BOXES ) await ctx.engine("setting", { key, value: true });
    let r = await script(OPEN);
    ctx.log(`controls: ${r.controls.join(", ")}; fields: ${JSON.stringify(r.fields)}`);
    ctx.expect(r.column && ["elevation,levels,bar2,bar1,movement", "elevation,levels,bar1,movement"].includes(r.controls.join()),
      "the 3b controls, in the Token HUD's order (elevation, levels, bars, movement)");
    ctx.expect(Number(r.fields.elevation) === Number(before.elevation) - (await script("return canvas.level?.elevation?.base ?? 0;")),
      "the elevation field shows the Zombie's elevation from the viewed level's base");
    const base = r;
    const unchanged = (x, label) => ctx.expect((JSON.stringify(x.me) === JSON.stringify(base.me)) && (x.controlled.join() === guerrier.id),
      `${label}: the Fighter in hand is unchanged and stays the only one controlled`);

    // 2. Elevation.
    r = await script(TYPE, { control: "elevation", text: "+5", enter: true });
    ctx.expect(r.menu && !r.missing, "a press in the elevation field keeps the menu open");
    ctx.expect(r.token.elevation === before.elevation + 5, `« +5 » then Enter: 5 higher (${before.elevation} → ${r.token.elevation})`);
    ctx.expect(Number(r.fields.elevation) === Number(base.fields.elevation) + 5, `the field shows it (${r.fields.elevation})`);
    unchanged(r, "elevation");
    r = await script(TYPE, { control: "elevation", text: "abc", enter: true });
    ctx.expect(r.token.elevation === before.elevation + 5, "« abc »: nothing changes");
    r = await script(TYPE, { control: "elevation", text: "-5" });
    ctx.expect(r.token.elevation === before.elevation, `« -5 » on leaving the field: back (${r.token.elevation})`);
    ctx.expect((r.token.x === before.x) && (r.token.y === before.y), "the Zombie stays on its square");

    // 3. Bar 1 (hit points).
    if ( "bar1" in r.fields ) {
      r = await script(TYPE, { control: "bar1", text: "-3", enter: true });
      ctx.expect(r.token.hp === before.hp - 3, `bar 1 « -3 »: ${before.hp} → ${r.token.hp}`);
      ctx.expect(Number(r.fields.bar1) === r.token.hp, "the field shows the new value");
      unchanged(r, "bar");
      r = await script(TYPE, { control: "bar1", text: String(before.hp), enter: true });
      ctx.expect(r.token.hp === before.hp, `« ${before.hp} »: set back`);
    } else ctx.log("the Zombie's token shows no bar 1: the bar case is not played");

    // 4. Movement palette.
    r = await script(CLICK, { control: "movement" });
    ctx.log(`movement palette: ${(r.palette?.choices ?? []).map(c => `${c.id || "default"}${c.pressed === "true" ? "*" : ""}`).join(", ")}`);
    ctx.expect(r.palette?.id === "movement" && (r.palette.choices[0]?.id === "") && r.palette.choices.some(c => c.id === "fly"),
      "the movement palette lists Default first, then the actions (fly among them)");
    ctx.expect(r.palette?.inside, "the open palette stays inside the window");
    // §238: the engine takes a chosen flight over — the token rises 5 ft, then takes the mode (as from the core's Token HUD).
    r = await script(CLICK, { choice: "fly", wait: 300 });
    ctx.expect(r.token.movementAction === "fly" && r.palette?.choices.find(c => c.id === "fly")?.pressed === "true",
      `fly: the Zombie's movement action, marked in the palette that stays open (elevation ${r.token.elevation})`);
    unchanged(r, "movement");
    r = await script(CLICK, { choice: "" });
    ctx.expect((r.token.movementAction === null) && (r.palette?.choices[0]?.pressed === "true"),
      `Default: the action is cleared, Default marked (elevation ${r.token.elevation})`);
    r = await script(CLICK, { control: "movement" });
    ctx.expect(!r.palette && r.menu, "the palette's button again: the palette closes, the menu stays");

    // 5. Levels palette.
    r = await script(CLICK, { control: "levels" });
    const levels = r.palette?.choices ?? [];
    ctx.log(`levels palette: ${levels.map(c => `${c.label}${c.pressed === "true" ? "*" : ""}`).join(", ")}`);
    ctx.expect(r.palette?.id === "levels" && (levels.length >= 2) && (levels.find(c => c.pressed === "true")?.id === before.level),
      "the levels palette lists the scene's levels, the Zombie's own marked");
    const other = levels.find(c => c.id !== before.level);
    if ( other ) {
      r = await script(CLICK, { choice: other.id, wait: 1200 });
      ctx.expect(r.token.level === other.id, `another level (${other.label}): the Zombie is moved there`);
      unchanged(r, "level");
      if ( r.menu && r.palette ) r = await script(CLICK, { choice: before.level, wait: 1200 });
      else { await script(OPEN); await script(CLICK, { control: "levels" }); r = await script(CLICK, { choice: before.level, wait: 1200 }); }
      ctx.expect(r.token.level === before.level, "back to its own level");
    }
    await pause(200);
  }
};
