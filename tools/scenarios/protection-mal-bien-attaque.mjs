/**
 * Diagnosis of a Discord report (2026-12-16): Protection from Evil and Good — an undead attacking the protected target rolls with
 * Disadvantage. The rule is per-item content (content/triggers.mjs, `preAttackRoll` via the effect), so it plays at Full only
 * (core/engine/levels.mjs): at another level the scenario says so and checks nothing.
 * For each data source a table without premium modules has (dnd5e's SRD 5.2 and SRD 5.1 compendiums), the Wizard casts the spell on
 * the Fighter, then:
 *  1. the Fighter carries the spell's effect;
 *  2. the Zombie (undead) attacking the Fighter: the engine's reason « content.<spell> » (attackReasons) and a real attack roll with
 *     Disadvantage (2d20kl or 2d20dis);
 *  3. opposite: the Zombie made humanoid for the test — no such reason, and the roll is not at Disadvantage for that reason.
 */
const MODULE_ID = "dnd5e-combat";
const SOURCES = [
  ["SRD 5.2", "Compendium.dnd5e.spells24.Item.phbEvilAndGoodPr"],
  ["SRD 5.1", "Compendium.dnd5e.spells.Item.xmDBqZhRVrtLP8h2"]
];
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "protection-mal-bien-attaque — Protection from Evil and Good: an undead attacks the protected target with Disadvantage",

  async run(ctx) {
    const level = (await ctx.engine("setting", { key: "automationLevel" }))?.now ?? "full";
    if ( !["full", "cinematic"].includes(level) ) { ctx.log(`automation level ${level}: per-item content is off, not applicable`); return; }
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Guerrier", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Guerrier, Zombi needed: not applicable"); return; }
    const [wizard, fighter, zombie] = await Promise.all(["Magicien", "Guerrier", "Zombi"].map(n => ctx.token(n)));
    const run = code => ctx.call("run-script", { waitMs: 8000, code }).then(r => r?.result ?? r);

    // The Zombie's creature type, put back at the end (token delta, as `protection-mal-bien` does).
    const { data: z0 } = await ctx.call("get-scene-object", { type: "Token", objectId: zombie.id });
    const type0 = z0.delta?.system?.details?.type?.value ?? null;
    ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: zombie.id,
      data: type0 === null ? { "delta.system.details.type.-=value": null } : { "delta.system.details.type.value": type0 } }).catch(() => {}));
    const setType = value => ctx.call("update-scene-object", { type: "Token", objectId: zombie.id, data: { "delta.system.details.type.value": value } });
    ctx.restore(() => ctx.removeEffectsFrom(fighter, "protection-from-evil-and-good"));
    ctx.restore(() => ctx.removeEffectsNamed(wizard, /concentr/i).catch(() => {}));

    const attack = await run(`const a = canvas.tokens.get(${JSON.stringify(zombie.id)}).actor;
      const i = a.items.find(i => i.system.activities?.some(x => x.type === "attack")); return i ? { id: i.id, name: i.name } : null;`);
    if ( !attack ) { ctx.log("the Zombie has no attack: not applicable"); return; }

    /** The Zombie attacks the Fighter: the engine's reasons and the formula of the real roll. */
    const zombieAttacks = async () => {
      const reasons = await ctx.engine("attackReasons", { attackerId: zombie.id, targetId: fighter.id, itemId: attack.id });
      const since = await ctx.lastMessageId();
      await ctx.use({ tokenId: zombie.id, itemId: attack.id, activityType: "attack", targetTokenIds: [fighter.id] });
      let roll = null;
      for ( const stop = Date.now() + 20000; !roll && (Date.now() < stop); await pause(800) ) {
        roll = (await ctx.messagesSince(since)).find(m => m.type === "attack");
      }
      await pause(1500);
      return { reasons: reasons.disadvantage, formula: roll?.rolls?.[0]?.formula ?? "", modifiers: roll?.flags?.[MODULE_ID]?.modifiers ?? null };
    };

    for ( const [label, uuid] of SOURCES ) {
      await ctx.removeEffectsFrom(fighter, "protection-from-evil-and-good");
      await ctx.removeEffectsNamed(wizard, /concentr/i).catch(() => {});
      await setType(type0 ?? "undead");
      const spellId = await ctx.ensureItem(wizard, uuid, { byUuid: true, system: { method: "atwill" } });
      await ctx.use({ tokenId: wizard.id, itemId: spellId, targetTokenIds: [fighter.id] });
      await pause(2000);
      if ( !ctx.expect((await ctx.effectsFrom(fighter, "protection-from-evil-and-good")).length > 0, `${label}: the Fighter carries the spell's effect`) ) continue;

      await setType("undead");
      await pause(800);
      let r = await zombieAttacks();
      const ours = r.reasons.filter(x => x.startsWith("content.") && /evil/i.test(x));
      ctx.expect(ours.length > 0, `${label}: undead attacker, engine reason (${r.reasons.join(", ") || "none"})`);
      ctx.expect(/kl|dis/.test(r.formula), `${label}: undead attacker, roll at Disadvantage (${r.formula || "no roll"})`);

      await setType("humanoid");
      await pause(800);
      r = await zombieAttacks();
      ctx.expect(!r.reasons.some(x => x.startsWith("content.") && /evil/i.test(x)), `${label}: humanoid attacker, no such reason (${r.reasons.join(", ") || "none"})`);
      if ( !r.reasons.length ) ctx.expect(!/kl|dis/.test(r.formula), `${label}: humanoid attacker, normal roll (${r.formula || "no roll"})`);
    }
  }
};
