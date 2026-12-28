/**
 * Written before its fix: the save a creature Frightened by a piloted summon repeats at the end of its own turn is judged as a command of the
 * summon. It is refused (forceable): not the caster's turn, no Bonus Action left. Illusory Dragon, Frightening Appearance, the repeated save
 * `uHbXQIQ6l4JUTDTr`. Arène de test: Magicien, Zombi, Guerrier. `ACTIVER=dnd-arcana-unleashed`.
 */
import { aun, available } from "../../lib/arcana.mjs";
import { setUp, pause } from "../../lib/aiacos-review.mjs";

export default {
  name: "to fix — piloted summon: the save repeated at the end of the target's turn is not a command",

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
    await fear(d, items);
    ctx.expect((await k.statuses(zombi)).includes("frightened"), "the Zombi, save failed, is Frightened");
    await k.rig(1);
    await breath(d, items);
    ctx.log(`Bonus Action left ${await bonus()}`);
    if ( !ctx.expect(await k.turnOf(zombi), "the Zombi's turn") ) return;
    const again = await ctx.engine("issues", { tokenId: d.id, itemId: items.fear, activityId: "uHbXQIQ6l4JUTDTr", activityType: "save" }).catch(e => [e.message]);
    ctx.expect(!again.length, `the save repeated at the end of the Zombi's turn: nothing refused (${again.join(" | ") || "no issue"})`);
    await k.noErrors();
  }
};
