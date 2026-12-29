/**
 * §359, batch O9f of the item pass: consumables. Test arena (Fighter, Zombie in contact).
 *  1. Oil of Etherealness applied with no designated target: it is the Fighter who becomes Ethereal.
 *  2. Manacles: the "Manacled" effect placed on the Zombie (the "Bind" check is the target's, the placing stays with
 *     dnd5e's card) — bound, it attacks with Disadvantage, and can try to break free.
 *  3. Rope of Entanglement ("Entangle" failed by the Zombie): Restrained, it can try to break free.
 */
const MODULE_ID = "dnd5e-combat";
const DMG = "Compendium.dnd-dungeon-masters-guide.equipment.Item.";
const PHB = "Compendium.dnd-players-handbook.equipment.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "repasse-o9f — Huile éthérée sans cible, Menottes, Corde d'enchevêtrement",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Guerrier", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Guerrier or Zombi missing: not applicable"); return; }
    if ( !JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => null)) ?? "").includes("dnd-dungeon-masters-guide.equipment") ) {
      ctx.log("Dungeon Master's Guide missing: not applicable"); return;
    }
    const fighter = await ctx.token("Guerrier");
    const g = await ctx.gridSize();
    const at = await ctx.position(fighter);
    await ctx.stage({ tokens: { Zombi: [at.x + g, at.y] } });
    const zombi = await ctx.token("Zombi");
    const clean = async () => {
      await ctx.removeStatusEffects(fighter, "ethereal").catch(() => {});
      await ctx.removeStatusEffects(zombi, "restrained").catch(() => {});
      await ctx.removeEffectsNamed(fighter, /Ether/i).catch(() => {});
      await ctx.removeEffectsNamed(zombi, /Manacled|Entangled|Menott|Entrav/i).catch(() => {});
    };
    ctx.restore(clean);
    const statuses = async t => (await ctx.engine("stats", { tokenId: t.id }))?.statuses ?? [];
    const play = async (itemId, activityId, targets) => {
      const used = await ctx.use({ tokenId: fighter.id, itemId, activityId, consume: false, targetTokenIds: targets,
        usageConfig: { [MODULE_ID]: { confirmed: true, autoReact: "none" } } }).catch(err => ({ error: err.message }));
      const r = used.usageMessageId ? await ctx.settle(used.usageMessageId).catch(() => null) : null;
      await pause(1500);
      return r;
    };

    // 1. Oil of Etherealness.
    const oil = await ctx.ensureItem(fighter, `${DMG}dmgOilOfEthereal`);
    await play(oil, "CEUD70b6Aouaqs6Z", []);
    ctx.expect((await statuses(fighter)).includes("ethereal"), `Huile éthérée without a target: the Guerrier is Éthéré (${(await statuses(fighter)).join(", ") || "nothing"})`);
    await clean();

    // 2. Manacles.
    const cuffs = await ctx.ensureItem(fighter, `${PHB}phbagManacles000`);
    await ctx.engine("placeItemEffect", { tokenId: zombi.id, casterId: fighter.id, itemId: cuffs, effectId: "hKJK8c3uwhFNdn5m" });
    await pause(800);
    const bound = (await ctx.effects(zombi)).some(e => /Manacled|Menott/i.test(e.name ?? ""));
    if ( ctx.expect(bound, "Menottes: the Zombi is bound") ) {
      const slam = await ctx.itemId(zombi.id, "slam");
      const r = await ctx.engine("attackReasons", { attackerId: zombi.id, targetId: fighter.id, itemId: slam });
      ctx.expect((r?.disadvantage ?? []).some(n => /Manacles|Menottes/i.test(n)), `the bound Zombi attacks with Disadvantage (${(r?.disadvantage ?? []).join(", ") || "none"})`);
      const e = await ctx.engine("endings", { tokenId: zombi.id });
      ctx.expect((e?.own ?? []).some(x => /Manacles|Menottes/i.test(x.item) && (x.roll === "check")), `it can try to break free (${JSON.stringify(e?.own ?? [])})`);
    }
    await clean();

    // 3. Rope of Entanglement.
    const rope = await ctx.ensureItem(fighter, `${DMG}dmgRopeOfEntangl`);
    let caught = false;
    for ( let i = 0; (i < 12) && !caught; i++ ) {
      await play(rope, "oY5qoF7eii3fFuzY", [zombi.id]);
      caught = (await statuses(zombi)).includes("restrained");
    }
    if ( ctx.expect(caught, "Corde: the Zombi is Entravé") ) {
      const e = await ctx.engine("endings", { tokenId: zombi.id });
      ctx.expect((e?.own ?? []).some(x => /Rope|Corde/i.test(x.item) && (x.roll === "check")), `it can try to break free (${JSON.stringify(e?.own ?? [])})`);
    }
  }
};
