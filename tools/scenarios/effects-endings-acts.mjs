/**
 * Effects spec EFF-102, EFF-103 (journal §299, §366) and EFF-46 (§49, §212), in the Arène de test. Spells and Psychic Veil lent to the
 * Magicien from the Player's Handbook; out of combat.
 *  1. Friends on the Bandit until it fails its save: the Bandit carries the charm. Psychic Veil used by the Magicien: it carries the veil.
 *  2. Opposite: the Magicien heals the Guerrier (Cure Wounds): healing is neither damage nor a forced save — the veil and the charm stay.
 *  3. The Magicien forces a save on the Guerrier (Charm Person): the veil ends (its item says `forcesSave` for its bearer), and the
 *     charm on the Bandit ends too (its item says the caster's forced save, on anyone, ends it).
 *  4. The Zombi Burning: "Put out the flames" is in its own token's menu; not in the Guerrier's menu on the Zombi, not in the Zombi's
 *     own menu once the fire is out. Run from the menu: the Zombi is no longer Burning and is Prone.
 * Put back: the effects and statuses placed, Hit Points, the lent items.
 */
const PHB = "Compendium.dnd-players-handbook.";
const PUT_OUT = /Put out the flames|flammes/i;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "effects spec — a forced save ends the veil and the caster's charm, healing does not; « Put out the flames » in the menu",

  async run(ctx) {
    const packs = await ctx.call("list-compendiums", {}).catch(() => null);
    if ( !JSON.stringify(packs ?? "").includes("dnd-players-handbook.spells") ) { ctx.log("Player's Handbook absent: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const bandit = await ctx.token("Bandit");
    const guerrier = await ctx.token("Guerrier");
    const zombi = await ctx.token("Zombi");
    for ( const t of [bandit, guerrier, zombi] ) {
      const hp = await ctx.hp(t);
      ctx.restore(() => ctx.setHp(t, hp));
    }
    ctx.restore(() => ctx.removeEffectsFrom(bandit, "friends"));
    ctx.restore(() => ctx.removeEffectsFrom(mage, "psychic-veil"));
    ctx.restore(() => ctx.removeEffectsFrom(guerrier, "charm-person", "cure-wounds"));
    ctx.restore(async () => { for ( const s of ["burning", "prone"] ) await ctx.removeStatusEffects(zombi, s); });

    const friends = await ctx.ensureItem(mage, `${PHB}spells.Item.phbsplFriends000`);
    const charm = await ctx.ensureItem(mage, `${PHB}spells.Item.phbsplCharmPerso`);
    const cure = await ctx.ensureItem(mage, `${PHB}spells.Item.phbsplCureWounds`);
    const veil = await ctx.ensureItem(mage, `${PHB}classes.Item.phbrgePsychicVei`);
    const charmed = async () => (await ctx.effectsFrom(bandit, "friends")).length > 0;
    const veiled = async () => (await ctx.effectsFrom(mage, "psychic-veil")).length > 0;
    const cast = async (itemId, targetTokenIds, extra={}) => {
      const used = await ctx.use({ tokenId: mage.id, itemId, targetTokenIds, ...extra });
      if ( used?.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      await pause(1500);
      return used;
    };

    // 1. Friends on the Bandit, then the veil.
    for ( let i = 0; (i < 20) && !(await charmed()); i++ ) await cast(friends, [bandit.id]);
    if ( !ctx.expect(await charmed(), "Friends: the Bandit failed its save and carries the charm (20 tries at most)") ) return;
    await cast(veil, [mage.id], { activityId: "sdpp0DBLyxWJjGO7" });
    if ( !ctx.expect(await veiled(), "Psychic Veil: the Magicien carries the veil") ) return;

    // 2. Opposite: healing.
    await ctx.setHp(guerrier, Math.max(1, (await ctx.hp(guerrier)) - 5));
    await cast(cure, [guerrier.id]);
    ctx.expect(await veiled(), "opposite: after healing the Guerrier, the Magicien is still veiled");
    ctx.expect(await charmed(), "opposite: after healing the Guerrier, the Bandit is still charmed");

    // 3. A forced save.
    await cast(charm, [guerrier.id]);
    ctx.expect(!(await veiled()), "Charm Person forces a save: the veil ends");
    ctx.expect(!(await charmed()), "Charm Person forces a save: the charm the Magicien placed on the Bandit ends");

    // 4. Put out the flames, from the menu.
    const labels = async (tokenId, targetId) => (await ctx.engine("menu", { tokenId, targetId }))?.labels ?? [];
    await ctx.call("set-status", { tokenId: zombi.id, statusId: "burning", active: true });
    await pause(800);
    const own = await labels(zombi.id, zombi.id);
    const entry = own.find(l => PUT_OUT.test(l));
    ctx.expect(!!entry, `Burning: « Put out the flames » in the Zombi's own menu (${own.join(" | ")})`);
    const other = await labels(guerrier.id, zombi.id);
    ctx.expect(!other.some(l => PUT_OUT.test(l)), `opposite: not in the Guerrier's menu on the Zombi (${other.join(" | ")})`);
    if ( !entry ) return;
    await ctx.engine("menu", { tokenId: zombi.id, targetId: zombi.id, run: entry });
    let s = null;
    for ( let i = 0; (i < 20) && (!s || s.statuses?.includes("burning")); i++ ) { await pause(300); s = await ctx.engine("stats", { tokenId: zombi.id }); }
    ctx.expect(!s?.statuses?.includes("burning") && s?.statuses?.includes("prone"),
      `run from the menu: no longer Burning, Prone (${JSON.stringify(s?.statuses)})`);
    const after = await labels(zombi.id, zombi.id);
    ctx.expect(!after.some(l => PUT_OUT.test(l)), `opposite: the fire out, the entry is gone (${after.join(" | ")})`);
  }
};
