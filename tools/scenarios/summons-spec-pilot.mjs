/**
 * Summons spec (prive/specs/SUMMONS.md), piloted objects on the GM side, Arène de test. The Clerc commands Spiritual Weapon, the
 * Magicien Bigby's Hand (both lent from the Player's Handbook); the Zombi is the target, the Guerrier the witness. Combat: Clerc 20,
 * Magicien 15, Zombi 10, Guerrier 5.
 *  Round 1, Clerc: the weapon is cast next to the Zombi — its free command is a use, not a move (SUM-42); the attack costs nothing;
 *    a move afterwards needs a new command (SUM-38, SUM-42). The weapon neither provokes nor threatens an Opportunity Attack, the
 *    Guerrier does (SUM-49); it gives no cover, the Guerrier does; it does not flank the Zombi with the Guerrier, the Magicien
 *    does (SUM-50; flanking fixed to "advantage").
 *  Round 1, Magicien: Bigby's Hand moves and strikes on its cast for free (SUM-42).
 *  Round 2, Magicien: the hand's unused command of round 1 does not count — moving it pays the Bonus Action (SUM-41, SUM-38).
 *  Round 2, Clerc: a move of 10 ft pays the Bonus Action once; a second move in the same command is free; a move past 20 ft stops at
 *    20 ft (SUM-43); the attack is free and closes the move (SUM-39); a second attack is refused for want of a Bonus Action (SUM-40).
 *  Then: the hand at 0 Hit Points ends the Magicien's concentration (SUM-51, SUM-87); "Dismiss" from the token menu ends the Clerc's
 *  concentration and the weapon goes (SUM-52).
 * The GM's console: BLFX's own macro for Bigby's Hand (`bigbysHandSummon`) changes the image of a token the core has not drawn yet, a core error
 *  « #updatePadding » (traced 2026-12-22). As many are left out as BLFX images put on a token without a mesh; any other fails the scenario.
 * Fixed: automation level "full", initiative. Restored: combat, positions, Hit Points, effects, summoned tokens, lent spells.
 */
const MODULE_ID = "dnd5e-combat";
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "summons spec — piloted objects: command cost, one move and one use, distance, no opportunity attack, end (SUM-38…52)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const names = ["Clerc", "Magicien", "Zombi", "Guerrier"];
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required: not applicable`); return; }
    const [cleric, mage, zombi, fighter] = await Promise.all(names.map(n => ctx.token(n)));
    const all = [cleric, mage, zombi, fighter];
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 })).result;
    const homes = new Map();
    const effects0 = new Map();
    for ( const t of all ) {
      homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });
      effects0.set(t.id, new Set((await ctx.effects(t)).map(e => e._id ?? e.id)));
    }
    const tokens0 = new Set(tokens.map(t => t.id));
    const level = await ctx.engine("setting", { key: "automationLevel", value: "full" });
    ctx.restore(() => ctx.engine("setting", { key: "automationLevel", value: level.before }));
    ctx.restore(async () => {
      if ( ctx.ownCombat ) await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
      ctx.ownCombat = null;
      // Concentrations first: their end removes the summons.
      await gm(`for ( const id of args.ids ) { const a = canvas.scene.tokens.get(id)?.actor; if ( a?.concentration?.effects?.size ) await a.endConcentration(); }
        return true;`, { ids: [cleric.id, mage.id] }).catch(() => {});
      await pause(1500);
      for ( const t of await ctx.liveTokens() ) if ( !tokens0.has(t.id) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
      for ( const t of all ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.pos.x, y: h.pos.y, elevation: h.pos.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp);
        const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: t.id });
        for ( const e of (await ctx.effects(t)).filter(e => !effects0.get(t.id).has(e._id ?? e.id)) ) {
          await ctx.call("remove-embedded-effect", data.actorLink ? { documentType: "Actor", id: data.actorId, effectId: e._id ?? e.id }
            : { uuid: `Scene.${(await ctx.scene()).sceneId}.Token.${t.id}.Actor.${data.actorId}`, effectId: e._id ?? e.id }).catch(() => {});
        }
      }
    });
    await gm(`window.dasEarlyImages = [];
      window.dasEarlyHook = Hooks.on("updateToken", (doc, changes) => {
        if ( changes.texture?.src && doc.object && !doc.object.mesh ) window.dasEarlyImages.push(changes.texture.src);
      }); return true;`);
    ctx.restore(() => gm(`Hooks.off("updateToken", window.dasEarlyHook); delete window.dasEarlyHook; delete window.dasEarlyImages; return true;`));
    const weaponSpell = await ctx.ensureItem(cleric, PHB + "phbsplSpiritualW");
    const handSpell = await ctx.ensureItem(mage, PHB + "phbsplBigbysHand");
    const grid = await ctx.gridSize();
    await ctx.setHp(zombi, 300);

    // Combat, fixed initiative, the Clerc's turn first.
    const order = [cleric, mage, zombi, fighter];
    await ctx.startCombat(order);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    for ( const [i, t] of order.entries() ) {
      const c = (await state()).combatants.find(x => x.tokenId === t.id);
      await ctx.call("set-initiative", { combatId: ctx.ownCombat, combatantId: c.id, value: 20 - (5 * i) });
    }
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId; };
    for ( let i = 0; (i < 6) && ((await current()) !== cleric.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1200); }
    if ( !ctx.expect((await current()) === cleric.id, "the Clerc's turn") ) return;
    const advanceTo = async token => {
      for ( let i = 0; (i < 8) && ((await current()) !== token.id); i++ ) { await ctx.nextTurn(); await pause(2000); }
      return (await current()) === token.id;
    };

    const bonus = async t => (await ctx.engine("budget", { tokenId: t.id }))?.bonus ?? null;
    const command = (caster, objectId) => gm(`const c = game.combats.get(args.combat)?.combatants.find(x => x.tokenId === args.caster);
      const all = c?.getFlag("${MODULE_ID}", "commands") ?? {}; return all[args.object] ?? null;`, { combat: ctx.ownCombat, caster: caster.id, object: objectId });
    const pos = async t => { const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: t.id }); return { x: data.x, y: data.y }; };
    /** The refusal window a move may open for `name` (titled "… — name", with a cancel button). */
    const refusal = async (name, ms) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 500 }).catch(() => null);
        const d = (r?.windows ?? []).find(w => (w.title ?? "").endsWith(` — ${name}`) && (w.buttons ?? []).some(b => b.action === "cancel"));
        if ( d ) return d;
      }
      return null;
    };
    /** An engine move of `t` to the square (x, y); a refusal window is answered "cancel" and kept in `refused`. */
    let refused = null;
    const moveTo = async (t, x, y) => {
      refused = null;
      const going = ctx.engine("move", { tokenId: t.id, point: { x: x + (grid / 2), y: y + (grid / 2) } });
      const raced = await Promise.race([going.then(() => "done"), pause(2500).then(() => "wait")]);
      if ( raced === "wait" ) {
        const d = await refusal(t.name, 6000);
        if ( d ) {
          refused = [d.title, d.content, d.text].filter(Boolean).join(" ").replace(/\s+/g, " ").slice(0, 160);
          await ctx.call("answer-dialog", { id: d.id, button: "cancel" });
        }
      }
      await going;
      await pause(1500);
      return pos(t);
    };
    const itemWith = (t, activation) => gm(`const a = canvas.scene.tokens.get(args.id)?.actor;
      const item = a?.items.find(i => i.system.activities?.some(x => (x.type === "attack") && (x.activation?.type === args.activation)));
      return item ? { id: item.id, name: item.name } : null;`, { id: t.id, activation });
    const attack = async (t, item, target) => {
      await ctx.use({ tokenId: t.id, itemId: item.id, activityType: "attack", targetTokenIds: [target.id] });
      await pause(3000);
    };
    const summon = async (caster, itemId, x, y) => {
      const s = await ctx.engine("summonAt", { tokenId: caster.id, itemId, x, y });
      await pause(2500);
      return s?.tokens?.[0] ?? null;
    };
    const z = await ctx.position(zombi);

    // Round 1, Clerc: Spiritual Weapon next to the Zombi.
    const weapon = await summon(cleric, weaponSpell, z.x + grid, z.y);
    if ( !ctx.expect(!!weapon, `Spiritual Weapon is placed (${weapon?.name ?? "nothing"})`) ) return;
    const afterCast = await bonus(cleric);
    const onCast = await command(cleric, weapon.id);
    ctx.expect(onCast?.paid === true && onCast?.move === false && (onCast?.used ?? 0) === 0,
      `SUM-42: the cast gives a free command that is a use, not a move (${JSON.stringify(onCast)})`);
    const strike = await itemWith(weapon, "bonus");
    if ( !ctx.expect(!!strike, `the weapon has its Bonus Action attack (${strike?.name ?? "none"})`) ) return;
    await attack(weapon, strike, zombi);
    ctx.expect((await bonus(cleric)) === afterCast, `SUM-42: the attack on the cast costs nothing (Bonus Action ${afterCast} → ${await bonus(cleric)})`);
    const used = await command(cleric, weapon.id);
    ctx.expect(used?.used === 1, `the attack used the command (${JSON.stringify(used)})`);
    const w0 = await pos(weapon);
    const w1 = await moveTo(weapon, w0.x, w0.y + grid);
    const moved = (w1.y !== w0.y);
    ctx.expect((afterCast === 0) ? !moved : (moved && (await bonus(cleric)) === 0),
      `SUM-38, SUM-42: a move after the cast's attack needs a new command (Bonus Action left ${afterCast}, moved: ${moved}, refusal: ${refused ?? "none"})`);
    if ( moved ) await ctx.call("move-token", { tokenId: weapon.id, x: w0.x, y: w0.y, elevation: 0 });

    // SUM-49: the weapon neither provokes nor threatens; the Guerrier, next to the Zombi, does.
    await ctx.call("move-token", { tokenId: fighter.id, x: z.x, y: z.y + grid, elevation: 0 });
    await pause(1500);
    const leaving = await ctx.engine("threats", { tokenId: zombi.id, point: { x: z.x - (3 * grid) + (grid / 2), y: z.y + (grid / 2) } });
    ctx.expect(leaving.some(n => n.startsWith("Guerrier")), `SUM-49 witness: the Zombi leaving the Guerrier's reach is threatened (${leaving.join(", ")})`);
    ctx.expect(!leaving.some(n => n.startsWith(weapon.name)), `SUM-49: …but not by the weapon (${weapon.name})`);
    const away = await ctx.engine("threats", { tokenId: weapon.id, point: { x: w0.x + (grid / 2), y: w0.y - (3 * grid) + (grid / 2) } });
    ctx.expect(away.length === 0, `SUM-49: the weapon leaving the Zombi's and the Guerrier's reach provokes nothing (${away.join(", ") || "nothing"})`);
    await ctx.call("move-token", { tokenId: fighter.id, x: homes.get(fighter.id).pos.x, y: homes.get(fighter.id).pos.y, elevation: 0 });

    // SUM-50 (cover): the weapon on the line from the Clerc to the Zombi gives no cover; the Guerrier there does.
    const degree = async () => {
      const c = await ctx.engine("cover", { attackerId: cleric.id, targetId: zombi.id });
      return c?.degree ?? c?.cover ?? JSON.stringify(c);
    };
    const withWeapon = await degree();
    await ctx.call("move-token", { tokenId: weapon.id, x: w0.x, y: w0.y + (4 * grid), elevation: 0 });
    await pause(1200);
    const withoutWeapon = await degree();
    ctx.expect(withWeapon === withoutWeapon, `SUM-50: the weapon in the line adds no cover (${withWeapon} with it, ${withoutWeapon} without)`);
    await ctx.call("move-token", { tokenId: fighter.id, x: z.x + grid, y: z.y, elevation: 0 });
    await pause(1200);
    const withFighter = await degree();
    ctx.expect(withFighter !== withoutWeapon, `SUM-50 witness: the Guerrier in the same place gives cover (${withFighter})`);
    await ctx.call("move-token", { tokenId: fighter.id, x: homes.get(fighter.id).pos.x, y: homes.get(fighter.id).pos.y, elevation: 0 });
    await ctx.call("move-token", { tokenId: weapon.id, x: w0.x, y: w0.y, elevation: 0 });
    await pause(1200);

    // SUM-50 (flanking, house rule "advantage"): the Guerrier west of the Zombi, the weapon east of it — no flanking; the Magicien there
    // instead — flanking.
    const sword = ((await ctx.call("get-actor", { actorId: fighter.actorId })).items ?? []).find(i => (i.type === "weapon")
      && Object.values(i.system?.activities ?? {}).some(a => (a.type === "attack") && (a.attack?.type?.value !== "ranged"))
      && !i.flags?.["dnd5e-combat"]?.basicAction);
    if ( ctx.expect(!!sword, "the Guerrier has a melee weapon") ) {
      for ( const [key, value] of [["flanking", "advantage"], ["flankingSide", "all"], ["flankingConga", false]] ) {
        const was = await ctx.engine("setting", { key, value });
        ctx.restore(() => ctx.engine("setting", { key, value: was?.before ?? value }));
      }
      const flanked = async () => (await ctx.engine("attackReasons", { attackerId: fighter.id, targetId: zombi.id, itemId: sword._id })).advantage.includes("situation.flanking");
      const m0 = homes.get(mage.id).pos;
      await ctx.call("move-token", { tokenId: fighter.id, x: z.x - grid, y: z.y, elevation: 0 });
      await ctx.call("move-token", { tokenId: weapon.id, x: z.x + grid, y: z.y, elevation: 0 });
      await pause(1500);
      ctx.expect(!(await flanked()), "SUM-50: the weapon on the other side of the Zombi does not flank it with the Guerrier");
      await ctx.call("move-token", { tokenId: weapon.id, x: w0.x, y: w0.y, elevation: 0 });
      await ctx.call("move-token", { tokenId: mage.id, x: z.x + grid, y: z.y, elevation: 0 });
      await pause(1500);
      ctx.expect(await flanked(), "SUM-50 witness: the Magicien in the same place flanks it");
      await ctx.call("move-token", { tokenId: mage.id, x: m0.x, y: m0.y, elevation: 0 });
      await ctx.call("move-token", { tokenId: fighter.id, x: homes.get(fighter.id).pos.x, y: homes.get(fighter.id).pos.y, elevation: 0 });
      await pause(1200);
    }

    // SUM-33: the weapon is in the combat right after the Clerc, and one next turn goes past it to the Magicien.
    const weaponEntry = (await state()).combatants?.find(x => x.tokenId === weapon.id);
    await ctx.nextTurn();
    await pause(2000);
    ctx.expect(!!weaponEntry && ((await current()) === mage.id),
      `SUM-33: the weapon is a combatant (initiative ${weaponEntry?.initiative ?? "none"}) whose turn is skipped: the Clerc's next turn is the Magicien's`);

    // Round 1, Magicien: Bigby's Hand moves and strikes on its cast, for free.
    if ( !ctx.expect(await advanceTo(mage), "the Magicien's turn") ) return;
    const hand = await summon(mage, handSpell, z.x - (2 * grid), z.y);
    if ( !ctx.expect(!!hand, `Bigby's Hand is placed (${hand?.name ?? "nothing"})`) ) return;
    const handFree = await bonus(mage);
    const h0 = await pos(hand);
    const h1 = await moveTo(hand, h0.x + grid, h0.y);
    ctx.expect(h1.x === h0.x + grid, `SUM-42: the hand moves on its cast (${h0.x} → ${h1.x})`);
    const fist = await itemWith(hand, "bonus");
    if ( fist ) await attack(hand, fist, zombi);
    ctx.expect(!!fist && ((await bonus(mage)) === handFree), `SUM-42: moving and striking on the cast cost nothing (Bonus Action ${handFree} → ${await bonus(mage)}, ${fist?.name ?? "no strike"})`);
    await moveTo(hand, h0.x, h0.y);

    // Round 2.
    if ( !ctx.expect(await advanceTo(cleric), "round 2: the Clerc's turn") ) return;
    if ( !ctx.expect(await advanceTo(mage), "round 2: the Magicien's turn") ) return;
    // SUM-41: the hand's command of round 1 (a free move and use) does not count — moving it pays.
    const handBefore = await bonus(mage);
    const hm = await moveTo(hand, h0.x + grid, h0.y);
    ctx.expect((handBefore === 1) && (hm.x === h0.x + grid) && ((await bonus(mage)) === 0),
      `SUM-41, SUM-38: round 2, the old command does not count — the move pays the Bonus Action (${handBefore} → ${await bonus(mage)})`);
    // SUM-51, SUM-87: the hand at 0 Hit Points ends the spell.
    const concentrating = id => gm(`return Array.from(canvas.scene.tokens.get(args.id)?.actor?.concentration?.effects ?? []).map(e => e.name);`, { id });
    ctx.log(`Magicien concentration: ${(await concentrating(mage.id)).join(", ")}`);
    await ctx.engine("hurt", { tokenId: hand.id, amount: 999, type: "force" });
    await pause(3000);
    const handLeft = (await ctx.liveTokens()).some(t => t.id === hand.id);
    const magesConc = await concentrating(mage.id);
    ctx.expect(!handLeft && !magesConc.length, `SUM-51, SUM-87: the hand at 0 HP ends the spell — concentration gone (${magesConc.join(", ") || "none"}), hand removed (${!handLeft})`);

    // Round 2 again, Clerc (round 3 by the tracker: the next Clerc turn).
    if ( !ctx.expect(await advanceTo(cleric), "the Clerc's next turn") ) return;
    const free = await bonus(cleric);
    const issuesBefore = await ctx.engine("issues", { tokenId: weapon.id, itemId: strike.id, activityType: "attack" });
    ctx.expect((free === 1) && !issuesBefore.length, `a new turn: the Bonus Action is there and an attack would be allowed (${issuesBefore.join(" | ") || "no issue"})`);
    const s0 = await pos(weapon);
    const s1 = await moveTo(weapon, s0.x, s0.y + (2 * grid));
    ctx.expect((s1.y === s0.y + (2 * grid)) && ((await bonus(cleric)) === 0), `SUM-38: the first move of the turn pays the Bonus Action (${free} → ${await bonus(cleric)})`);
    const s2 = await moveTo(weapon, s0.x, s0.y + (6 * grid));
    const total = (s2.y - s0.y) / grid;
    ctx.expect(total === 4, `SUM-43: asked for 30 ft, the weapon stops at 20 ft in all (${total * 5} ft), with no second payment (Bonus Action ${await bonus(cleric)})`);
    await ctx.call("move-token", { tokenId: zombi.id, x: s2.x - grid, y: s2.y, elevation: 0 });
    await pause(1500);
    await attack(weapon, strike, zombi);
    const closed = await command(cleric, weapon.id);
    ctx.expect((closed?.used === 1) && (closed?.move === false) && ((await bonus(cleric)) === 0),
      `SUM-39: move then attack — one Bonus Action, the attack closes the move (${JSON.stringify(closed)})`);
    const s3 = await moveTo(weapon, s2.x, s2.y - grid);
    ctx.expect(s3.y === s2.y, `SUM-39: no more move after the attack (weapon at ${s3.y}, was ${s2.y}; refusal: ${refused ?? "none"})`);
    const issuesAfter = await ctx.engine("issues", { tokenId: weapon.id, itemId: strike.id, activityType: "attack" });
    ctx.expect(issuesAfter.length > 0, `SUM-40: a second attack needs a new command — refused without a Bonus Action (${issuesAfter.join(" | ")})`);

    // SUM-52: "Dismiss" from the token menu ends the concentration; the weapon goes with it.
    const menu = await ctx.engine("menu", { tokenId: weapon.id, targetId: weapon.id });
    const label = (menu.labels ?? []).find(l => /^Dismiss /.test(l) && l.includes(weapon.name));
    if ( ctx.expect(!!label, `SUM-52: the menu offers to dismiss the weapon (${(menu.labels ?? []).join(" | ")})`) ) {
      await ctx.engine("menu", { tokenId: weapon.id, targetId: weapon.id, run: label });
      await pause(3000);
      const gone = !(await ctx.liveTokens()).some(t => t.id === weapon.id);
      const clericsConc = await concentrating(cleric.id);
      ctx.expect(gone && !clericsConc.length, `SUM-52: dismissed — concentration ended (${clericsConc.join(", ") || "none"}), weapon removed (${gone})`);
    }
    const early = await gm("return window.dasEarlyImages;");
    if ( early.length ) ctx.log(`image put on a token not drawn yet: ${early.join(", ")}`);
    let blfx = early.filter(src => src.startsWith("modules/blfx-")).length;
    const errors = (await ctx.clientErrors()).filter(e => !(/reading 'texture'\)[\s\S]*#updatePadding/.test(e.message ?? e.text) && (blfx-- > 0)));
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
