/**
 * Effects spec EFF-47 (journal §212), in the Arène de test: Guerrier, Magicien, Zombi (300 HP for the test). Out of combat.
 *  1. Already in the oil when it catches fire: the Magicien pours oil on a free square, the Guerrier (not burning) is put on it — the
 *     puddle stays cold; the Guerrier then catches fire where it stands: the puddle catches fire, and the engine's log names the cause.
 *  2. Fire immunity under `fireSpread`: the house rule on, the Zombi made immune to fire, a burning puddle — the Zombi walks into it:
 *     it takes no damage and does not catch fire (the opposite, without immunity, is scenario `en-feu`, step 4).
 * Put back: positions, Hit Points, statuses, the Zombi's immunities and maximum, the setting, the puddles.
 */
const EQUIPMENT = "Compendium.dnd-players-handbook.equipment.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "effects spec — already in a puddle when catching fire, it lights; fire immunity under fireSpread",

  async run(ctx) {
    const packs = await ctx.call("list-compendiums", {}).catch(() => null);
    if ( !JSON.stringify(packs ?? "").includes("dnd-players-handbook.equipment") ) { ctx.log("Player's Handbook absent: not applicable"); return; }
    const { tokens } = await ctx.scene();
    const need = ["Guerrier", "Magicien", "Zombi"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    const [hero, mage, zombie] = await Promise.all(need.map(n => ctx.token(n)));
    const grid = await ctx.gridSize();
    const homes = new Map();
    for ( const t of [hero, mage, zombie] ) homes.set(t.id, { t, pos: await ctx.position(t), hp: await ctx.hp(t) });
    const g = homes.get(hero.id).pos;
    const regions = [];
    ctx.restore(async () => { for ( const id of regions ) await ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {}); });

    const { data: zdata } = await ctx.call("get-scene-object", { type: "Token", objectId: zombie.id });
    const max0 = zdata.delta?.system?.attributes?.hp?.max ?? null;
    const zactor = await ctx.call("get-actor", { actorId: zombie.actorId });
    const di0 = zdata.delta?.system?.traits?.di?.value ?? null;
    const diBase = zactor.system?.traits?.di?.value ?? [];
    ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: zombie.id,
      data: { "delta.system.attributes.hp.max": max0, "delta.system.traits.di.value": di0 } }).catch(() => {}));
    await ctx.call("update-scene-object", { type: "Token", objectId: zombie.id, data: { "delta.system.attributes.hp.max": 300, "delta.system.attributes.hp.value": 300 } });
    const spread0 = await ctx.engine("setting", { key: "fireSpread" });
    ctx.restore(() => ctx.engine("setting", { key: "fireSpread", value: spread0.before ?? spread0.value ?? false }).catch(() => {}));

    const statuses = async t => new Set((await ctx.effects(t)).flatMap(e => e.statuses ?? []));
    const burn = (t, on) => ctx.call("set-status", { tokenId: t.id, statusId: "burning", active: on });
    ctx.restore(async () => {
      for ( const [id, h] of homes ) {
        await ctx.call("move-token", { tokenId: id, x: h.pos.x, y: h.pos.y, elevation: h.pos.elevation ?? 0 }).catch(() => {});
        for ( const st of ["burning", "prone"] ) {
          await ctx.removeStatusEffects(h.t, st);
          await ctx.call("set-status", { tokenId: id, statusId: st, active: false }).catch(() => {});
        }
        if ( id !== zombie.id ) await ctx.setHp(h.t, h.hp);
      }
    });
    const zoneState = async id => (await ctx.engine("flammable", { tokenId: mage.id })).zones.find(z => z.id === id) ?? null;
    const puddle = async spot => {
      await ctx.call("move-token", { tokenId: mage.id, x: spot.x - grid, y: spot.y }); await pause(600);
      const id = await ctx.ensureItem(mage, `${EQUIPMENT}phbagOil00000000`);
      const used = await ctx.use({ tokenId: mage.id, itemId: id, activityType: "damage", consume: false,
        area: { shape: "rectangle", x: spot.x, y: spot.y, width: grid, height: grid } });
      if ( used.regionId ) regions.push(used.regionId);
      await pause(1800);
      return used.regionId ?? null;
    };
    const taken = async () => new Set((await ctx.call("list-scene-objects", { type: "Token" })).objects.Token
      .filter(t => ![hero.id, mage.id, zombie.id].includes(t.id)).map(t => `${Math.round(t.x / grid)},${Math.round(t.y / grid)}`));
    const freeSpot = async dy => {
      const busy = await taken();
      for ( let dx = 3; dx < 12; dx++ ) {
        const x = g.x + dx * grid, y = g.y + dy * grid;
        if ( [-1, 0, 1, 2].some(k => busy.has(`${Math.round(x / grid) + k},${Math.round(y / grid)}`)) ) continue;
        return { x, y };
      }
      throw new Error("no free square");
    };
    const newLog = async before => (await ctx.engineLog()).filter(l => !before.has(l)).join("\n");

    // 1. Already in the puddle.
    await ctx.engine("setting", { key: "fireSpread", value: false });
    const spot = await freeSpot(2);
    const id = await puddle(spot);
    if ( ctx.expect(!!id, "an oil puddle is poured") ) {
      await ctx.call("move-token", { tokenId: hero.id, x: spot.x, y: spot.y, elevation: 0 });
      await pause(2000);
      ctx.expect(!(await zoneState(id))?.burning, "the Guerrier, not burning, stands in the puddle: it stays cold");
      const seen = new Set(await ctx.engineLog());
      await burn(hero, true);
      let lit = false;
      for ( let n = 0; (n < 16) && !lit; n++ ) { lit = !!(await zoneState(id))?.burning; if ( !lit ) await pause(400); }
      ctx.expect(lit, `the Guerrier catches fire while in the puddle: it catches fire (${lit ? "burning" : "cold"})`);
      const log = await newLog(seen);
      ctx.expect(/ignited \(.*catches fire\)/.test(log), `the engine's log: ignited because the creature in it caught fire (${log.split("\n").filter(l => /ignited/.test(l)).join(" | ") || "no line"})`);
      await burn(hero, false);
      await ctx.call("move-token", { tokenId: hero.id, x: g.x, y: g.y, elevation: 0 });
    }

    // 2. Immune to fire, with fireSpread.
    await ctx.engine("setting", { key: "fireSpread", value: true });
    await ctx.call("update-scene-object", { type: "Token", objectId: zombie.id, data: { "delta.system.traits.di.value": [...new Set([...diBase, ...(di0 ?? []), "fire"])] } });
    await pause(500);
    const spot2 = await freeSpot(4);
    const id2 = await puddle(spot2);
    if ( !ctx.expect(!!id2, "a second oil puddle is poured") ) return;
    await ctx.engine("flammable", { tokenId: mage.id, ignite: true, regionId: id2 });
    await pause(1500);
    ctx.expect(!!(await zoneState(id2))?.burning, "the second puddle burns");
    await ctx.call("move-token", { tokenId: zombie.id, x: spot2.x + 2 * grid, y: spot2.y, elevation: 0 }); await pause(600);
    const before = await ctx.hp(zombie);
    const seen2 = new Set(await ctx.engineLog());
    await ctx.engine("move", { tokenId: zombie.id, cell: { i: Math.round(spot2.y / grid), j: Math.round(spot2.x / grid) } });
    await pause(3500);
    const at = await ctx.position(zombie);
    ctx.expect((Math.round(at.x / grid) === Math.round(spot2.x / grid)) && (Math.round(at.y / grid) === Math.round(spot2.y / grid)), "the Zombi walked into the burning puddle");
    ctx.expect((before - (await ctx.hp(zombie))) === 0, `immune to fire: no damage (${before - (await ctx.hp(zombie))} HP)`);
    ctx.expect(!(await statuses(zombie)).has("burning"), "immune to fire, with fireSpread: the Zombi does not catch fire");
    const log2 = await newLog(seen2);
    ctx.expect(!/catches fire from/.test(log2), `no « catches fire from » line in the engine's log (${log2.split("\n").filter(l => /catches fire/.test(l)).join(" | ") || "none"})`);
  }
};
