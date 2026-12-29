/**
 * Area spell with a saving throw, instantaneous: the Sorcerer's Burning Hands, area placed on the
 * Zombie (NPC: the engine rolls its saving throw itself). Saving throw succeeded ⇔ roll ≥ DC; damage
 * halved on a success; token HP consistent; area removed afterwards.
 */
export default {
  name: "sauvegarde de zone — Mains brûlantes sur un Zombi",

  async run(ctx) {
    const sorc = await ctx.token("Ensorceleur");
    const zombi = await ctx.token("Zombi");
    const hp0 = await ctx.hp(zombi);
    ctx.restore(() => ctx.setHp(zombi, hp0));
    // The Zombie has only 15 HP: damage capped at its remaining HP would skew "damage applied = roll".
    // High HP for the duration of the test.
    await ctx.setHp(zombi, 100);
    const regionsBefore = (await ctx.call("list-scene-objects", { types: ["Region"] })).objects.Region ?? [];

    const box = await ctx.box(zombi);
    const used = await ctx.use({ tokenId: sorc.id, identifier: "burning-hands", activityType: "save", area: { shape: "rectangle", ...box } });
    ctx.expect(used.used && !!used.regionId, "activité utilisée et zone posée sur le Zombi");
    ctx.log(`zone : région ${used.regionId}, message ${used.usageMessageId}`);
    if ( used.regionId ) ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: used.regionId }).catch(() => {}));

    const r = await ctx.settle(used.usageMessageId);
    ctx.expect(r.step === "done", `résolution tranchée (« ${r.step} »)`);
    const target = r.targets.find(t => t.name === "Zombi") ?? r.targets[0];
    ctx.expect(!!target && (r.targets.length === 1), `une seule cible atteinte par la zone : ${r.targets.map(t => t.name).join(", ")}`);
    if ( !target ) return;

    const { dc, ability } = r.plan.save;
    ctx.expect(!!target.save && (target.save.total !== null), `sauvegarde ${ability} DD ${dc} lancée par le moteur (${target.save?.total})`);
    if ( target.save?.total !== null ) {
      ctx.expect(target.save.success === (target.save.total >= dc), `réussite ⇔ ${target.save.total} ≥ ${dc} (${target.save.success ? "réussie" : "ratée"})`);
    }
    const damage = (await ctx.messagesSince(used.usageMessageId)).find(m => m.type === "damage");
    const total = (damage?.rolls ?? []).reduce((sum, roll) => sum + (roll.total ?? 0), 0);
    const expected = target.save?.success ? Math.floor(total / 2) : total;
    ctx.expect(!!damage && total > 0, `jet de dégâts de l'auteur (${total})`);
    ctx.expect(target.damage?.applied === expected, `dégâts appliqués ${target.damage?.applied} = ${target.save?.success ? "moitié de" : ""} ${total}`);
    const after = await ctx.hp(zombi);
    ctx.expect(100 - after === target.damage?.applied, `PV lus sur le token 100 → ${after}`);

    // The engine leaves the area for a few seconds (animations of other modules) before removing it.
    let regionsAfter = [];
    for ( const until = Date.now() + 10000; Date.now() < until; ) {
      regionsAfter = (await ctx.call("list-scene-objects", { types: ["Region"] })).objects.Region ?? [];
      if ( regionsAfter.length === regionsBefore.length ) break;
      await new Promise(r => setTimeout(r, 500));
    }
    ctx.expect(regionsAfter.length === regionsBefore.length, `zone instantanée retirée (${regionsAfter.length} région(s), comme avant)`);
  }
};
