/**
 * SUI-65 (2026-12-22): the bar of a timer above a token is filled with the theme's accent, no longer the logo's pink gradient.
 * On the GM's client and on a real PLAYER client: dnd5e light, dnd5e dark, BG3; a bar already running takes the new accent.
 * Restored: the table's theme.
 */
const MODULE_ID = "dnd5e-combat";

/** The drawn bar's colour once this client shows the theme `expected`, and the accent the stylesheet gives on the map. */
const READ = `
  const api = game.modules.get("${MODULE_ID}").api;
  const { timerReadings } = await import("/modules/${MODULE_ID}/scripts/ui/timers.mjs");
  const until = async test => { for ( const end = Date.now() + 8000; !test() && (Date.now() < end); ) await new Promise(r => setTimeout(r, 100)); };
  await until(() => (api.ui.theme().id === args.expected) && timerReadings().some(t => t.id === args.id));
  const probe = api.ui.applyTheme(document.createElement("span"), { onMap: true });
  probe.style.color = "var(--das-accent)";
  document.body.append(probe);
  const accent = getComputedStyle(probe).color;
  probe.remove();
  const bar = timerReadings().find(t => t.id === args.id);
  return { theme: api.ui.theme().id, accent, bar: bar ? ("#" + bar.tint.toString(16).padStart(6, "0")) : null, pct: bar?.pct ?? null };`;

const hex = css => "#" + (String(css).match(/\d+/g) ?? []).slice(0, 3).map(n => Number(n).toString(16).padStart(2, "0")).join("");
const OLD = ["#e005f4", "#ee0388", "#fc0016"];

export default {
  name: "timer above a token — the bar wears the theme's accent, light, dark and BG3, for the GM and a player (spec SUI-65)",
  players: true,

  async run(ctx) {
    const fighter = await ctx.token("Guerrier");
    const table0 = (await ctx.engine("setting", { key: "uiTheme" }))?.now ?? "dnd5e-auto";
    ctx.restore(() => ctx.engine("setting", { key: "uiTheme", value: table0 }));
    await ctx.asPlayer(`if ( game.settings.get("${MODULE_ID}", "uiThemeUser") !== "" ) await game.settings.set("${MODULE_ID}", "uiThemeUser", ""); return true;`);
    await ctx.engine("setting", { key: "uiTheme", value: "dnd5e-light" });
    const { id } = await ctx.engine("timer", { tokenId: fighter.id, seconds: 60, label: "Colour" });
    const seen = {};
    for ( const theme of ["dnd5e-light", "dnd5e-dark", "bg3"] ) {
      await ctx.engine("setting", { key: "uiTheme", value: theme });
      const read = await ctx.asPlayer(READ, { expected: theme, id });
      ctx.log(`${theme}: ${JSON.stringify(read)}`);
      ctx.expect((read.theme === theme) && (read.bar !== null), `${theme}: the player sees the running bar (${read.pct})`);
      ctx.expect((read.bar === hex(read.accent)) && !OLD.includes(read.bar), `${theme}: filled with the accent (${read.bar}, accent ${hex(read.accent)})`);
      const gm = ((await ctx.engine("timers", {})) ?? []).find(t => t.id === id);
      const gmBar = gm ? `#${gm.tint.toString(16).padStart(6, "0")}` : null;
      ctx.expect(gmBar === read.bar, `${theme}: the same bar for the GM (${gmBar})`);
      seen[theme] = read.bar;
    }
    ctx.expect(seen.bg3 !== seen["dnd5e-light"], `the running bar took BG3's own accent (${JSON.stringify(seen)})`);
  }
};
