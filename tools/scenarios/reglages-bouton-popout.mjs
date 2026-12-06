/**
 * The "DAS Settings" button of Foundry's Settings tab, popped out (Discord report, 2026-12-05): with the Settings tab opened as a
 * floating window (`#settings-popout`), the button "exploded" — its logo took its natural size, because the CSS that sizes it was
 * scoped to `#sidebar`. On the GM client, in the light then the dark interface theme, with the tab both in the sidebar and popped out:
 *  1. each copy of the button is there, with its logo at 16 × 16 px;
 *  2. each is as tall as the core "Configure Settings" button next to it (± 2 px);
 *  3. the error badge, when there is one, is on every copy (it used to land on the sidebar's only).
 * Restored: the popout is closed; the client's interface theme.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const PROBE = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const c = foundry.utils.deepClone(game.settings.get("core", "uiConfig"));
  c.colorScheme.interface = args.theme;
  c.colorScheme.applications = args.theme;
  await game.settings.set("core", "uiConfig", c);
  ui.sidebar.changeTab("settings", "primary");
  await ui.settings.render();
  await ui.settings.renderPopout();
  await wait(800);
  const out = { body: document.body.classList.contains("theme-" + args.theme), copies: [] };
  for ( const id of ["settings", "settings-popout"] ) {
    const root = document.getElementById(id);
    const button = root?.querySelector(".das-sidebar-settings");
    const core = root?.querySelector('button[data-app="configure"]');
    if ( !button ) { out.copies.push({ id, missing: true }); continue; }
    const img = button.querySelector("img").getBoundingClientRect(), box = button.getBoundingClientRect();
    out.copies.push({ id, img: [Math.round(img.width), Math.round(img.height)], height: Math.round(box.height),
      coreHeight: Math.round(core?.getBoundingClientRect().height ?? 0), badge: button.querySelector(".das-debug-badge")?.textContent ?? null });
  }
  await ui.settings.popout?.close();
  return out;`;

export default {
  name: "DAS Settings button — same size in the sidebar and in the popped-out Settings tab (light, dark)",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
    const ui0 = await gm(`return game.settings.get("core", "uiConfig")?.colorScheme ?? null;`);
    ctx.restore(() => gm(`
      await ui.settings.popout?.close();
      const c = foundry.utils.deepClone(game.settings.get("core", "uiConfig"));
      Object.assign(c.colorScheme, args.v);
      await game.settings.set("core", "uiConfig", c);
      return true;`, { v: ui0 ?? {} }));
    if ( !ctx.expect(await gm(`return game.settings.get("dnd5e-combat", "sidebarButton");`), "the DAS button is on (client setting sidebarButton)") ) return;

    for ( const theme of ["light", "dark"] ) {
      const r = await gm(PROBE, { theme });
      await pause(200);
      ctx.log(`${theme}: ${JSON.stringify(r)}`);
      ctx.expect(r?.body, `${theme}: the interface theme is applied`);
      for ( const c of r?.copies ?? [] ) {
        if ( !ctx.expect(!c.missing, `${theme} ${c.id}: the DAS button is there`) ) continue;
        ctx.expect((c.img[0] === 16) && (c.img[1] === 16), `${theme} ${c.id}: the logo is 16 × 16 px (${c.img.join(" × ")})`);
        ctx.expect(Math.abs(c.height - c.coreHeight) <= 2, `${theme} ${c.id}: the button is as tall as the core one (${c.height} / ${c.coreHeight} px)`);
      }
      const badges = (r?.copies ?? []).map(c => c.badge);
      ctx.expect(badges.every(b => b === badges[0]), `${theme}: the error badge is the same on every copy (${JSON.stringify(badges)})`);
    }
  }
};
