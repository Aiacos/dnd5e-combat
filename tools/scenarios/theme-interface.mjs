/**
 * The suite's interface theme (2026-11-28), seen by a real PLAYER client (« claude player », opened by the test bench:
 * `players: true`). The GM changes the table's theme (`uiTheme`), the player their own (`uiThemeUser`). Checks:
 *  - `api.ui.theme()` follows the table's choice, then the player's own choice wins;
 *  - a `DialogV2` with the class `das-themed` gets `dnd5e2 themed titlebar theme-<scheme> das-theme-<id>` before its first render,
 *    keeps its title visible (dnd5e2 hides it without `titlebar`) and reads the `--das-*` tokens (BG3: leather and gold);
 *  - an open themed window is repainted when the table's theme changes, and `dnd5e-combat.themeChanged` fires;
 *  - `api.ui.applyTheme(element, { onMap: true })` stays dark in the light theme (« on the map » rule);
 *  - with DAS · Combat UI active: its HUD follows the suite's theme (paper texture in dnd5e light, none in BG3).
 * Restored: the table's theme, the player's own choice.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const scenario = {
  name: "interface theme — table and player choices, themed dialog, repaint, on the map, Combat UI follows",
  players: true,

  async run(ctx) {
    const table0 = (await ctx.engine("setting", { key: "uiTheme" }))?.now ?? "dnd5e-auto";
    ctx.restore(() => ctx.engine("setting", { key: "uiTheme", value: table0 }));
    const own0 = await ctx.asPlayer(`
      const before = game.settings.get("${MODULE_ID}", "uiThemeUser");
      if ( before !== "" ) await game.settings.set("${MODULE_ID}", "uiThemeUser", "");
      window.__dasThemeHooks = [];
      Hooks.on("${MODULE_ID}.themeChanged", t => window.__dasThemeHooks.push(t.id + "/" + t.scheme));
      return before;`);
    // The player client closes before `ctx.restore` runs: the player's own choice is put back here, while it is still open.
    try {
      await scenario.play(ctx);
    } finally {
      await ctx.asPlayer(`await game.settings.set("${MODULE_ID}", "uiThemeUser", args.v); return true;`, { v: own0 });
    }
  },

  async play(ctx) {

    /** What the player sees: the theme, a themed DialogV2 (classes, title, tokens), Combat UI's HUD variables. */
    const look = expected => ctx.asPlayer(`
      // The world setting reaches the player a moment after the GM wrote it: wait for it (5 s at most).
      for ( const end = Date.now() + 5000; (game.modules.get("${MODULE_ID}").api.ui.theme().id !== args.expected) && (Date.now() < end); ) {
        await new Promise(r => setTimeout(r, 100));
      }
      const theme = game.modules.get("${MODULE_ID}").api.ui.theme();
      const dialog = new foundry.applications.api.DialogV2({ classes: ["das-themed", "das-theme-probe"], window: { title: "Theme probe" },
        content: "<p>probe</p>", buttons: [{ action: "ok", label: "OK", default: true }] });
      await dialog.render({ force: true });
      await new Promise(r => setTimeout(r, 300));
      const el = dialog.element;
      const title = el.querySelector(".window-title");
      const css = getComputedStyle(el);
      const out = { theme, classes: [...el.classList], titleShown: !!title && getComputedStyle(title).display !== "none"
          && getComputedStyle(title).visibility !== "hidden" && title.getBoundingClientRect().width > 0,
        ink: css.getPropertyValue("--das-ink").trim(), surface: css.getPropertyValue("--das-surface").trim() };
      window.__dasThemeProbe = dialog;
      const root = getComputedStyle(document.documentElement);
      out.ui = game.modules.get("darsh-dnd-ui")?.active
        ? { material: root.getPropertyValue("--ddu-material").trim().slice(0, 120), gold: root.getPropertyValue("--ddu-gold").trim() } : null;
      return out;`, { expected });
    const closeProbe = () => ctx.asPlayer(`await window.__dasThemeProbe?.close(); window.__dasThemeProbe = null; return true;`);
    const has = (l, ...c) => c.every(x => l.classes.includes(x));

    // 1. The table in dnd5e light.
    await ctx.engine("setting", { key: "uiTheme", value: "dnd5e-light" });
    await pause(800);
    let l = await look("dnd5e-light");
    ctx.log(`dnd5e light: ${JSON.stringify(l)}`);
    ctx.expect(l.theme.id === "dnd5e-light" && l.theme.scheme === "light", "the player sees the table's theme, dnd5e light");
    ctx.expect(has(l, "dnd5e2", "themed", "titlebar", "theme-light", "das-theme-dnd5e-light"), "the themed dialog wears dnd5e2, titlebar and the light theme");
    ctx.expect(l.titleShown, "its title stays visible (titlebar)");
    ctx.expect(!!l.ink && !!l.surface, "the --das-* tokens are defined in the dialog");
    if ( l.ui ) ctx.expect(/texture-gray/.test(l.ui.material), "Combat UI's HUD takes dnd5e's paper in the light theme");

    // 2. The table switches to BG3 while the dialog is open: it is repainted, the hook fires.
    await ctx.engine("setting", { key: "uiTheme", value: "bg3" });
    await pause(800);
    const live = await ctx.asPlayer(`
      const el = window.__dasThemeProbe?.element;
      return { classes: el ? [...el.classList] : [], ink: el ? getComputedStyle(el).getPropertyValue("--das-ink").trim() : "",
        hooks: window.__dasThemeHooks.slice() };`);
    ctx.log(`repainted: ${JSON.stringify(live)}`);
    ctx.expect(live.classes.includes("das-theme-bg3") && live.classes.includes("theme-dark") && !live.classes.includes("theme-light"),
      "the open dialog is repainted in BG3 (dark)");
    ctx.expect(/#f2e8d5|242,\s*232,\s*213/i.test(live.ink), `BG3 ink is the leather-and-gold text colour (${live.ink})`);
    ctx.expect(live.hooks.includes("bg3/dark"), "dnd5e-combat.themeChanged fired with bg3");
    await closeProbe();
    l = await look("bg3");
    if ( l.ui ) ctx.expect(!l.ui.material, "Combat UI's HUD drops the paper in BG3");
    await closeProbe();

    // 3. The player's own choice wins over the table's.
    await ctx.asPlayer(`await game.settings.set("${MODULE_ID}", "uiThemeUser", "dnd5e-dark"); return true;`);
    l = await look("dnd5e-dark");
    ctx.expect(l.theme.id === "dnd5e-dark" && has(l, "das-theme-dnd5e-dark", "theme-dark"), "the player's own dnd5e dark wins over the table's BG3");
    await closeProbe();

    // 4. On the map: dark even in the light theme.
    await ctx.asPlayer(`await game.settings.set("${MODULE_ID}", "uiThemeUser", "dnd5e-light"); return true;`);
    await pause(800);
    const onMap = await ctx.asPlayer(`
      const div = document.createElement("div");
      game.modules.get("${MODULE_ID}").api.ui.applyTheme(div, { onMap: true });
      const plain = document.createElement("div");
      game.modules.get("${MODULE_ID}").api.ui.applyTheme(plain);
      return { map: [...div.classList], plain: [...plain.classList] };`);
    ctx.log(`applyTheme: ${JSON.stringify(onMap)}`);
    ctx.expect(onMap.map.includes("theme-dark") && onMap.map.includes("das-on-map"), "an element on the map stays dark in the light theme");
    ctx.expect(onMap.plain.includes("theme-light") && onMap.plain.includes("dnd5e2"), "an element off the map takes the light theme");
  }
};

export default scenario;
