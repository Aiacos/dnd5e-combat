/**
 * Issue #348 (§651): the PHB 2024 summon spirits count their Multiattack at the level they were summoned at. Their text says
 * "a number of attacks equal to half this spell's level" with a typographic apostrophe (U+2019); the reader knew only "the spell's"
 * / "its spell" with a straight one, so every PHB spirit had no Multiattack plan (core/monsters/multiattack.mjs `atSummonLevel`).
 *  1. Summon Aberration at level 4 makes 2 attacks, at level 7 makes 3 (any attack: Beholderkin spirit, no item reference).
 *  2. Summon Construct at level 6 makes 3 Slam attacks.
 *  3. Summon Dragon at level 5 makes 2 Rend attacks ("the spell's level", the apostrophe alone made it fail).
 *  4. Contrary: Summon Beast at its base level 2 makes 1 Rend attack (half of 2), not 0 and not 2.
 * The Magicien borrows the PHB spells for the test; nothing is consumed (`api.mcp.summonAt`, scaled to the level like dnd5e's
 * `Activity#use`). The summoned tokens and the world actors dnd5e creates for them are removed.
 * Arène de test: Magicien.
 */
const SPELLS = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const CASES = [
  { spell: "phbsplSummonAber", label: "Summon Aberration", level: 4, want: 2 },
  { spell: "phbsplSummonAber", label: "Summon Aberration", level: 7, want: 3 },
  { spell: "phbsplSummonCons", label: "Summon Construct", level: 6, want: 3, ref: /slam/i },
  { spell: "phbsplSummonDrag", label: "Summon Dragon", level: 5, want: 2, ref: /rend/i },
  { spell: "phbsplSummonBeas", label: "Summon Beast", level: 2, want: 1, ref: /rend/i }
];

export default {
  name: "issue #348 — PHB summon spirits: Multiattack count from \"this spell's level\" (Aberration, Construct, Dragon, Beast)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Magicien") ) { ctx.log("Magicien absent : non applicable"); return; }
    const phb = await ctx.call("run-script", { code: `return !!game.modules.get("dnd-players-handbook")?.active;` });
    if ( phb?.result !== true ) { ctx.log("dnd-players-handbook inactif : non applicable"); return; }
    const wizard = await ctx.token("Magicien");
    const grid = await ctx.gridSize();
    const home = await ctx.position(wizard);
    const tokens0 = new Set((await ctx.liveTokens()).map(t => t.id));
    const actors0 = new Set((await ctx.call("list-actors", {})).map(a => a.id));
    const clear = async () => {
      for ( const t of (await ctx.liveTokens()).filter(t => !tokens0.has(t.id)) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
    };
    ctx.restore(async () => {
      await clear();
      for ( const a of await ctx.call("list-actors", {}) ) if ( !actors0.has(a.id) ) await ctx.call("trash-document", { documentType: "Actor", documentId: a.id }).catch(() => {});
    });

    for ( const { spell, label, level, want, ref } of CASES ) {
      await clear();
      const itemId = await ctx.ensureItem(wizard, SPELLS + spell);
      const s = await ctx.engine("summonAt", { tokenId: wizard.id, itemId, level, x: home.x + (2 * grid), y: home.y })
        .catch(err => ({ error: err.message }));
      await pause(3000);
      const tok = s?.tokens?.[0] ?? null;
      if ( !ctx.expect(!!tok, `${label} niveau ${level} : invoqué (${s?.error ?? tok?.name})`) ) continue;
      const r = (await ctx.call("run-script", { code: `
        const { multiattackOf } = await import("/modules/dnd5e-combat/scripts/adapter/monsters/multiattack.mjs");
        const a = canvas.tokens.get(args.t)?.actor;
        if ( !a ) return null;
        const plan = multiattackOf(a);
        const first = plan?.options?.[0] ?? [];
        // Plan keys (name:rend, id:<item id>, kind:attack): an id key is shown with its item's name.
        const names = first.map(g => [g.n, (g.refs ?? []).map(k => k.startsWith("id:") ? (a.items.get(k.slice(3))?.name ?? k) : k).join("|")]);
        return { level: a.flags.dnd5e?.summon?.level ?? null, hasPlan: !!plan, groups: names };`, args: { t: tok.id } }))?.result ?? null;
      ctx.log(`${label} niveau ${level} (${tok.name}) : ${JSON.stringify(r)}`);
      ctx.expect(r?.level === level, `${label} niveau ${level} : flags.dnd5e.summon.level = ${r?.level}`);
      if ( !ctx.expect(r?.hasPlan, `${label} niveau ${level} : le moteur lit un plan d'Attaques multiples`) ) continue;
      // The group of the summon-level count: the one whose item matches (Rend, Slam), or the first one.
      const group = (ref ? r.groups.find(([, n]) => ref.test(n)) : null) ?? r.groups[0];
      ctx.expect(group?.[0] === want, `${label} niveau ${level} : ${want} attaque(s)${ref ? ` (${ref.source})` : ""} (${JSON.stringify(group)})`);
    }
  }
};
