/**
 * Slow hindered its own caster (Discord, 2026-12): dnd5e gives the caster's concentration effect the spell as origin, and the bearer
 * restrictions of Slow (`spellFailure`, `noReactions`, `actionOrBonus`, `singleAttack`) read it as if the caster were slowed: a d100
 * (25 %) on each of his somatic spells, no Reactions, an action or a Bonus Action, one attack. Fixed by `borneItemOf`
 * (adapter/engine/facts.mjs), the §616 rule applied to those restrictions.
 *  1. The Wizard concentrates on Slow (nobody slowed yet): his state shows Reactions and no action-or-Bonus limit, and his Fire Bolt
 *     at the Zombie goes through with no d100.
 *  2. The Paladin bears the spell's « Slowed » effect (as a failed save puts it): his state shows no Reactions and the action-or-Bonus
 *     limit, and his Fire Bolt goes through the d100 (the spell is not cast for nothing: the d100 is shown whatever its result).
 *  3. The Paladin (level 8, Extra Attack), concentrating on a Slow of his own but not slowed: the Attack action still opens two attacks.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(r => setTimeout(r, ms));
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const SLOWED = "z1lkguBohjqXRSHm";   // the « Slowed » effect of the PHB's Slow

export default {
  name: "Slow does not hinder its own caster (d100, Reactions, action or Bonus Action, one attack); a slowed creature still is",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const need = ["Magicien", "Paladin", "Zombi"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    const [mage, pal, zombi] = await Promise.all(need.map(n => ctx.token(n)));
    const grid = await ctx.gridSize();
    for ( const t of [pal, zombi] ) {
      const p = await ctx.position(t); const hp = await ctx.hp(t);
      ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: p.x, y: p.y, elevation: p.elevation }).catch(() => {}));
      ctx.restore(() => ctx.setHp(t, hp));
    }
    const concentrations = async tok => (await ctx.effects(tok)).filter(e => (e.statuses ?? []).includes("concentrating"));
    const drop = async tok => {
      for ( const e of await concentrations(tok) ) await ctx.call("remove-embedded-effect", { uuid: `Actor.${tok.actorId}`, effectId: e._id ?? e.id }).catch(() => {});
    };
    ctx.restore(() => drop(mage));
    ctx.restore(() => drop(pal));
    ctx.restore(() => ctx.removeEffectsFrom(pal, "slow"));
    await ctx.setHp(zombi, 200);

    // The Zombie two cells east of the Paladin, the Wizard within Fire Bolt range of it.
    const p = await ctx.position(pal);
    await ctx.call("move-token", { tokenId: zombi.id, x: p.x + 2 * grid, y: p.y, elevation: 0 });
    await pause(800);

    const slowMage = await ctx.ensureItem(mage, `${PHB}phbsplSlow000000`, { system: { method: "atwill" } });
    const boltMage = await ctx.ensureItem(mage, `${PHB}phbsplFireBolt00`, { system: { method: "atwill" } });
    const boltPal = await ctx.ensureItem(pal, `${PHB}phbsplFireBolt00`, { system: { method: "atwill" } });

    /** Casts Fire Bolt at the Zombie; the `spellFailure` gate written in the chat (null if none) and whether an attack was rolled. */
    const cast = async (tok, itemId) => {
      const before = await ctx.lastMessageId();
      await ctx.use({ tokenId: tok.id, itemId, consume: false, targetTokenIds: [zombi.id] });
      let gate = null; let attack = false;
      for ( const until = Date.now() + 12000; (Date.now() < until) && !gate && !attack; ) {
        await pause(700);
        const messages = await ctx.messagesSince(before);
        gate = messages.map(m => m.flags?.[MODULE_ID]?.gate ?? m.flags?.gate).find(g => g?.kind === "spellFailure") ?? null;
        attack = messages.some(m => m.type === "attack");
      }
      await pause(2500);
      attack ||= (await ctx.messagesSince(before)).some(m => m.type === "attack");
      return { gate, attack };
    };

    // 1. The concentrating caster.
    await drop(mage);
    await ctx.engine("concentrate", { tokenId: mage.id, itemId: slowMage });
    await pause(600);
    if ( !ctx.expect((await concentrations(mage)).length > 0, "the Wizard concentrates on Slow") ) return;
    let s = await ctx.engine("stats", { tokenId: mage.id });
    ctx.expect(s.reactionBlocked === false, `1a. concentrating Wizard keeps his Reactions (blocked: ${s.reactionBlocked})`);
    ctx.expect(s.actionOrBonus === false, `1b. concentrating Wizard is not held to an action or a Bonus Action (${s.actionOrBonus})`);
    let r = await cast(mage, boltMage);
    ctx.expect(!r.gate, `1c. concentrating Wizard's Fire Bolt: no Slow d100 (${r.gate ? `d100 ${r.gate.roll}` : "none"})`);
    ctx.expect(r.attack, `1d. concentrating Wizard's Fire Bolt is cast (attack rolled: ${r.attack})`);

    // 2. A slowed creature, the Wizard still concentrating.
    await ctx.engine("placeItemEffect", { tokenId: pal.id, casterId: mage.id, itemId: slowMage, effectId: SLOWED });
    await pause(1200);
    if ( !ctx.expect((await ctx.effectsFrom(pal, "slow")).length > 0, "the Paladin bears the Slowed effect") ) return;
    s = await ctx.engine("stats", { tokenId: pal.id });
    ctx.expect(s.reactionBlocked === true, `2a. slowed Paladin: no Reactions (blocked: ${s.reactionBlocked})`);
    ctx.expect(s.actionOrBonus === true, `2b. slowed Paladin: an action or a Bonus Action (${s.actionOrBonus})`);
    r = await cast(pal, boltPal);
    ctx.expect(!!r.gate, `2c. slowed Paladin's Fire Bolt goes through the Slow d100 (${r.gate ? `d100 ${r.gate.roll}, ${r.gate.failed ? "fails" : "passes"}` : "none"})`);
    if ( r.gate ) ctx.expect(r.attack === !r.gate.failed, `2d. ${r.gate.failed ? "no attack" : "the attack is rolled"} (attack: ${r.attack})`);
    await ctx.removeEffectsFrom(pal, "slow");
    await drop(mage);
    await pause(800);

    // 3. The Paladin concentrating on his own Slow, not slowed: two attacks with the Attack action.
    const slowPal = await ctx.ensureItem(pal, `${PHB}phbsplSlow000000`, { system: { method: "atwill" } });
    const weapon = ((await ctx.call("get-actor", { actorId: pal.actorId })).items ?? [])
      .find(i => (i.type === "weapon") && i.system?.equipped && Object.values(i.system?.activities ?? {}).some(a => a.type === "attack") && !i.flags?.[MODULE_ID]?.basicAction);
    if ( !ctx.expect(!!weapon, `an equipped weapon (${weapon?.name ?? "none"})`) ) return;
    await move(ctx, zombi, { x: p.x + grid, y: p.y });
    await drop(pal);
    await ctx.engine("concentrate", { tokenId: pal.id, itemId: slowPal });
    await pause(600);
    if ( !ctx.expect((await concentrations(pal)).length > 0, "the Paladin concentrates on his own Slow") ) return;
    await ctx.startCombat([pal, zombi, mage]);
    const state = await ctx.combat(); const combat = state.combat ?? state.combats?.[0] ?? state;
    for ( const [t, v] of [[pal, 20], [zombi, 10], [mage, 5]] ) {
      await ctx.call("set-initiative", { combatantId: combat.combatants.find(x => x.tokenId === t.id).id, value: v, combatId: ctx.ownCombat });
    }
    for ( let i = 0; i < 3; i++ ) {
      const c = await ctx.combat(); const cc = c.combat ?? c.combats?.[0] ?? c;
      if ( cc.combatants?.find(x => x.id === cc.currentCombatantId)?.tokenId === pal.id ) break;
      await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500);
    }
    await ctx.use({ tokenId: pal.id, itemId: weapon._id, activityType: "attack", targetTokenIds: [zombi.id] });
    await pause(3000);
    const b = await ctx.engine("budget", { tokenId: pal.id });
    await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null;
    const granted = b?.attacks?.granted ?? null;
    ctx.expect(granted >= 2, `3. Paladin concentrating on Slow (not slowed): the Attack action opens ${granted} attacks`);
  }
};

async function move(ctx, tok, { x, y }) {
  await ctx.call("move-token", { tokenId: tok.id, x, y, elevation: 0 });
  await pause(800);
}
