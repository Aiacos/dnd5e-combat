/**
 * §360, batch O9g of the item pass. Test arena (Fighter).
 *  1. Ring of Invisibility (created from the Guide: the data fix adds its activity and its effect) worn and attuned:
 *     "Turn Invisible" makes the Fighter Invisible.
 *  2. The Jester: "Card Effect: Advantage" places a 72 h effect — Wisdom (Perception) with Advantage.
 */
const MODULE_ID = "dnd5e-combat";
const DMG = "Compendium.dnd-dungeon-masters-guide.equipment.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "repasse-o9g — Anneau d'invisibilité, Le Bouffon",

  async run(ctx) {
    const fighter = await ctx.token("Guerrier").catch(() => null);
    if ( !fighter ) { ctx.log("Guerrier missing: not applicable"); return; }
    if ( !JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => null)) ?? "").includes("dnd-dungeon-masters-guide.equipment") ) {
      ctx.log("Dungeon Master's Guide missing: not applicable"); return;
    }
    const fixes = await ctx.engine("setting", { key: "dataFixes" });
    ctx.restore(() => ctx.engine("setting", { key: "dataFixes", value: fixes.before }));
    await ctx.engine("setting", { key: "dataFixes", value: true });
    ctx.restore(async () => { await ctx.removeStatusEffects(fighter, "invisible").catch(() => {}); await ctx.removeEffectsNamed(fighter, /Invisib/i).catch(() => {}); });
    const { data: ftok } = await ctx.call("get-scene-object", { type: "Token", objectId: fighter.id });
    const ring = await ctx.ensureItem(fighter, `${DMG}dmgRingOfInvisib`);
    await pause(1500);
    await ctx.call("upsert-actor-item", { actorId: ftok.actorId, itemData: { system: { equipped: true, attuned: true } }, match: { path: "_id", value: ring } });
    const acts = Object.keys((await ctx.engine("itemData", { tokenId: fighter.id, itemId: ring, paths: ["system.activities"] }))?.["system.activities"] ?? {});
    ctx.expect(acts.includes("dasRingInvisible"), `the ring has received its activity (${acts.join(", ") || "none"})`);
    const used = await ctx.use({ tokenId: fighter.id, itemId: ring, activityId: "dasRingInvisible", consume: false,
      usageConfig: { [MODULE_ID]: { confirmed: true } } }).catch(err => ({ error: err.message }));
    if ( used.usageMessageId ) await ctx.settle(used.usageMessageId).catch(() => null);
    await pause(1500);
    const st = (await ctx.engine("stats", { tokenId: fighter.id }))?.statuses ?? [];
    ctx.expect(st.includes("invisible"), `« Turn Invisible »: the Guerrier is Invisible (${st.join(", ") || "nothing"} ${used.error ?? ""})`);

    // 2. The Jester.
    ctx.restore(() => ctx.removeEffectsNamed(fighter, /Jester/i).catch(() => {}));
    const jester = await ctx.ensureItem(fighter, `${DMG}dmgDmtJester0000`);
    await pause(1500);
    const card = await ctx.use({ tokenId: fighter.id, itemId: jester, activityId: "6WJ08JWazu3OZign", consume: false,
      usageConfig: { [MODULE_ID]: { confirmed: true } } }).catch(err => ({ error: err.message }));
    if ( card.usageMessageId ) await ctx.settle(card.usageMessageId).catch(() => null);
    await pause(1500);
    const eff = (await ctx.effects(fighter)).find(e => /Jester/i.test(e.name ?? ""));
    ctx.expect(!!eff, `Le Bouffon: effect placed (${eff?.name ?? "none"}, duration ${JSON.stringify(eff?.duration ?? null)})`);
    const mark = await ctx.lastMessageId();
    await ctx.engine("rollCheck", { tokenId: fighter.id, skill: "prc" }).catch(() => null);
    await pause(1500);
    const roll = (await ctx.messagesSince(mark)).flatMap(m => m.rolls ?? []).find(r => /d20/.test(r.formula ?? ""));
    ctx.expect(!!roll && /2d20|adv|kh/.test(roll.formula), `Perception with Advantage (${roll?.formula ?? "no roll"})`);
  }
};
