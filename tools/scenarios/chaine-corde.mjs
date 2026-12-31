/**
 * Chain and Rope (Core#228, content keys `contest.dc` and `escapeCheck`): the Fighter wraps a Chain (Athletics DC 13), then ties a
 * Rope (Sleight of Hand DC 10), around the Cleric — replayed until the check succeeds. Checks: a success puts "Bound" (Restrained)
 * on the Cleric; the Cleric's own context menu then offers Escape; the escape (Acrobatics, DC 18 for the Chain, DC 15 for the Rope)
 * is tried twice on forced dice: a 1 (failure, total < DC) leaves the effect, then a 20 (success, total ≥ DC) removes it (30 free
 * tries missed about 4% of the time: it takes a natural 19-20 with the Cleric's modifier). The lent item is used only once it
 * carries its "Bound" effect: the premium data fix creates it a moment after the item, after writing the activity's reference to it.
 * Restores items and effects.
 */
const GEAR = "Compendium.dnd5e.equipment24.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "chaine-corde — Chain and Rope bind (fixed DC), the bound creature escapes (Acrobatics)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Clerc", "Guerrier"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Clerc or Guerrier missing: not applicable"); return; }
    const fighter = await ctx.token("Guerrier");
    const cleric = await ctx.token("Clerc");
    const cleanup = async () => {
      await ctx.removeEffectsNamed(cleric, /^Bound$/);
      await ctx.removeStatusEffects(cleric, "restrained");
    };
    ctx.restore(cleanup);
    await cleanup();
    const bound = async () => (await ctx.effects(cleric)).filter(e => (e.name === "Bound") && (e.statuses ?? []).includes("restrained"));

    /** True once the Fighter's item carries the effect (10 s at most). */
    const carries = async (itemId, effect) => {
      for ( const until = Date.now() + 10000; Date.now() < until; await pause(200) ) {
        const r = await ctx.call("run-script", { code: `return !!canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.effects.has(args.e);`,
          args: { t: fighter.id, i: itemId, e: effect } });
        if ( r?.result === true ) return true;
      }
      return false;
    };

    for ( const { identifier, uuid, dc, escapeDc, skill, effect } of [
      { identifier: "chain", uuid: GEAR + "phbagChain000000", dc: 13, escapeDc: 18, skill: "ath", effect: "dasChainBound000" },
      { identifier: "rope", uuid: GEAR + "phbagRope0000000", dc: 10, escapeDc: 15, skill: "slt", effect: "dasRopeBound0000" }
    ] ) {
      // A fresh copy, lent by its uuid: a Rope already on the sheet (an Explorer's Pack) predates the engine's data fix and has no
      // "Bound" effect until the world diagnostic fixes it.
      const itemId = await ctx.ensureItem(fighter, uuid, { byUuid: true });
      const activityId = (identifier === "chain") ? "nkqvEiPdXCyiJ9ub" : "Y0LvyxjfVHNbp4CG";
      if ( !ctx.expect(await carries(itemId, effect), `${identifier}: the lent item carries its "Bound" effect (premium data fix)`) ) continue;

      // 1. Bind, until the check succeeds. The engine logs "<item>: <actor> <skill> <total> vs DC <dc> → win|lose".
      const binds = async () => (await ctx.engineLog()).filter(l => new RegExp(`${skill} \\d+ vs DC \\d+ → (win|lose)`).test(l));
      let caught = false;
      let failures = 0;
      for ( let n = 1; (n <= 20) && !caught; n++ ) {
        const lines0 = await binds();
        await ctx.use({ tokenId: fighter.id, itemId, activityId, targetTokenIds: [cleric.id], consume: false });
        let lines = lines0;
        const fresh = () => (lines.length > lines0.length) || (lines.at(-1) !== lines0.at(-1));
        for ( let w = 0; (w < 30) && !fresh(); w++ ) { await pause(500); lines = await binds(); }
        const m = (lines.at(-1) ?? "").match(/ (\d+) vs DC (\d+) → (win|lose)/);
        if ( !m || !fresh() ) { ctx.expect(false, `${identifier}: binding check rolled and logged`); break; }
        const [total, against, outcome] = [Number(m[1]), Number(m[2]), m[3]];
        ctx.expect(against === dc, `${identifier}: binding DC ${against} (expected ${dc})`);
        await pause(1500);
        const now = (await bound()).length > 0;
        if ( outcome === "win" ) {
          caught = true;
          ctx.expect((total >= dc) && now, `${identifier}: success (${total} ≥ DC ${dc}) → the Cleric is Bound (Restrained)`);
        } else {
          failures++;
          if ( failures === 1 ) ctx.expect((total < dc) && !now, `${identifier}: failure (${total} < DC ${dc}) → nothing placed`);
        }
      }
      ctx.expect(caught, `${identifier}: the Fighter binds the Cleric (20 tries at most)`);
      if ( !caught ) { await cleanup(); continue; }

      // 2. The bound creature's own menu offers Escape.
      const { labels } = await ctx.engine("menu", { tokenId: cleric.id, targetId: cleric.id });
      ctx.log(`${identifier}: Cleric's own menu: ${(labels ?? []).join(" | ")}`);
      ctx.expect((labels ?? []).some(l => /Escape|S'échapper|libérer/i.test(l)), `${identifier}: the bound Cleric's menu offers Escape`);

      // 3. Escape: a forced 1 misses, then a forced 20 breaks free.
      const escapeId = await ctx.itemId(cleric.id, "dnd5e-combat-escape").catch(() => null);
      ctx.expect(!!escapeId, "the Cleric has the basic action Escape");
      if ( !escapeId ) return;
      const tries = async () => (await ctx.engineLog()).filter(l => /se libère pas de|se libère de|break free of|breaks free of/.test(l));
      let freed = false;
      let misses = 0;
      for ( let n = 1; (n <= 2) && !freed; n++ ) {
        const lines0 = await tries();
        await ctx.engine("rigD20", { face: (n === 1) ? 1 : 20, count: 1 });
        await ctx.use({ tokenId: cleric.id, itemId: escapeId });
        let lines = lines0;
        const fresh = () => (lines.length > lines0.length) || (lines.at(-1) !== lines0.at(-1));
        for ( let w = 0; (w < 24) && !fresh(); w++ ) { await pause(500); lines = await tries(); }
        const m = (lines.at(-1) ?? "").match(/\((\d+) (?:contre DD|vs DC) (\d+)\)/);
        if ( !m || !fresh() ) { ctx.expect(false, `${identifier}: escape check rolled and logged`); break; }
        const [total, against] = [Number(m[1]), Number(m[2])];
        if ( n === 1 ) ctx.expect(against === escapeDc, `${identifier}: escape DC ${against} (expected ${escapeDc})`);
        const still = (await bound()).length > 0;
        if ( total >= against ) {
          freed = true;
          ctx.expect(!still, `${identifier}: escape success (${total} ≥ DC ${against}) → Bound removed`);
        } else {
          misses++;
          if ( misses === 1 ) ctx.expect(still, `${identifier}: escape failure (${total} < DC ${against}) → still Bound`);
        }
      }
      ctx.expect(freed && (misses === 1), `${identifier}: the Cleric misses once, then breaks free (${misses} miss(es))`);
      for ( const l of (await ctx.engineLog()).filter(l => /Chain|Rope|Chaîne|Corde|break|libère/.test(l)).slice(-3) ) ctx.log(l);
      await cleanup();
    }
  }
};
