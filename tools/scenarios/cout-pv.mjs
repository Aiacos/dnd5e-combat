/**
 * Hit point cost on use (`hpCost`, issue #276). Test arena: the Sorcerer (Ensorceleur) casts Fire Bolt at the Zombie; the rule is
 * laid on `fire-bolt` through the world override. What the cast costs the Sorcerer:
 *  1. no rule: nothing;
 *  2. `hpCost: { formula: "3", damageType: "necrotic" }`: 3 hit points, and the engine's cost card is posted;
 *  3. the Sorcerer resists necrotic damage: 1 (half, rounded down);
 *  4. `irreducible: true`: 3 again, the resistance is ignored;
 *  5. `activities` naming another activity: nothing.
 * Restored: hit points of both, the Sorcerer's resistances, the world override.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const MODULE_ID = "dnd5e-combat";

export default {
  name: "hit point cost on use — hpCost (#276)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Ensorceleur", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Ensorceleur or Zombi missing: not applicable"); return; }
    const sorc = await ctx.token("Ensorceleur");
    const zombi = await ctx.token("Zombi");
    const itemId = await ctx.itemId(sorc.id, "fire-bolt");
    if ( !ctx.expect(!!itemId, "the Sorcerer has Fire Bolt") ) return;

    const hpSorc = await ctx.hp(sorc);
    const hpZombi = await ctx.hp(zombi);
    const actorData = await ctx.call("get-actor", { actorId: sorc.actorId });
    const dr = actorData?.system?.traits?.dr?.value ?? [];
    ctx.restore(() => ctx.setHp(sorc, hpSorc));
    ctx.restore(() => ctx.setHp(zombi, hpZombi));
    ctx.restore(() => ctx.call("update-actor", { actorId: sorc.actorId, actorData: { "system.traits.dr.value": dr } }).catch(() => {}));
    const { before } = await ctx.engine("overrideContent", { identifier: "fire-bolt", entry: null });
    ctx.restore(() => ctx.engine("overrideContent", { identifier: "fire-bolt", entry: before }).catch(() => {}));
    const rule = entry => ctx.engine("overrideContent", { identifier: "fire-bolt", entry: entry ? { ...(before ?? {}), ...entry } : before });
    await ctx.call("update-actor", { actorId: sorc.actorId, actorData: { "system.traits.dr.value": dr.filter(t => t !== "necrotic") } });

    /** Casts Fire Bolt at the Zombie from a known hit point total; returns what the Sorcerer lost and whether the cost card was posted. */
    const cast = async () => {
      await ctx.setHp(sorc, hpSorc);
      await ctx.setHp(zombi, hpZombi);
      await pause(300);
      const since = await ctx.lastMessageId();
      const used = await ctx.use({ tokenId: sorc.id, itemId, activityType: "attack", targetTokenIds: [zombi.id] });
      await ctx.settle(used.usageMessageId);
      await pause(1500);   // the cost follows the usage card: roll, dice, then the damage
      const cards = (await ctx.messagesSince(since)).filter(m => m.flags?.[MODULE_ID]?.hpCost);
      return { lost: hpSorc - (await ctx.hp(sorc)), cards: cards.length };
    };

    const none = await cast();
    ctx.expect((none.lost === 0) && (none.cards === 0), `no rule: the cast costs nothing (lost ${none.lost}, ${none.cards} cost card)`);

    await rule({ hpCost: { formula: "3", damageType: "necrotic" } });
    await pause(300);
    const plain = await cast();
    ctx.expect(plain.lost === 3, `hpCost 3 necrotic: the Sorcerer loses 3 hit points (lost ${plain.lost})`);
    ctx.expect(plain.cards === 1, `the cost card is posted once (${plain.cards})`);

    await ctx.call("update-actor", { actorId: sorc.actorId, actorData: { "system.traits.dr.value": [...new Set([...dr, "necrotic"])] } });
    await pause(300);
    const resisted = await cast();
    ctx.expect(resisted.lost === 1, `with Resistance to necrotic damage: half, rounded down (lost ${resisted.lost})`);

    await rule({ hpCost: { formula: "3", damageType: "necrotic", irreducible: true } });
    await pause(300);
    const irreducible = await cast();
    ctx.expect(irreducible.lost === 3, `irreducible: the Resistance is ignored (lost ${irreducible.lost})`);

    await rule({ hpCost: { formula: "3", activities: ["aaaaaaaaaaaaaaaa"] } });
    await pause(300);
    const other = await cast();
    ctx.expect((other.lost === 0) && (other.cards === 0), `rule limited to another activity: nothing (lost ${other.lost}, ${other.cards} cost card)`);
  }
};
