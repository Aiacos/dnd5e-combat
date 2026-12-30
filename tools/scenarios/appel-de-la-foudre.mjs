/**
 * Call Lightning (§70): the casting places the CLOUD (dnd5e's placement, validated by `api.mcp.placeRegionAt`), dressed as a storm
 * (FXMaster if active, otherwise a dark area); aiming of the BOLT opens at once (`api.mcp.stormStrike` plays the click):
 * 1.50 m around the point, the Zombie makes its Dexterity saving throw there. "Storm already there" (`stormy`): +1d10. Recast: no
 * new cloud, a new bolt. When Concentration ends, the cloud goes away.
 * World: a token whose actor knows the spell (`call-lightning`) and a Zombie on the scene.
 */
const sleep = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "appel de la foudre — nuage qui reste, éclair visé dessous, orage déjà là, relance",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const zombieRef = tokens.find(t => t.name === "Zombi");
    let caster = null, item = null;
    for ( const t of tokens.filter(x => x.name !== "Zombi") ) {
      const a = await ctx.call("get-actor", { actorId: t.actorId }).catch(() => null);
      if ( !a ) continue;
      const i = (a.items ?? []).find(x => x.system?.identifier === "call-lightning");
      if ( i ) { caster = t; item = i; break; }
    }
    if ( !caster || !zombieRef ) { ctx.log("no caster of Appel de la foudre or no Zombi: not applicable"); return; }
    const zombie = await ctx.token("Zombi");
    const grid = await ctx.gridSize();
    const z = await ctx.position(zombie);
    const center = { x: z.x + (grid / 2), y: z.y + (grid / 2) };
    const api = (fn, args, waitMs) => ctx.call("call-module-api", { moduleId: "dnd5e-combat", fn, args, ...(waitMs ? { waitMs } : {}) });
    const endConcentration = async () => {
      const a = await ctx.call("get-actor", { actorId: caster.actorId });
      for ( const e of (a.effects ?? []).filter(e => /Concentr/.test(e.name ?? "")) ) {
        await ctx.call("remove-embedded-effect", { documentType: "Actor", id: caster.actorId, effectId: e._id }).catch(() => {});
      }
    };
    ctx.restore(endConcentration);

    // 1. The casting, storm already there: dnd5e waits for the cloud placement.
    let since = await ctx.lastMessageId();
    await api("use", { tokenId: caster.id, itemId: item._id, extra: { stormy: true } }, 500);
    await sleep(1500);
    const cloudPlaced = (await api("placeRegionAt", center)).result;
    ctx.expect(cloudPlaced?.placed, `the cloud is placed on the Zombi (${JSON.stringify(cloudPlaced)})`);
    await sleep(2500);
    let state = (await api("storm", { tokenId: caster.id, itemId: item._id })).result;
    ctx.expect(!!state?.cloud, `the cloud stays on the scene (${state?.cloud?.id ?? "none"})`);
    ctx.expect(state?.cloud?.stormy === true, "« orage déjà là » noted on the cloud");
    ctx.log("cloud dressing:", JSON.stringify({ visibility: state?.cloud?.visibility, behaviors: state?.cloud?.behaviors }));
    ctx.expect(state?.aiming === true, "the lightning aim is open");

    // 2. The bolt on the Zombie.
    const hp0 = await ctx.hp(zombie);
    const struck = (await api("stormStrike", center)).result;
    ctx.expect(struck?.struck, "the lightning bolt is placed");
    await sleep(7000);
    let messages = await ctx.messagesSince(since);
    const save = messages.find(m => /Dextérité|Dexterity/i.test(m.flavor ?? "") && (m.alias === "Zombi"));
    ctx.expect(!!save, "the Zombi makes its Dexterity save");
    const damage = messages.find(m => /dégâts|damage/i.test(m.flavor ?? "") && /Appel|Lightning/i.test(m.flavor ?? ""));
    const formula = JSON.stringify(damage?.rolls ?? []);
    ctx.expect(formula.includes("3d10 + 1d10"), `3d10 damage + 1d10 from the storm (${formula.slice(0, 160)})`);
    ctx.log(`Zombi: ${hp0} → ${await ctx.hp(zombie)} HP`);
    state = (await api("storm", { tokenId: caster.id, itemId: item._id })).result;
    ctx.expect(!!state?.cloud && !state.aiming, "after the lightning bolt, the cloud is still there, the aim closed");

    // 3. The recast: no new cloud, a new bolt.
    const cloudId = state?.cloud?.id;
    since = await ctx.lastMessageId();
    await api("use", { tokenId: caster.id, itemId: item._id }, 500);
    await sleep(2500);
    state = (await api("storm", { tokenId: caster.id, itemId: item._id })).result;
    ctx.expect(state?.cloud?.id === cloudId, "cast again: the same cloud");
    ctx.expect(state?.aiming === true, "cast again: the lightning aim opens, with no cloud placement");
    await api("stormStrike", { x: center.x + (2 * grid), y: center.y });
    await sleep(6000);
    messages = await ctx.messagesSince(since);
    ctx.expect(messages.some(m => (m.type === "usage") && JSON.stringify(m.flags ?? {}).includes("recast")), "the recast is noted (no slot)");

    // 4. Once the concentration is over, the cloud goes away.
    await endConcentration();
    await sleep(2500);
    state = (await api("storm", { tokenId: caster.id, itemId: item._id })).result;
    ctx.expect(!state?.cloud, "concentration over, the cloud is removed");
  }
};
