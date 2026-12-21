/**
 * Issue #372, §727 — Buck's Discord report « Psychic Blades not working » (Soulknife rogue, Player's Handbook premium content). The
 * Player's Handbook 3.0.0 item is a weapon (`psychic-blade`: Simple Melee, Finesse, Thrown 60/120, mastery Vex, no base weapon) with
 * two activities, Attack (Action) and Bonus Attack. The Core's content gives it `ownMastery` (Vex without Weapon Mastery, applied
 * without a question: the user's decision of 2026-12-16) and `vanishes` (a throw spends nothing and leaves nothing).
 * Rogue (level 5 for the test; the Fighter next to the Bandit for Sneak Attack; Bandit at 300 HP):
 *  0. the item is read and logged, and the Rogue's masteries and the blade's mastery options;
 *  1. a melee hit: Sneak Attack added, the attack uses Vex, the Rogue carries the Vex mark against the Bandit, and its next attack
 *     against it has Advantage; opposite: a Dagger (not one of the Rogue's two masteries) attacks with no mastery;
 *  2. two thrown attacks in a row from 20 ft, Loot & Trade's thrown weapons off then on: the blade is never spent (quantity 1 after
 *     each, never reset by the scenario), nothing on the ground nor in the target; opposite: an ordinary Javelin thrown is still
 *     spent (one unit less) and, with Loot & Trade on, lands (on the ground or lodged in the target);
 *  3. on the player's client (« claude player », the Wizard, who has no Weapon Mastery at all): two thrown attack rolls in a row with
 *     the blade — the hook runs on the client that rolls: quantity still 1, and both attacks use Vex.
 * Restores level, positions, HP, settings, quantities, items lent.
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

/** On the player's page: two thrown attack rolls in a row with the blade (dnd5e `rollAttack`, on this client), then what is left. */
const PLAYER_THROWS = `
  if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene)?.view(); await new Promise(r => setTimeout(r, 3000)); }
  const tok = canvas.tokens.get(args.token);
  const item = tok?.actor?.items.get(args.item);
  if ( !item ) return { error: "no blade" };
  if ( !item.isOwner ) return { error: "not owner" };
  canvas.tokens.get(args.target)?.setTarget(true, { releaseOthers: true });
  const activity = item.system.activities.get(args.activity);
  const out = { user: game.user.name, quantities: [], masteries: [] };
  for ( let n = 0; n < 2; n++ ) {
    const before = game.messages.contents.length;
    await activity.rollAttack({ attackMode: "thrown" }, { configure: false }, {});
    await new Promise(r => setTimeout(r, 1500));
    const m = game.messages.contents.slice(before).find(x => x.type === "attack");
    out.quantities.push(tok.actor.items.get(args.item)?.system.quantity ?? null);
    out.masteries.push(m?.system?.mastery ?? null);
  }
  canvas.tokens.get(args.target)?.setTarget(false);
  return out;`;

export default {
  name: "buck-lames-psychiques — Psychic Blade (Soulknife): Sneak Attack, Vex without Weapon Mastery, the thrown blade vanishes (#372)",
  players: true,

  async run(ctx) {
    const { tokens, sceneId } = await ctx.scene();
    const need = ["Roublard", "Bandit", "Guerrier", "Magicien"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} needed: not applicable`); return; }

    const found = (await ctx.call("run-script", { code: FIND_SCRIPT, waitMs: 20000 }))?.result ?? null;
    if ( !ctx.expect(!!found, "the Player's Handbook has a Psychic Blade item") ) return;
    ctx.log(`PHB item: ${JSON.stringify(found)}`);
    const lootOn = (await ctx.call("run-script", { code: `return !!game.modules.get("darsh-loot")?.active;` }))?.result === true;
    ctx.log(`Loot & Trade active: ${lootOn}`);

    const rogue = await ctx.token("Roublard");
    const bandit = await ctx.token("Bandit");
    const fighter = await ctx.token("Guerrier");
    const mage = await ctx.token("Magicien");
    const grid = await ctx.gridSize();
    const homes = new Map();
    for ( const t of [rogue, bandit, fighter, mage] ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });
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
    /** Removes the Vex marks the Rogue carries (left by an earlier part). */
    const clearMarks = () => ctx.call("run-script", { code: `const a = canvas.tokens.get(${JSON.stringify(rogue.id)})?.actor;
      const ids = a?.effects.filter(e => e.getFlag("${MODULE_ID}", "mastery")).map(e => e.id) ?? [];
      if ( ids.length ) await a.deleteEmbeddedDocuments("ActiveEffect", ids); return ids.length;` });
    ctx.restore(() => clearMarks().catch(() => {}));

    const actor = await ctx.call("get-actor", { actorId: rogue.actorId });
    const cls = (actor.items ?? []).find(i => (i.type === "class") && (i.system?.identifier === "rogue"));
    if ( !ctx.expect(!!cls, "the Rogue has its class") ) return;
    const setLevel = n => ctx.call("upsert-actor-item", { actorId: rogue.actorId, itemData: { "system.levels": n }, match: { path: "_id", value: cls._id } });
    ctx.restore(() => setLevel(cls.system.levels).catch(() => {}));
    await setLevel(5);
    await ctx.freeHands(rogue);
    const blades = await ctx.ensureItem(rogue, found.uuid);
    const itemOf = async (token, id) => (await ctx.call("run-script", { code: `const i = canvas.tokens.get(${JSON.stringify(token.id)})?.actor?.items.get(${JSON.stringify(id)});
      return i ? { quantity: i.system.quantity } : null;` }))?.result ?? null;
    const setQuantity = (token, id, q) => ctx.call("run-script", { code: `await canvas.tokens.get(${JSON.stringify(token.id)})?.actor?.items.get(${JSON.stringify(id)})?.update({ "system.quantity": ${q} }); return true;` });

    const attack = found.activities.find(a => (a.type === "attack") && (a.activation === "action"));
    if ( !ctx.expect(!!attack, "the blade has an Attack activity (Action)") ) return;
    const prof = (await ctx.call("run-script", { code: `const a = canvas.tokens.get(${JSON.stringify(rogue.id)})?.actor;
      const i = a?.items.get(${JSON.stringify(blades)});
      return { masteries: Array.from(a?.system.traits.weaponProf.mastery?.value ?? []), options: i?.system.masteryOptions ?? null,
        modes: (i?.system.attackModes ?? []).map(m => m.value) };` }))?.result;
    ctx.log(`Rogue: weapon masteries=${JSON.stringify(prof?.masteries)}; blade: masteryOptions=${JSON.stringify(prof?.options)}, attack modes=${JSON.stringify(prof?.modes)}`);

    /** The attack message's mode, mastery and advantage mode, read on the GM's client. */
    const attackInfo = async m => (m ? (await ctx.call("run-script", { code: `const m = game.messages.get(${JSON.stringify(m.id)});
      return m ? { mode: m.system?.mode ?? m.rolls?.[0]?.options?.attackMode ?? null, mastery: m.system?.mastery ?? null,
        advantageMode: m.rolls?.[0]?.options?.advantageMode ?? null,
        reasons: (m.getFlag("${MODULE_ID}", "modifiers")?.advantage ?? []).map(r => r.who + "." + r.key) } : null;` }))?.result : null);

    /** One attack of `itemId` against the Bandit: its result for the Bandit, and its messages. */
    const strike = async (itemId, activityId, usageConfig={}) => {
      await ctx.call("update-actor", { actorId: rogue.actorId, actorData: { [`flags.${MODULE_ID}.-=sneakAttack`]: null } }).catch(() => {});
      const since = await ctx.lastMessageId();
      const u = await ctx.use({ tokenId: rogue.id, itemId, ...(activityId ? { activityId } : { activityType: "attack" }), targetTokenIds: [bandit.id], usageConfig });
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(1500);
      const msgs = await ctx.messagesSince(since);
      return { target: r?.targets?.find(x => x.name === bandit.name) ?? null,
        attack: msgs.find(m => m.type === "attack") ?? null, damage: msgs.find(m => m.type === "damage") ?? null };
    };
    /** Attacks until a hit (10 tries). */
    const hitWith = async (...args) => {
      for ( let n = 0; n < 10; n++ ) {
        await tough();
        const s = await strike(...args);
        if ( s.target?.hit ) return s;
        if ( !s.target ) return null;
      }
      return null;
    };

    // 1. Melee: Sneak Attack, Vex, the mark, Advantage on the next attack; opposite: the Dagger.
    await place(bandit, r0.x + grid, r0.y);
    await place(fighter, r0.x + 2 * grid, r0.y);
    await clearMarks();
    const res = await hitWith(blades, attack.id);
    if ( ctx.expect(!!res, "melee: the attack resolves and hits (10 tries at most)") ) {
      const info = await attackInfo(res.attack);
      const sneak = res.damage?.flags?.[MODULE_ID]?.sneak ?? null;
      ctx.log(`melee: mastery=${info?.mastery ?? "none"}, damage=${(res.damage?.rolls ?? []).map(r => r.formula).join(" | ") || "none"}, sneak dice=${sneak?.dice ?? "none"}`);
      ctx.expect(!!sneak?.dice, "melee: Sneak Attack added (Finesse weapon, the Fighter next to the Bandit)");
      ctx.expect(info?.mastery === "vex", `melee: the attack uses Vex, as the Player's Handbook allows without Weapon Mastery (${info?.mastery ?? "none"})`);
      const marks = (await ctx.call("run-script", { code: `return canvas.tokens.get(${JSON.stringify(rogue.id)})?.actor?.effects
        .map(e => e.getFlag("${MODULE_ID}", "mastery")).filter(Boolean).map(m => ({ kind: m.kind, target: m.target })) ?? [];` }))?.result ?? [];
      ctx.expect(marks.some(m => m.kind === "vex"), `melee: the Rogue carries the Vex mark against the Bandit (${JSON.stringify(marks)})`);
      await tough();
      const next = await strike(blades, attack.id);
      const ni = await attackInfo(next.attack);
      ctx.log(`next attack: advantageMode=${ni?.advantageMode}, reasons=${JSON.stringify(ni?.reasons)}`);
      ctx.expect(ni?.advantageMode === 1, `the Rogue's next attack against the Bandit has Advantage (mode ${ni?.advantageMode})`);
    }
    await clearMarks();
    const dagger = await ctx.ensureItem(rogue, "Compendium.dnd5e.equipment24.Item.phbwepDagger0000");
    await tough();
    const d = await strike(dagger, null);
    const di = await attackInfo(d.attack);
    ctx.expect(!!d.attack && !di?.mastery, `opposite: a Dagger (not among the Rogue's masteries) attacks with no mastery (${di?.mastery ?? "none"})`);
    await clearMarks();

    // 2. Thrown from 20 ft, twice in a row: the blade vanishes. Opposite: an ordinary Javelin.
    const regionIds = async () => (await ctx.call("run-script", { code: `return canvas.scene.regions.map(r => r.id);` }))?.result ?? [];
    const lodgedIds = async identifier => (await ctx.call("run-script", { code: `return canvas.tokens.get(${JSON.stringify(bandit.id)})?.actor?.items
      .filter(i => i.system.identifier === ${JSON.stringify(identifier)}).map(i => i.id) ?? [];` }))?.result ?? [];
    const tidy = async (before, identifier) => {
      const extra = (await regionIds()).filter(id => !before.includes(id));
      if ( extra.length ) await ctx.call("run-script", { code: `await canvas.scene.deleteEmbeddedDocuments("Region", ${JSON.stringify(extra)});` });
      const lodged = await lodgedIds(identifier);
      if ( lodged.length ) await ctx.call("run-script", { code: `await canvas.tokens.get(${JSON.stringify(bandit.id)}).actor.deleteEmbeddedDocuments("Item", ${JSON.stringify(lodged)});` });
    };
    ctx.restore(() => setQuantity(rogue, blades, 1).catch(() => {}));
    await place(bandit, r0.x + 4 * grid, r0.y);
    await place(fighter, r0.x + 5 * grid, r0.y);
    const throwOnce = async (itemId, activityId, label, identifier) => {
      const before = await regionIds();
      await tough();
      const s = await strike(itemId, activityId, { attackMode: "thrown" });
      await pause(1000);
      const info = await attackInfo(s.attack);
      const q = (await itemOf(rogue, itemId))?.quantity ?? null;
      const piles = (await regionIds()).filter(id => !before.includes(id)).length;
      const lodged = (await lodgedIds(identifier)).length;
      ctx.log(`${label}: mode=${info?.mode ?? "-"}, hit=${s.target?.hit ?? "?"}, quantity after=${q ?? "gone"}, new regions=${piles}, copies in the Bandit=${lodged}`);
      ctx.expect(info?.mode === "thrown", `${label}: the attack is thrown`);
      await tidy(before, identifier);
      return { q, piles, lodged, hit: s.target?.hit };
    };
    for ( const loot of lootOn ? [false, true] : [false] ) {
      const label = `blade thrown, Loot & Trade's thrown weapons ${lootOn ? (loot ? "on" : "off") : "absent"}`;
      if ( lootOn ) {
        const r = await ctx.engine("foreignSetting", { namespace: "darsh-loot", key: "thrownWeapons", value: loot });
        ctx.restore(() => ctx.engine("foreignSetting", { namespace: "darsh-loot", key: "thrownWeapons", value: r.before }));
      }
      for ( const n of [1, 2] ) {
        const t = await throwOnce(blades, attack.id, `${label}, throw ${n}`, found.identifier);
        ctx.expect(t.q === 1, `${label}, throw ${n}: the blade is not spent (quantity ${t.q ?? "gone"})`);
        ctx.expect(!t.piles && !t.lodged, `${label}, throw ${n}: no blade left on the ground or in the target (${t.piles} pile(s), ${t.lodged} lodged)`);
      }
    }
    const javelin = await ctx.ensureItem(rogue, "Compendium.dnd5e.equipment24.Item.phbwepJavelin000");
    const jq0 = (await itemOf(rogue, javelin))?.quantity ?? 1;
    ctx.restore(() => setQuantity(rogue, javelin, jq0).catch(() => {}));
    await setQuantity(rogue, javelin, 5);
    if ( lootOn ) await ctx.engine("foreignSetting", { namespace: "darsh-loot", key: "thrownWeapons", value: true });
    const j = await throwOnce(javelin, null, "opposite: a Javelin thrown", "javelin");
    ctx.expect(j.q === 4, `opposite: the Javelin is spent (5 → ${j.q ?? "gone"})`);
    if ( lootOn ) ctx.expect((j.piles + j.lodged) === 1, `opposite: with Loot & Trade on, the Javelin lands (${j.piles} pile(s), ${j.lodged} lodged)`);

    // 3. On the player's client: the Wizard (no Weapon Mastery) throws the blade twice.
    const mageBlade = await ctx.ensureItem(mage, found.uuid);
    ctx.restore(() => setQuantity(mage, mageBlade, 1).catch(() => {}));
    await place(mage, r0.x, r0.y + grid);
    await tough();
    const masteriesOfMage = (await ctx.call("run-script", { code: `return Array.from(canvas.tokens.get(${JSON.stringify(mage.id)})?.actor?.system.traits.weaponProf.mastery?.value ?? []);` }))?.result ?? [];
    const p = await ctx.asPlayer(PLAYER_THROWS, { scene: sceneId, token: mage.id, item: mageBlade, activity: attack.id, target: bandit.id });
    ctx.log(`player side: Wizard's masteries=${JSON.stringify(masteriesOfMage)}; ${JSON.stringify(p)}`);
    ctx.expect(!!p && !p.error && (p.user !== "claude mj"), `player side: the rolls are made on the player's client (${p?.user ?? p?.error ?? "?"})`);
    ctx.expect(JSON.stringify(p?.quantities) === "[1,1]", `player side: two throws in a row, the blade is never spent (${JSON.stringify(p?.quantities)})`);
    ctx.expect(JSON.stringify(p?.masteries) === '["vex","vex"]', `player side: both attacks use Vex without Weapon Mastery (${JSON.stringify(p?.masteries)})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
