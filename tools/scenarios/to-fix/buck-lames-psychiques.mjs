/**
 * Buck's Discord report « Psychic Blades not working » (2026-12-03, Soulknife rogue, Player's Handbook premium module): the blades
 * « act as physical weapons and are removed from inventory like a thrown weapon », Vex is not applied, Sneak Attack and Cunning
 * Strike should trigger. The Player's Handbook 3.0.0 item is a weapon (`psychic-blade`: Simple Melee, Finesse, Thrown 60/120, mastery
 * Vex, no base weapon) with two activities, Attack (Action) and Bonus Attack. Repro on the Rogue (level 5 for the test, the Fighter
 * next to the Bandit for Sneak Attack, Bandit at 300 HP):
 *  0. the item is read and logged (type, properties, mastery, activities), and the Rogue's masteries and the blade's mastery options;
 *  1. a melee hit: Sneak Attack added; Vex expected on the attack, as the Player's Handbook text allows it without Weapon Mastery;
 *  2. a thrown attack from 20 ft, Loot & Trade's thrown weapons off then on: the blade must vanish — not spent (dnd5e takes one unit
 *     of any thrown weapon without the Returning property), not dropped on the ground nor lodged in the target (Loot & Trade).
 * Written before a fix (expected failures: Vex, the spent blade, the blade on the ground). Restores level, positions, HP, settings.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Finds the Psychic Blade item in the Player's Handbook packs and sums up its data (run by `run-script` on the GM's client). */
const FIND_SCRIPT = `
  for ( const pack of game.packs.filter(p => (p.metadata.packageName === "dnd-players-handbook") && (p.documentName === "Item")) ) {
    const index = await pack.getIndex({ fields: ["system.identifier", "type"] });
    const entry = index.find(e => ["psychic-blade", "psychic-blades"].includes(e.system?.identifier) || /^psychic blades?$/i.test(e.name));
    if ( !entry ) continue;
    const doc = await pack.getDocument(entry._id);
    const s = doc.system;
    return {
      uuid: doc.uuid, name: doc.name, type: doc.type, identifier: s.identifier, weaponType: s.type?.value ?? null,
      baseItem: s.type?.baseItem ?? null, properties: Array.from(s.properties ?? []), mastery: s.mastery ?? null,
      quantity: s.quantity ?? null, range: s.range ?? null,
      activities: Array.from(s.activities ?? []).map(a => ({ id: a.id, name: a.name, type: a.type,
        activation: a.activation?.type ?? null, attackType: a.attack?.type?.value ?? null, classification: a.attack?.type?.classification ?? null,
        damage: (a.damage?.parts ?? []).map(p => p.formula || ((p.number ?? "") + "d" + (p.denomination ?? "") + (p.bonus ? " + " + p.bonus : ""))) }))
    };
  }
  return null;`;

export default {
  name: "buck-lames-psychiques — Psychic Blade (Soulknife): Sneak Attack, Vex, the thrown blade vanishes",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const need = ["Roublard", "Bandit", "Guerrier"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} needed: not applicable`); return; }

    const found = (await ctx.call("run-script", { code: FIND_SCRIPT, waitMs: 20000 }))?.result ?? null;
    if ( !ctx.expect(!!found, "the Player's Handbook has a Psychic Blade item") ) return;
    ctx.log(`PHB item: ${JSON.stringify(found)}`);
    const lootOn = (await ctx.call("run-script", { code: `return !!game.modules.get("darsh-loot")?.active;` }))?.result === true;
    ctx.log(`Loot & Trade active: ${lootOn}`);

    const rogue = await ctx.token("Roublard");
    const bandit = await ctx.token("Bandit");
    const fighter = await ctx.token("Guerrier");
    const grid = await ctx.gridSize();
    const homes = new Map();
    for ( const t of [rogue, bandit, fighter] ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });
    const r0 = homes.get(rogue.id).pos;
    for ( const name of ["Moine", "Druide", "Rôdeur", "Barde"] ) {
      const t = (await ctx.scene()).tokens.find(x => x.name === name);
      if ( !t ) continue;
      const pos = await ctx.position(t);
      ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: pos.x, y: pos.y, elevation: pos.elevation ?? 0 }).catch(() => {}));
      await ctx.call("move-token", { tokenId: t.id, x: pos.x, y: pos.y + 3 * grid, elevation: pos.elevation ?? 0 });
    }
    const { data: bdata } = await ctx.call("get-scene-object", { type: "Token", objectId: bandit.id });
    const max0 = bdata.delta?.system?.attributes?.hp?.max ?? null;
    ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id,
      data: max0 === null ? { "delta.system.attributes.hp.-=max": null } : { "delta.system.attributes.hp.max": max0 } }).catch(() => {}));
    const tough = () => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id, data: { "delta.system.attributes.hp.max": 300, "delta.system.attributes.hp.value": 300 } });
    const place = async (t, x, y) => { await ctx.call("move-token", { tokenId: t.id, x, y, elevation: 0 }); await pause(600); };
    ctx.restore(async () => {
      for ( const [id, h] of homes ) {
        await ctx.call("move-token", { tokenId: id, x: h.pos.x, y: h.pos.y, elevation: h.pos.elevation ?? 0 }).catch(() => {});
        if ( id !== bandit.id ) await ctx.setHp(tokens.find(x => x.id === id), h.hp).catch(() => {});
      }
    });
    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before })); return r; };
    await setting("sneakAttackMode", "auto");
    await setting("theaterOfMind", false);

    const actor = await ctx.call("get-actor", { actorId: rogue.actorId });
    const cls = (actor.items ?? []).find(i => (i.type === "class") && (i.system?.identifier === "rogue"));
    if ( !ctx.expect(!!cls, "the Rogue has its class") ) return;
    const setLevel = n => ctx.call("upsert-actor-item", { actorId: rogue.actorId, itemData: { "system.levels": n }, match: { path: "_id", value: cls._id } });
    ctx.restore(() => setLevel(cls.system.levels).catch(() => {}));
    await setLevel(5);
    await ctx.freeHands(rogue);
    const blades = await ctx.ensureItem(rogue, found.uuid);
    const onSheet = async () => ((await ctx.call("get-actor", { actorId: rogue.actorId })).items ?? []).find(i => i._id === blades) ?? null;

    const attack = found.activities.find(a => (a.type === "attack") && (a.activation === "action"));
    if ( !ctx.expect(!!attack, "the blade has an Attack activity (Action)") ) return;
    const prof = (await ctx.call("run-script", { code: `const a = canvas.tokens.get(${JSON.stringify(rogue.id)})?.actor;
      const i = a?.items.get(${JSON.stringify(blades)});
      return { masteries: Array.from(a?.system.traits.weaponProf.mastery?.value ?? []), options: i?.system.masteryOptions ?? null,
        modes: (i?.system.attackModes ?? []).map(m => m.value) };` }))?.result;
    ctx.log(`Rogue: weapon masteries=${JSON.stringify(prof?.masteries)}; blade: masteryOptions=${JSON.stringify(prof?.options)}, attack modes=${JSON.stringify(prof?.modes)}`);

    /** The attack message's mode and mastery, read on the GM's client (dnd5e `system.mode` / `system.mastery`). */
    const attackInfo = async m => (m ? (await ctx.call("run-script", { code: `const m = game.messages.get(${JSON.stringify(m.id)});
      return m ? { mode: m.system?.mode ?? m.rolls?.[0]?.options?.attackMode ?? null, mastery: m.system?.mastery ?? null } : null;` }))?.result : null);

    /** Attacks the Bandit with the blade until a hit (10 tries): the attack and damage messages of the hit. */
    const hitWith = async (usageConfig={}) => {
      for ( let n = 0; n < 10; n++ ) {
        await tough();
        await ctx.call("update-actor", { actorId: rogue.actorId, actorData: { [`flags.${MODULE_ID}.-=sneakAttack`]: null } }).catch(() => {});
        const since = await ctx.lastMessageId();
        const u = await ctx.use({ tokenId: rogue.id, itemId: blades, activityId: attack.id, targetTokenIds: [bandit.id], usageConfig });
        const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
        await pause(1500);
        const t = r?.targets?.find(x => x.name === bandit.name);
        const msgs = await ctx.messagesSince(since);
        if ( t?.hit ) return { attack: msgs.find(m => m.type === "attack") ?? null, damage: msgs.find(m => m.type === "damage") ?? null };
        if ( !t ) return null;
      }
      return null;
    };

    // 1. Melee: Sneak Attack and Vex.
    await place(bandit, r0.x + grid, r0.y);
    await place(fighter, r0.x + 2 * grid, r0.y);
    const res = await hitWith();
    if ( ctx.expect(!!res, "melee: the attack resolves and hits (10 tries at most)") ) {
      const mastery = (await attackInfo(res.attack))?.mastery ?? null;
      const sneak = res.damage?.flags?.[MODULE_ID]?.sneak ?? null;
      ctx.log(`melee: mastery=${mastery ?? "none"}, damage=${(res.damage?.rolls ?? []).map(r => r.formula).join(" | ") || "none"}, sneak dice=${sneak?.dice ?? "none"}`);
      ctx.expect(!!sneak?.dice, "melee: Sneak Attack added (Finesse weapon, the Fighter next to the Bandit)");
      ctx.expect(mastery === "vex", `melee: the attack uses Vex, as the Player's Handbook allows without Weapon Mastery (${mastery ?? "none"})`);
    }

    // 2. Thrown from 20 ft: the blade vanishes — neither spent nor left on the ground or in the target.
    const regionIds = async () => (await ctx.call("run-script", { code: `return canvas.scene.regions.map(r => r.id);` }))?.result ?? [];
    const lodgedIds = async () => (await ctx.call("run-script", { code: `return canvas.tokens.get(${JSON.stringify(bandit.id)})?.actor?.items
      .filter(i => i.system.identifier === ${JSON.stringify(found.identifier)}).map(i => i.id) ?? [];` }))?.result ?? [];
    const tidy = async before => {
      const extra = (await regionIds()).filter(id => !before.includes(id));
      if ( extra.length ) await ctx.call("run-script", { code: `await canvas.scene.deleteEmbeddedDocuments("Region", ${JSON.stringify(extra)});` });
      const lodged = await lodgedIds();
      if ( lodged.length ) await ctx.call("run-script", { code: `await canvas.tokens.get(${JSON.stringify(bandit.id)}).actor.deleteEmbeddedDocuments("Item", ${JSON.stringify(lodged)});` });
      await ctx.call("upsert-actor-item", { actorId: rogue.actorId, itemData: { "system.quantity": 1 }, match: { path: "_id", value: blades } }).catch(() => {});
    };
    await place(bandit, r0.x + 4 * grid, r0.y);
    await place(fighter, r0.x + 5 * grid, r0.y);
    for ( const loot of lootOn ? [false, true] : [false] ) {
      const label = `thrown, Loot & Trade's thrown weapons ${lootOn ? (loot ? "on" : "off") : "absent"}`;
      if ( lootOn ) {
        const r = await ctx.engine("foreignSetting", { namespace: "darsh-loot", key: "thrownWeapons", value: loot });
        ctx.restore(() => ctx.engine("foreignSetting", { namespace: "darsh-loot", key: "thrownWeapons", value: r.before }));
      }
      const before = await regionIds();
      await tough();
      const since = await ctx.lastMessageId();
      const u = await ctx.use({ tokenId: rogue.id, itemId: blades, activityId: attack.id, targetTokenIds: [bandit.id], usageConfig: { attackMode: "thrown" } });
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(2500);
      const msg = (await ctx.messagesSince(since)).find(m => m.type === "attack");
      const item = await onSheet();
      const piles = (await regionIds()).filter(id => !before.includes(id)).length;
      const lodged = (await lodgedIds()).length;
      const mode = (await attackInfo(msg))?.mode ?? null;
      ctx.log(`${label}: mode=${mode ?? "-"}, hit=${r?.targets?.[0]?.hit ?? "?"}, quantity after=${item?.system?.quantity ?? "gone"}, new regions=${piles}, copies in the Bandit=${lodged}`);
      ctx.expect(mode === "thrown", `${label}: the attack is thrown`);
      ctx.expect((item?.system?.quantity ?? 0) >= 1, `${label}: the blade is not spent (quantity ${item?.system?.quantity ?? "gone"})`);
      ctx.expect(!piles && !lodged, `${label}: no blade left on the ground or in the target (${piles} pile(s), ${lodged} lodged)`);
      await tidy(before);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
