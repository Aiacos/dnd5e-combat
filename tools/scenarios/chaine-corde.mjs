/**
 * Chain and Rope (Core#228, content keys `contest.dc` and `escapeCheck`): the Fighter wraps a Chain (Athletics DC 13), then ties a
 * Rope (Sleight of Hand DC 10), around the Cleric — replayed until the check succeeds. Checks: a success puts "Bound" (Restrained)
 * on the Cleric; the Cleric's own context menu then offers Escape; the escape (Acrobatics, DC 18 for the Chain, DC 15 for the Rope)
 * is replayed until it succeeds: a failure (total < DC) leaves the effect, a success (total ≥ DC) removes it. Restores items and effects.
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

    for ( const { identifier, uuid, dc, escapeDc, skill } of [
      { identifier: "chain", uuid: GEAR + "phbagChain000000", dc: 13, escapeDc: 18, skill: "ath" },
      { identifier: "rope", uuid: GEAR + "phbagRope0000000", dc: 10, escapeDc: 15, skill: "slt" }
    ] ) {
      // A fresh copy, lent by its uuid: a Rope already on the sheet (an Explorer's Pack) predates the engine's data fix and has no
      // "Bound" effect until the world diagnostic fixes it.
      const itemId = await ctx.ensureItem(fighter, uuid, { byUuid: true });
      const activityId = (identifier === "chain") ? "nkqvEiPdXCyiJ9ub" : "Y0LvyxjfVHNbp4CG";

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

      // 3. Escape, until it succeeds.
      const escapeId = await ctx.itemId(cleric.id, "dnd5e-combat-escape").catch(() => null);
      ctx.expect(!!escapeId, "the Cleric has the basic action Escape");
      if ( !escapeId ) return;
      const tries = async () => (await ctx.engineLog()).filter(l => /se libère pas de|se libère de|break free of|breaks free of/.test(l));
      let freed = false;
      let misses = 0;
      for ( let n = 1; (n <= 30) && !freed; n++ ) {
        const lines0 = await tries();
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
      ctx.expect(freed, `${identifier}: the Cleric breaks free (30 tries at most)`);
      for ( const l of (await ctx.engineLog()).filter(l => /Chain|Rope|Chaîne|Corde|break|libère/.test(l)).slice(-3) ) ctx.log(l);
      await cleanup();
    }
  }
};
