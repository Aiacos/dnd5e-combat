/**
 * §630: export and import of the DAS settings as one JSON file, round trip on the GM client, by the window's own path
 * (runtime/support/settings-transfer.mjs through `api.mcp.settingsTransfer`; no file dialog):
 *  1. what travels: the Core's shown settings and its declared object settings (`floatTheme`, `factions`), never its internal state
 *     (`welcomeSeen`, `contentOverrides`, `itemReports`, `combatLaunch`, `floatCoreMuted`, `ddbNotice`); « my own » settings apart;
 *  2. a Core number (`combatWindowSeconds`) and an object setting (`floatTheme`) are changed, then exported: the file holds them, its
 *     header names the world, Foundry, dnd5e and each module with its version, and no client part by default;
 *  3. both are put back to their defaults; the import window opened on the file (with an unknown key, a wrong-typed value, an unknown
 *     module and a client setting added) lists the two changes and the four ignored entries, and writes nothing until confirmed;
 *  4. the import through the same path brings both values back, ignores and reports the four others, and never registers the unknown key;
 *  5. an unreadable file or a file of another format is refused before anything else.
 * Restores both settings and `cover`; closes the windows. `SCENARIO_HOLD_MS` (optional): a pause with the settings window, then the
 * import window, open (screenshots).
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const INTERNAL = ["welcomeSeen", "contentOverrides", "itemReports", "combatLaunch", "floatCoreMuted", "ddbNotice", "summonPermissionsSeen", "quickConditionFavourites"];

export default {
  name: "DAS settings — export to a JSON file and import back, with the confirmation window (§630)",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
    const hold = Number(process.env.SCENARIO_HOLD_MS) || 0;
    const closeWindows = () => gm(`for ( const a of [...foundry.applications.instances.values()] )
      if ( a.options?.classes?.some(c => ["das-settings", "das-settings-import"].includes(c)) ) await a.close(); return true;`);
    ctx.restore(() => closeWindows().catch(() => {}));

    // 1. What travels.
    const keys = await ctx.engine("settingsTransfer", { action: "keys" });
    const core = keys?.[MODULE_ID];
    ctx.expect(!!core, `the Core is in the export (${Object.keys(keys ?? {}).join(", ")})`);
    if ( !core ) return;
    ctx.log(`modules exported: ${Object.entries(keys).map(([ns, m]) => `${ns} ${m.version} (${m.world.length} table, ${m.client.length} own)`).join(" · ")}`);
    const wanted = ["combatWindowSeconds", "floatTheme", "factions", "cover", "automationLevel"];
    ctx.expect(wanted.every(k => core.world.includes(k)), `shown and declared Core settings travel (missing: ${wanted.filter(k => !core.world.includes(k)).join(", ") || "none"})`);
    const leaked = INTERNAL.filter(k => core.world.includes(k) || core.client.includes(k));
    ctx.expect(!leaked.length, `internal state never travels (${leaked.join(", ") || "none leaked"})`);
    ctx.expect(core.client.includes("feedbackText") && !core.world.includes("feedbackText"), "a display setting of this machine is « my own », not the table's");

    // 2. Change two settings, export.
    const seconds = await ctx.engine("setting", { key: "combatWindowSeconds" });
    ctx.restore(() => ctx.engine("setting", { key: "combatWindowSeconds", value: seconds.before }).catch(() => {}));
    const theme = await ctx.engine("setting", { key: "floatTheme" });
    ctx.restore(() => ctx.engine("setting", { key: "floatTheme", value: theme.before ?? {} }).catch(() => {}));
    const cover = await ctx.engine("setting", { key: "cover" });
    ctx.restore(() => ctx.engine("setting", { key: "cover", value: cover.before }).catch(() => {}));
    const newSeconds = (seconds.before === 37) ? 41 : 37;
    const newTheme = { critical: { color: "#12ab34" } };
    await ctx.engine("setting", { key: "combatWindowSeconds", value: newSeconds });
    await ctx.engine("setting", { key: "floatTheme", value: newTheme });

    const { file, name } = await ctx.engine("settingsTransfer", { action: "export" });
    ctx.expect((file?.format === "das-settings") && (file.version === 1) && /^das-settings-.+\.json$/.test(name ?? ""), `a DAS settings file (${file?.format} v${file?.version}, ${name})`);
    const mine = file?.settings?.world?.[MODULE_ID] ?? {};
    ctx.expect(mine.combatWindowSeconds === newSeconds, `the file holds combatWindowSeconds = ${newSeconds} (${mine.combatWindowSeconds})`);
    ctx.expect(JSON.stringify(mine.floatTheme) === JSON.stringify(newTheme), `the file holds the object setting floatTheme (${JSON.stringify(mine.floatTheme)})`);
    ctx.expect(!INTERNAL.some(k => k in mine), "no internal state in the file");
    ctx.expect(!Object.keys(file?.settings?.client ?? {}).length && (file?.includesClient === false), "no « own » settings without the box");
    const coreLine = (file?.modules ?? []).find(m => m.id === MODULE_ID);
    ctx.expect(!!coreLine?.version && !!file?.world?.id && !!file?.foundry && (file?.system?.id === "dnd5e") && !!file?.system?.version,
      `header: world ${file?.world?.id}, Foundry ${file?.foundry}, ${file?.system?.id} ${file?.system?.version}, Core ${coreLine?.version}`);
    ctx.expect((file?.modules ?? []).every(m => Object.hasOwn(keys, m.id)), "the header lists exactly the modules of the window");

    // 3. Back to the defaults; the confirmation window on a file carrying four entries to ignore.
    await ctx.engine("setting", { key: "combatWindowSeconds", value: 10 });
    await ctx.engine("setting", { key: "floatTheme", value: {} });
    const json = JSON.parse(JSON.stringify(file));
    json.settings.world[MODULE_ID].notARealSetting = 1;
    json.settings.world[MODULE_ID].cover = "yes";
    json.settings.world["not-a-das-module"] = { anything: true };
    json.settings.client = { [MODULE_ID]: { feedbackText: false } };
    const text = JSON.stringify(json);

    const settingsWindow = await gm(`
      (await import("/modules/${MODULE_ID}/scripts/ui/settings.mjs")).openSettings();
      await new Promise(r => setTimeout(r, 1000));
      const app = [...foundry.applications.instances.values()].find(a => a.options?.classes?.includes("das-settings"));
      const el = app?.element;
      return { exportButton: !!el?.querySelector("[data-action=export]"), importButton: !!el?.querySelector("[data-action=import]"),
        box: !!el?.querySelector(".das-settings__transfer input[name=includeClient]") };`);
    ctx.expect(settingsWindow?.exportButton && settingsWindow?.importButton && settingsWindow?.box, `the settings window shows Export, Import and the box to the GM (${JSON.stringify(settingsWindow)})`);
    if ( hold ) { ctx.log("hold: settings window"); await pause(hold); }

    const dialog = await gm(`
      const ui = await import("/modules/${MODULE_ID}/scripts/ui/settings-transfer.mjs");
      ui.openImportWindow(args.text);
      await new Promise(r => setTimeout(r, 1000));
      const app = foundry.applications.instances.get("das-settings-import");
      const el = app?.element;
      return { open: !!el, dnd5e2: !!el?.classList.contains("dnd5e2"), rows: [...(el?.querySelectorAll("tbody tr") ?? [])].map(r => r.dataset.key),
        ignored: [...(el?.querySelectorAll("[data-reason]") ?? [])].map(li => li.dataset.reason),
        confirm: el?.querySelector("[data-action=confirm]")?.textContent.trim() ?? null };`, { text });
    ctx.expect(dialog?.open && dialog.dnd5e2, `the import window opens in the dnd5e charter (${JSON.stringify(dialog)})`);
    ctx.expect(JSON.stringify(dialog?.rows) === JSON.stringify([`${MODULE_ID}.combatWindowSeconds`, `${MODULE_ID}.floatTheme`]), `it lists the two changes (${dialog?.rows})`);
    ctx.expect(["module", "unknown", "type", "client"].every(r => dialog?.ignored?.includes(r)), `it lists what is ignored and why (${dialog?.ignored})`);
    if ( hold ) { ctx.log("hold: import window"); await pause(hold); }
    await closeWindows();
    const untouched = await ctx.engine("setting", { key: "combatWindowSeconds" });
    ctx.expect(untouched.now === 10, `nothing written before the GM confirms (combatWindowSeconds ${untouched.now})`);

    // 4. Import through the window's path.
    const r = await ctx.engine("settingsTransfer", { action: "import", json: text });
    ctx.expect(!r?.error, `the file is read (${r?.error ?? "ok"})`);
    const changed = (r?.plan?.changes ?? []).map(c => c.key);
    ctx.expect(JSON.stringify(changed) === JSON.stringify(["combatWindowSeconds", "floatTheme"]) && (r.applied === 2) && !r.failed.length,
      `two settings imported (${changed.join(", ")}; applied ${r?.applied}, failed ${JSON.stringify(r?.failed)})`);
    const reason = (ns, key) => (r?.plan?.ignored ?? []).find(i => (i.ns === ns) && (i.key === key))?.reason;
    ctx.expect(reason(MODULE_ID, "notARealSetting") === "unknown", `an unknown key is ignored and reported (${reason(MODULE_ID, "notARealSetting")})`);
    ctx.expect(reason(MODULE_ID, "cover") === "type", `a wrong-typed value is ignored and reported (${reason(MODULE_ID, "cover")})`);
    ctx.expect(reason("not-a-das-module", null) === "module", `an unknown module is ignored (${reason("not-a-das-module", null)})`);
    ctx.expect(reason(MODULE_ID, "feedbackText") === "client", `an « own » setting is ignored without the box (${reason(MODULE_ID, "feedbackText")})`);
    const back = await ctx.engine("setting", { key: "combatWindowSeconds" });
    const themeBack = await ctx.engine("setting", { key: "floatTheme" });
    const coverNow = await ctx.engine("setting", { key: "cover" });
    ctx.expect(back.now === newSeconds, `combatWindowSeconds is back to ${newSeconds} (${back.now})`);
    ctx.expect(JSON.stringify(themeBack.now) === JSON.stringify(newTheme), `floatTheme is back (${JSON.stringify(themeBack.now)})`);
    ctx.expect(coverNow.now === cover.before, `cover kept its value (${coverNow.now})`);
    const registered = await gm(`return game.settings.settings.has("${MODULE_ID}.notARealSetting");`);
    ctx.expect(registered === false, "the unknown key was never registered nor written");

    // 5. Refused files.
    const broken = await ctx.engine("settingsTransfer", { action: "import", json: "{oops" });
    const other = await ctx.engine("settingsTransfer", { action: "import", json: JSON.stringify({ format: "das-float-theme", version: 1 }) });
    ctx.expect((broken?.error === "json") && (other?.error === "format"), `unreadable and foreign files refused (${broken?.error}, ${other?.error})`);
  }
};
