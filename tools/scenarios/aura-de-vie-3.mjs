/**
 * Aura of Life with the Player's Handbook 3.0.0 spell (§601), world `dnd-6`, arena.
 * The 3.0.0 spell carries no effect of its own: its "Create Aura" activity has dnd5e's `applyActiveEffect` region behavior apply
 * an effect from the Player's Handbook effects pack; the engine's start-of-turn rule (`spell-rules.mjs`, `via: "effect"`) reads the
 * item that effect comes from. This scenario plays the rule on that path and logs the ids it finds:
 *  - the spell has no effect `GV4hKah5zwQ3Bisx` (the 2.2.0 id), its behavior names the effect it applies;
 *  - the Paladin casts it; the Fighter (1 square away) gets the aura's effect, the Cleric (10 squares away) does not;
 *  - both at 0 HP: the Fighter starts his turn in the aura → 1 HP, the Cleric outside stays at 0;
 *  - the Paladin walks to the Cleric: the aura follows, the effect leaves the Fighter and reaches the Cleric; both at 0 HP again,
 *    the Fighter (outside now) stays at 0 and the Cleric (inside) gets 1 HP.
 * Death saves at the start of a 0 HP turn are forced to a 10 (`rigD20`), so a natural 20 never gives the 1 HP instead of the aura.
 * Puts positions, HP, effects and the combat back.
 */
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const OLD_EFFECT = "GV4hKah5zwQ3Bisx";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Aura of Life 3.0.0 — 1 HP at the start of a 0 HP turn inside the aura, not outside, and the aura follows",

  async run(ctx) {
    const { tokens, sceneId } = await ctx.scene();
    const names = ["Paladin", "Guerrier", "Clerc"];
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required: not applicable`); return; }
    const [pal, fighter, cleric] = await Promise.all(names.map(n => ctx.token(n)));
    const all = [pal, fighter, cleric];
    const grid = await ctx.gridSize();
    const homes = new Map();
    const effects0 = new Map();
    for ( const t of all ) {
      homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });
      effects0.set(t.id, new Set((await ctx.effects(t)).map(e => e._id ?? e.id)));
    }
    const targetOf = async t => {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: t.id });
      return data.actorLink ? { documentType: "Actor", id: data.actorId } : { uuid: `Scene.${sceneId}.Token.${t.id}.Actor.${data.actorId}` };
    };
    const clearNew = async (t, only=null) => {
      const target = await targetOf(t);
      for ( const e of (await ctx.effects(t)).filter(e => !effects0.get(t.id).has(e._id ?? e.id) && (!only || only(e))) ) {
        await ctx.call("remove-embedded-effect", { ...target, effectId: e._id ?? e.id }).catch(() => {});
      }
    };
    let regions = [];
    ctx.restore(async () => {
      if ( ctx.ownCombat ) await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
      ctx.ownCombat = null;
      // Concentration first: its end removes the region, and dnd5e then removes its behavior's effects itself (§438).
      for ( const t of all ) await clearNew(t, e => (e.statuses ?? []).includes("concentrating") || /^Concentrat/i.test(e.name ?? ""));
      await pause(1500);
      for ( const id of regions ) await ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});
      await pause(1000);
      for ( const t of all ) await clearNew(t);
      for ( const t of all ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.pos.x, y: h.pos.y, elevation: h.pos.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp);
        for ( const s of ["unconscious", "prone", "dead"] ) await ctx.removeStatusEffects(t, s).catch(() => {});
      }
      await pause(800);
    });
    const place = async (t, x, y) => { await ctx.call("move-token", { tokenId: t.id, x, y, elevation: 0 }); await pause(2500); };
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId; };
    // Death saves read a d20: forced to 10 (neither 1 nor 20) before each turn change.
    const next = async () => {
      await ctx.engine("rigD20", { face: 10, count: 4 });
      await ctx.call("next-turn", { combatId: ctx.ownCombat });
      await pause(3000);
    };
    const inAura = async t => (await ctx.effectsFrom(t, "aura-of-life")).length > 0;

    // The 3.0.0 spell: no 2.2.0 effect, an applyActiveEffect behavior.
    const itemId = await ctx.ensureItem(pal, PHB + "phbsplAuraofLife", { system: { method: "atwill" } });
    const item = ((await ctx.call("get-actor", { actorId: pal.actorId })).items ?? []).find(i => i._id === itemId);
    const behaviors = Object.values(item?.system?.activities ?? {}).flatMap(a => a.behaviors ?? []).filter(b => b.type === "applyActiveEffect");
    const applied = behaviors.flatMap(b => b.config?.effects ?? []);
    ctx.log(`spell ${item?.name} (${item?.system?.identifier}): own effects [${(item?.effects ?? []).map(e => e._id).join(", ")}], behavior applies [${applied.join(", ")}]`);
    if ( !behaviors.length ) { ctx.log("2.2.0 form (no region behavior): not applicable"); return; }
    ctx.expect(!(item?.effects ?? []).some(e => e._id === OLD_EFFECT), `the 3.0.0 spell has no effect ${OLD_EFFECT}`);

    const home = homes.get(pal.id).pos;
    await place(fighter, home.x - grid, home.y);
    await place(cleric, home.x - 10 * grid, home.y);
    const order = [pal, fighter, cleric];
    await ctx.startCombat(order);
    const c = await state();
    for ( const [i, t] of order.entries() ) {
      await ctx.call("set-initiative", { combatantId: c.combatants.find(x => x.tokenId === t.id).id, value: 20 - 5 * i, combatId: ctx.ownCombat });
    }
    for ( let i = 0; (i < 4) && ((await current()) !== pal.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1200); }
    if ( !ctx.expect((await current()) === pal.id, "Paladin's turn") ) return;

    const used = await ctx.engine("use", { tokenId: pal.id, itemId });
    regions = (used?.regions ?? []).map(r => r.id);
    await pause(3000);
    if ( !ctx.expect(regions.length > 0, `a region is placed (${regions.length})`) ) return;

    // The effect the Fighter gets: where it comes from.
    const found = await ctx.effectsFrom(fighter, "aura-of-life");
    if ( ctx.expect(found.length > 0, "the Fighter, 1 square away, has the aura's effect") ) {
      const full = (await ctx.effects(fighter)).find(e => (e._id ?? e.id) === found[0].id) ?? {};
      ctx.log(`Fighter's effect: id ${found[0].id}, name « ${full.name} », origin ${full.origin}, source ${full._stats?.compendiumSource ?? "?"}`);
      ctx.expect(!String(full.origin ?? "").includes(OLD_EFFECT) && !String(full._stats?.compendiumSource ?? "").includes(OLD_EFFECT),
        `the effect does not come from ${OLD_EFFECT}`);
    }
    ctx.expect(!(await inAura(cleric)), "the Cleric, 10 squares away, has no aura effect");

    // Both at 0 HP: the Fighter's turn (inside), then the Cleric's (outside).
    await ctx.setHp(fighter, 0);
    await ctx.setHp(cleric, 0);
    await pause(1500);
    await next();
    ctx.expect((await ctx.hp(fighter)) === 1, `Fighter at 0 HP starts his turn inside the aura → ${await ctx.hp(fighter)} HP (1 expected)`);
    await next();
    ctx.expect((await ctx.hp(cleric)) === 0, `Cleric at 0 HP starts his turn outside the aura → ${await ctx.hp(cleric)} HP (0 expected)`);

    // The aura follows the Paladin to the Cleric.
    await next();   // round 2, Paladin's turn
    const cp = await ctx.position(cleric);
    await place(pal, cp.x + grid, cp.y);
    await pause(1500);
    ctx.expect(!(await inAura(fighter)), "the Paladin walks away → the effect leaves the Fighter");
    ctx.expect(await inAura(cleric), "the Paladin reaches the Cleric → the effect reaches the Cleric");
    await ctx.setHp(fighter, 0);
    await ctx.setHp(cleric, 0);
    await pause(1500);
    await next();
    ctx.expect((await ctx.hp(fighter)) === 0, `Fighter at 0 HP, outside now → ${await ctx.hp(fighter)} HP (0 expected)`);
    await next();
    ctx.expect((await ctx.hp(cleric)) === 1, `Cleric at 0 HP, inside now → ${await ctx.hp(cleric)} HP (1 expected)`);
  }
};
