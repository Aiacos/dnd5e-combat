/**
 * Arcana Unleashed, bench campaign C2 (theme C, checks 11 and 12): summons cast at a level, and Durable Summons.
 *  11. Number of attacks by summon level (core/monsters/multiattack.mjs `atSummonLevel`): Battle Familiar cast at level 2 makes 1 Rend, at level 5
 *      makes 2; a Summon Dinosaur spirit at level 6 makes 3 attacks, at level 8 makes 4. The level is in `flags.dnd5e.summon.level`
 *      (summoned from a clone of the spell scaled to the slot, as dnd5e's `Activity#use` does: `api.mcp.summonAt` `level`).
 *  12. Durable Summons (Conjurer 6, `onSummon` + `endsWhen.tempHpGone`): a Battle Familiar (Conjuration, cast with a slot) arrives with
 *      the feature's Temporary Hit Points and its Resistances effect, both present once the arrival is over (the healing does not end
 *      the effect it comes with); damage that takes the Temporary Hit Points to 0 ends the effect. A summon that does not come from a
 *      spell (Vestige Companion's feature) gets nothing.
 * Not played: Durable Summons on a player's own client (the creatures placed by the player, `dnd5e.postSummon` on that client, the
 * rights on the token it placed) — the bench's player client cannot place a summon (no placement click). Played GM side only.
 * Arène de test: Magicien (wizard), Kaalisti (warlock). Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`.
 * Remis en état : invocations (tokens et acteurs), items prêtés.
 */
import { aun, available, lend, vitals } from "../lib/arcana.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Arcana Unleashed C2 — invocations : attaques selon le niveau (Battle Familiar, dinosaure), Durable Summons",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Kaalisti"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien ou Kaalisti absent : non applicable"); return; }
    const wizard = await ctx.token("Magicien");
    const warlock = await ctx.token("Kaalisti");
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
    const summon = async (caster, itemId, level, extra={}) => {
      await clear();
      const s = await ctx.engine("summonAt", { tokenId: caster.id, itemId, level, x: home.x + (2 * grid), y: home.y, ...extra })
        .catch(err => ({ error: err.message }));
      await pause(3000);
      return s?.tokens?.[0] ?? null;
    };
    /** The summon's level flag, its Multiattack plan as the engine reads it (attacks of the first option), its vitals and effects. */
    const read = async tok => (await ctx.call("run-script", { code: `
      const { multiattackOf } = await import("/modules/dnd5e-combat/scripts/adapter/monsters/multiattack.mjs");
      const a = canvas.tokens.get(args.t)?.actor;
      if ( !a ) return null;
      const plan = multiattackOf(a);
      const attacks = plan?.options?.[0]?.reduce((n, g) => n + (Number(g.n) || 0), 0) ?? null;
      return { level: a.flags.dnd5e?.summon?.level ?? null, attacks, temp: Number(a.system.attributes.hp.temp) || 0,
        resistances: [...(a.system.traits.dr?.value ?? [])] };`, args: { t: tok.id } }))?.result ?? null;

    // 11. Attacks by level.
    const battle = await lend(ctx, wizard, aun("spells", "aunBattleFamilq9"));
    const dino = await lend(ctx, wizard, aun("spells", "aunSummonDinosvH"));
    for ( const [label, item, level, want] of [
      ["Battle Familiar", battle.itemId, 2, 1], ["Battle Familiar", battle.itemId, 5, 2],
      ["Summon Dinosaur", dino.itemId, 6, 3], ["Summon Dinosaur", dino.itemId, 8, 4]
    ] ) {
      const tok = await summon(wizard, item, level);
      if ( !ctx.expect(!!tok, `${label} niveau ${level} : invoqué`) ) continue;
      const r = await read(tok);
      ctx.log(`${label} niveau ${level} : ${JSON.stringify(r)}`);
      ctx.expect(r?.level === level, `${label} niveau ${level} : flags.dnd5e.summon.level = ${r?.level}`);
      ctx.expect(r?.attacks === want, `${label} niveau ${level} : ${want} attaque(s) dans les Attaques multiples (${r?.attacks})`);
    }

    // 12. Durable Summons.
    await lend(ctx, wizard, aun("subclasses", "aunDurableSummon"));
    const durableEffects = tok => ctx.effectsFrom(tok, "durable-summons");
    const tok = await summon(wizard, battle.itemId, 3);
    if ( ctx.expect(!!tok, "Durable Summons : Battle Familiar (Invocation, emplacement de niveau 3) invoqué") ) {
      const r = await read(tok);
      const effects = await durableEffects(tok);
      ctx.log(`Durable Summons à l'arrivée : ${JSON.stringify({ ...r, effects })}`);
      ctx.expect(r.temp > 0, `Durable Summons : PV temporaires à l'arrivée (${r.temp})`);
      ctx.expect(effects.length > 0, `Durable Summons : l'effet de Résistances posé et toujours là après le soin (${effects.map(e => e.effect).join(", ") || "aucun"})`);
      const hurt = await ctx.engine("hurt", { tokenId: tok.id, amount: r.temp, type: "force" }).catch(err => ({ error: err.message }));
      await pause(2500);
      const after = await durableEffects(tok);
      const v = await vitals(ctx, tok);
      ctx.log(`dégâts ${r.temp} : ${JSON.stringify(hurt)} — PV temporaires ${v?.temp}, effets ${JSON.stringify(after)}`);
      ctx.expect((v?.temp ?? 1) === 0, `Durable Summons : les PV temporaires tombent à 0 (${v?.temp})`);
      ctx.expect(!after.length, `Durable Summons : l'effet retiré avec les PV temporaires (${after.map(e => e.effect).join(", ") || "aucun"})`);
    }
    // A summon that does not come from a spell: nothing. Durable Summons lent to the warlock, its Vestige Companion summoned.
    await lend(ctx, warlock, aun("subclasses", "aunDurableSummon"));
    const companion = await lend(ctx, warlock, aun("subclasses", "aunVestigeCompan"));
    const vestige = await summon(warlock, companion.itemId, null, { activityId: "XJC90pq5QL1ogyZk" });
    if ( ctx.expect(!!vestige, "Vestige Companion invoqué (capacité, pas un sort)") ) {
      const effects = await durableEffects(vestige);
      ctx.expect(!effects.length, `Durable Summons : rien sur une invocation qui ne vient pas d'un sort (${effects.map(e => e.effect).join(", ") || "rien"})`);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
