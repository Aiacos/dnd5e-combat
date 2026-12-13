/**
 * #424 A1: the tab's « defaults » button removes the stored values of its visible rows instead of writing their defaults. On the GM
 * client, simple view (both #386 switches off), Floating texts tab:
 *  1. a world setting (`floatHpPc`), a client setting (`feedbackText`) and a hidden one (`floatDuration`, advanced) are given a value
 *     other than their default: each now has a stored value (world: a `Setting` document; client: a key in the browser's storage);
 *  2. « defaults », then Save: `floatHpPc` and `feedbackText` have no stored value left and read their default; the `onChange` of each
 *     ran with that default (a spy wrapped around the registered one);
 *  3. the hidden `floatDuration` keeps its stored value.
 * Restored: the three settings as they were (stored value or none), the #386 switches, the spies; the window closed.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const KEYS = ["floatHpPc", "feedbackText", "floatDuration"];

// For each key: stored or not (world/user: a Setting document; client: a key in this browser's storage), the value read, the default.
const STATE = `
  const out = {};
  for ( const key of args.keys ) {
    const s = game.settings.settings.get("${MODULE_ID}." + key);
    const stored = (s.scope === "client") ? (s.id in game.settings.storage.get("client"))
      : !!game.settings.storage.get("world").getSetting(s.id, (s.scope === "user") ? game.userId : null);
    out[key] = { scope: s.scope, stored, value: game.settings.get("${MODULE_ID}", key), default: s.default };
  }
  return out;`;

// Wraps each key's onChange with a spy recording the values it receives; `off` puts the registered ones back.
const SPY = `
  globalThis.__dasSpy ??= { calls: {}, original: {} };
  const spy = globalThis.__dasSpy;
  for ( const key of args.keys ) {
    const s = game.settings.settings.get("${MODULE_ID}." + key);
    if ( args.off ) { if ( key in spy.original ) { s.onChange = spy.original[key]; delete spy.original[key]; } continue; }
    if ( key in spy.original ) continue;
    spy.original[key] = s.onChange;
    spy.calls[key] = [];
    s.onChange = (value, ...rest) => { spy.calls[key].push(value); return spy.original[key]?.(value, ...rest); };
  }
  if ( args.off ) { const calls = spy.calls; delete globalThis.__dasSpy; return calls; }
  return true;`;

// The Floating texts tab, its defaults button, then Save; a reload question, if any, is closed with « no ».
const DEFAULTS = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const find = () => [...foundry.applications.instances.values()].find(a => a.options?.classes?.includes("das-settings"));
  if ( !find() ) { (await import("/modules/${MODULE_ID}/scripts/ui/settings.mjs")).openSettings(); await wait(1200); }
  find().element.querySelector('.das-settings__tab[data-tab="float"]').click();
  await wait(400);
  const rows = [...find().element.querySelectorAll(".das-settings__row[data-key]")].map(el => el.dataset.key);
  find().element.querySelector("[data-action=defaults]").click();
  await wait(400);
  find().element.querySelector("[data-action=save]").click();
  await wait(1500);
  for ( const a of [...foundry.applications.instances.values()] ) if ( a instanceof foundry.applications.api.DialogV2 ) await a.close();
  return rows;`;

export default {
  name: "DAS settings window — the tab's defaults button removes the stored values of the visible rows (#424 A1)",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
    const close = () => gm(`for ( const a of [...foundry.applications.instances.values()] ) if ( a.options?.classes?.includes("das-settings") ) await a.close(); return true;`);
    const start = await gm(STATE, { keys: KEYS });
    if ( !ctx.expect(start && KEYS.every(k => start[k]), `the three settings are registered (${JSON.stringify(start)})`) ) return;
    const view = await gm(`try { return [game.settings.get("${MODULE_ID}", "viewAdvanced"), game.settings.get("${MODULE_ID}", "viewHouseRules")]; }
      catch { return null; }`);
    ctx.restore(async () => {
      await close().catch(() => {});
      await gm(SPY, { keys: KEYS, off: true }).catch(() => {});
      // Back to the start: the same value stored, or nothing stored.
      await gm(`for ( const [key, st] of Object.entries(args.start) ) {
          const s = game.settings.settings.get("${MODULE_ID}." + key);
          if ( st.stored ) { await game.settings.set("${MODULE_ID}", key, st.value); continue; }
          if ( s.scope === "client" ) game.settings.storage.get("client").removeItem(s.id);
          else await game.settings.storage.get("world").getSetting(s.id, (s.scope === "user") ? game.userId : null)?.delete();
        }
        return true;`, { start }).catch(() => {});
      if ( Array.isArray(view) ) await gm(`await game.settings.set("${MODULE_ID}", "viewAdvanced", args.v[0]);
        await game.settings.set("${MODULE_ID}", "viewHouseRules", args.v[1]); return true;`, { v: view }).catch(() => {});
    });
    ctx.expect(start.floatHpPc.scope === "world" && start.feedbackText.scope === "client", "a world setting and a client setting");

    // 1. Three values other than their default: each stored.
    if ( Array.isArray(view) ) await gm(`await game.settings.set("${MODULE_ID}", "viewAdvanced", false);
      await game.settings.set("${MODULE_ID}", "viewHouseRules", false); return true;`);
    const other = { floatHpPc: (start.floatHpPc.default === "gm") ? "none" : "gm", feedbackText: !start.feedbackText.default,
      floatDuration: (start.floatDuration.default === 7) ? 8 : 7 };
    await gm(`for ( const [key, value] of Object.entries(args.other) ) await game.settings.set("${MODULE_ID}", key, value); return true;`, { other });
    const changed = await gm(STATE, { keys: KEYS });
    ctx.expect(KEYS.every(k => changed?.[k]?.stored), `each has a stored value (${JSON.stringify(changed)})`);

    // 2. Defaults, then Save.
    await gm(SPY, { keys: KEYS });
    await close();
    const rows = await gm(DEFAULTS);
    ctx.log(`visible rows: ${JSON.stringify(rows)}`);
    ctx.expect(rows?.some(k => /floatHpPc/.test(k)) && rows.some(k => /feedbackText/.test(k)) && !rows.some(k => /floatDuration/.test(k)),
      "floatHpPc and feedbackText are shown, floatDuration is hidden");
    await pause(500);
    const after = await gm(STATE, { keys: KEYS });
    const calls = await gm(SPY, { keys: KEYS, off: true });
    ctx.log(`after: ${JSON.stringify(after)} · onChange: ${JSON.stringify(calls)}`);
    for ( const key of ["floatHpPc", "feedbackText"] ) {
      ctx.expect(after?.[key]?.stored === false, `${key} (${after?.[key]?.scope}): no stored value left`);
      ctx.expect(JSON.stringify(after?.[key]?.value) === JSON.stringify(start[key].default), `${key} reads its default (${after?.[key]?.value})`);
      ctx.expect((calls?.[key] ?? []).some(v => JSON.stringify(v) === JSON.stringify(start[key].default)),
        `${key}: its onChange ran with the default (${JSON.stringify(calls?.[key])})`);
    }

    // 3. The hidden setting is untouched.
    ctx.expect(after?.floatDuration?.stored && after.floatDuration.value === other.floatDuration,
      `the hidden floatDuration keeps its stored value (${JSON.stringify(after?.floatDuration)})`);
  }
};
