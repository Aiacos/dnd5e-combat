/**
 * Effects spec EFF-120 (journal §15, the user's table rule of 2026-09-23) and EFF-68 (§146), on the Zombi of the Arène de test.
 * Effects are created by a script, as a macro or another module would: neither the engine nor an activity places them.
 *  1. Created: an effect that carries a condition (Deafened) and has no duration shows its icon always. Opposites: the same effect
 *     set never to show stays hidden; an effect with no condition keeps the core's default.
 *  2. Updated: the effect with no condition given Deafened shows its icon always; the one set never to show stays hidden.
 *  3. Loaded: the condition effect put back to the core's default by hand, the GM client reloaded → shown always again; the one
 *     set never to show is left alone.
 *  4. Born expired: an effect of 10 minutes whose start was copied an hour ago starts from the present moment. Opposites: one
 *     started a minute ago keeps its start; one counted in rounds keeps its start.
 * Put back: every effect the scenario created.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const TAG = "das-spec-effects";

export default {
  name: "effects spec — a condition effect always shows its icon (created, updated, loaded); an effect born expired starts now",

  async run(ctx) {
    const zombi = await ctx.token("Zombi");
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args: { t: zombi.id, tag: TAG, ...args } }))?.result;
    const cleanup = () => script(`
      const actor = canvas.tokens.get(args.t)?.actor;
      const ids = actor?.effects.filter(e => e.getFlag("world", args.tag)).map(e => e.id) ?? [];
      if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
      return ids.length;`);
    ctx.restore(cleanup);
    await cleanup();

    /**
     * Creates effects on the Zombi's actor (tagged), returns their ids in the order asked. Matched by name: the server returns a batch
     * in the order its ids were drawn, not the order asked (Foundry 14.371, `_createDocuments`), which swapped the checks (2026-12-15).
     */
    const create = list => script(`
      const actor = canvas.tokens.get(args.t)?.actor;
      const docs = await actor.createEmbeddedDocuments("ActiveEffect",
        args.list.map(d => ({ img: "icons/svg/aura.svg", ...d, flags: { world: { [args.tag]: true } } })));
      return args.list.map(d => docs.find(e => e.name === d.name)?.id ?? null);`, { list });
    /** `{ id: { showIcon, start, statuses } }` of the tagged effects, and the core's names for showIcon. */
    const read = () => script(`
      const actor = canvas.tokens.get(args.t)?.actor;
      const names = Object.fromEntries(Object.entries(CONST.ACTIVE_EFFECT_SHOW_ICON).map(([k, v]) => [v, k]));
      return { now: game.time.worldTime, effects: Object.fromEntries(actor.effects.filter(e => e.getFlag("world", args.tag))
        .map(e => [e.id, { name: e.name, show: names[e.showIcon] ?? e.showIcon, start: e._source.start?.time ?? null,
          statuses: [...e.statuses] }])) };`);
    const update = changes => script(`
      const actor = canvas.tokens.get(args.t)?.actor;
      await actor.updateEmbeddedDocuments("ActiveEffect", args.changes);
      return true;`, { changes });
    const NEVER = await script("return CONST.ACTIVE_EFFECT_SHOW_ICON.NEVER;");
    const CONDITIONAL = await script("return CONST.ACTIVE_EFFECT_SHOW_ICON.CONDITIONAL;");

    // 1. Created.
    const [shown, hidden, plain] = await create([
      { name: "Spec icon — condition", statuses: ["deafened"] },
      { name: "Spec icon — never", statuses: ["deafened"], showIcon: NEVER },
      { name: "Spec icon — no condition" }
    ]);
    let s = await read();
    ctx.expect(s.effects[shown]?.show === "ALWAYS", `created with Deafened and no duration: icon ALWAYS (${JSON.stringify(s.effects[shown])})`);
    ctx.expect(s.effects[hidden]?.show === "NEVER", `opposite: set never to show, it stays NEVER (${JSON.stringify(s.effects[hidden])})`);
    ctx.expect(s.effects[plain]?.show !== "ALWAYS", `opposite: no condition, the core's default is kept (${JSON.stringify(s.effects[plain])})`);

    // 2. Updated.
    await update([{ _id: plain, statuses: ["deafened"] }, { _id: hidden, statuses: ["deafened", "blinded"] }]);
    await pause(300);
    s = await read();
    ctx.expect(s.effects[plain]?.show === "ALWAYS", `given Deafened by an update: icon ALWAYS (${JSON.stringify(s.effects[plain])})`);
    ctx.expect(s.effects[hidden]?.show === "NEVER", `opposite: the one set never to show stays NEVER (${JSON.stringify(s.effects[hidden])})`);

    // 3. Loaded: the icon put back to the core's default, as an effect saved before the rule; the GM client reloaded.
    await update([{ _id: shown, showIcon: CONDITIONAL }]);
    await pause(300);
    s = await read();
    if ( !ctx.expect(s.effects[shown]?.show === "CONDITIONAL", `put back to CONDITIONAL by hand (${JSON.stringify(s.effects[shown])})`) ) return;
    const before = await ctx.engine("status");
    await ctx.engine("reload").catch(() => {});
    let back = null;
    for ( const until = Date.now() + 120000; (Date.now() < until) && !back; ) {
      await pause(2000);
      const now = await ctx.engine("status").catch(() => null);
      if ( now?.ready && (now.bootedAt !== before.bootedAt) ) back = now;
    }
    if ( !ctx.expect(!!back, "the GM client came back after its reload") ) return;
    let fixed = null;
    for ( let i = 0; (i < 20) && (fixed?.effects[shown]?.show !== "ALWAYS"); i++ ) { await pause(500); fixed = await read(); }
    ctx.expect(fixed?.effects[shown]?.show === "ALWAYS", `after the GM's load: icon ALWAYS again (${JSON.stringify(fixed?.effects[shown])})`);
    ctx.expect(fixed?.effects[hidden]?.show === "NEVER", `opposite: the one set never to show is left alone (${JSON.stringify(fixed?.effects[hidden])})`);

    // 4. Born expired.
    const now = (await read()).now;
    const [stale, running, rounds] = await create([
      { name: "Spec start — stale", duration: { value: 10, units: "minutes" }, start: { time: now - 3600 } },
      { name: "Spec start — running", duration: { value: 10, units: "minutes" }, start: { time: now - 60 } },
      { name: "Spec start — rounds", duration: { value: 10, units: "rounds" }, start: { time: now - 3600 } }
    ]);
    s = await read();
    ctx.expect((s.effects[stale]?.start ?? -Infinity) >= now,
      `10 minutes started an hour ago: starts from now (start ${s.effects[stale]?.start}, now ${now})`);
    ctx.expect(s.effects[running]?.start === now - 60, `opposite: started a minute ago, it keeps its start (${s.effects[running]?.start})`);
    ctx.expect(s.effects[rounds]?.start === now - 3600, `opposite: counted in rounds, it keeps its start (${s.effects[rounds]?.start})`);
  }
};
