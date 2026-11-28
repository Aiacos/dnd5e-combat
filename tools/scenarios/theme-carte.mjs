/**
 * Design lot 4 (2026-11-28): what DAS lays over the map — the hit chance pill and the GM alert banner — wears the suite's theme and
 * stays dark in the light theme (« on the map »). On a real PLAYER client (`players: true`), table in dnd5e light then BG3:
 *  - the pill (`showBadge`) and the alert stack (`showGmAlert`) get `das-themed das-on-map dnd5e2 theme-dark das-theme-<id>`;
 *  - their text is light on a dark background in dnd5e light; BG3's leather ink in BG3;
 * Restored: the table's theme; the pill and the alert are removed.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const PROBE = `
  for ( const end = Date.now() + 5000; (game.modules.get("${MODULE_ID}").api.ui.theme().id !== args.expected) && (Date.now() < end); ) {
    await new Promise(r => setTimeout(r, 100));
  }
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const hc = await import("/modules/${MODULE_ID}/scripts/ui/hitchance.mjs");
  const alerts = await import("/modules/${MODULE_ID}/scripts/ui/gm-alert.mjs");
  hc.showBadge({ clientX: 300, clientY: 300 }, "42 %", { at: { left: 300, top: 300, right: 400, bottom: 320, width: 100, height: 20 } });
  const line = alerts.showGmAlert({ text: "Theme probe alert" });
  await wait(400);
  const pill = document.querySelector(".dnd5e-combat-hitchance");
  const stack = document.querySelector(".das-gm-alerts");
  const read = el => el ? { classes: [...el.classList], color: getComputedStyle(el).color, background: getComputedStyle(el).backgroundColor,
    ink: getComputedStyle(el).getPropertyValue("--das-ink").trim() } : null;
  const out = { pill: read(pill), stack: read(stack), line: line ? { color: getComputedStyle(line).color, background: getComputedStyle(line).backgroundColor } : null };
  hc.hideHitChance();
  line?.remove();
  return out;`;

const rgb = c => (String(c).match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
const mean = c => rgb(c).reduce((a, b) => a + b, 0) / 3;

export default {
  name: "interface theme on the map — hit chance pill and GM alert stay dark in the light theme, BG3 ink",
  players: true,

  async run(ctx) {
    const table0 = (await ctx.engine("setting", { key: "uiTheme" }))?.now ?? "dnd5e-auto";
    ctx.restore(() => ctx.engine("setting", { key: "uiTheme", value: table0 }));
    await ctx.asPlayer(`if ( game.settings.get("${MODULE_ID}", "uiThemeUser") !== "" ) await game.settings.set("${MODULE_ID}", "uiThemeUser", ""); return true;`);
    const has = (l, ...c) => c.every(x => l?.classes?.includes(x));

    await ctx.engine("setting", { key: "uiTheme", value: "dnd5e-light" });
    await pause(800);
    let r = await ctx.asPlayer(PROBE, { expected: "dnd5e-light" });
    ctx.log(`dnd5e light: ${JSON.stringify(r)}`);
    ctx.expect(has(r.pill, "das-themed", "das-on-map", "dnd5e2", "theme-dark", "das-theme-dnd5e-light"), "the hit chance pill wears the theme, dark on the map");
    ctx.expect(mean(r.pill?.color) > 150 && mean(r.pill?.background) < 110, `the pill: light text on dark (${r.pill?.color} on ${r.pill?.background})`);
    ctx.expect(has(r.stack, "das-themed", "das-on-map", "theme-dark"), "the GM alert stack wears the theme, dark on the map");
    ctx.expect(mean(r.line?.color) > 150 && mean(r.line?.background) < 110, `an alert: light text on dark (${r.line?.color} on ${r.line?.background})`);

    await ctx.engine("setting", { key: "uiTheme", value: "bg3" });
    await pause(800);
    r = await ctx.asPlayer(PROBE, { expected: "bg3" });
    ctx.log(`bg3: ${JSON.stringify(r)}`);
    ctx.expect(has(r.pill, "das-theme-bg3"), "the pill takes BG3 (repainted)");
    ctx.expect(/#f2e8d5|242,\s*232,\s*213/i.test(r.pill?.ink ?? ""), `with BG3's ink (${r.pill?.ink})`);
  }
};
