/**
 * §188: Oil and flammable areas, in the arena.
 *  1. Throwing a flask replaces one attack of the Attack action (Paladin, Extra Attack); spreading it on the ground does not.
 *  2. The spread oil stays on the ground, with its image, doing nothing as long as it does not burn.
 *  3. It ignites: (a) the Zombi standing in it takes fire damage; (b) Burning Hands cast on it; (c) the Wizard, in
 *     contact with a tinderbox, lights it (the menu entry).
 *  4. Burning: 5 fire damage to whoever enters it (out of combat) or ends their turn in it (in combat); it goes out after
 *     12 s out of combat, in combat at the end of the same turn two rounds later, and its light with it.
 *  5. Web ignites too: 2d4 at the start of the turn of whoever is in it, then it disappears and frees whoever it restrained.
 * Restores positions, HP, effects, items, areas, combat (the caster's safety net).
 */
const MODULE_ID = "dnd5e-combat";
const EQUIPMENT = "Compendium.dnd-players-handbook.equipment.Item.";
const SPELLS = "Compendium.dnd-players-handbook.spells.Item.";
const THROW = "FoeoumkYcnAsGCRo";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "huile — lancer, flaque, embrasement, toile qui brûle",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Zombi", "Paladin"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Zombi, Paladin required: not applicable"); return; }
    const [mage, zombi, paladin] = await Promise.all(["Magicien", "Zombi", "Paladin"].map(n => ctx.token(n)));
    const g = await ctx.gridSize();
    const home = await ctx.position(zombi);
    const hp0 = await ctx.hp(zombi);
    const regions = [];
    ctx.restore(async () => { for ( const id of regions ) await ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {}); });
    const endCombat = async () => {
      if ( ctx.ownCombat ) await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
      ctx.ownCombat = null;
      await pause(800);
    };
    const part = async (name, fn) => {
      try { await fn(); } catch ( err ) { ctx.expect(false, `${name}: ${err.message}`); }
      await endCombat();
      // The step's puddles leave with it: all are on the same cell, and a puddle still burning (12 s out of combat)
      // also burned at the next step (seen on 2026-10-28: 15 damage instead of 10, depending on timing).
      for ( const id of regions.splice(0) ) await ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});
      await ctx.setHp(zombi, hp0);
      await ctx.removeStatusEffects(zombi, "restrained").catch(() => {});
      await ctx.call("move-token", { tokenId: zombi.id, x: home.x, y: home.y }).catch(() => {});
      await pause(600);
    };
    const flammable = (args={}) => ctx.engine("flammable", { tokenId: mage.id, ...args });
    const zoneState = async id => (await flammable()).zones.find(z => z.id === id) ?? null;

    // The puddle: on the Zombi's cell; the Wizard in contact, to the west.
    const spot = { x: home.x, y: home.y };
    await ctx.call("move-token", { tokenId: mage.id, x: spot.x - g, y: spot.y });
    await pause(600);
    const oilId = await ctx.ensureItem(mage, EQUIPMENT + "phbagOil00000000");
    const spread = async () => {
      // The flask destroys itself on use ("autoDestroy"): it is given again before each puddle.
      const id = await ctx.ensureItem(mage, EQUIPMENT + "phbagOil00000000").catch(() => oilId);
      const used = await ctx.use({ tokenId: mage.id, itemId: id, activityType: "damage", consume: false,
        area: { shape: "rectangle", x: spot.x, y: spot.y, width: g, height: g } });
      if ( used.regionId ) regions.push(used.regionId);
      if ( used.regionId ) await ctx.until("the engine knows the puddle", () => zoneState(used.regionId));
      return used.regionId ?? null;
    };

    await part("Throwing", async () => {
      const oil = await ctx.ensureItem(paladin, EQUIPMENT + "phbagOil00000000");
      const sword = await ctx.itemId(paladin.id, "longsword");
      await ctx.call("move-token", { tokenId: paladin.id, x: home.x + g, y: home.y });
      await pause(500);
      await ctx.startCombat([paladin, zombi]);
      const used = await ctx.use({ tokenId: paladin.id, itemId: sword, activityType: "attack", targetTokenIds: [zombi.id], consume: false });
      await ctx.settle(used.usageMessageId).catch(() => null);
      await pause(800);
      const thrown = await ctx.engine("issues", { tokenId: paladin.id, itemId: oil, activityType: "save" });
      ctx.expect(!thrown.length, `after an attack, throwing a flask replaces the second one (${thrown.join(" ; ") || "no concern"})`);
      const douse = await ctx.engine("issues", { tokenId: paladin.id, itemId: oil, activityType: "damage" });
      ctx.expect(douse.length > 0, `spreading on the ground, however, asks for the action (${douse.join(" ; ") || "no concern"})`);
    });

    await part("Puddle + fire damage (a), out of combat", async () => {
      const id = await spread();
      if ( !ctx.expect(!!id, "puddle set") ) return;
      await pause(1800);   // it must NOT ignite by itself
      const z = await zoneState(id);
      ctx.expect(!!z && !z.burning, `the puddle stays on the ground without burning (${z ? "present" : "absent"})`);
      await ctx.engine("hurt", { tokenId: zombi.id, amount: 1, type: "fire" });
      const lit = await ctx.until("the puddle burns", async () => { const s = await zoneState(id); return s?.burning && s; });
      if ( !ctx.expect(!!lit?.burning, "the Zombi, in the puddle, takes fire damage: it ignites") ) return;
      // Out of combat, each entry burns (exit to the south: the cell to the east is often taken in the arena).
      await ctx.call("move-token", { tokenId: zombi.id, x: home.x, y: home.y + g });
      await pause(600);
      const hp = await ctx.hp(zombi);
      await ctx.call("move-token", { tokenId: zombi.id, x: home.x, y: home.y, action: "walk" });
      await pause(2500);
      ctx.expect((hp - (await ctx.hp(zombi))) === 5, `entering the burning oil: ${hp - (await ctx.hp(zombi))} damage (expected 5)`);
      await ctx.until("the fire out, 12 seconds after it was lit", async () => !(await zoneState(id)), { timeoutMs: 11000, stepMs: 400 });
      ctx.expect(!(await zoneState(id)), "out of combat, the fire goes out after 12 seconds (area removed)");
    });

    await part("Mains brûlantes on the puddle (b)", async () => {
      const id = await spread();
      if ( !id ) return;
      const hands = await ctx.ensureItem(mage, SPELLS + "phbsplBurningHan", { system: { method: "atwill" } });
      const used = await ctx.use({ tokenId: mage.id, itemId: hands, activityType: "save", consume: false,
        area: { shape: "circle", x: spot.x + (g / 2), y: spot.y + (g / 2), radius: g * 0.6 } });
      if ( used.regionId ) regions.push(used.regionId);
      if ( used.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await ctx.until("the puddle burns", async () => (await zoneState(id))?.burning);
      ctx.expect(!!(await zoneState(id))?.burning, "a fire area placed on the puddle ignites it");
    });

    await part("Trait de feu shot at the puddle (§189)", async () => {
      // The puddle with nobody on it: the Zombi leaves to the south.
      await ctx.call("move-token", { tokenId: zombi.id, x: home.x, y: home.y + g });
      await pause(600);
      const id = await spread();
      if ( !id ) return;
      const bolt = await ctx.ensureItem(mage, SPELLS + "phbsplFireBolt00");
      const hp = await ctx.hp(zombi);
      const since = await ctx.lastMessageId();
      const r = await flammable({ fireAt: { itemId: bolt, x: spot.x + (g / 2), y: spot.y + (g / 2) } });
      await pause(2000);
      ctx.expect(r.aim?.zone === id && !r.aim.refused, `the Trait de feu targets the puddle (${JSON.stringify(r.aim)})`);
      ctx.expect(r.fired === true, "it goes off, and the puddle ignites");
      ctx.expect(!!(await zoneState(id))?.burning, "the puddle is on fire");
      const usages = (await ctx.messagesSince(since)).filter(m => m.type === "usage");
      ctx.expect(usages.length === 1, `a usage card for the spell (${usages.length})`);
      ctx.expect((await ctx.hp(zombi)) === hp, "nobody else is hit");
      // Next to the puddle: nothing to target.
      const miss = await flammable({ fireAt: { itemId: bolt, x: spot.x - (3 * g) + (g / 2), y: spot.y + (g / 2) } });
      ctx.expect(miss.aim === null, "a point outside a puddle cannot be targeted");
    });

    await part("Lighting by touch (c), then in combat", async () => {
      const id = await spread();
      if ( !id ) return;
      // The Wizard of `dnd-6` already carries a tinderbox (Explorer's Pack): "no flame" can only be checked if they have none.
      const kit = ((await ctx.call("get-actor", { actorId: (await ctx.call("get-scene-object", { type: "Token", objectId: mage.id })).data.actorId })).items ?? [])
        .some(i => ["tinderbox", "torch", "lamp", "candle", "lantern-hooded", "lantern-bullseye"].includes(i.system?.identifier));
      if ( !kit ) {
        const before = await flammable();
        ctx.expect(!before.near.some(z => z.id === id), "without a flame, the Magicien cannot light it");
      }
      await ctx.ensureItem(mage, EQUIPMENT + "phbagTinderbox00");
      const near = await flammable();
      ctx.expect(near.near.some(z => z.id === id), "with a tinderbox, adjacent: « Allumer » offered");
      // Combat: the Wizard lights it on their turn; the Zombi, in the puddle, burns at the end of each of its turns;
      // the puddle goes out at the end of the Wizard's turn two rounds later.
      await ctx.setHp(zombi, hp0);
      await ctx.startCombat([mage, zombi]);
      const lit = await flammable({ ignite: true, regionId: id });
      if ( !ctx.expect(lit.lit === true, "lit") ) return;
      const next = async () => { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(3500); };
      const pass = async () => { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await ctx.quiet("a turn passed"); };
      const hp = await ctx.hp(zombi);
      await pass();   // end of the Magicien's turn (round 1)
      await pass();   // end of the Zombi's turn: burns
      await ctx.until("the Zombi burned at the end of its turn", async () => (await ctx.hp(zombi)) < hp);
      await pass();   // end of the Magicien's turn (round 2)
      // Fixed from here: the exact total also says that nothing burned twice.
      await next();   // end of the Zombi's turn: burns
      ctx.expect((hp - (await ctx.hp(zombi))) === 10, `two ends of turn in the burning oil: ${hp - (await ctx.hp(zombi))} damage (expected 10)`);
      ctx.expect(!!(await zoneState(id))?.burning, "still on fire on the Magicien's turn, two rounds after the lighting");
      await next();   // end of the Magicien's turn (round 3): expiry
      ctx.expect(!(await zoneState(id)), "out at the end of the turn, two rounds after the lighting");
      const { objects } = await ctx.call("list-scene-objects", { type: "AmbientLight" }).catch(() => ({ objects: null }));
      if ( objects?.AmbientLight ) ctx.expect(!objects.AmbientLight.some(l => l.flags?.[MODULE_ID]?.burning === id), "its light too");
    });

    await part("Burning Toile d'araignée", async () => {
      const web = await ctx.ensureItem(mage, SPELLS + "phbsplWeb0000000", { system: { method: "atwill" } });
      let id = null;
      let held = false;
      for ( let n = 0; (n < 6) && !held; n++ ) {
        if ( id ) await ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});
        await ctx.removeStatusEffects(zombi, "restrained").catch(() => {});
        const used = await ctx.use({ tokenId: mage.id, itemId: web, activityType: "save", consume: false,
          area: { shape: "circle", x: spot.x + (g / 2), y: spot.y + (g / 2), radius: g * 0.6 } });
        id = used.regionId ?? null;
        if ( id ) regions.push(id);
        if ( used.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
        await pause(1500);
        held = (await ctx.effects(zombi)).some(e => (e.statuses ?? []).includes("restrained"));
      }
      if ( !ctx.expect(!!id && held, "the Zombi, restrained by the web") ) return;
      await ctx.startCombat([mage, zombi]);
      const lit = await flammable({ ignite: true, regionId: id });
      if ( !ctx.expect(lit.lit === true, "the web ignites") ) return;
      const next = async () => { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(3500); };
      const hp = await ctx.hp(zombi);
      await next();   // start of the Zombi's turn: 2d4
      const lost = hp - (await ctx.hp(zombi));
      ctx.expect((lost >= 2) && (lost <= 8), `start of turn in the burning web: ${lost} damage (2d4)`);
      await ctx.call("next-turn", { combatId: ctx.ownCombat });   // end of the Zombi's turn
      await ctx.quiet("a turn passed");
      await next();   // end of the Wizard's turn (round 2): burned out
      ctx.expect(!(await zoneState(id)), "the web has burned (area removed)");
      const still = (await ctx.effects(zombi)).some(e => (e.statuses ?? []).includes("restrained"));
      ctx.expect(!still, "the Zombi is no longer restrained");
    });
  }
};
