/**
 * Attack spec ATK-06, ATK-17, ATK-23, ATK-33, ATK-40, ATK-45, ATK-77, ATK-110, ATK-124 (§16.46, §135, §142, issue #42): the attack roll
 * and what the engine adds to it or refuses before it. "Arène des refus" (`node tools/arene-refus.mjs`), `refusalMode` "window",
 * automatic rolls off (`autoUsage`) except for the rows step; no combat. The Mannequin des refus is moved next to the Guerrier des refus.
 *  1. ATK-06: the greatsword rolled with no target: the roll card is there, nothing is resolved, no modifier. ATK-40: at the Mannequin,
 *     it is resolved; total minus the kept d20 is dnd5e's own to-hit, with no Advantage; the Mannequin Restrained: Advantage, and the
 *     card says why ("target.restrained").
 *  2. ATK-45: Blade Ward on the Mannequin: the roll at it carries "-1d4"; the Cible lointaine (moved next to him) first and the
 *     Mannequin second, none (the first target only).
 *  3. ATK-77: the shortbow at the Cible lointaine (155 ft) with the Mannequin next to him: long range and close combat give
 *     Disadvantage; Sharpshooter lent: neither.
 *  4. ATK-17: the shortbow used at the Cible lointaine: no window, a usage card, the long-range notice; used again: no new notice.
 *     Engine differs: the first attack is told twice (at the use, then at its roll: the notice's key holds the attack mode), held by
 *     tests/attack-spec-guards.test.mjs; the count is logged, not held here.
 *  5. ATK-33: his arrows at 0: the use opens the window (given up, no card); arrows back: no window. A shortbow lent to the Mannequin
 *     (played by the GM, no arrows): no window.
 *  6. ATK-124: a rigged d20 of 2 misses the Mannequin: no question, missed; Boon of Combat Prowess lent: the question "hit instead"
 *     opens, accepted, the target is hit.
 *  7. ATK-110: `chatRows` on, automatic rolls, the greatsword at the Mannequin and the Cible lointaine moved next to him, d20 forced
 *     to 20 then to 2: one row per target, hit and missed alike; `chatRows` off: no rows.
 *  8. ATK-23: the Mage des refus's Fire Bolt at the Mannequin three squares away: in sight, not blind; a wall between: blind, and the
 *     click opens the window (given up). The Darkness edge part is `vision-tenebres` (step 2 ter).
 * Settings, positions, statuses, quantities, lent items, the wall and the Blade Ward effect are put back.
 */
const MODULE_ID = "dnd5e-combat";
const PHB = "Compendium.dnd-players-handbook";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "attack spec — the attack roll, declared bonuses, long range, ammunition, Peerless Aim, rows and line of sight",
  scene: "Arène des refus",

  async run(ctx) {
    const fighter = await ctx.token("Guerrier des refus");
    const dummy = await ctx.token("Mannequin des refus");
    const far = await ctx.token("Cible lointaine des refus");
    const mage = await ctx.token("Mage des refus");
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const setting = async (key, value) => {
      const before = (await ctx.engine("setting", { key }))?.now;
      ctx.restore(() => ctx.engine("setting", { key, value: before }));
      await ctx.engine("setting", { key, value });
    };
    for ( const [key, value] of [["refusalMode", "window"], ["autoUsage", false], ["savageAttackerMode", "auto"], ["sneakAttackMode", "auto"],
      ["heroicInspiration", "off"], ["successAtCost", false], ["chatRows", false]] ) await setting(key, value);
    const grid = await ctx.gridSize();
    const home = { fighter: await ctx.position(fighter), dummy: await ctx.position(dummy), far: await ctx.position(far) };
    const place = (token, x, y) => ctx.call("move-token", { tokenId: token.id, x, y, elevation: 0 });
    for ( const [token, at] of [[fighter, home.fighter], [dummy, home.dummy], [far, home.far]] ) ctx.restore(() => place(token, at.x, at.y).catch(() => {}));
    await place(dummy, home.fighter.x + grid, home.fighter.y);
    await pause(1200);
    const legality = async (name, ms=5000) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 1000 }).catch(() => null);
        const d = (r?.windows ?? []).find(w => (w.title ?? "").endsWith(` — ${name}`) && (w.buttons ?? []).some(b => ["go", "cancel"].includes(b.action)));
        if ( d ) return d;
      }
      return null;
    };
    ctx.restore(async () => { for ( const n of [fighter.name, dummy.name, mage.name] ) { const d = await legality(n, 300); if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "cancel" }).catch(() => {}); } });
    const textOf = d => [d?.title, d?.content, d?.text].filter(Boolean).join(" ");

    const greatsword = await ctx.itemId(fighter.id, "greatsword").catch(() => null);
    const shortbow = await ctx.itemId(fighter.id, "shortbow").catch(() => null);
    const arrows = await ctx.itemId(fighter.id, "arrows").catch(() => null);
    if ( !ctx.expect(!!greatsword && !!shortbow && !!arrows, "the Guerrier has a greatsword, a shortbow and arrows") ) return;

    /** Rolls the attack of `itemId` (no usage card) at `targets`, as the sheet's attack button; returns the roll card read back. */
    const roll = async (token, itemId, targets, { wait=true }={}) => {
      const since = await ctx.lastMessageId();
      await script(`for ( const t of Array.from(game.user.targets) ) t.setTarget(false, { releaseOthers: false });
        args.targets.forEach(id => canvas.tokens.get(id).setTarget(true, { releaseOthers: false, groupSelection: true }));
        const activity = canvas.tokens.get(args.t).actor.items.get(args.i).system.activities.find(a => a.type === "attack");
        activity.rollAttack({}, { configure: false }); return true;`, { t: token.id, i: itemId, targets: targets.map(t => t.id) });
      let card = null;
      for ( const stop = Date.now() + 8000; !card && (Date.now() < stop); await pause(400) ) card = (await ctx.messagesSince(since)).find(m => m.type === "attack");
      if ( !card ) return null;
      let resolution = null;
      for ( const stop = Date.now() + (wait && targets.length ? 8000 : 2500); !resolution && (Date.now() < stop); await pause(500) ) resolution = await ctx.resolution(card.id);
      const read = await script(`const m = game.messages.get(args.m); const r = m.rolls[0]; const a = m.getAssociatedActivity?.();
        return { total: r.total, d20: r.d20?.total ?? null, advantage: !!r.hasAdvantage, toHit: a?.labels?.toHit ?? null,
          flags: m.flags[args.module] ?? {} };`, { m: card.id, module: MODULE_ID });
      return { id: card.id, resolution, ...read };
    };

    // 1. ATK-06 and ATK-40.
    let r = await roll(fighter, greatsword, []);
    ctx.expect(!!r && !r.resolution && !r.flags.modifiers && !r.flags.bonuses, `ATK-06: no target: a plain roll, nothing resolved (card ${!!r}, resolution ${!!r?.resolution})`);
    r = await roll(fighter, greatsword, [dummy]);
    ctx.expect(!!r?.resolution, `ATK-40: at the Mannequin, the roll is resolved (${r?.resolution?.step})`);
    ctx.expect((r?.total - r?.d20) === Number(r?.toHit) && !r?.advantage,
      `ATK-40: total ${r?.total} − d20 ${r?.d20} = dnd5e's to-hit ${r?.toHit}, no Advantage`);
    await ctx.call("set-status", { tokenId: dummy.id, statusId: "restrained", active: true });
    ctx.restore(() => ctx.call("set-status", { tokenId: dummy.id, statusId: "restrained", active: false }).catch(() => {}));
    await pause(800);
    r = await roll(fighter, greatsword, [dummy]);
    const why = r?.flags?.modifiers?.advantage ?? [];
    ctx.expect(!!r?.advantage && why.some(w => (w.who === "target") && (w.key === "restrained")), `ATK-40: the Mannequin Restrained: Advantage added, and why (${JSON.stringify(why)})`);
    await ctx.call("set-status", { tokenId: dummy.id, statusId: "restrained", active: false });
    await pause(800);

    // 2. ATK-45: Blade Ward's -1d4, for the first target.
    const ward = await ctx.ensureItem(dummy, `${PHB}.spells.Item.phbsplBladeWard0`, { system: { method: "atwill" } });
    ctx.restore(() => ctx.removeEffectsFrom(dummy, "blade-ward").catch(() => {}));
    const warded = await ctx.use({ tokenId: dummy.id, itemId: ward });
    await pause(2500);
    ctx.expect(!!warded?.used && (await ctx.effectsFrom(dummy, "blade-ward")).length > 0, "ATK-45: Blade Ward cast on the Mannequin");
    r = await roll(fighter, greatsword, [dummy]);
    ctx.expect((r?.flags?.bonuses ?? []).some(b => b.formula === "-1d4"), `ATK-45: at the Mannequin: "-1d4" (${JSON.stringify(r?.flags?.bonuses ?? null)})`);
    await place(far, home.fighter.x + grid, home.fighter.y + grid);
    await pause(1000);
    r = await roll(fighter, greatsword, [far, dummy]);
    ctx.expect(!(r?.flags?.bonuses ?? []).length, `ATK-45: the Cible lointaine first, the Mannequin second: nothing added (${JSON.stringify(r?.flags?.bonuses ?? null)})`);
    await ctx.removeEffectsFrom(dummy, "blade-ward");
    await place(far, home.far.x, home.far.y);
    await pause(800);

    // 3. ATK-77: long range and close combat, then Sharpshooter.
    const reasons = async () => (await ctx.engine("attackReasons", { attackerId: fighter.id, targetId: far.id, itemId: shortbow }))?.disadvantage ?? [];
    const plain = await reasons();
    ctx.expect(plain.includes("situation.longRange") && plain.includes("situation.closeCombat"), `ATK-77: 155 ft, the Mannequin next to him: long range and close combat (${plain.join(", ")})`);
    await ctx.ensureItem(fighter, `${PHB}.feats.Item.phbftSharpshoote`);
    await pause(800);
    const sharp = await reasons();
    ctx.expect(!sharp.includes("situation.longRange") && !sharp.includes("situation.closeCombat"), `ATK-77: Sharpshooter: neither (${sharp.join(", ") || "none"})`);

    // 4. ATK-17: long range is not refused; told, then not again.
    await script(`globalThis.__atkNotes = []; globalThis.__atkInfo ??= ui.notifications.info;
      ui.notifications.info = function(message, options) { globalThis.__atkNotes.push(String(message)); return globalThis.__atkInfo.call(this, message, options); }; return true;`);
    ctx.restore(() => script(`if ( globalThis.__atkInfo ) ui.notifications.info = globalThis.__atkInfo; delete globalThis.__atkInfo; return true;`));
    const useBow = async (token, itemId, target) => {
      const since = await ctx.lastMessageId();
      await script(`canvas.tokens.get(args.target).setTarget(true, { releaseOthers: true });
        canvas.tokens.get(args.t).actor.items.get(args.i).system.activities.find(a => a.type === "attack").use({}, { configure: false }); return true;`,
        { t: token.id, i: itemId, target: target.id });
      const d = await legality(token.name, 4000);
      if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "cancel" });
      await pause(2000);
      const made = await ctx.messagesSince(since);
      return { asked: !!d, text: textOf(d), types: made.map(m => m.type ?? "?"), card: made.find(m => m.type === "usage") ?? null };
    };
    const notes = async () => (await script(`return globalThis.__atkNotes ?? [];`)).filter(n => /long range|portée longue/i.test(n));
    let u = await useBow(fighter, shortbow, far);
    const allNotes = await script("return globalThis.__atkNotes ?? [];");
    ctx.log(`  notices: ${JSON.stringify(allNotes)}; cards since: ${u.types.join(", ")}`);
    const told = (await notes()).length;
    ctx.expect(!u.asked && !!u.card && (told >= 1), `ATK-17: long range: no window, a card, the notice (window ${u.asked}, card ${!!u.card}, ${told} notice(s))`);
    u = await useBow(fighter, shortbow, far);
    ctx.expect(!u.asked && !!u.card && ((await notes()).length === told), `ATK-17: again: no new notice (${(await notes()).length})`);

    // 5. ATK-33: no ammunition.
    const quantity = await script(`return canvas.tokens.get(args.t).actor.items.get(args.i).system.quantity;`, { t: fighter.id, i: arrows });
    const setArrows = q => script(`await canvas.tokens.get(args.t).actor.items.get(args.i).update({ "system.quantity": args.q }); return true;`, { t: fighter.id, i: arrows, q });
    ctx.restore(() => setArrows(quantity));
    await setArrows(0);
    u = await useBow(fighter, shortbow, far);
    ctx.expect(u.asked && !u.card, `ATK-33: no arrows: the window opens, given up, no card (${u.text.slice(0, 140)})`);
    await setArrows(quantity);
    u = await useBow(fighter, shortbow, far);
    ctx.expect(!u.asked && !!u.card, `ATK-33: arrows back: no window (window ${u.asked}, card ${!!u.card})`);
    const npcBow = await ctx.ensureItem(dummy, `${PHB}.equipment.Item.phbwepShortbow00`);
    u = await useBow(dummy, npcBow, far);
    ctx.expect(!u.asked && !!u.card, `ATK-33: the Mannequin (GM's creature) with a shortbow and no arrows: not checked (window ${u.asked}, card ${!!u.card})`);

    // 6. ATK-124: Peerless Aim on a miss.
    const peerless = async () => {
      const known = ((await ctx.call("list-dialogs", {}))?.windows ?? []).map(w => w.id);
      await ctx.engine("rigD20", { face: 2, count: 1 });
      const pending = roll(fighter, greatsword, [dummy]);
      let d = null;
      for ( const stop = Date.now() + 8000; !d && (Date.now() < stop); ) {
        const w = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: known, waitMs: 1000 }).catch(() => null);
        // The engine's choice window: one button per option (`pick0`, `pick1`…), "Hit instead" among them.
        d = (w?.windows ?? []).find(x => (x.buttons ?? []).some(b => /^pick\d/.test(b.action ?? "") && /hit instead|toucher/i.test(b.label ?? "")));
      }
      const yes = d?.buttons?.find(b => /hit instead|toucher/i.test(b.label ?? ""));
      if ( yes ) await ctx.call("answer-dialog", { id: d.id, button: yes.action });
      const out = await pending;
      let hit = null;
      for ( const stop = Date.now() + 8000; (hit === null) && (Date.now() < stop); await pause(500) ) {
        const t = (await ctx.resolution(out?.id ?? ""))?.targets?.[0];
        if ( t && (typeof t.hit === "boolean") ) hit = t.hit;
      }
      return { asked: !!d, hit, d20: out?.d20 };
    };
    let p = await peerless();
    ctx.expect(!p.asked && (p.hit === false), `ATK-124: a d20 of ${p.d20}, no boon: no question, missed (question ${p.asked}, hit ${p.hit})`);
    const boon = await ctx.ensureItem(fighter, `${PHB}.feats.Item.phbBoonofCombatP`);
    await pause(800);
    p = await peerless();
    ctx.expect(p.asked && (p.hit === true), `ATK-124: Boon of Combat Prowess: "hit instead" asked, accepted, hit (question ${p.asked}, hit ${p.hit})`);

    // The boon would ask again on the misses below.
    const { data: own } = await ctx.call("get-scene-object", { type: "Token", objectId: fighter.id });
    await ctx.call("remove-embedded-item", { documentType: "Actor", id: own.actorId, itemId: boon });

    // 7. ATK-110: one row per target, on a hit (d20 forced to 20) and on a miss (forced to 2); chatCompact fixed, it moves the rows.
    await place(far, home.fighter.x + grid, home.fighter.y + grid);
    await setting("autoUsage", true);
    await setting("chatCompact", true);
    /** Rows (the target list, which the compact card moves out of its rows block) and text lines on the cards this attack made. */
    const rowsOf = async (on, face) => {
      await ctx.engine("setting", { key: "chatRows", value: on });
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { face, count: 1 });
      const used = await ctx.use({ tokenId: fighter.id, itemId: greatsword, activityType: "attack", targetTokenIds: [dummy.id, far.id] });
      await ctx.settle(used.usageMessageId).catch(() => null);
      await pause(1500);
      // The rows are drawn once the verdict is out: looked for a few seconds (none are expected with the setting off).
      let seen = {};
      for ( const stop = Date.now() + (on ? 10000 : 2000); Date.now() < stop; await pause(1000) ) {
        const ids = (await ctx.messagesSince(since)).map(m => m.id);
        seen = await script(`return Object.fromEntries(args.ids.map(id => {
          const card = document.querySelector('#chat .chat-message[data-message-id="' + id + '"]');
          return [id, { rows: card?.querySelectorAll('.midi-qol-hits-display li').length ?? 0, lines: card?.querySelectorAll('.dnd5e-combat-result > p').length ?? 0 }];
        }));`, { ids }) ?? {};
        if ( on && Object.values(seen).some(n => n.rows > 0) ) break;
      }
      ctx.log(`  chatRows ${on}, d20 ${face}: ${JSON.stringify(seen)}, step ${(await ctx.resolution(used.usageMessageId))?.step}, cards ${(await ctx.messagesSince(since)).map(m => m.type).join(", ")}`);
      return Math.max(0, ...Object.values(seen).map(n => n.rows));   // the card that shows them (the usage card, or the last one)
    };
    for ( const [face, what] of [[20, "a hit"], [2, "a miss"]] ) {
      const withRows = await rowsOf(true, face);
      ctx.expect(withRows === 2, `ATK-110: chatRows on, ${what}, two targets: ${withRows} row(s)`);
      const without = await rowsOf(false, face);
      ctx.expect(without === 0, `ATK-110: chatRows off, ${what}: ${without} row(s)`);
    }
    await ctx.engine("setting", { key: "autoUsage", value: false });
    await place(far, home.far.x, home.far.y);

    // 8. ATK-23: line of sight for a ranged spell.
    const bolt = await ctx.ensureItem(mage, `${PHB}.spells.Item.phbsplFireBolt00`, { system: { method: "atwill" } });
    const m = await ctx.position(mage);
    await place(dummy, m.x + (3 * grid), m.y);
    await pause(1000);
    const status = () => script(`const { rangeStatus } = await import("/modules/${MODULE_ID}/scripts/runtime/engine/actions.mjs");
      const token = canvas.scene.tokens.get(args.t); const target = canvas.scene.tokens.get(args.d);
      const activity = token.actor.items.get(args.i).system.activities.find(a => a.type === "attack");
      return rangeStatus(token, target, activity);`, { t: mage.id, d: dummy.id, i: bolt });
    const open = await status();
    ctx.expect(open && !open.out && !open.blind, `ATK-23: in range and in sight: not refused (${JSON.stringify(open)})`);
    const x = Math.round(m.x + (1.5 * grid) + (grid / 2));
    const created = await ctx.call("create-walls", { walls: [{ c: [x, m.y - grid, x, m.y + (2 * grid)] }] });
    const wallId = (created?.walls ?? []).map(w => w.id ?? w._id).find(Boolean);
    if ( !ctx.expect(!!wallId, "a wall between the Mage and the Mannequin") ) return;
    ctx.restore(() => ctx.call("delete-scene-object", { type: "Wall", objectId: wallId }).catch(() => {}));
    await pause(1000);
    const walled = await status();
    ctx.expect(walled && !walled.out && walled.blind, `ATK-23: a wall between: out of sight (${JSON.stringify(walled)})`);
    const since = await ctx.lastMessageId();
    await script(`const { engage } = await import("/modules/${MODULE_ID}/scripts/runtime/engine/actions.mjs");
      const token = canvas.scene.tokens.get(args.t); const target = canvas.scene.tokens.get(args.d);
      engage(token, target, token.actor.items.get(args.i).system.activities.find(a => a.type === "attack"), { fast: true }); return true;`,
      { t: mage.id, d: dummy.id, i: bolt });
    const d = await legality(mage.name);
    ctx.expect(!!d, `ATK-23: the click opens the window (${textOf(d).slice(0, 140)})`);
    if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "cancel" });
    await pause(1500);
    ctx.expect(!(await ctx.messagesSince(since)).some(m2 => m2.type === "usage"), "ATK-23: given up, no Fire Bolt card");
  }
};
