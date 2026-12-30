/**
 * §270: Compelled Duel — "the spell ends if you make an attack roll against a creature other than the target […] if one of your
 * allies deals damage to the target". The Paladin challenges the Zombie; it attacks the Bandit: the duel ends. Challenged
 * again, the Fighter (the Paladin's ally) wounds the Zombie: the duel ends.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "Duel forcé — fin quand le lanceur attaque un autre, ou qu'un allié blesse la cible",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Paladin", "Guerrier", "Zombi", "Bandit"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Paladin, Guerrier, Zombi, Bandit required: not applicable"); return; }
    const [pal, guerrier, zombi, bandit] = await Promise.all(["Paladin", "Guerrier", "Zombi", "Bandit"].map(n => ctx.token(n)));
    const grid = await ctx.gridSize();
    for ( const t of [guerrier, zombi, bandit] ) {
      const p = await ctx.position(t); const hp = await ctx.hp(t);
      ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: p.x, y: p.y, elevation: p.elevation }));
      ctx.restore(() => ctx.setHp(t, hp));
    }
    const concentrations = async () => (await ctx.effects(pal)).filter(e => (e.statuses ?? []).includes("concentrating"));
    const drop = async () => { for ( const e of await concentrations() ) await ctx.call("remove-embedded-effect", { uuid: `Actor.${pal.actorId}`, effectId: e._id ?? e.id }).catch(() => {}); };
    ctx.restore(drop);
    ctx.restore(() => ctx.removeEffectsFrom(zombi, "compelled-duel"));
    await ctx.setHp(zombi, 200); await ctx.setHp(bandit, 200);
    const p = await ctx.position(pal);
    await ctx.call("move-token", { tokenId: zombi.id, x: p.x + grid, y: p.y, elevation: 0 });
    await ctx.call("move-token", { tokenId: bandit.id, x: p.x, y: p.y + grid, elevation: 0 });
    await ctx.call("move-token", { tokenId: guerrier.id, x: p.x + 2 * grid, y: p.y, elevation: 0 });
    await pause(1000);
    await ctx.ensureItem(pal, "Compendium.dnd-players-handbook.spells.Item.phbsplCompelledD", { system: { method: "atwill" } });
    const sword = await ctx.itemId(pal.id, "longsword");
    const gweapon = ((await ctx.call("get-actor", { actorId: guerrier.actorId })).items ?? [])
      .find(i => (i.type === "weapon") && i.system?.equipped && Object.values(i.system?.activities ?? {}).some(a => a.type === "attack") && !i.flags?.[MODULE_ID]?.basicAction);

    const duel = async () => {
      for ( let i = 0; i < 20; i++ ) {
        await drop(); await ctx.removeEffectsFrom(zombi, "compelled-duel"); await pause(500);
        const used = await ctx.use({ tokenId: pal.id, identifier: "compelled-duel", activityType: "save", targetTokenIds: [zombi.id] });
        const r = await ctx.settle(used.usageMessageId).catch(() => null);
        if ( r?.targets?.find(t => t.name === "Zombi")?.save?.success === false ) { await pause(1500); return (await ctx.effectsFrom(zombi, "compelled-duel")).length > 0; }
      }
      return false;
    };
    const held = async () => (await ctx.effectsFrom(zombi, "compelled-duel")).length > 0 && (await concentrations()).length > 0;

    if ( !ctx.expect(await duel(), "the Zombi is challenged (20 tries at most)") ) return;
    const z = await ctx.use({ tokenId: pal.id, itemId: sword, activityType: "attack", targetTokenIds: [zombi.id] });
    await ctx.settle(z.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
    await pause(2500);
    ctx.expect(await held(), "the Paladin attacks the Zombi, its target: the duel holds");
    const a =await ctx.use({ tokenId: pal.id, itemId: sword, activityType: "attack", targetTokenIds: [bandit.id] });
    await ctx.settle(a.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
    await pause(2500);
    ctx.expect(!(await held()), "the Paladin attacks the Bandit: the duel ends");

    if ( !ctx.expect(await duel(), "the Zombi is challenged again") ) return;
    if ( !ctx.expect(!!gweapon, `the Guerrier has a weapon (${gweapon?.name ?? "none"})`) ) return;
    let hurt = false;
    for ( let i = 0; (i < 10) && !hurt; i++ ) {
      const before = await ctx.hp(zombi);
      const g = await ctx.use({ tokenId: guerrier.id, itemId: gweapon._id, activityType: "attack", targetTokenIds: [zombi.id] });
      await ctx.settle(g.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      await pause(2000);
      hurt = (await ctx.hp(zombi)) < before;
    }
    if ( !ctx.expect(hurt, "the Guerrier wounds the Zombi (10 tries at most)") ) return;
    await pause(1500);
    ctx.expect(!(await held()), "an ally of the Paladin wounded the target: the duel ends");
  }
};
