/**
 * #424 A2: the padlock of the settings rows whose default depends on the automation level. On the GM client, simple view (both #386
 * switches off), at Full first:
 *  1. before: `clickToAttack` (Mouse tab) has nothing stored, `clickToMove` (Movement tab) is stored as « combat », the hidden
 *     `ammoPrompt` (advanced, Mouse tab) is stored as false;
 *  2. the window: a padlock only on level-dependent rows — `clickToAttack` open, `clickToMove` closed, none on the other rows;
 *  3. clicking `clickToAttack`'s open padlock (closing it on « off », Full's default) and `clickToMove`'s closed one (opening it),
 *     then Save: `clickToAttack` is stored as « off », `clickToMove` has nothing stored and reads Full's « off »; `ammoPrompt`
 *     untouched;
 *  4. Cinematic, client reloaded: the open `clickToMove` reads Cinematic's « always » and its padlock is open; the closed
 *     `clickToAttack` keeps « off » (not Cinematic's « combat ») and its padlock is closed.
 * Restored: the level found (with a reload), the three settings as they were (stored or not), the #386 switches; the window closed.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const KEYS = ["clickToAttack", "clickToMove", "ammoPrompt"];

// Stored or not, value read, registered default, for each key.
const STATE = `
  const out = {};
  for ( const key of args.keys ) {
    const s = game.settings.settings.get("${MODULE_ID}." + key);
    const stored = (s.scope === "client") ? (s.id in game.settings.storage.get("client"))
      : !!game.settings.storage.get("world").getSetting(s.id, (s.scope === "user") ? game.userId : null);
    out[key] = { stored, value: game.settings.get("${MODULE_ID}", key), default: s.default };
  }
  return out;`;

// Puts each key back to a state: a stored value, or nothing stored.
const PUT = `
  for ( const [key, st] of Object.entries(args.state) ) {
    const s = game.settings.settings.get("${MODULE_ID}." + key);
    if ( st.stored ) { await game.settings.set("${MODULE_ID}", key, st.value); continue; }
    if ( s.scope === "client" ) game.settings.storage.get("client").removeItem(s.id);
    else await game.settings.storage.get("world").getSetting(s.id, (s.scope === "user") ? game.userId : null)?.delete();
  }
  return true;`;

// Opens the window on each tab of `args.tabs`; per tab, every row: its padlock (null, "open", "closed") and its control's value.
// With `args.click` (row ids), clicks those padlocks on the way, then Save (a reload question is answered « no »).
const WINDOW = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const find = () => [...foundry.applications.instances.values()].find(a => a.options?.classes?.includes("das-settings"));
  if ( !find() ) { (await import("/modules/${MODULE_ID}/scripts/ui/settings.mjs")).openSettings(); await wait(1200); }
  const out = {};
  for ( const tab of args.tabs ) {
    find().element.querySelector(\`.das-settings__tab[data-tab="\${tab}"]\`).click();
    await wait(400);
    for ( const id of args.click ?? [] ) {
      const b = find().element.querySelector(\`[data-lock="\${CSS.escape(id)}"]\`);
      if ( b ) { b.click(); await wait(400); }
    }
    out[tab] = [...find().element.querySelectorAll(".das-settings__row[data-key]")].map(el => {
      const lock = el.querySelector("[data-lock]");
      const field = el.querySelector(".ctl select, .ctl input");
      return { key: el.dataset.key.replace("${MODULE_ID}.", ""), lock: lock ? (lock.getAttribute("aria-pressed") === "true" ? "closed" : "open") : null,
        value: field ? ((field.type === "checkbox") ? field.checked : field.value) : null };
    });
  }
  if ( args.click ) {
    find().element.querySelector("[data-action=save]").click();
    await wait(1500);
    for ( const a of [...foundry.applications.instances.values()] ) if ( a instanceof foundry.applications.api.DialogV2 ) await a.close();
  }
  else await find().close();
  return out;`;

export default {
  name: "DAS settings window — the padlock of level-dependent rows: follows the level when open, keeps its value when closed (#424 A2)",

  async run(ctx) {
    const api = (fn) => ctx.call("call-module-api", { moduleId: MODULE_ID, fn, args: {}, waitMs: 5000 }).then(r => r?.result).catch(() => null);
    const reload = async () => {
      const before = await api("status");
      await api("reload");
      for ( let i = 0; i < 45; i++ ) {
        await pause(2000);
        const now = await api("status");
        if ( now?.ready && (now.bootedAt !== before?.bootedAt) ) { await pause(2000); return true; }
      }
      return false;
    };
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
    const setLevel = value => gm(`await game.settings.set("${MODULE_ID}", "automationLevel", args.value); return true;`, { value });
    const close = () => gm(`for ( const a of [...foundry.applications.instances.values()] ) if ( a.options?.classes?.includes("das-settings") ) await a.close(); return true;`);
    const row = (tabs, tab, key) => tabs?.[tab]?.find(r => r.key === key);

    const found = (await ctx.engine("setting", { key: "automationLevel" }))?.now ?? "full";
    const start = await gm(STATE, { keys: KEYS });
    if ( !ctx.expect(KEYS.every(k => start?.[k]), `the three settings are registered (${JSON.stringify(start)})`) ) return;
    const view = await gm(`return [game.settings.get("${MODULE_ID}", "viewAdvanced"), game.settings.get("${MODULE_ID}", "viewHouseRules")];`);
    ctx.restore(async () => {
      await close().catch(() => {});
      await setLevel(found).catch(() => {});
      await reload();
      await gm(PUT, { state: start }).catch(() => {});
      if ( Array.isArray(view) ) await gm(`await game.settings.set("${MODULE_ID}", "viewAdvanced", args.v[0]);
        await game.settings.set("${MODULE_ID}", "viewHouseRules", args.v[1]); return true;`, { v: view }).catch(() => {});
    });

    // 1. Full, simple view, the three settings as described.
    if ( found !== "full" ) { await setLevel("full"); await reload(); }
    await gm(`await game.settings.set("${MODULE_ID}", "viewAdvanced", false); await game.settings.set("${MODULE_ID}", "viewHouseRules", false); return true;`);
    await gm(PUT, { state: { clickToAttack: { stored: false }, clickToMove: { stored: true, value: "combat" }, ammoPrompt: { stored: true, value: false } } });

    // 2. Padlocks only on level-dependent rows.
    const shown = await gm(WINDOW, { tabs: ["mouse", "movement"] });
    ctx.log(`at Full: ${JSON.stringify(shown)}`);
    ctx.expect(row(shown, "mouse", "clickToAttack")?.lock === "open", `clickToAttack: open padlock (${JSON.stringify(row(shown, "mouse", "clickToAttack"))})`);
    ctx.expect(row(shown, "movement", "clickToMove")?.lock === "closed", `clickToMove: closed padlock (${JSON.stringify(row(shown, "movement", "clickToMove"))})`);
    const others = Object.values(shown ?? {}).flat().filter(r => !["clickToAttack", "clickToMove", "fastAttack", "quickRolls"].includes(r.key));   // #455: the two attack rows follow the automatic roll table, so they carry a padlock too
    ctx.expect(others.length > 0 && others.every(r => r.lock === null), `no padlock on the ${others.length} other rows`);
    ctx.expect(!row(shown, "mouse", "ammoPrompt"), "ammoPrompt is hidden (advanced)");

    // 3. Close clickToAttack on Full's default, open clickToMove, Save.
    const clicked = await gm(WINDOW, { tabs: ["mouse", "movement"], click: [`${MODULE_ID}.clickToAttack`, `${MODULE_ID}.clickToMove`] });
    ctx.log(`after the clicks: ${JSON.stringify(clicked)}`);
    ctx.expect(row(clicked, "mouse", "clickToAttack")?.lock === "closed", "clickToAttack's padlock closed before Save");
    ctx.expect(row(clicked, "movement", "clickToMove")?.lock === "open" && row(clicked, "movement", "clickToMove")?.value === "off",
      `clickToMove's padlock open, showing Full's « off » (${row(clicked, "movement", "clickToMove")?.value})`);
    await pause(500);
    const saved = await gm(STATE, { keys: KEYS });
    ctx.log(`saved: ${JSON.stringify(saved)}`);
    ctx.expect(saved.clickToAttack.stored && saved.clickToAttack.value === "off", `clickToAttack is stored as « off », equal to the default (${JSON.stringify(saved.clickToAttack)})`);
    ctx.expect(!saved.clickToMove.stored && saved.clickToMove.value === "off", `clickToMove: nothing stored, reads « off » (${JSON.stringify(saved.clickToMove)})`);
    ctx.expect(saved.ammoPrompt.stored && saved.ammoPrompt.value === false, `the hidden ammoPrompt is untouched (${JSON.stringify(saved.ammoPrompt)})`);

    // 4. Cinematic: the open row follows, the closed one keeps its value.
    await setLevel("cinematic");
    ctx.expect(await reload(), "the GM client is back after the reload");
    const cine = await gm(STATE, { keys: KEYS });
    const cineWindow = await gm(WINDOW, { tabs: ["mouse", "movement"] });
    ctx.log(`at Cinematic: ${JSON.stringify(cine)} · window: ${JSON.stringify(cineWindow)}`);
    ctx.expect(cine.clickToMove.value === "always" && row(cineWindow, "movement", "clickToMove")?.lock === "open"
      && row(cineWindow, "movement", "clickToMove")?.value === "always", `the open clickToMove follows the level: « always » (${cine.clickToMove.value})`);
    ctx.expect(cine.clickToAttack.value === "off" && row(cineWindow, "mouse", "clickToAttack")?.lock === "closed",
      `the closed clickToAttack keeps « off », not Cinematic's « combat » (${cine.clickToAttack.value})`);
    ctx.expect(cine.ammoPrompt.stored && cine.ammoPrompt.value === false, "ammoPrompt still stored as false");
  }
};
