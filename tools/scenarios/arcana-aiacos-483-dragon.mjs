/**
 * Review of #483: Illusory Dragon (`au-illusory-dragon`, piloted summon), as its text says. Arène de test: Magicien, Zombi, Guerrier.
 *  1. The dragon appears on the Magicien's turn: its Frightening Appearance costs nothing.
 *  2. The breath only comes with the Bonus Action that moves the dragon: on the cast turn too it takes the Bonus Action.
 *  3. The next turn: a move of 60 ft pays the Bonus Action, the breath of that command is free, a second one is refused.
 *  4. The Concentration ends: the dragon goes.
 * Not here, they fail today: to-fix/arcana-illusory-dragon-breath-first.mjs and to-fix/arcana-illusory-dragon-turn-end-save.mjs.
 * `ACTIVER=dnd-arcana-unleashed`.
 */
import { aun, available } from "../lib/arcana.mjs";
import { setUp, pause, MODULE_ID } from "../lib/aiacos-review.mjs";

export default {
  name: "review #483 — Illusory Dragon: appearance free, breath with the Bonus Action, 60 ft move",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactive: not applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const k = await setUp(ctx, ["Magicien", "Zombi", "Guerrier"]);
    if ( !k ) return;
    const [mage, zombi, fighter] = k.tokens;
    const spell = await k.lend(mage, aun("spells", "aunIllusoryDralw"), { system: { method: "atwill" } });
    const verdict = await ctx.engine("identify", { tokenId: mage.id });
    ctx.expect((verdict ?? []).find(r => r.id === spell)?.identifier === "au-illusory-dragon", "the spell of the module is pinned to au-illusory-dragon");
    const rect = await k.gm(`const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y };`);
    const at = (c, r) => ({ x: rect.x + (c * k.grid), y: rect.y + (r * k.grid) });
    await k.put(mage, at(14, 24).x, at(14, 24).y); await k.put(zombi, at(20, 24).x, at(20, 24).y); await k.put(fighter, at(12, 27).x, at(12, 27).y);
    await ctx.setHp(zombi, 300);
    if ( !ctx.expect(await k.fight([mage, zombi, fighter]), "the Magicien's turn") ) return;
    const bonus = async () => (await k.budget(mage))?.bonus ?? null;
    const command = id => k.gm(`const c = game.combats.get(args.c)?.combatants.find(x => x.tokenId === args.t);
      return (c?.getFlag("${MODULE_ID}", "commands") ?? {})[args.o] ?? null;`, { c: ctx.ownCombat, t: mage.id, o: id });
    const cast = async p => {
      const s = await ctx.engine("summonAt", { tokenId: mage.id, itemId: spell, x: p.x, y: p.y });
      await pause(2500);
      return s?.tokens?.[0] ?? null;
    };
    const itemsOf = d => k.gm(`const a = canvas.scene.tokens.get(args.id).actor; const of = i => a.items.find(x => x.system.identifier === i);
      return { breath: of("exhale-blast-of-energy")?.id, fear: of("frightening-appearance")?.id };`, { id: d.id });
    const fear = (d, items) => k.use(d, items.fear, "PIe36SXfuAauEt2d", [zombi]);
    const breath = async (d, items) => k.use(d, items.breath, "NJewK5aw8Ir1gymS", [], { area: { shape: "rectangle", ...(await ctx.box(zombi)) } });

    // Appearance first, then the breath.
    const d1 = await cast(at(16, 18));
    if ( !ctx.expect(!!d1, `the dragon is placed (${d1?.name ?? "nothing"})`) ) return;
    const i1 = await itemsOf(d1);
    const entry = (await k.state()).combatants?.find(x => x.tokenId === d1.id);
    ctx.log(`dragon: ${JSON.stringify({ i1, combatant: entry?.initiative ?? null, command: await command(d1.id), bonus: await bonus() })}`);
    await k.rig(1);
    await fear(d1, i1);
    ctx.expect((await bonus()) === 1, `appearance first: free (Bonus Action left ${await bonus()})`);
    ctx.expect((await k.statuses(zombi)).includes("frightened"), "the Zombi, save failed, is Frightened");
    const hp0 = await ctx.hp(zombi);
    await k.rig(1);
    const b1 = await breath(d1, i1);
    ctx.log(`breath: ${JSON.stringify({ hp: [hp0, await ctx.hp(zombi)], e: b1.error, step: b1.r?.step ?? b1.r?.unsettled })}`);
    ctx.expect((await bonus()) === 0, `then the breath: the Bonus Action (left ${await bonus()})`);

    await k.turnOf(zombi);

    // Next turn: the command.
    if ( !ctx.expect(await k.turnOf(mage), "round 2: the Magicien's turn") ) return;
    const p0 = await ctx.position(d1);
    await ctx.engine("move", { tokenId: d1.id, point: { x: p0.x + (12 * k.grid) + (k.grid * 1.5), y: p0.y + (k.grid * 1.5) } }).catch(e => ctx.log(e.message));
    await pause(2000);
    const p1 = await ctx.position(d1);
    const cells = Math.round((p1.x - p0.x) / k.grid);
    ctx.expect((cells === 12) && ((await bonus()) === 0), `round 2: a move of 60 ft pays the Bonus Action (${cells * 5} ft, left ${await bonus()})`);
    const before = await ctx.engine("issues", { tokenId: d1.id, itemId: i1.breath, activityType: "save" });
    ctx.expect(!before.length, `the breath of that command is free (${before.join(" | ") || "no issue"})`);
    await k.rig(1);
    await breath(d1, i1);
    const after = await ctx.engine("issues", { tokenId: d1.id, itemId: i1.breath, activityType: "save" });
    ctx.expect(after.length > 0, `a second breath in the turn is refused (${after.join(" | ") || "no issue"})`);

    await k.gm(`await canvas.scene.tokens.get(args.id).actor.endConcentration(); return true;`, { id: mage.id });
    await pause(2500);
    ctx.expect(!(await ctx.liveTokens()).some(t => t.id === d1.id), "the concentration ended: the dragon goes");
    await k.noErrors();
  }
};
