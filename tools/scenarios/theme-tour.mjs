/**
 * Design lot 1 (2026-11-28): what a player sees every turn wears the suite's interface theme. On a real PLAYER client (`players: true`):
 *  - the right-click menu gets `dnd5e2 themed theme-dark das-on-map`, even when the table is in dnd5e light (« on the map »), and
 *    reads the `--das-*` tokens (BG3: leather ink);
 *  - a timed engine window (`timedWait`, every reaction, the generic choice…) gets `das-themed`, keeps its title, and its countdown
 *    bar is painted with the suite's « ok » colour;
 *  - an untimed one (`promptWait`, « do it anyway? ») is themed too.
 * Restored: the table's theme.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** On the player: open the menu and both windows, read what they wear, close them. */
const PROBE = `
  for ( const end = Date.now() + 5000; (game.modules.get("${MODULE_ID}").api.ui.theme().id !== args.expected) && (Date.now() < end); ) {
    await new Promise(r => setTimeout(r, 100));
  }
  const theme = game.modules.get("${MODULE_ID}").api.ui.theme();
  const menuUi = await import("/modules/${MODULE_ID}/scripts/ui/pointer-menu.mjs");
  const dialogs = await import("/modules/${MODULE_ID}/scripts/adapter/table/dialogs.mjs");
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const out = { theme };

  menuUi.openMenu({ clientX: 300, clientY: 300 }, [{ icon: "fa-solid fa-hand", label: "Probe", run: () => {} },
    { hint: true, icon: "fa-solid fa-keyboard", label: "Hint" }]);
  const nav = document.querySelector("nav.dnd5e-combat-menu");
  out.menu = nav ? { classes: [...nav.classList], ink: getComputedStyle(nav).getPropertyValue("--das-ink").trim(),
    color: getComputedStyle(nav.querySelector("button")).color, background: getComputedStyle(nav).backgroundColor } : null;
  menuUi.closeMenu();

  const find = title => [...foundry.applications.instances.values()].find(a => a.options?.window?.title === title);
  const timed = dialogs.timedWait({ window: { title: "Theme probe timed" }, content: "<p>probe</p>",
    buttons: [{ action: "ok", label: "OK", default: true }] }, { fallback: "late", seconds: 30 });
  await wait(1500);
  let app = find("Theme probe timed");
  if ( app ) {
    const el = app.element, title = el.querySelector(".window-title"), bar = el.querySelector(".dnd5e-combat-countdown .bar");
    out.timed = { classes: [...el.classList], titleShown: !!title && getComputedStyle(title).visibility !== "hidden",
      ok: getComputedStyle(el).getPropertyValue("--das-ok").trim(), bar: bar ? getComputedStyle(bar).backgroundColor : null };
    el.querySelector('button[data-action="ok"]')?.click();
  }
  out.timedAnswer = await timed;

  const prompt = dialogs.promptWait({ window: { title: "Theme probe prompt" }, content: "<p>probe</p>",
    buttons: [{ action: "yes", label: "Yes", default: true }] });
  await wait(800);
  app = find("Theme probe prompt");
  out.prompt = app ? { classes: [...app.element.classList] } : null;
  app?.element.querySelector('button[data-action="yes"]')?.click();
  out.promptAnswer = await prompt;
  return out;`;

/** A CSS colour as [r, g, b]. */
const rgb = c => (String(c).match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);

export default {
  name: "interface theme on every turn — right-click menu (on the map), timed and untimed engine windows, countdown bar",
  players: true,

  async run(ctx) {
    const table0 = (await ctx.engine("setting", { key: "uiTheme" }))?.now ?? "dnd5e-auto";
    ctx.restore(() => ctx.engine("setting", { key: "uiTheme", value: table0 }));
    await ctx.asPlayer(`if ( game.settings.get("${MODULE_ID}", "uiThemeUser") !== "" ) await game.settings.set("${MODULE_ID}", "uiThemeUser", ""); return true;`);
    const has = (list, ...c) => c.every(x => list?.includes(x));

    // 1. dnd5e light: the menu stays dark (on the map), the windows are light.
    await ctx.engine("setting", { key: "uiTheme", value: "dnd5e-light" });
    await pause(800);
    let l = await ctx.asPlayer(PROBE, { expected: "dnd5e-light" });
    ctx.log(`dnd5e light: ${JSON.stringify(l)}`);
    ctx.expect(has(l.menu?.classes, "dnd5e2", "themed", "das-themed", "das-on-map", "theme-dark", "das-theme-dnd5e-light"),
      "the right-click menu wears the theme, dark on the map");
    const ink = rgb(l.menu?.color);
    ctx.expect(ink.length === 3 && ink.every(v => v > 150), `the menu's text is light on its dark background (${l.menu?.color})`);
    ctx.expect(has(l.timed?.classes, "das-themed", "dnd5e2", "titlebar", "theme-light", "dnd5e-combat-timed"), "a timed engine window wears the light theme");
    ctx.expect(l.timed?.titleShown, "its title stays visible");
    ctx.expect(!!l.timed?.bar && !!l.timed?.ok, `its countdown bar is painted with the « ok » token (${l.timed?.bar})`);
    ctx.expect(l.timedAnswer === "ok", "the timed window still answers with the clicked button");
    ctx.expect(has(l.prompt?.classes, "das-themed", "dnd5e2", "theme-light"), "an untimed engine window (do it anyway?) wears the theme");
    ctx.expect(l.promptAnswer === "yes", "the untimed window still answers");

    // 2. BG3: leather ink in the menu, dark windows.
    await ctx.engine("setting", { key: "uiTheme", value: "bg3" });
    await pause(800);
    l = await ctx.asPlayer(PROBE, { expected: "bg3" });
    ctx.log(`bg3: ${JSON.stringify(l)}`);
    ctx.expect(has(l.menu?.classes, "das-theme-bg3", "theme-dark"), "the menu takes BG3");
    ctx.expect(/#f2e8d5|242,\s*232,\s*213/i.test(l.menu?.ink ?? ""), `the menu reads BG3's ink (${l.menu?.ink})`);
    ctx.expect(has(l.timed?.classes, "das-theme-bg3", "theme-dark"), "a timed window takes BG3");
  }
};
