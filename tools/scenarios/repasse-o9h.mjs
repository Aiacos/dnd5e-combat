/**
 * §363, batch O9h of the item re-pass: the bricks the user asked for. Arène de test (Guerrier, Zombi, Clerc).
 * `ONLY=poison,othur` plays only the parts whose name contains one of these words.
 *  - poison: Basic Poison — "Coat Weapon" coats the Greatsword; the next hit adds 1d4 poison, the coating drops.
 *  - othur: Burnt Othur Fumes — failed, the tracked effect is set; at the start of the Clerc's turn, the save is replayed.
 *  - pugilistes: Potion of Pugilism — an effect of 10 minutes; the Unarmed Strike adds 1d6 force.
 *  - résistance: Potion of Resistance given to the Clerc — he is the one who gets the Resistance to fire, not the Guerrier.
 *  - perle: Bead of Force — the Zombi that failed is enclosed; the Guerrier's attack no longer reaches it.
 *  - cor: Horn of Blasting — after the blast, the explosion roll; forced to 100 %: damage to the Guerrier, horn destroyed.
 *  - parchemin: Scroll of Protection (Undead), read and consumed — 5 minutes; the Zombi does not enter, does not strike inside;
 *    the Guerrier goes into contact: the Emanation drops.
 *  - poussière: Dust of Disappearance — the Guerrier and the Clerc (within 3 m) Invisible, same duration of 2 to 8 minutes; not the
 *    Zombi.
 *  - huile: Oil of Slipperiness — Freedom of Movement 8 hours; Grease on the ground 8 hours.
 *  - dynamite: the bundle of one stick deals 3d6.
 * Dice (§601): the outcomes this scenario reads are forced through `api.mcp.rigD20` (Core#26) instead of tried until chance gives
 * them — the attack d20 shows 15 (a hit on the Zombi, never a critical that doubles the 1d4 / 1d6 being read), the saves of the
 * Clerc and of the Zombi show 2 (a failure by more than one point). A probe on the bench (2026-12-02) gave the order of the dice:
 * the save is rolled before its damage, an attack may roll two d20 (advantage, disadvantage). `successAtCost` is fixed off: a save
 * missed by one or two points opened its 20 s window and the scenario read before it closed.
 */
const MODULE_ID = "dnd5e-combat";
const DMG = "Compendium.dnd-dungeon-masters-guide.equipment.Item.";
const PHB = "Compendium.dnd-players-handbook.equipment.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "repasse-o9h — Poison, othur, pugilistes, résistance, perle, cor, parchemin, poussière, huile, dynamite",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Guerrier", "Zombi", "Clerc"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Guerrier, Zombi or Clerc missing: not applicable"); return; }
    if ( !JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => null)) ?? "").includes("dnd-dungeon-masters-guide.equipment") ) {
      ctx.log("Dungeon Master's Guide missing: not applicable"); return;
    }
    const [fighter, zombi, cleric] = await Promise.all(["Guerrier", "Zombi", "Clerc"].map(n => ctx.token(n)));
    const g = await ctx.gridSize();
    const at = await ctx.position(fighter);
    const place = async (zx, cx=null) => ctx.stage({ tokens: { Zombi: [at.x + zx * g, at.y], Clerc: [at.x + (cx ?? 0) * g, at.y + g] } });
    const { data: ftok } = await ctx.call("get-scene-object", { type: "Token", objectId: fighter.id });
    const actorId = ftok.actorId;
    const hpF = await ctx.hp(fighter), hpZ = await ctx.hp(zombi), hpC = await ctx.hp(cleric);
    const base = new Map();
    for ( const t of [fighter, zombi, cleric] ) base.set(t.id, new Set((await ctx.effects(t)).map(e => e._id ?? e.id)));
    const added = async t => (await ctx.effects(t)).filter(e => !base.get(t.id).has(e._id ?? e.id) && !e.flags?.[MODULE_ID]?.aura && !(e.statuses ?? []).includes("bloodied"));
    const clean = async () => {
      for ( const t of [fighter, zombi, cleric] ) {
        const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: t.id });
        for ( const e of await added(t) ) await ctx.call("remove-embedded-effect", { documentType: "Actor", id: data.actorId, effectId: e._id ?? e.id }).catch(() => {});
      }
      await ctx.setHp(fighter, hpF); await ctx.setHp(zombi, hpZ); await ctx.setHp(cleric, hpC);
    };
    ctx.restore(clean);
    const fixes = await ctx.engine("setting", { key: "dataFixes" });
    ctx.restore(() => ctx.engine("setting", { key: "dataFixes", value: fixes.before }));
    await ctx.engine("setting", { key: "dataFixes", value: true });
    const atCost = await ctx.engine("setting", { key: "successAtCost" });
    ctx.restore(() => ctx.engine("setting", { key: "successAtCost", value: atCost.before }));
    await ctx.engine("setting", { key: "successAtCost", value: false });
    /** The next `count` dice on the GM client show `face` on a d20 (a smaller die shows the same fraction of its faces). */
    const rig = (face, count) => ctx.engine("rigD20", { face, count });
    /** The compendium's item, recreated brand new (data repairs happen on creation). */
    const fresh = async (token, uuid) => {
      const { data: tok } = await ctx.call("get-scene-object", { type: "Token", objectId: token.id });
      const { data } = await ctx.call("get-compendium-entry", { uuid });
      for ( const i of ((await ctx.call("get-actor", { actorId: tok.actorId })).items ?? []).filter(i => i.system?.identifier === data.system?.identifier) ) {
        await ctx.call("remove-embedded-item", { documentType: "Actor", id: tok.actorId, itemId: i._id }).catch(() => {});
      }
      const id = await ctx.ensureItem(token, uuid);
      ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: tok.actorId, itemId: id }).catch(() => {}));
      await pause(800);
      return id;
    };
    const use = async (token, itemId, activityId, targets=[], extra={}) => {
      const used = await ctx.use({ tokenId: token.id, itemId, activityId, consume: false, targetTokenIds: targets, ...extra,
        usageConfig: { [MODULE_ID]: { confirmed: true, autoReact: "none", ...(extra.config ?? {}) } } }).catch(err => ({ error: err.message }));
      const r = used.usageMessageId ? await ctx.settle(used.usageMessageId, { timeoutMs: 30000 }).catch(() => null) : null;
      await pause(1500);
      return { used, r };
    };
    /** Attacks until a hit; returns the damage roll formulas. */
    const hitWith = async (itemId, target) => {
      for ( let i = 0; i < 15; i++ ) {
        await ctx.setHp(target, target === zombi ? hpZ : hpC);
        await rig(15, 2);   // a hit, not a critical: two draws in case of advantage or disadvantage
        const used = await ctx.use({ tokenId: fighter.id, itemId, activityType: "attack", consume: false, targetTokenIds: [target.id],
          usageConfig: { [MODULE_ID]: { confirmed: true, autoReact: "none" } } });
        const r = await ctx.settle(used.usageMessageId).catch(() => null);
        if ( !r?.targets?.[0]?.hit ) continue;
        await pause(2000);
        const damage = (await ctx.messagesSince(used.usageMessageId)).filter(m => m.type === "damage");
        return damage.flatMap(m => (m.rolls ?? []).map(x => `${x.formula}`)).join(" | ");
      }
      return null;
    };
    /** The duration of an effect in seconds (V14: `duration.value` in `units`). */
    const secs = e => e?.duration?.seconds ?? ((e?.duration?.units === "seconds") ? e.duration.value : null);
    const data = (itemId, paths, token=fighter) => ctx.engine("itemData", { tokenId: token.id, itemId, paths });
    const only = (process.env.ONLY ?? "").split(",").map(s => s.trim()).filter(Boolean);
    const part = async (name, fn) => {
      if ( only.length && !only.some(o => name.toLowerCase().includes(o)) ) return;
      await clean();
      try { await fn(); } catch ( err ) { ctx.expect(false, `${name}: ${err.message}`); }
    };

    await part("poison", async () => {
      await place(1);
      const poison = await fresh(fighter, `${PHB}phbagPoisonBasic`);
      const sword = await ctx.itemId(fighter.id, "greatsword");
      await use(fighter, poison, "dasCoatWeapon000", [], { config: { coatItem: sword } });
      const coat = (await data(sword, [`flags.${MODULE_ID}.coating`]))?.[`flags.${MODULE_ID}.coating`];
      ctx.restore(() => ctx.call("upsert-actor-item", { actorId, itemData: { [`flags.${MODULE_ID}.-=coating`]: null }, match: { path: "_id", value: sword } }).catch(() => {}));
      if ( !ctx.expect(!!coat && coat.formula === "1d4" && coat.damageType === "poison", `Poison standard: the Épée à deux mains is coated (${JSON.stringify(coat)})`) ) return;
      const formulas = await hitWith(sword, zombi);
      ctx.expect(/1d4/.test(formulas ?? ""), `the next hit adds 1d4 poison (${formulas ?? "miss"})`);
      await pause(800);
      const left = (await data(sword, [`flags.${MODULE_ID}.coating`]))?.[`flags.${MODULE_ID}.coating`];
      ctx.expect(!left, `the coating drops after its damage (${JSON.stringify(left ?? null)})`);
      const again = await hitWith(sword, zombi);
      ctx.expect(!!again && !/1d4/.test(again), `the hit after that: no more poison (${again ?? "miss"})`);
    });

    await part("othur", async () => {
      await place(4, 1);
      const fumes = await fresh(fighter, `${DMG}dmgBurntOthurFum`);
      let poisoned = false;
      for ( let i = 0; (i < 10) && !poisoned; i++ ) {
        await rig(2, 2);   // the Clerc's save, rolled before the damage, fails
        await use(fighter, fumes, "13ZvV9bxzM90FeQO", [cleric.id]);
        poisoned = (await added(cleric)).some(e => /Othur/i.test(e.name ?? ""));
      }
      if ( !ctx.expect(poisoned, "Fumées d'othur: failed, the Clerc carries the tracked effect") ) return;
      await ctx.startCombat([fighter, cleric]);
      const started = await ctx.combat();
      for ( const [t, v] of [[fighter, 20], [cleric, 5]] ) await ctx.call("set-initiative", { combatantId: started.combatants.find(x => x.tokenId === t.id).id, value: v, combatId: ctx.ownCombat });
      await pause(800);
      const hpBefore = await ctx.hp(cleric);
      await rig(2, 2);        // the save repeated at the start of his turn fails
      await ctx.nextTurn();   // the Cleric: start of its turn
      await pause(6000);
      const effectNow = (await added(cleric)).find(e => /Othur/i.test(e.name ?? ""));
      const tally = effectNow?.flags?.[MODULE_ID]?.tally;
      ctx.expect(!!tally && ((tally.successes + tally.failures) === 1), `at the start of its turn, it repeats the save, counted (${JSON.stringify(tally ?? null)})`);
      // A replayed saving throw failed: 1d6 poison (the dwarf Cleric resists poison: the engine says so, the HP may not move).
      let failed = !!tally && (tally.failures > 0);
      for ( let i = 0; (i < 4) && !failed; i++ ) {
        await ctx.nextTurn(); await ctx.nextTurn(); await pause(6000);
        const e = (await added(cleric)).find(x => /Othur/i.test(x.name ?? ""));
        failed = !!e && ((e.flags?.[MODULE_ID]?.tally?.failures ?? 0) > 0);
        if ( !e ) break;
      }
      if ( failed ) {
        const lines = (await ctx.engineLog()).slice(-40);
        ctx.expect(lines.some(l => /Burnt Othur Fumes: saving throw failed, Clerc takes its damage/.test(l)), `failed: 1d6 poison (${hpBefore} → ${await ctx.hp(cleric)})`);
      } else ctx.log("no failure in four turns: failure damage not seen");

    });

    await part("pugilistes", async () => {
      await place(1);
      const potion = await fresh(fighter, `${DMG}dmgPotionOfPugil`);
      await use(fighter, potion, "RoR08ONPd8se88h5", []);
      const effect = (await added(fighter)).find(e => /Pugilism/i.test(e.name ?? ""));
      if ( !ctx.expect(!!effect && secs(effect) === 600, `Potion des pugilistes: 10 minute effect on the Guerrier (${effect?.name ?? "none"}, ${secs(effect) ?? JSON.stringify(effect?.duration)} s)`) ) return;
      const fist = await ctx.itemId(fighter.id, "unarmed-strike");
      const formulas = await hitWith(fist, zombi);
      ctx.expect(/1d6/.test(formulas ?? ""), `Frappe à mains nues: 1d6 more force (${formulas ?? "miss"})`);
      const sword = await ctx.itemId(fighter.id, "greatsword");
      const other = await hitWith(sword, zombi);
      ctx.expect(!!other && !/1d6\[force\]|1d6$/.test(other.replace(/2d6/g, "")), `not with the Épée (${other ?? "miss"})`);
    });

    await part("résistance", async () => {
      await place(4, 1);
      const potion = await fresh(fighter, `${DMG}dmgPotionOfResis`);
      await use(fighter, potion, "n52xzzYU7CI8sywr", [cleric.id], { config: { choice: "UI7peFQB9vCGuwpG" } });
      const onCleric = (await added(cleric)).map(e => e.name);
      const onFighter = (await added(fighter)).map(e => e.name);
      ctx.expect(onCleric.some(n => /Resistance/i.test(n)) && (onCleric.length === 1), `Potion de résistance given: the Clerc receives it (${onCleric.join(", ") || "nothing"})`);
      ctx.expect(!onFighter.some(n => /Resistance/i.test(n)), `not the Guerrier (${onFighter.join(", ") || "nothing"})`);
    });

    await part("perle", async () => {
      await place(4);
      const bead = await fresh(fighter, `${DMG}dmgBeadOfForce00`);
      const centre = await ctx.position(zombi);
      let trapped = false;
      for ( let i = 0; (i < 10) && !trapped; i++ ) {
        await clean();
        await rig(2, 2);   // the Zombi's save, rolled before the 5d4, fails
        await use(fighter, bead, "OZHtgfnTZWKOg9JP", [], { area: { shape: "circle", x: centre.x + g / 2, y: centre.y + g / 2, radius: 2 * g } });
        trapped = (await added(zombi)).some(e => /Sphere of Force/i.test(e.name ?? ""));
      }
      if ( !ctx.expect(trapped, "Perle de force: the Zombi that failed is enclosed in the sphere") ) return;
      const sword = await ctx.itemId(fighter.id, "greatsword");
      const used = await ctx.use({ tokenId: fighter.id, itemId: sword, activityType: "attack", consume: false, targetTokenIds: [zombi.id],
        usageConfig: { [MODULE_ID]: { confirmed: true, autoReact: "none" } } });
      const r = await ctx.settle(used.usageMessageId).catch(() => null);
      ctx.expect(r?.targets?.[0]?.unaffected?.reason === "enclosed", `the Guerrier's attack does not reach it (${JSON.stringify(r?.targets?.[0]?.unaffected ?? null)})`);
    });

    await part("cor", async () => {
      await place(2);
      const horn = await fresh(fighter, `${DMG}dmgHornOfBlastin`);
      const cone = { shape: "circle", x: at.x + 2.5 * g, y: at.y + g / 2, radius: g / 2 };
      const { used } = await use(fighter, horn, "FMTcQOb5MZKBohdN", [zombi.id], { area: cone });
      await pause(2500);
      // §438 continued: only the roll card counts (it carries `roll`) — on an explosion (20%), the damage card also carries the
      // flag `backfire` ({ item }), and the scenario saw a second roll there (seen twice in a row on the 2026-11-14 pass).
      const rolled = (await ctx.messagesSince(used.usageMessageId)).filter(m => Number.isFinite(m.flags?.[MODULE_ID]?.backfire?.roll));
      ctx.expect(rolled.length === 1, `Cor de dévastation: an explosion roll after the blast (${rolled.map(m => JSON.stringify(m.flags[MODULE_ID].backfire)).join(" ; ") || "none"})`);
      const exploded = rolled[0]?.flags?.[MODULE_ID]?.backfire?.blows;
      if ( exploded ) { ctx.log("the horn exploded on the very first blast (20 %)"); return; }
      const over = await ctx.engine("overrideContent", { identifier: "horn-of-blasting",
        entry: { backfire: { after: ["FMTcQOb5MZKBohdN"], chance: 100, activity: "q8PShLHyh2ItXbkQ", destroys: true } } });
      ctx.restore(() => ctx.engine("overrideContent", { identifier: "horn-of-blasting", entry: over.before }));
      await ctx.setHp(fighter, hpF);
      const second = await use(fighter, horn, "FMTcQOb5MZKBohdN", [zombi.id], { area: cone });
      await pause(3000);
      const boom = (await ctx.messagesSince(second.used.usageMessageId)).filter(m => Number.isFinite(m.flags?.[MODULE_ID]?.backfire?.roll));
      ctx.expect(boom[0]?.flags?.[MODULE_ID]?.backfire?.blows === true, `forced to 100 %: it explodes (${JSON.stringify(boom[0]?.flags?.[MODULE_ID]?.backfire ?? null)})`);
      const hp = await ctx.hp(fighter);
      ctx.expect(hp < hpF, `10d6 force to the Guerrier (${hpF} → ${hp})`);
      const gone = !((await ctx.call("get-actor", { actorId })).items ?? []).some(i => i._id === horn);
      ctx.expect(gone, "the horn is destroyed");
    });

    await part("parchemin", async () => {
      await place(3);
      const scroll = await fresh(fighter, `${DMG}dmgScrollOfProte`);
      // The connector cuts the actions that follow the use (`subsequentActions`): the self-enchantment is placed as dnd5e would.
      await ctx.engine("enchant", { tokenId: fighter.id, itemId: scroll, activityId: "SLT3PkMx7Cq6Rnon", targetItemId: scroll, profile: "JvE43pQh6FVZ42qp" }).catch(err => ctx.log(err.message));
      await pause(1500);
      const effects = (await data(scroll, ["effects"]))?.effects ?? [];
      const applied = effects.filter(e => (e.type === "enchantment") && !e.disabled && e.flags?.dnd5e?.enchantmentProfile);
      if ( process.env.DETAIL ) ctx.log(JSON.stringify(effects.map(e => [e._id, e.name, e.type, e.disabled, e.flags?.dnd5e])));
      if ( !ctx.expect(applied.some(e => /Undead/i.test(e.name ?? "")), `Parchemin de protection: it enchants itself, against Undead (${applied.map(e => e.name).join(", ") || "nothing"})`) ) return;
      const acts = (await data(scroll, ["system.activities"]))?.["system.activities"] ?? {};
      const reading = Object.values(acts).find(a => (a.type === "utility") && a.flags?.dnd5e?.dependentOn)?._id;
      if ( !ctx.expect(!!reading, "the enchantment gives the scroll its « Use » activity") ) return;
      await use(fighter, scroll, reading, [], { consume: !process.env.KEEP });
      const effect = (await added(fighter)).find(e => /Protection/i.test(e.name ?? ""));
      if ( !ctx.expect(!!effect && (secs(effect) === 300), `read: the emanation lasts 5 minutes (${effect?.name ?? "none"}, ${secs(effect) ?? JSON.stringify(effect?.duration)} s)`) ) return;
      if ( process.env.DETAIL ) ctx.log(JSON.stringify((await ctx.engine("identify", { tokenId: fighter.id })).filter(r => /Scroll/.test(r.item))));
      if ( process.env.DETAIL ) ctx.log(JSON.stringify((await ctx.engine("effectOrigins", { tokenId: fighter.id })).filter(e => /Protection/.test(e.effect))));
      const z0 = await ctx.position(zombi);
      const step = await ctx.engine("rawMove", { tokenId: zombi.id, cell: { i: Math.round(at.y / g), j: Math.round(at.x / g) + 1 } });
      const z1 = await ctx.position(zombi);
      ctx.expect((z1.x === z0.x) && (z1.y === z0.y), `the Zombi does not enter the emanation (${JSON.stringify(step?.result ?? null)})`);
      const slam = await ctx.itemId(zombi.id, "slam");
      const blocked = await ctx.engine("barrier", { attackerId: zombi.id, targetId: fighter.id, itemId: slam });
      ctx.expect(/Protection/i.test(blocked ?? ""), `it affects nothing inside (${blocked ?? "nothing"})`);
      const reasonsOther = await ctx.engine("barrier", { attackerId: cleric.id, targetId: fighter.id, itemId: await ctx.itemId(cleric.id, "mace").catch(() => slam) }).catch(() => null);
      ctx.expect(!reasonsOther, `the Clerc (Humanoid) is not stopped (${reasonsOther ?? "nothing"})`);
      await ctx.call("move-token", { tokenId: fighter.id, x: z0.x - g, y: z0.y, action: "displace" }).catch(err => ctx.log(`move-token: ${err.message}`));
      ctx.restore(() => ctx.call("move-token", { tokenId: fighter.id, x: at.x, y: at.y, action: "displace" }).catch(() => {}));
      await pause(2500);
      const after = (await added(fighter)).find(e => /Protection/i.test(e.name ?? ""));
      ctx.expect(!after, "the Guerrier moves next to the Zombi: the emanation drops");
    });

    await part("poussière", async () => {
      await place(4, 1);
      const dust = await fresh(fighter, `${DMG}dmgDustOfDisappe`);
      await use(fighter, dust, "OVcWAXY5IJGdKSqw", [], { area: { shape: "circle", x: at.x + g / 2, y: at.y + g / 2, radius: 2 * g } });
      const inv = async t => (await added(t)).find(e => (e.statuses ?? []).includes("invisible"));
      const [f, c, z] = [await inv(fighter), await inv(cleric), await inv(zombi)];
      ctx.expect(!!f && !!c, `Poussière de disparition: the Guerrier and the Clerc Invisible (${!!f} / ${!!c})`);
      ctx.expect(!z, "not the Zombi, 6 m away");
      const d = [secs(f), secs(c)];
      ctx.expect((d[0] === d[1]) && (d[0] >= 120) && (d[0] <= 480) && (d[0] % 60 === 0), `same duration, 2d4 minutes (${d.join(" / ")} s)`);
    });

    await part("huile", async () => {
      await place(4);
      const oil = await fresh(fighter, `${DMG}dmgOilOfSlipperi`);
      await use(fighter, oil, "dgp4czAiBiwgDJ2X", [fighter.id], {});
      const fx = await added(fighter);
      if ( process.env.DETAIL ) ctx.log(JSON.stringify(fx.map(e => ({ name: e.name, duration: e.duration, origin: e.origin }))));
      const fom = fx.find(e => /Freedom|Liberté|Unrestricted|entrave/i.test(e.name ?? "") || /FreedomofM/.test(e.origin ?? ""));
      ctx.expect(secs(fom) === 28800, `Huile d'insaisissabilité: Liberté de mouvement 8 hours (${fom?.name ?? "none"}, ${secs(fom) ?? JSON.stringify(fom?.duration)} s)`);
      const listRegions = async () => (await ctx.call("list-scene-objects", { types: ["Region"] }).catch(() => null))?.objects?.Region ?? [];
      const regions0 = new Set((await listRegions()).map(r => r.id ?? r._id));
      const now = (await ctx.engine("advanceTime", { seconds: 0 })).worldTime;
      await use(fighter, oil, "IQsAg45adQPcbS86", [], { area: { shape: "rectangle", x: at.x + 2 * g, y: at.y - g, width: 2 * g, height: 2 * g } });
      const regions = (await listRegions()).filter(r => !regions0.has(r.id ?? r._id));
      for ( const r of regions ) ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: r.id ?? r._id }).catch(() => {}));
      if ( process.env.DETAIL ) for ( const r of regions ) ctx.log(JSON.stringify((await ctx.call("get-scene-object", { type: "Region", objectId: r.id ?? r._id })).data?.flags ?? {}));
      const grease = regions.find(r => /Grease|Graisse|Slipperiness/i.test(r.name ?? ""));
      const expires = grease ? (await ctx.call("get-scene-object", { type: "Region", objectId: grease.id ?? grease._id })).data?.flags?.[MODULE_ID]?.expiresAt : null;
      ctx.expect(Number.isFinite(expires) && (Math.abs(expires - now - 28800) <= 60), `Graisse on the ground: 8 hours (${grease?.name ?? "no area"}, ends in ${Number.isFinite(expires) ? expires - now : "?"} s)`);
    });

    await part("dynamite", async () => {
      const stick = await fresh(fighter, `${DMG}dmgDynamiteStick`);
      const f = (await data(stick, ["system.activities.4aJqDXopO4psnUXg.damage.parts"]))?.["system.activities.4aJqDXopO4psnUXg.damage.parts"];
      const formula = f?.[0]?.custom?.formula;
      ctx.expect(formula === "(2 + @scaling)d6", `Liasse de dynamite: one stick deals 3d6 (@scaling = 1) — ${formula}`);
    });
  }
};
