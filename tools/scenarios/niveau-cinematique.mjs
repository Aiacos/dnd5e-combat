/**
 * #423 step 1: the fourth automation level, Cinematic, runs exactly what Full runs. On the GM client:
 *  1. the « Automation level » setting offers four choices, Cinematic last;
 *  2. set to Cinematic and the client reloaded (the level is read once, at `init`): the engine runs at « cinematic », at least Full,
 *     with no listener left unplugged (every Full-only feature is on) and the per-item content open.
 * Restored: the level it found, and a reload of the GM client so the following scenarios run at that level again.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Cinematic automation level — runs exactly what Full runs (#423 step 1)",

  async run(ctx) {
    const api = (fn, args={}) => ctx.call("call-module-api", { moduleId: MODULE_ID, fn, args, waitMs: 5000 }).then(r => r?.result).catch(() => null);
    // The GM client's F5 (tools/reload.mjs), then wait for it to come back with a new boot time.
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
    const setLevel = value => ctx.call("run-script", { waitMs: 15000, args: { value },
      code: `await game.settings.set("${MODULE_ID}", "automationLevel", args.value); return true;` });

    const found = (await ctx.engine("setting", { key: "automationLevel" }))?.now ?? "full";
    ctx.restore(async () => {
      await setLevel(found).catch(() => {});
      await reload();
    });

    // 1. The four choices.
    const choices = (await ctx.call("run-script", { waitMs: 8000,
      code: `return Object.keys(game.settings.settings.get("${MODULE_ID}.automationLevel").choices ?? {});` }))?.result ?? [];
    ctx.expect(JSON.stringify(choices) === JSON.stringify(["essentials", "assisted", "full", "cinematic"]), `four levels offered (${choices.join(", ")})`);

    // 2. At Cinematic, after the reload.
    await setLevel("cinematic");
    ctx.expect(await reload(), "the GM client is back after the reload");
    const state = (await ctx.call("run-script", { waitMs: 8000, code: `
      const a = game.modules.get("${MODULE_ID}").api; let open = 0;
      for ( const t of canvas.tokens?.placeables ?? [] ) for ( const i of (t.actor?.items ?? []) ) if ( a.content.of(i)?.entry ) open++;
      return { level: a.level(), full: a.levelAtLeast("full"), cinematic: a.levelAtLeast("cinematic"), skipped: a.skippedRoutes().length, open };` }))?.result;
    ctx.log(`at Cinematic: ${JSON.stringify(state)}`);
    ctx.expect(state?.level === "cinematic", `the engine runs at « cinematic » (${state?.level})`);
    ctx.expect(state?.full === true && state?.cinematic === true, "Cinematic counts as at least Full");
    ctx.expect(state?.skipped === 0, `no listener left unplugged: every Full feature is on (${state?.skipped} skipped)`);
    ctx.expect(state?.open > 0, `per-item content open, as at Full (${state?.open} entries read)`);
  }
};
