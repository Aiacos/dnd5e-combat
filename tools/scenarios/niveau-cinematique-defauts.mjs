/**
 * #423 step 2: defaults that depend on the automation level. On the GM client:
 *  1. before: `npcSaveChoice` (world) and `clickToMove` (client) have no stored value; `autoFall` (world) is stored as « off »;
 *  2. Cinematic, client reloaded: the unset ones read Cinematic's defaults (« best », « always »), and the window's default is that
 *     value too (the registered default); the stored `autoFall` keeps « off »;
 *  3. back to Full, client reloaded: the unset ones read Full's defaults again (« ask », « off »), `autoFall` still « off ».
 * Restored: the level it found (with a reload) and the three settings as they were, stored or not.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const KEYS = ["npcSaveChoice", "clickToMove", "autoFall"];

// Stored or not, the value read, and the registered default, for each key.
const STATE = `
  const out = {};
  for ( const key of args.keys ) {
    const s = game.settings.settings.get("${MODULE_ID}." + key);
    const stored = (s.scope === "client") ? (s.id in game.settings.storage.get("client")) : !!game.settings.storage.get("world").getSetting(s.id, null);
    out[key] = { stored, value: game.settings.get("${MODULE_ID}", key), default: s.default };
  }
  return out;`;

// Puts a key back to a state: a stored value, or nothing stored.
const PUT = `
  for ( const [key, st] of Object.entries(args.state) ) {
    const s = game.settings.settings.get("${MODULE_ID}." + key);
    if ( st.stored ) { await game.settings.set("${MODULE_ID}", key, st.value); continue; }
    if ( s.scope === "client" ) game.settings.storage.get("client").removeItem(s.id);
    else await game.settings.storage.get("world").getSetting(s.id, null)?.delete();
  }
  return true;`;

export default {
  name: "Cinematic automation level — unset settings follow the level's defaults, stored ones keep their value (#423 step 2)",

  async run(ctx) {
    const api = (fn, args={}) => ctx.call("call-module-api", { moduleId: MODULE_ID, fn, args, waitMs: 5000 }).then(r => r?.result).catch(() => null);
    const reload = async () => {   // the GM client's F5 (tools/reload.mjs), back with a new boot time
      const before = await api("status");
      await api("reload");
      for ( let i = 0; i < 45; i++ ) {
        await pause(2000);
        const now = await api("status");
        if ( now?.ready && (now.bootedAt !== before?.bootedAt) ) { await pause(2000); return true; }
      }
      return false;
    };
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 15000 }))?.result;
    const setLevel = value => gm(`await game.settings.set("${MODULE_ID}", "automationLevel", args.value); return true;`, { value });

    const found = (await ctx.engine("setting", { key: "automationLevel" }))?.now ?? "full";
    const start = await gm(STATE, { keys: KEYS });
    if ( !ctx.expect(KEYS.every(k => start?.[k]), `the three settings are registered (${JSON.stringify(start)})`) ) return;
    ctx.restore(async () => {
      await setLevel(found).catch(() => {});
      await reload();
      await gm(PUT, { state: start }).catch(() => {});
    });

    // 1. Unset, unset, stored.
    await setLevel("full");
    await reload();
    await gm(PUT, { state: { npcSaveChoice: { stored: false }, clickToMove: { stored: false }, autoFall: { stored: true, value: "off" } } });
    const atFull = await gm(STATE, { keys: KEYS });
    ctx.log(`at Full: ${JSON.stringify(atFull)}`);
    ctx.expect(!atFull.npcSaveChoice.stored && !atFull.clickToMove.stored && atFull.autoFall.stored, "two settings unset, autoFall stored");
    ctx.expect(atFull.npcSaveChoice.value === "ask" && atFull.clickToMove.value === "off", `at Full, Full's defaults (${atFull.npcSaveChoice.value}, ${atFull.clickToMove.value})`);

    // 2. Cinematic.
    await setLevel("cinematic");
    ctx.expect(await reload(), "the GM client is back after the reload");
    const atCine = await gm(STATE, { keys: KEYS });
    ctx.log(`at Cinematic: ${JSON.stringify(atCine)}`);
    ctx.expect(atCine.npcSaveChoice.value === "best" && atCine.npcSaveChoice.default === "best", `npcSaveChoice (world, unset) reads Cinematic's « best » (${atCine.npcSaveChoice.value}, default ${atCine.npcSaveChoice.default})`);
    ctx.expect(atCine.clickToMove.value === "always" && atCine.clickToMove.default === "always", `clickToMove (client, unset) reads Cinematic's « always » (${atCine.clickToMove.value}, default ${atCine.clickToMove.default})`);
    ctx.expect(atCine.autoFall.value === "off" && atCine.autoFall.stored, `autoFall (stored) keeps « off » (${atCine.autoFall.value})`);
    ctx.expect(!atCine.npcSaveChoice.stored && !atCine.clickToMove.stored, "nothing was written: the two stay unset");

    // 3. Back to Full.
    await setLevel("full");
    ctx.expect(await reload(), "the GM client is back after the second reload");
    const back = await gm(STATE, { keys: KEYS });
    ctx.log(`back at Full: ${JSON.stringify(back)}`);
    ctx.expect(back.npcSaveChoice.value === "ask" && back.clickToMove.value === "off", `back at Full, Full's defaults again (${back.npcSaveChoice.value}, ${back.clickToMove.value})`);
    ctx.expect(back.autoFall.value === "off", `autoFall still « off » (${back.autoFall.value})`);
  }
};
