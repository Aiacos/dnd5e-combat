/**
 * Effects spec EFF-67 (journal §16.38), EFF-115 (§42.2, §53) and EFF-09 (§17.3), in the Arène de test. Spells lent from the Player's
 * Handbook; out of combat. The setting `vision` (simulated vision) is fixed on.
 *  1. Prayer of Healing by the Clerc on the Guerrier: its effect ends on a Long Rest (its item says so). Opposite: a Short Rest leaves it.
 *  2. Haste by the Magicien on the Guerrier, the Guerrier at 0 Hit Points when the concentration ends: no lethargy. Opposite: cast
 *     again, the Guerrier above 0, the concentration ends: the lethargy is placed.
 *  3. The Guerrier Frightened by an effect whose item belongs to the Zombi, the Zombi in sight: its attack on the Bandit has the
 *     Frightened Disadvantage. Frightened set by hand (no known source): the Disadvantage too. Opposite: the Guerrier Blinded, with only
 *     the Zombi's fear, sees no source: no Frightened Disadvantage.
 * Put back: effects, statuses, Hit Points, the setting, the lent items.
 */
const SPELLS = "Compendium.dnd-players-handbook.spells.Item";
const TAG = "das-spec-fear";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const DOWN = ["unconscious", "incapacitated", "prone", "dead", "stable", "frightened", "blinded"];

export default {
  name: "effects spec — an effect ends on the rest its item names; no lethargy at 0 HP; the fear's source is the effect's creature",

  async run(ctx) {
    const packs = await ctx.call("list-compendiums", {}).catch(() => null);
    if ( !JSON.stringify(packs ?? "").includes("dnd-players-handbook.spells") ) { ctx.log("Player's Handbook absent: not applicable"); return; }
    const clerc = await ctx.token("Clerc");
    const mage = await ctx.token("Magicien");
    const guerrier = await ctx.token("Guerrier");
    const zombi = await ctx.token("Zombi");
    const bandit = await ctx.token("Bandit");
    const hp0 = await ctx.hp(guerrier);
    ctx.restore(async () => { await ctx.setHp(guerrier, hp0); for ( const s of DOWN ) await ctx.removeStatusEffects(guerrier, s); });
    ctx.restore(() => ctx.removeEffectsFrom(guerrier, "prayer-of-healing", "haste"));
    ctx.restore(() => ctx.removeStatusEffects(mage, "concentrating"));
    const vision = await ctx.engine("setting", { key: "vision", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "vision", value: vision.before }));
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args: { g: guerrier.id, z: zombi.id, tag: TAG, ...args } }))?.result;
    ctx.restore(() => script(`
      const actor = canvas.tokens.get(args.g)?.actor;
      const ids = actor?.effects.filter(e => e.getFlag("world", args.tag)).map(e => e.id) ?? [];
      if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
      return ids.length;`));
    const use = async (token, itemId, targets, { roll=false }={}) => {
      const used = await ctx.use({ tokenId: token.id, itemId, activityId: "dnd5eactivity000", targetTokenIds: targets });
      // A healing spell waits for its roll (the card button) before its effect is placed.
      if ( roll && used?.usageMessageId ) { await pause(800); await ctx.engine("rollCard", { messageId: used.usageMessageId }); }
      if ( used?.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      await pause(1500);
    };

    // 1. Prayer of Healing, then the rests.
    const prayer = await ctx.ensureItem(clerc, `${SPELLS}.phbsplPrayerofHe`);
    await ctx.setHp(guerrier, Math.max(1, hp0 - 5));
    await use(clerc, prayer, [guerrier.id], { roll: true });
    const prayed = async () => (await ctx.effectsFrom(guerrier, "prayer-of-healing")).length > 0;
    const placed = await prayed();
    if ( !placed ) ctx.log(`Guerrier effects: ${JSON.stringify(await ctx.engine("effectOrigins", { tokenId: guerrier.id }))}`);
    if ( ctx.expect(placed, "Prayer of Healing: the Guerrier carries its effect") ) {
      await ctx.engine("shortRest", { tokenId: guerrier.id });
      await pause(1000);
      ctx.expect(await prayed(), "opposite: after a Short Rest the effect stays");
      await ctx.engine("longRest", { tokenId: guerrier.id });
      await pause(1500);
      ctx.expect(!(await prayed()), "after a Long Rest the effect is gone");
    }

    // 2. Haste: no lethargy at 0 HP; the lethargy above 0.
    const haste = await ctx.ensureItem(mage, `${SPELLS}.phbsplHaste00000`);
    const hasteEffects = async () => (await ctx.effectsFrom(guerrier, "haste")).map(e => e.effect ?? "");
    for ( const atZero of [true, false] ) {
      await ctx.setHp(guerrier, hp0);
      for ( const s of DOWN ) await ctx.removeStatusEffects(guerrier, s);
      await ctx.removeEffectsFrom(guerrier, "haste");
      await use(mage, haste, [guerrier.id]);
      const on = await hasteEffects();
      if ( !ctx.expect(on.length === 1, `Haste on the Guerrier (${JSON.stringify(on)})`) ) continue;
      if ( atZero ) { await ctx.setHp(guerrier, 0); await pause(1500); }
      await ctx.removeStatusEffects(mage, "concentrating");
      await pause(2500);
      const left = await hasteEffects();
      if ( atZero ) ctx.expect(left.length === 0, `the Guerrier at 0 HP when Haste ends: no lethargy (${JSON.stringify(left)})`);
      else ctx.expect(left.length === 1 && !on.includes(left[0]), `opposite, above 0 HP: the lethargy is placed (${JSON.stringify(left)})`);
    }
    await ctx.removeEffectsFrom(guerrier, "haste");
    await ctx.setHp(guerrier, hp0);
    for ( const s of DOWN ) await ctx.removeStatusEffects(guerrier, s);
    await pause(800);

    // 3. The fear's source.
    const sword = await ctx.itemId(guerrier.id, "greatsword");
    const reasons = async () => (await ctx.engine("attackReasons", { attackerId: guerrier.id, targetId: bandit.id, itemId: sword }))?.disadvantage ?? [];
    await script(`
      const zombi = canvas.tokens.get(args.z)?.actor;
      const source = zombi?.items.contents[0];
      await canvas.tokens.get(args.g)?.actor?.createEmbeddedDocuments("ActiveEffect", [{ name: "Spec fear", img: "icons/svg/terror.svg",
        statuses: ["frightened"], origin: source?.uuid ?? null, flags: { world: { [args.tag]: true } } }]);
      return source?.uuid ?? null;`);
    await pause(800);
    const seen = await reasons();
    ctx.expect(seen.includes("attacker.frightened"), `Frightened by the Zombi, the Zombi in sight: Disadvantage (${JSON.stringify(seen)})`);
    await ctx.call("set-status", { tokenId: guerrier.id, statusId: "blinded", active: true });
    await pause(800);
    const blind = await reasons();
    ctx.expect(!blind.includes("attacker.frightened"), `opposite: Blinded, the source out of sight — no Frightened Disadvantage (${JSON.stringify(blind)})`);
    await ctx.call("set-status", { tokenId: guerrier.id, statusId: "frightened", active: true });
    await pause(800);
    const unknown = await reasons();
    ctx.expect(unknown.includes("attacker.frightened"), `Frightened also set by hand (source unknown): Disadvantage (${JSON.stringify(unknown)})`);
  }
};
