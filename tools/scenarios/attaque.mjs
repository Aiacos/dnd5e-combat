/**
 * Ranged spell attack: Sorcerer's Fire Bolt on a Zombie. We fire until
 * a hit lands once (four tries at most) so as to exercise the damage path too; each shot,
 * hit or miss, is checked.
 */
export default {
  name: "attaque — Trait de feu → Zombi",

  async run(ctx) {
    const sorc = await ctx.token("Ensorceleur");
    const zombi = await ctx.token("Zombi");
    const hp0 = await ctx.hp(zombi);
    ctx.restore(() => ctx.setHp(zombi, hp0));

    let hits = 0;
    for ( let shot = 1; shot <= 4 && !hits; shot++ ) {
      const before = await ctx.hp(zombi);
      const used = await ctx.use({ tokenId: sorc.id, identifier: "fire-bolt", activityType: "attack", targetTokenIds: [zombi.id] });
      ctx.expect(used.used && used.attackRolled, `shot ${shot}: activity used and attack roll made`);
      const r = await ctx.settle(used.usageMessageId);
      const target = r.targets[0];
      const { total, isCritical, isFumble } = r.attack.roll;
      const shouldHit = isCritical || (!isFumble && (total >= target.ac));
      ctx.expect(target.hit === shouldHit, `shot ${shot}: ${total} against AC ${target.ac} → ${target.hit ? "touché" : "raté"}, as it should be`);
      ctx.expect(r.step === (target.hit ? "done" : "missed"), `shot ${shot}: step « ${r.step} »`);

      const after = await ctx.hp(zombi);
      if ( target.hit ) {
        hits++;
        const damage = (await ctx.messagesSince(used.usageMessageId)).find(m => m.type === "damage");
        ctx.expect(!!damage, `shot ${shot}: a damage roll chained`);
        ctx.expect(!!r.damageRoll && (target.damage?.applied ?? null) !== null, `shot ${shot}: damage recorded (${target.damage?.applied} HP)`);
        ctx.expect(before - after === target.damage?.applied, `shot ${shot}: HP read on the token ${before} → ${after}, = ${target.damage?.applied} applied`);
        ctx.expect(!(damage?.flags?.["dnd5e-combat"]?.bonuses ?? damage?.flags?.bonuses)?.length, `shot ${shot}: no bonus damage (no Maléfice)`);
      }
      else ctx.expect(after === before, `shot ${shot}: HP intact on a miss (${after})`);
    }
    ctx.expect(hits > 0, "at least one shot hit in four tries (damage path exercised)");
  }
};
