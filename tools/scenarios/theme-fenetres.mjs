/**
 * Design lot 2 (2026-11-28): the big DAS windows (`das-screen`) wear the suite's interface theme instead of the site's fixed dark
 * palette. On a real PLAYER client (`players: true`), the two big windows a player opens:
 *  - DAS Settings (`openSettings`) and the weapon masteries window (`openMasteries`) get `das-themed dnd5e2 theme-<scheme>`;
 *  - in dnd5e light their rows read light tokens: the text is dark, the old anthracite surface (#1a202c) is gone, no forced dark field;
 *  - in BG3 they turn dark leather (BG3 ink).
 * Restored: the table's theme.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const PROBE = `
  for ( const end = Date.now() + 5000; (game.modules.get("${MODULE_ID}").api.ui.theme().id !== args.expected) && (Date.now() < end); ) {
    await new Promise(r => setTimeout(r, 100));
  }
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const settings = await import("/modules/${MODULE_ID}/scripts/ui/settings.mjs");
  const mastery = await import("/modules/${MODULE_ID}/scripts/ui/mastery.mjs");
  const read = (app, rowSel, fieldSel) => {
    const el = app?.element;
    if ( !el ) return null;
    const row = el.querySelector(rowSel), field = el.querySelector(fieldSel);
    return { classes: [...el.classList], ink: getComputedStyle(el).getPropertyValue("--das-ink").trim(),
      rowColor: row ? getComputedStyle(row).color : null, rowBackground: row ? getComputedStyle(row).backgroundColor : null,
      fieldBackground: field ? getComputedStyle(field).backgroundColor : null };
  };
  const out = {};
  const before = new Set(foundry.applications.instances.keys());
  settings.openSettings();
  await wait(1500);
  let app = [...foundry.applications.instances.values()].find(a => !before.has(a.id) && a.options?.classes?.includes("das-settings"));
  out.settings = read(app, ".das-settings__row", ".das-settings__row .ctl select");
  await app?.close();
  const actor = game.actors.find(a => a.isOwner && (a.type === "character") && a.items.some(i => i.type === "weapon"));
  if ( actor ) {
    await mastery.openMasteries(actor);
    await wait(1200);
    app = [...foundry.applications.instances.values()].find(a => a.options?.classes?.includes("das-mastery"));
    out.mastery = read(app, ".das-mastery__group", ".das-mastery__weapon");
    await app?.close();
  }
  return out;`;

const rgb = c => (String(c).match(/[\d.]+/g) ?? []).slice(0, 4).map(Number);
const alpha = c => rgb(c)[3] ?? 1;
const dark = c => { const [r, g, b] = rgb(c); return (r + g + b) / 3 < 110; };

export default {
  name: "interface theme — big DAS windows (settings, masteries) follow the theme instead of the site's dark palette",
  players: true,

  async run(ctx) {
    const table0 = (await ctx.engine("setting", { key: "uiTheme" }))?.now ?? "dnd5e-auto";
    ctx.restore(() => ctx.engine("setting", { key: "uiTheme", value: table0 }));
    await ctx.asPlayer(`if ( game.settings.get("${MODULE_ID}", "uiThemeUser") !== "" ) await game.settings.set("${MODULE_ID}", "uiThemeUser", ""); return true;`);
    const has = (list, ...c) => c.every(x => list?.includes(x));

    await ctx.engine("setting", { key: "uiTheme", value: "dnd5e-light" });
    await pause(800);
    let l = await ctx.asPlayer(PROBE, { expected: "dnd5e-light" });
    ctx.log(`dnd5e light: ${JSON.stringify(l)}`);
    ctx.expect(has(l.settings?.classes, "das-screen", "das-themed", "dnd5e2", "theme-light"), "DAS Settings wears the light theme");
    ctx.expect(!!l.settings?.rowColor && dark(l.settings.rowColor), `its rows have dark text (${l.settings?.rowColor})`);
    ctx.expect(!/26,\s*32,\s*44/.test(l.settings?.rowBackground ?? ""), `the site's anthracite is gone (${l.settings?.rowBackground})`);
    ctx.expect(!l.settings?.fieldBackground || !dark(l.settings.fieldBackground) || (alpha(l.settings.fieldBackground) < 0.5),
      `no field forced dark in the light theme (${l.settings?.fieldBackground})`);
    if ( l.mastery ) {
      ctx.expect(has(l.mastery.classes, "das-themed", "dnd5e2", "theme-light"), "the masteries window wears the light theme");
      ctx.expect(dark(l.mastery.rowColor), `its text is dark (${l.mastery.rowColor})`);
    }

    await ctx.engine("setting", { key: "uiTheme", value: "bg3" });
    await pause(800);
    l = await ctx.asPlayer(PROBE, { expected: "bg3" });
    ctx.log(`bg3: ${JSON.stringify(l)}`);
    ctx.expect(has(l.settings?.classes, "das-theme-bg3", "theme-dark"), "DAS Settings takes BG3");
    ctx.expect(/#f2e8d5|242,\s*232,\s*213/i.test(l.settings?.ink ?? ""), `with BG3's ink (${l.settings?.ink})`);
  }
};
