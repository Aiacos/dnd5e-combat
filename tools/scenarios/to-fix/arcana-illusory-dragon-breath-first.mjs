/**
 * Written before its fix: on the turn Illusory Dragon is cast, the breath used first is the free command and the appearance then takes the
 * Bonus Action. The text says the opposite: the appearance costs nothing, the breath comes with the Bonus Action. The `onCast` command of a
 * piloted summon does not name an activity. Arène de test: Magicien, Zombi, Guerrier. `ACTIVER=dnd-arcana-unleashed`.
 */
import { aun, available } from "../../lib/arcana.mjs";
import { setUp, pause } from "../../lib/aiacos-review.mjs";

export default {
  name: "to fix — Illusory Dragon: the breath first, on the turn it is cast, takes the Bonus Action",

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
    const cast = async p => {
      const s = await ctx.engine("summonAt", { tokenId: mage.id, itemId: spell, x: p.x, y: p.y });
      await pause(2500);
      return s?.tokens?.[0] ?? null;
    };
    const itemsOf = d => k.gm(`const a = canvas.scene.tokens.get(args.id).actor; const of = i => a.items.find(x => x.system.identifier === i);
      return { breath: of("exhale-blast-of-energy")?.id, fear: of("frightening-appearance")?.id };`, { id: d.id });
    const fear = (d, items) => k.use(d, items.fear, "PIe36SXfuAauEt2d", [zombi]);
    const breath = async (d, items) => k.use(d, items.breath, "NJewK5aw8Ir1gymS", [], { area: { shape: "rectangle", ...(await ctx.box(zombi)) } });

    const d = await cast(at(16, 18));
    if ( !ctx.expect(!!d, `the dragon is placed (${d?.name ?? "nothing"})`) ) return;
    const items = await itemsOf(d);
    await k.rig(1);
    await breath(d, items);
    const b = await bonus();
    ctx.expect(b === 0, `the breath first: the Bonus Action (left ${b})`);
    await k.rig(1);
    await fear(d, items);
    ctx.expect((await bonus()) === b, `the appearance after it: still free (Bonus Action ${b} → ${await bonus()})`);
    await k.noErrors();
  }
};
