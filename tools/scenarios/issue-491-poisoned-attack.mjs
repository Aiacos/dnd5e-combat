/**
 * Issue #491 (journal §820), ATK-72, EFF-27: a Poisoned creature has Disadvantage on its attack rolls, whoever rolls and whatever the
 * attack; dnd5e 6.1.2 declares it (`CONFIG.DND5E.conditionEffects.attackDisadvantage`) and applies it to ability checks only. Same gap,
 * same steps: Heavily Encumbered (attacks with Strength, Dexterity or Constitution), Exhaustion 3 of the 2014 rules.
 * "Arène des refus" (`node tools/arene-refus.mjs`), no combat; attacks rolled as the sheet's button does, no window.
 *  1. The Guerrier's greatsword at the Mannequin: a plain roll (control). Poisoned: Disadvantage, "attacker Poisoned" given once and
 *     shown on the card, the hit chance lower; the same with an Unarmed Strike and with the Mage's Fire Bolt (a spell attack).
 *  2. No creature targeted by the user, a target named by the message (how the engine rolls a reaction's attack): Disadvantage too; that
 *     target Restrained: a normal roll.
 *  3. Opposites: the Mannequin Restrained (Advantage): a normal roll, both reasons; immune to Poisoned: a plain roll; the condition
 *     ended: a plain roll. An ability check while Poisoned: Disadvantage, two d20 and no more.
 *  4. An active effect that already gives Disadvantage on attacks, and Poisoned: two d20 and no more.
 *  5. Heavily Encumbered: Disadvantage with the greatsword, a plain roll with the Fire Bolt (Intelligence).
 *  6. Exhaustion, the 2014 entry put in dnd5e's table for this step (the bench plays the 2024 rules): level 2 a plain roll, level 3
 *     Disadvantage.
 *  7. The Spiritual Weapon of the Clerc: its attack is the Clerc's own spell attack: Disadvantage once the Clerc is Poisoned.
 *  8. From the player's client: the greatsword, plain, then Poisoned: Disadvantage and its reason.
 * Fixed for the run: automatic damage off, no question on a miss, full cards. Restored: those settings, positions, statuses, immunities, effects, dnd5e's table, lent items, the summoned weapon.
 */
const MODULE_ID = "dnd5e-combat";
const SPELLS = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Rolls an attack and reads its card; runs on the GM's client or on the player's. */
const ROLL = `
  const scene = game.scenes.get(args.scene);
  for ( const t of Array.from(game.user.targets) ) t.setTarget(false, { releaseOthers: false });
  if ( args.target ) canvas.tokens.get(args.target).setTarget(true, { releaseOthers: true });
  const actor = scene.tokens.get(args.token).actor;
  const activity = actor.items.get(args.item).system.activities.find(a => a.type === "attack");
  const named = args.named ? scene.tokens.get(args.named) : null;
  const data = named ? { system: { targets: [{ name: named.name, img: named.texture.src, actor: named.actor.uuid, token: named.uuid, ac: 10 }] } } : {};
  const before = new Set(game.messages.map(m => m.id));
  const rolls = await activity.rollAttack({}, { configure: false }, { data });
  const card = game.messages.find(m => !before.has(m.id) && (m.type === "attack"));
  const roll = rolls?.[0];
  return { mode: roll?.options.advantageMode ?? null, dice: roll?.dice[0]?.results.length ?? 0, ability: roll?.options.ability ?? null,
    card: card?.id ?? null, reasons: card?.flags["${MODULE_ID}"]?.modifiers ?? null };`;

export default {
  name: "issue #491 — Poisoned, Heavily Encumbered, 2014 Exhaustion: Disadvantage on attack rolls",
  scene: "Arène des refus",
  players: true,

  async run(ctx) {
    const { sceneId } = await ctx.scene();
    const [fighter, mage, cleric, dummy] = await Promise.all(["Guerrier", "Mage", "Clerc", "Mannequin"].map(n => ctx.token(`${n} des refus`)));
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    for ( const [key, value] of [["autoUsage", false], ["savageAttackerMode", "auto"], ["heroicInspiration", "off"], ["successAtCost", false], ["chatCompact", false]] ) {
      const kept = (await ctx.engine("setting", { key }))?.now;
      ctx.restore(() => ctx.engine("setting", { key, value: kept }));
      await ctx.engine("setting", { key, value });
    }
    const grid = await ctx.gridSize();
    const at = await ctx.position(fighter), home = await ctx.position(dummy);
    ctx.restore(() => ctx.call("move-token", { tokenId: dummy.id, x: home.x, y: home.y, elevation: 0 }).catch(() => {}));
    await ctx.call("move-token", { tokenId: dummy.id, x: at.x + grid, y: at.y, elevation: 0 });

    const status = async (token, id, active) => {
      await gm(`const a = canvas.tokens.get(args.t).actor; if ( a.statuses.has(args.id) !== args.active ) await a.toggleStatusEffect(args.id, { active: args.active });
        return true;`, { t: token.id, id, active });
      await pause(500);
    };
    for ( const [token, id] of [[fighter, "poisoned"], [mage, "poisoned"], [cleric, "poisoned"], [fighter, "heavilyEncumbered"],
      [mage, "heavilyEncumbered"], [dummy, "restrained"]] ) ctx.restore(() => status(token, id, false).catch(() => {}));

    const roll = (token, item, { target=dummy, named=null }={}) => gm(ROLL, { scene: sceneId, token: token.id, item, target: target?.id ?? null, named: named?.id ?? null });
    const keys = (r, side="disadvantage") => (r?.reasons?.[side] ?? []).map(x => `${x.who}.${x.key}`);
    const said = r => `mode ${r?.mode}, ${r?.dice} d20, against [${keys(r).join(", ")}], for [${keys(r, "advantage").join(", ")}]`;
    const plain = (r, what) => ctx.expect((r?.mode === 0) && (r.dice === 1) && !keys(r).length, `${what}: a plain roll (${said(r)})`);
    const hampered = (r, key, what) => ctx.expect((r?.mode === -1) && (r.dice === 2) && (keys(r).join() === `attacker.${key}`), `${what}: Disadvantage, ${key} once (${said(r)})`);
    const chance = item => gm(`const { hitChanceOf } = await import("/modules/${MODULE_ID}/scripts/adapter/attack/hitchance.mjs");
      const s = canvas.scene.tokens, a = s.get(args.a), info = hitChanceOf(a, s.get(args.d), a.actor.items.get(args.i).system.activities.find(x => x.type === "attack"));
      return { hit: info.hit, mode: info.mode, why: info.disadvantage.map(r => r.key) };`, { a: fighter.id, d: dummy.id, i: item });

    const sword = await ctx.itemId(fighter.id, "greatsword");
    const bolt = await ctx.ensureItem(mage, `${SPELLS}phbsplFireBolt00`, { system: { method: "atwill" } });
    const fist = await gm(`const { basicActionData } = await import("/modules/${MODULE_ID}/scripts/adapter/turn/basics.mjs");
      const [item] = await canvas.tokens.get(args.t).actor.createEmbeddedDocuments("Item", [{ ...basicActionData("unarmed"), name: "Issue 491 fist" }]);
      return item.id;`, { t: fighter.id });
    ctx.restore(() => gm(`await canvas.tokens.get(args.t).actor.items.get(args.i)?.delete(); return true;`, { t: fighter.id, i: fist }));
    await pause(1000);

    // 1. Poisoned, on three kinds of attack.
    for ( const [who, item, what] of [[fighter, sword, "greatsword"], [fighter, fist, "Unarmed Strike"], [mage, bolt, "Fire Bolt"]] ) plain(await roll(who, item), `healthy, ${what}`);
    const before = await chance(sword);
    await status(fighter, "poisoned", true);
    await status(mage, "poisoned", true);
    let r = await roll(fighter, sword);
    hampered(r, "poisoned", "Poisoned, greatsword");
    await pause(1500);
    const text = r?.card ? await gm(`const el = document.querySelector('#chat .chat-message[data-message-id="' + args.m + '"]'); return el?.textContent ?? "";`, { m: r.card }) : "";
    ctx.expect(/Disadvantage[^]*attacker Poisoned/.test(text), `the card says why (${text.replace(/\s+/g, " ").slice(-160)})`);
    const after = await chance(sword);
    ctx.expect((before.mode === 0) && (after.mode === -1) && (after.hit < before.hit) && (after.why.join() === "poisoned"), `hit chance: ${JSON.stringify(before)} → ${JSON.stringify(after)}`);
    hampered(await roll(fighter, fist), "poisoned", "Poisoned, Unarmed Strike");
    hampered(await roll(mage, bolt), "poisoned", "Poisoned, Fire Bolt");

    // 2. Nothing targeted by the user.
    hampered(await roll(fighter, sword, { target: null }), "poisoned", "Poisoned, no target");
    hampered(await roll(fighter, sword, { target: null, named: dummy }), "poisoned", "Poisoned, a target named by the message only");

    // 3. Opposites.
    await status(dummy, "restrained", true);
    r = await roll(fighter, sword);
    ctx.expect((r?.mode === 0) && (r.dice === 1) && (keys(r).join() === "attacker.poisoned") && (keys(r, "advantage").join() === "target.restrained"),
      `Poisoned, at a Restrained target: both cancel out (${said(r)})`);
    r = await roll(fighter, sword, { target: null, named: dummy });
    ctx.expect((r?.mode === 0) && (r.dice === 1) && (keys(r).join() === "attacker.poisoned") && (keys(r, "advantage").join() === "target.restrained"),
      `Poisoned, a Restrained target named by the message only: both cancel out (${said(r)})`);
    await status(dummy, "restrained", false);
    const check = await gm(`const rolls = await canvas.tokens.get(args.t).actor.rollAbilityCheck({ ability: "str" }, { configure: false }, { create: false });
      return { mode: rolls[0].options.advantageMode, dice: rolls[0].dice[0].results.length };`, { t: fighter.id });
    ctx.expect((check?.mode === -1) && (check.dice === 2), `Poisoned, a Strength check: Disadvantage, two d20 (${JSON.stringify(check)})`);
    const immune = on => gm(`const a = canvas.tokens.get(args.t).actor, list = new Set(a._source.system.traits.ci.value);
      if ( args.on ) list.add("poisoned"); else list.delete("poisoned"); await a.update({ "system.traits.ci.value": [...list] }); return true;`, { t: fighter.id, on });
    ctx.restore(() => immune(false).catch(() => {}));
    await immune(true);
    await pause(500);
    plain(await roll(fighter, sword), "Poisoned but immune, greatsword");
    plain(await roll(fighter, sword, { target: null }), "Poisoned but immune, no target");
    await immune(false);
    await status(fighter, "poisoned", false);
    await status(mage, "poisoned", false);
    plain(await roll(fighter, sword), "Poisoned ended, greatsword");
    plain(await roll(fighter, sword, { target: null }), "Poisoned ended, no target");

    // 4. An effect that already gives Disadvantage.
    const dropEffect = () => gm(`const a = canvas.tokens.get(args.t).actor; for ( const e of a.effects.filter(x => x.name === "Issue 491") ) await e.delete(); return true;`, { t: fighter.id });
    ctx.restore(() => dropEffect().catch(() => {}));
    await gm(`await canvas.tokens.get(args.t).actor.createEmbeddedDocuments("ActiveEffect", [{ name: "Issue 491", img: "icons/svg/aura.svg",
      system: { changes: [{ key: "system.rolls.attack.mode", type: "add", value: "-1" }] } }]); return true;`, { t: fighter.id });
    await pause(500);
    r = await roll(fighter, sword);
    ctx.expect((r?.mode === -1) && (r.dice === 2) && !keys(r).length, `an effect alone: dnd5e's own Disadvantage (${said(r)})`);
    await status(fighter, "poisoned", true);
    hampered(await roll(fighter, sword), "poisoned", "the effect and Poisoned");
    await status(fighter, "poisoned", false);
    await dropEffect();

    // 5. Heavily Encumbered.
    await status(fighter, "heavilyEncumbered", true);
    await status(mage, "heavilyEncumbered", true);
    hampered(await roll(fighter, sword), "heavilyEncumbered", "Heavily Encumbered, greatsword (Strength)");
    plain(await roll(mage, bolt), "Heavily Encumbered, Fire Bolt (Intelligence)");
    await status(fighter, "heavilyEncumbered", false);
    await status(mage, "heavilyEncumbered", false);

    // 6. Exhaustion of the 2014 rules.
    const exhaustion = level => gm(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.exhaustion": args.level }); return true;`, { t: fighter.id, level });
    const legacy = on => gm(`CONFIG.DND5E.conditionEffects.attackDisadvantage[args.on ? "add" : "delete"]("exhaustion-3"); return true;`, { on });
    ctx.restore(async () => { await legacy(false); await exhaustion(0); });
    await legacy(true);
    await exhaustion(2);
    await pause(800);
    plain(await roll(fighter, sword), "Exhaustion 2 (2014)");
    await exhaustion(3);
    await pause(800);
    hampered(await roll(fighter, sword), "exhaustion", "Exhaustion 3 (2014)");
    await legacy(false);
    plain(await roll(fighter, sword), "Exhaustion 3 (2024)");
    await exhaustion(0);

    // 7. A spell attack made through an object the caster directs.
    const tokens0 = new Set((await ctx.liveTokens()).map(t => t.id));
    ctx.restore(async () => {
      await gm(`await canvas.tokens.get(args.t)?.actor.endConcentration(); return true;`, { t: cleric.id }).catch(() => {});
      await pause(1500);
      for ( const t of await ctx.liveTokens() ) if ( !tokens0.has(t.id) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
    });
    const spell = await ctx.ensureItem(cleric, `${SPELLS}phbsplSpiritualW`, { system: { method: "atwill" } });
    const weapon = (await ctx.engine("summonAt", { tokenId: cleric.id, itemId: spell, x: at.x + (2 * grid), y: at.y }))?.tokens?.[0];
    await pause(2500);
    if ( ctx.expect(!!weapon, "the Clerc's Spiritual Weapon is placed") ) {
      const strike = await gm(`return canvas.scene.tokens.get(args.t).actor.items.find(i => i.system.activities?.some(a => a.type === "attack"))?.id ?? null;`, { t: weapon.id });
      plain(await roll(weapon, strike), "Spiritual Weapon, the Clerc healthy");
      await status(cleric, "poisoned", true);
      hampered(await roll(weapon, strike), "poisoned", "Spiritual Weapon, the Clerc Poisoned");
      await status(cleric, "poisoned", false);
    }

    // 8. The player's client.
    const played = () => ctx.asPlayer(`if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene).view(); await new Promise(r => setTimeout(r, 4000)); }
      if ( game.user.isGM ) throw new Error("not a player"); ${ROLL}`, { scene: sceneId, token: fighter.id, item: sword, target: dummy.id });
    plain(await played(), "from the player, healthy");
    await status(fighter, "poisoned", true);
    hampered(await played(), "poisoned", "from the player, Poisoned");
  }
};
