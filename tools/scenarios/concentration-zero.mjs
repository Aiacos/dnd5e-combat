/**
 * §303: 0 HP = end of Concentration (user request, 2026-10-31: "the Wall of Fire does not disappear when the token dies or drops
 * to 0 HP"). Test arena, Wizard and Zombie. For each case, the Wizard concentrates then drops to 0 HP through real damage
 * (`applyDamage`):
 *  - Wall of Fire placed by points: Concentration ends, and so do the wall's region, burning face, core walls and lights;
 *  - Moonbeam (area placed by the connector's tool): Concentration and the area end;
 *  - HP set to 0 on the sheet (no damage), an NPC (unlinked token) killed, killed outright (damage ≥ HP + max HP): same with
 *    a Wall of Fire;
 *  - no "ActiveEffect … does not exist" error: the dnd5e "end" card and the save from the same damage no longer remove it twice.
 * Restores HP, conditions, positions; removes whatever remains.
 */
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "0 PV = fin de la Concentration (Mur de feu, Rayon de lune, mort sur le coup)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien ou Zombi absent : non applicable"); return; }
    const mage = await ctx.token("Magicien");
    const grid = await ctx.gridSize();
    const home = { pos: await ctx.position(mage), hp: await ctx.hp(mage) };
    const sceneObjects = async type => (await ctx.call("list-scene-objects", { types: [type] })).objects?.[type] ?? [];
    const regionIds = async () => new Set((await sceneObjects("Region")).map(r => r.id));
    const wallCount = async () => (await sceneObjects("Wall")).length;
    const lightCount = async () => (await sceneObjects("AmbientLight")).length;
    const concentrating = async () => ((await ctx.call("get-actor", { actorId: mage.actorId })).effects ?? []).filter(e => (e.statuses ?? []).includes("concentrating")).length;
    const revive = async () => {
      for ( const s of ["dead", "unconscious", "prone", "incapacitated"] ) {
        await ctx.removeStatusEffects?.(mage, s).catch?.(() => {});
        await ctx.call("set-status", { tokenId: mage.id, statusId: s, active: false }).catch(() => {});
      }
      await ctx.call("update-actor", { actorId: mage.actorId, actorData: { "system.attributes.death.success": 0, "system.attributes.death.failure": 0 } }).catch(() => {});
      await ctx.setHp(mage, home.hp);
      await pause(800);
    };
    const baseRegions = await regionIds();
    const baseWalls = await wallCount(), baseLights = await lightCount();
    ctx.restore(async () => {
      for ( const id of await regionIds() ) if ( !baseRegions.has(id) ) await ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});
      await revive();
      await ctx.call("move-token", { tokenId: mage.id, x: home.pos.x, y: home.pos.y, elevation: home.pos.elevation }).catch(() => {});
    });
    const fire = await ctx.ensureItem(mage, PHB + "phbsplWallofFire", { system: { method: "atwill" } });
    const beam = await ctx.ensureItem(mage, PHB + "phbsplMoonbeam00", { system: { method: "atwill" } });
    await ctx.call("move-token", { tokenId: mage.id, x: 12 * grid, y: 30 * grid, elevation: 0 });
    await pause(800);
    const P = (gx, gy) => ({ x: gx * grid, y: gy * grid });
    /** Waits until the condition holds (12 s at most). */
    const until = async test => { for ( let i = 0; i < 24; i++ ) { if ( await test() ) return true; await pause(500); } return false; };
    const checkGone = async (label) => {
      ctx.expect(await until(async () => (await concentrating()) === 0), `${label}: Concentration drops`);
      ctx.expect(await until(async () => [...await regionIds()].every(id => baseRegions.has(id))), `${label}: no area of the spell left (${[...await regionIds()].filter(id => !baseRegions.has(id)).length} restante(s))`);
      ctx.expect(await until(async () => (await wallCount()) === baseWalls), `${label}: walls of the core removed (${await wallCount()} / ${baseWalls})`);
      ctx.expect(await until(async () => (await lightCount()) === baseLights), `${label}: lights removed (${await lightCount()} / ${baseLights})`);
    };

    // 1. Wall of Fire, then 0 HP.
    await ctx.setHp(mage, 20);
    const placed = await ctx.engine("wall", { tokenId: mage.id, itemId: fire, points: [P(11, 33), P(17, 33)] });
    if ( ctx.expect(!!placed?.regionId, "Mur de feu placed") ) {
      ctx.expect(await until(async () => (await concentrating()) === 1), "the Magicien concentrates");
      await pause(2000);
      const r = await ctx.engine("hurt", { tokenId: mage.id, amount: 25 });

      ctx.log(`damage: ${r.before} → ${r.after} HP`);
      await checkGone("Mur de feu, 0 HP");
    }
    await revive();

    // 2. Moonbeam, then 0 HP.
    await ctx.setHp(mage, 20);
    const used = await ctx.use({ tokenId: mage.id, itemId: beam, activityType: "save", consume: false, area: { shape: "circle", ...P(20, 30), radius: grid } });
    if ( ctx.expect(!!used?.regionId, "Rayon de lune placed") ) {
      await ctx.settle(used.usageMessageId).catch(() => null);
      ctx.expect(await until(async () => (await concentrating()) === 1), "the Magicien concentrates");
      await ctx.engine("hurt", { tokenId: mage.id, amount: 25 });
      await checkGone("Rayon de lune, 0 HP");
    }
    await revive();

    // 2 bis. HP set to 0 directly (sheet, HUD), without damage.
    await ctx.setHp(mage, 20);
    const direct = await ctx.engine("wall", { tokenId: mage.id, itemId: fire, points: [P(11, 37), P(17, 37)] });
    if ( ctx.expect(!!direct?.regionId, "Mur de feu placed (HP set to 0 on the sheet)") ) {
      await until(async () => (await concentrating()) === 1);
      await pause(2000);
      await ctx.setHp(mage, 0);
      await checkGone("Mur de feu, HP set to 0 on the sheet");
    }
    await revive();

    // 2 ter. An NPC (unlinked token) that concentrates, killed.
    const zombi = await ctx.token("Zombi");
    const zHome = { pos: await ctx.position(zombi), hp: await ctx.hp(zombi) };
    ctx.restore(async () => {
      for ( const s of ["dead", "unconscious", "prone"] ) await ctx.call("set-status", { tokenId: zombi.id, statusId: s, active: false }).catch(() => {});
      await ctx.setHp(zombi, zHome.hp);
      await ctx.call("move-token", { tokenId: zombi.id, x: zHome.pos.x, y: zHome.pos.y, elevation: zHome.pos.elevation }).catch(() => {});
    });
    const zFire = await ctx.ensureItem(zombi, PHB + "phbsplWallofFire", { system: { method: "atwill" } });
    const zConc = async () => ((await ctx.effects(zombi)) ?? []).filter(e => (e.statuses ?? []).includes("concentrating")).length;
    await ctx.call("move-token", { tokenId: zombi.id, x: 24 * grid, y: 30 * grid, elevation: 0 });
    await ctx.setHp(zombi, 20);
    const zWall = await ctx.engine("wall", { tokenId: zombi.id, itemId: zFire, points: [P(23, 33), P(29, 33)] });
    if ( ctx.expect(!!zWall?.regionId, "the Zombi's Mur de feu placed") ) {
      ctx.expect(await until(async () => (await zConc()) === 1), "the Zombi concentrates");
      await pause(2000);
      await ctx.engine("hurt", { tokenId: zombi.id, amount: 50 });
      ctx.expect(await until(async () => (await zConc()) === 0), "NPC killed: Concentration drops");
      ctx.expect(await until(async () => [...await regionIds()].every(id => baseRegions.has(id))), `NPC killed: no area of the spell left`);
      ctx.expect(await until(async () => (await wallCount()) === baseWalls), `NPC killed: walls of the core removed (${await wallCount()} / ${baseWalls})`);
    }

    // 3. Wall of Fire, killed outright.
    await ctx.setHp(mage, 10);
    const again = await ctx.engine("wall", { tokenId: mage.id, itemId: fire, points: [P(11, 35), P(17, 35)] });
    if ( ctx.expect(!!again?.regionId, "Mur de feu placed (2)") ) {
      await until(async () => (await concentrating()) === 1);
      await pause(2000);
      await ctx.engine("hurt", { tokenId: mage.id, amount: 200 });
      await checkGone("Mur de feu, killed outright");
    }
  }
};
