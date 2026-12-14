/**
 * §713 (#358, DAM-143): the Sneak Attack default is « ask » for a new world, and a world already in use keeps « auto » (written once at
 * its first opening after the change). Plays the engine's own `settleSneakDefault` (the function the `ready` hook calls) on this world
 * with the three states it decides on, then puts the world back:
 *  1. the registered default of `sneakAttackMode` is « ask »;
 *  2. a world in use that never chose a value (no stored value, `welcomeSeen` filled, not settled): « auto » is written and the decision recorded;
 *  3. the same world opened again after the GM chose « ask » (not settled, value stored): left as it is;
 *  4. a world meeting the Core for the first time (no stored value, `welcomeSeen` empty, not settled): nothing written, it asks; recorded.
 * Not played: the real first opening of a brand-new world (welcome screen at `ready`, active GM) — needs a world that never had the module.
 */
const MODULE_ID = "dnd5e-combat";
const KEY = "sneakAttackMode";

export default {
  name: "sneak-default-world — Sneak Attack asks by default, a world already in use keeps automatic",

  async run(ctx) {
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    // The world as it is: the stored row (null when none), the decision record, the version the GM saw.
    const read = () => script(`
      const row = game.settings.storage.get("world").getSetting("${MODULE_ID}.${KEY}");
      return { stored: row?._source?.value ?? null, now: game.settings.get("${MODULE_ID}", "${KEY}"),
        settled: game.settings.get("${MODULE_ID}", "sneakDefaultSettled"), seen: game.settings.get("${MODULE_ID}", "welcomeSeen"),
        registered: game.settings.settings.get("${MODULE_ID}.${KEY}")?.default ?? null };`);
    // Puts the world in one of the states: stored (null = no row), settled, seen.
    const arrange = ({ stored, settled, seen }) => script(`
      const row = game.settings.storage.get("world").getSetting("${MODULE_ID}.${KEY}");
      if ( args.stored === null ) { if ( row ) await row.delete(); } else await game.settings.set("${MODULE_ID}", "${KEY}", args.stored);
      await game.settings.set("${MODULE_ID}", "sneakDefaultSettled", args.settled);
      await game.settings.set("${MODULE_ID}", "welcomeSeen", args.seen);
      return true;`, { stored, settled, seen });
    const settle = () => script(`
      const { settleSneakDefault } = await import("/modules/${MODULE_ID}/scripts/runtime/characters/sneak.mjs");
      await settleSneakDefault();
      return true;`);
    const parse = v => (v === null ? null : JSON.parse(v));

    const origin = await read();
    ctx.restore(() => arrange({ stored: parse(origin.stored), settled: origin.settled, seen: origin.seen }).catch(() => {}));
    const seenNow = origin.seen || "0.1.0";

    ctx.expect(origin.registered === "ask", `the registered default is « ask » (${origin.registered})`);

    await arrange({ stored: null, settled: false, seen: seenNow });
    const unset = await read();
    ctx.expect(unset.stored === null && unset.now === "ask", `no stored value reads the new default (${unset.now})`);
    await settle();
    const kept = await read();
    ctx.expect(parse(kept.stored) === "auto" && kept.now === "auto", `world in use, never chose: « auto » written (${kept.now})`);
    ctx.expect(kept.settled === true, "the decision is recorded");

    await arrange({ stored: "ask", settled: false, seen: seenNow });
    await settle();
    const chosen = await read();
    ctx.expect(chosen.now === "ask" && parse(chosen.stored) === "ask" && chosen.settled === true, `a value the GM chose is left alone (${chosen.now})`);

    await arrange({ stored: "auto", settled: false, seen: seenNow });
    await settle();
    const chosenAuto = await read();
    ctx.expect(chosenAuto.now === "auto" && chosenAuto.settled === true, `a chosen « auto » is left alone (${chosenAuto.now})`);

    await arrange({ stored: null, settled: false, seen: "" });
    await settle();
    const fresh = await read();
    ctx.expect(fresh.stored === null && fresh.now === "ask", `a world meeting the Core now asks, nothing written (${fresh.now})`);
    ctx.expect(fresh.settled === true, "the decision is recorded at that first opening");

    await arrange({ stored: null, settled: true, seen: seenNow });
    await settle();
    const second = await read();
    ctx.expect(second.stored === null && second.now === "ask", `its second opening writes nothing (${second.now})`);
  }
};
