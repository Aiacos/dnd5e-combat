/**
 * §351, batch O8h of the item pass: minimum range of siege weapons. Test arena (Fighter, Zombie).
 *  1. Mangonel (range 200/800 ft, "can't hit a target within 60 feet"): the Zombie at 4 cells is too close —
 *     blocking issue "too close".
 *  2. The Zombie at 14 cells (70 ft): no issue.
 *  3. An ordinary weapon (Light Crossbow) at 4 cells: no minimum range issue.
 */
const DMG = "Compendium.dnd-dungeon-masters-guide.equipment.Item.";
const PHB = "Compendium.dnd-players-handbook.equipment.Item.";

export default {
  name: "repasse-o8h — Mangonneau : une cible trop près ne peut pas être touchée",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Guerrier", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Guerrier or Zombi missing: not applicable"); return; }
    if ( !JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => null)) ?? "").includes("dnd-dungeon-masters-guide.equipment") ) {
      ctx.log("Dungeon Master's Guide missing: not applicable"); return;
    }
    const fighter = await ctx.token("Guerrier");
    const g = await ctx.gridSize();
    const at = await ctx.position(fighter);
    await ctx.stage({ tokens: { Zombi: [at.x + 4 * g, at.y] } });
    const zombi = await ctx.token("Zombi");
    const mangonel = await ctx.ensureItem(fighter, `${DMG}dmgMangonel00000`);
    const bow = await ctx.ensureItem(fighter, `${PHB}phbwepLightCross`);
    const check = itemId => ctx.engine("rangeCheck", { tokenId: fighter.id, itemId, targetIds: [zombi.id], activityType: "attack" });

    let p = await check(mangonel);
    ctx.expect(p.some(x => x.issue === "tooClose"), `Mangonneau, Zombi 4 squares away: too close (${JSON.stringify(p)})`);
    p = await check(bow);
    ctx.expect(!p.some(x => x.issue === "tooClose"), `Arbalète légère, Zombi 4 squares away: no minimum range (${JSON.stringify(p)})`);
    await ctx.call("move-token", { tokenId: zombi.id, x: at.x + 14 * g, y: at.y, elevation: 0 });
    await new Promise(resolve => setTimeout(resolve, 800));
    p = await check(mangonel);
    ctx.expect(!p.length, `Mangonneau, Zombi 14 squares away: in range (${JSON.stringify(p)})`);
  }
};
