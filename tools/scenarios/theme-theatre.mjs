/**
 * Interface theme under Theater of the Mind (Laurent's report, Discord, 2026-11-30): with Theater of the Mind on, the Core pauses
 * its routed hooks, and the hook that puts the theme classes on a themed window was paused too. The release notes then opened
 * without `dnd5e2 theme-<scheme>`: Foundry's text colour on the light fallback card, unreadable in dark mode.
 * On a real PLAYER client (`players: true`), Theater of the Mind on:
 *  - the release notes window still wears `das-themed dnd5e2 theme-dark` (theme forced to dnd5e dark);
 *  - its version card is dark and its text light.
 * Restored: Theater of the Mind and the table's theme.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const MODULE_ID = "dnd5e-combat";

const PROBE = `
  for ( const end = Date.now() + 5000; (game.modules.get("${MODULE_ID}").api.ui.theme().id !== "dnd5e-dark") && (Date.now() < end); ) {
    await new Promise(r => setTimeout(r, 100));
  }
  const notes = await import("/modules/${MODULE_ID}/scripts/ui/release-notes.mjs");
  await foundry.applications.instances.get("das-release-notes")?.close();
  await notes.openReleaseNotes({ since: "0.290.0" });
  await new Promise(r => setTimeout(r, 1000));
  const el = document.getElementById("das-release-notes");
  const card = el?.querySelector(".das-news__version");
  const item = card?.querySelector("li");
  const out = { classes: el ? [...el.classList] : null, card: card ? getComputedStyle(card).backgroundColor : null,
    text: item ? getComputedStyle(item).color : null };
  await foundry.applications.instances.get("das-release-notes")?.close();
  return out;`;

const rgb = c => (String(c).match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
const dark = c => { const [r, g, b] = rgb(c); return (r + g + b) / 3 < 110; };

export default {
  name: "interface theme — a themed window keeps its theme while Theater of the Mind is on (release notes)",
  players: true,

  async run(ctx) {
    const theater0 = (await ctx.engine("setting", { key: "theaterOfMind" }))?.now ?? false;
    const table0 = (await ctx.engine("setting", { key: "uiTheme" }))?.now ?? "dnd5e-auto";
    ctx.restore(() => ctx.engine("setting", { key: "theaterOfMind", value: theater0 }));
    ctx.restore(() => ctx.engine("setting", { key: "uiTheme", value: table0 }));
    await ctx.asPlayer(`if ( game.settings.get("${MODULE_ID}", "uiThemeUser") !== "" ) await game.settings.set("${MODULE_ID}", "uiThemeUser", ""); return true;`);

    await ctx.engine("setting", { key: "uiTheme", value: "dnd5e-dark" });
    await ctx.engine("setting", { key: "theaterOfMind", value: true });
    await pause(1500);
    const r = await ctx.asPlayer(PROBE, {});
    ctx.log(`Theater of the Mind on: ${JSON.stringify(r)}`);
    ctx.expect(["das-themed", "dnd5e2", "theme-dark"].every(c => r.classes?.includes(c)),
      `the release notes wear the dark theme (${r.classes?.join(" ")})`);
    ctx.expect(!!r.card && dark(r.card), `its version card is dark (${r.card})`);
    ctx.expect(!!r.text && !dark(r.text), `its text is light (${r.text})`);
  }
};
