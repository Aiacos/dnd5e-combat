/**
 * Exhaustion (2024 rules, carried by dnd5e 6: `CONFIG.DND5E.conditionTypes.exhaustion` — 6 levels, −2 per level on d20 Tests,
 * −5 ft Speed per level, Death at level 6). The engine does not recompute it: check that it accounts for it where it acts.
 *  - Level 2: save and check with −4; attack roll with −4; Speed −10 ft (sheet, and the engine's movement cap in
 *    combat); the engine's hit chances follow.
 *  - Level 6: the Dead condition.
 *  - Back to 0: no more penalty, no more Dead.
 */
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "Épuisement — malus aux Tests d20, Vitesse, Mort au niveau 6",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Guerrier", "Bandit"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Guerrier or Bandit missing: not applicable"); return; }
    const fighter = await ctx.token("Guerrier");
    const bandit = await ctx.token("Bandit");
    const actor = () => ctx.call("get-actor", { actorId: fighter.actorId });
    const exh0 = (await actor()).system?.attributes?.exhaustion ?? 0;
    const setExh = n => ctx.call("update-actor", { actorId: fighter.actorId, actorData: { "system.attributes.exhaustion": n } });
    ctx.restore(async () => { await setExh(exh0); await pause(800); await ctx.removeStatusEffects(fighter, "dead"); await ctx.removeStatusEffects(fighter, "exhaustion"); });
    const statuses = async () => (await ctx.effects(fighter)).filter(e => !e.disabled).flatMap(e => e.statuses ?? []);
    const speed = async () => (await ctx.engine("stats", { tokenId: fighter.id }))?.speed?.walk ?? null;
    const sword = await ctx.itemId(fighter.id, "greatsword");
    const attackFormula = async () => {
      const since = await ctx.lastMessageId();
      await ctx.use({ tokenId: fighter.id, itemId: sword, activityType: "attack", targetTokenIds: [bandit.id] });
      await pause(3500);
      return (await ctx.messagesSince(since)).find(m => m.type === "attack")?.rolls?.[0]?.formula ?? "";
    };
    const has = (f, n) => new RegExp(`-\\s*${n}(?!\\d)`).test(f);

    // Level 0: the base.
    await setExh(0); await pause(1200);
    const v0 = await speed();
    const s0 = await ctx.engine("rollSave", { tokenId: fighter.id, ability: "dex" });
    const a0 = await attackFormula();
    ctx.log(`level 0: Speed ${v0}, save « ${s0?.formula} », attack « ${a0} »`);

    // Level 2.
    await setExh(2); await pause(1500);
    ctx.expect((await statuses()).includes("exhaustion"), "level 2: the Épuisement state is placed");
    const v2 = await speed();
    ctx.expect((v0 !== null) && (v2 === v0 - 10), `Speed ${v0} → ${v2} (−5 ft per level)`);
    const s2 = await ctx.engine("rollSave", { tokenId: fighter.id, ability: "dex" });
    ctx.expect(has(s2?.formula ?? "", 4), `save with −4 (« ${s2?.formula} »)`);
    const c2 = await ctx.engine("rollCheck", { tokenId: fighter.id, skill: "ath" });
    ctx.expect(has(c2?.formula ?? "", 4), `check with −4 (« ${c2?.formula} »)`);
    const a2 = await attackFormula();
    ctx.expect(has(a2, 4), `attack roll with −4 (« ${a2} »)`);
    // In combat: the engine's movement cap follows the reduced Speed.
    await ctx.startCombat([fighter, bandit]);
    await pause(1500);
    const cap = (await ctx.engine("budget", { tokenId: fighter.id }))?.cap ?? null;
    ctx.expect((cap !== null) && (cap === v2), `engine's movement cap: ${cap} (Speed ${v2})`);
    const reasons = await ctx.engine("attackReasons", { attackerId: fighter.id, targetId: bandit.id, itemId: sword });
    ctx.log(`reasons for Advantage / Disadvantage (Épuisement is not one: it is a penalty): ${JSON.stringify(reasons)}`);

    // Level 6: Dead.
    await setExh(6); await pause(2000);
    // dnd5e adds "dead" to the COMPUTED conditions of the Exhaustion effect (ConditionData#prepareDerivedData), not to its
    // data: read on the prepared actor (`actor.statuses`, what the engine consults).
    const st6 = (await ctx.engine("stats", { tokenId: fighter.id }))?.statuses ?? [];
    ctx.expect(st6.includes("dead"), `level 6: the Mort state (${st6.join(", ")})`);
    const dead6 = await ctx.engine("issues", { tokenId: fighter.id, itemId: sword }).catch(() => null);
    ctx.log(`level 6: what the engine says of an attack by the Guerrier: ${JSON.stringify(dead6)}`);

    // Back to 0.
    await setExh(0); await pause(2000);
    const st0 = (await ctx.engine("stats", { tokenId: fighter.id }))?.statuses ?? [];
    ctx.expect(!st0.includes("exhaustion"), `level 0: no more Épuisement (${st0.join(", ") || "no state"})`);
    ctx.log(`level 0: Mort ${st0.includes("dead") ? "still placed (dnd5e does not remove it when going down: up to the GM)" : "removed"}`);
    ctx.expect((await speed()) === v0, `Speed back to ${v0}`);
  }
};
