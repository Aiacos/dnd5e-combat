/**
 * §265: Banishment — the target that fails its saving throw leaves the map (token and combatant hidden); when the spell is over,
 * it returns to the space it left, or to the nearest free one if it is taken. The Wizard banishes the Zombie; meanwhile the
 * Fighter takes its cell; Concentration broken, the Zombie reappears next to it.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "Bannissement — la cible disparaît, puis revient (au plus proche si sa case est prise)",

  async run(ctx) {
    const mage = await ctx.token("Magicien");
    const zombi = await ctx.token("Zombi");
    const guerrier = await ctx.token("Guerrier");
    const grid = await ctx.gridSize();
    for ( const t of [zombi, guerrier] ) {
      const p = await ctx.position(t);
      ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: p.x, y: p.y, elevation: p.elevation }));
    }
    const concentrations = async () => (await ctx.effects(mage)).filter(e => (e.statuses ?? []).includes("concentrating"));
    const drop = async () => { for ( const e of await concentrations() ) await ctx.call("remove-embedded-effect", { uuid: `Actor.${mage.actorId}`, effectId: e._id ?? e.id }).catch(() => {}); };
    ctx.restore(drop);
    ctx.restore(() => ctx.removeEffectsFrom(zombi, "banishment"));
    const tokenData = async () => (await ctx.call("get-scene-object", { type: "Token", objectId: zombi.id })).data;
    ctx.restore(async () => {
      const d = await tokenData();
      if ( d?.flags?.[MODULE_ID]?.banished ) await ctx.call("update-scene-object", { type: "Token", objectId: zombi.id, data: { hidden: false, [`flags.${MODULE_ID}.-=banished`]: null } });
    });
    await ctx.ensureItem(mage, "Compendium.dnd-players-handbook.spells.Item.phbsplBanishment", { system: { method: "atwill" } });
    const home = await ctx.position(zombi);

    let banished = false;
    for ( let i = 0; (i < 20) && !banished; i++ ) {
      await drop(); await pause(500);
      const used = await ctx.use({ tokenId: mage.id, identifier: "banishment", activityType: "save", targetTokenIds: [zombi.id] });
      const r = await ctx.settle(used.usageMessageId).catch(() => null);
      banished = r?.targets?.find(t => t.name === "Zombi")?.save?.success === false;
    }
    if ( !ctx.expect(banished, "the Zombi fails its save (20 tries at most)") ) return;
    await pause(2500);
    let d = await tokenData();
    ctx.expect(d.hidden === true && !!d.flags?.[MODULE_ID]?.banished, "banished: its token is hidden");

    await ctx.call("move-token", { tokenId: guerrier.id, x: home.x, y: home.y, elevation: 0 });
    await pause(1000);
    await drop();
    await pause(3000);
    d = await tokenData();
    ctx.expect(d.hidden === false && !d.flags?.[MODULE_ID]?.banished, "the spell over, it reappears");
    const moved = (d.x !== home.x) || (d.y !== home.y);
    const near = (Math.abs(d.x - home.x) <= grid) && (Math.abs(d.y - home.y) <= grid);
    ctx.expect(moved && near, `its square taken by the Guerrier, it comes back beside it (${(d.x - home.x) / grid}, ${(d.y - home.y) / grid})`);
  }
};
