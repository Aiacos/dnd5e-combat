/**
 * "Lasting area, sibling activity" building block (SPEC §16): Stinking Cloud (added to the Wizard for the
 * scenario's duration). "Create Cloud" (utility, no effect) places the Sphere on the Fighter; nothing to resolve at
 * placement. In combat, when the Fighter STARTS their turn inside, the engine replays the sibling "Start-of-Turn Save"
 * (`replay` with `activity`): Constitution saving throw, Poisoned on a failure.
 * On the Fighter, not the Zombie: immune to Poisoned, the Zombie is not affected by the cloud (§16.8).
 * Content `stinking-cloud`: `{ on: "turnStart", do: [{ type: "replay", activity: … }] }`, the sibling under its two
 * identifiers (`dnd5eactivity000` up to dnd5e 6.0 and in the Player's Handbook, `pyaS54TcG7kx15V2` in the dnd5e 6.1 SRD).
 */
export default {
  name: "zone à activité sœur — Nuage nauséabond, début de tour du Guerrier dedans",

  async run(ctx) {
    const mage = await ctx.token("Magicien");
    const guerrier = await ctx.token("Guerrier");   // PC without player: the engine rolls for it
    ctx.restore(() => ctx.removeStatusEffects(guerrier, "poisoned"));
    ctx.restore(async () => {
      for ( const e of (await ctx.effects(mage)).filter(e => /concentr/i.test(e.name ?? "")) ) {
        await ctx.call("remove-embedded-effect", { uuid: `Actor.${mage.actorId}`, effectId: e._id ?? e.id }).catch(() => {});
      }
    });
    await ctx.ensureItem(mage, "Compendium.dnd5e.spells24.Item.phbsplStinkingCl");

    const box = await ctx.box(guerrier);
    const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const used = await ctx.use({ tokenId: mage.id, identifier: "stinking-cloud", activityType: "utility", area: { shape: "circle", ...centre, radius: box.width } });
    ctx.expect(used.used && !!used.regionId, "cloud placed on the Guerrier by the utility activity");
    if ( used.regionId ) ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: used.regionId }).catch(() => {}));
    await new Promise(res => setTimeout(res, 2000));
    const region = used.regionId ? (await ctx.call("get-scene-object", { type: "Region", objectId: used.regionId })).data : null;
    const state = region?.flags?.["dnd5e-combat"]?.area;
    ctx.expect(!!state?.usage && ["dnd5eactivity000", "pyaS54TcG7kx15V2"].includes(state.activity), `area kept as a lasting area, sister to replay (${JSON.stringify(state && { on: state.on, activity: state.activity })})`);
    ctx.expect(!(await ctx.resolution(used.usageMessageId)), "nothing to resolve at placement (the utility has no plan)");

    await ctx.startCombat([mage, guerrier]);
    let replayed = null;
    for ( let i = 0; i < 4 && !replayed; i++ ) {
      await ctx.nextTurn();
      await new Promise(res => setTimeout(res, 2500));
      const messages = await ctx.messagesSince(used.usageMessageId);
      replayed = messages.find(m => (m.type === "usage") && (m.flags?.["dnd5e-combat"]?.areaTick ?? m.flags?.areaTick)?.event === "turnStart");
    }
    ctx.expect(!!replayed, "start of the Guerrier's turn in the cloud: the sister replayed (areaTick turnStart)");
    if ( !replayed ) return;
    const r = await ctx.settle(replayed.id);
    ctx.expect(r.step === "done", `replay resolution settled (« ${r.step} »)`);
    ctx.expect(r.plan.save?.ability === "con", `it is the sister's Constitution save (${r.plan.save?.ability} DC ${r.plan.save?.dc})`);
    const t = r.targets.find(x => x.name === "Guerrier");
    ctx.expect(!!t?.save && (t.save.success === (t.save.total >= r.plan.save.dc)), `save ${t?.save?.total}: ${t?.save?.success ? "succeeded" : "failed"}`);
    await new Promise(res => setTimeout(res, 800));
    const poisoned = (await ctx.effects(guerrier)).some(e => (e.statuses ?? []).includes("poisoned"));
    ctx.expect(poisoned === !t?.save?.success, `Empoisonné ${poisoned ? "placed" : "absent"}, consistent with the save`);
    // Turn spec TRN-30 (§158): a failed save leaves no Action and no Bonus Action for the turn; a success leaves both.
    const b = await ctx.engine("budget", { tokenId: guerrier.id });
    const none = (b?.action === 0) && (b?.bonus === 0);
    const whole = (b?.action === 1) && (b?.bonus === 1);
    ctx.expect(t?.save?.success ? whole : none,
      `save ${t?.save?.success ? "made: Action and Bonus Action kept" : "failed: no Action, no Bonus Action"} (action ${b?.action}, bonus ${b?.bonus})`);
  }
};
