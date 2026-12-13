/**
 * #424 A3: the settings file keeps « stored or not », so an export then an import on the same world changes nothing, padlocks included.
 * On the GM client, by the window's path (`api.mcp.settingsTransfer`), with three world settings — two whose default depends on the
 * automation level and that the simple view hides (`npcSaveChoice`, `autoFall`: hidden settings travel, as before) and one that does not
 * (`combatWindowSeconds`):
 *  1. before the export: `npcSaveChoice` has nothing stored (open padlock), `autoFall` is stored equal to its default (closed on the
 *     default), `combatWindowSeconds` is stored as 37; the file (version 2) holds the three values and lists `npcSaveChoice` as unset;
 *  2. everything turned around: `npcSaveChoice` stored as « best » (closed), `autoFall`'s stored value removed (opened),
 *     `combatWindowSeconds` stored as 10;
 *  3. the import removes `npcSaveChoice`'s stored value and stores `autoFall` and `combatWindowSeconds`: each setting has its value AND
 *     its stored-or-not state of step 1; a second import plans nothing;
 *  4. a version 1 file (no marks) still imports as before: its values are written, nothing is removed.
 * Restored: the three settings as they were, stored or not.
 */
const MODULE_ID = "dnd5e-combat";
const KEYS = ["npcSaveChoice", "autoFall", "combatWindowSeconds"];

const STATE = `
  const out = {};
  for ( const key of args.keys ) {
    const s = game.settings.settings.get("${MODULE_ID}." + key);
    out[key] = { stored: !!game.settings.storage.get("world").getSetting(s.id, null), value: game.settings.get("${MODULE_ID}", key), default: s.default };
  }
  return out;`;

const PUT = `
  for ( const [key, st] of Object.entries(args.state) ) {
    const s = game.settings.settings.get("${MODULE_ID}." + key);
    if ( st.stored ) { await game.settings.set("${MODULE_ID}", key, st.value); continue; }
    await game.settings.storage.get("world").getSetting(s.id, null)?.delete();
  }
  return true;`;

export default {
  name: "DAS settings file — export then import keeps each setting's value and its stored-or-not state (padlocks) (#424 A3)",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
    const start = await gm(STATE, { keys: KEYS });
    if ( !ctx.expect(KEYS.every(k => start?.[k]), `the three settings are registered (${JSON.stringify(start)})`) ) return;
    ctx.restore(() => gm(PUT, { state: start }).catch(() => {}));
    const fallDefault = start.autoFall.default;

    // 1. Open, closed on the default, stored; export.
    const before = { npcSaveChoice: { stored: false }, autoFall: { stored: true, value: fallDefault }, combatWindowSeconds: { stored: true, value: 37 } };
    await gm(PUT, { state: before });
    const one = await gm(STATE, { keys: KEYS });
    ctx.log(`before the export: ${JSON.stringify(one)}`);
    const { file } = await ctx.engine("settingsTransfer", { action: "export" });
    const values = file?.settings?.world?.[MODULE_ID] ?? {};
    const unset = file?.unset?.world?.[MODULE_ID] ?? [];
    ctx.expect(file?.version === 2, `a version 2 file (${file?.version})`);
    ctx.expect(KEYS.every(k => k in values), `the file holds the three values, hidden ones included (${JSON.stringify(KEYS.map(k => values[k]))})`);
    ctx.expect(unset.includes("npcSaveChoice") && !unset.includes("autoFall") && !unset.includes("combatWindowSeconds"),
      `only npcSaveChoice is marked unset (${JSON.stringify(unset.filter(k => KEYS.includes(k)))})`);
    const text = JSON.stringify(file);

    // 2. Everything turned around.
    await gm(PUT, { state: { npcSaveChoice: { stored: true, value: "best" }, autoFall: { stored: false }, combatWindowSeconds: { stored: true, value: 10 } } });

    // 3. Import: values and stored-or-not states back.
    const r = await ctx.engine("settingsTransfer", { action: "import", json: text });
    const actions = Object.fromEntries((r?.plan?.changes ?? []).filter(c => KEYS.includes(c.key)).map(c => [c.key, c.action]));
    ctx.log(`import plan: ${JSON.stringify(actions)} · applied ${r?.applied} · failed ${JSON.stringify(r?.failed)}`);
    ctx.expect(actions.npcSaveChoice === "remove" && actions.autoFall === "write" && actions.combatWindowSeconds === "write",
      `npcSaveChoice removed, autoFall and combatWindowSeconds written (${JSON.stringify(actions)})`);
    const back = await gm(STATE, { keys: KEYS });
    ctx.log(`after the import: ${JSON.stringify(back)}`);
    ctx.expect(!back.npcSaveChoice.stored && back.npcSaveChoice.value === one.npcSaveChoice.value,
      `npcSaveChoice: nothing stored again, reads ${one.npcSaveChoice.value} (${JSON.stringify(back.npcSaveChoice)})`);
    ctx.expect(back.autoFall.stored && back.autoFall.value === fallDefault, `autoFall: stored again, equal to its default (${JSON.stringify(back.autoFall)})`);
    ctx.expect(back.combatWindowSeconds.stored && back.combatWindowSeconds.value === 37, `combatWindowSeconds: stored as 37 (${JSON.stringify(back.combatWindowSeconds)})`);
    const again = await ctx.engine("settingsTransfer", { action: "import", json: text, apply: false });
    const left = (again?.plan?.changes ?? []).filter(c => KEYS.includes(c.key));
    ctx.expect(!left.length, `a second import changes nothing for them (${JSON.stringify(left)})`);

    // 4. A version 1 file: values written, nothing removed.
    await gm(PUT, { state: { npcSaveChoice: { stored: true, value: "best" } } });
    const old = JSON.parse(text);
    old.version = 1;
    delete old.unset;
    const o = await ctx.engine("settingsTransfer", { action: "import", json: JSON.stringify(old) });
    const oldActions = (o?.plan?.changes ?? []).filter(c => KEYS.includes(c.key)).map(c => [c.key, c.action]);
    const after = await gm(STATE, { keys: ["npcSaveChoice"] });
    ctx.log(`version 1 plan: ${JSON.stringify(oldActions)} · npcSaveChoice ${JSON.stringify(after.npcSaveChoice)}`);
    ctx.expect(!oldActions.some(([, a]) => a === "remove"), "a version 1 file removes nothing");
    ctx.expect(after.npcSaveChoice.stored && after.npcSaveChoice.value === values.npcSaveChoice,
      `its value is written and stored, as before (${JSON.stringify(after.npcSaveChoice)})`);
  }
};
