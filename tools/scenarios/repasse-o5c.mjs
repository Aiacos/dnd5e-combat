/**
 * §341, batch O5c of the item pass: on-hit options, Critical Hits. Test arena (Fighter, Zombie).
 *  1. Ring of the Ram: on a hit, the Zombie is pushed back 5 ft.
 *  2. Attached rules: Staff of Striking (on-hit boon `hitRider`); Sword of Sharpness placed on a Longsword (`-enchanted` rule:
 *     Exhaustion on a Critical Hit — a Critical Hit cannot be forced in a scenario).
 */
const MODULE_ID = "dnd5e-combat";
const DMG = "Compendium.dnd-dungeon-masters-guide.equipment.Item.";
const PHB = "Compendium.dnd-players-handbook.equipment.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "repasse-o5c — Anneau du bélier (poussée), Bâton percussif et Épée acérée (règles attachées)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Guerrier", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Guerrier or Zombi missing: not applicable"); return; }
    if ( !JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => null)) ?? "").includes("dnd-dungeon-masters-guide.equipment") ) {
      ctx.log("Dungeon Master's Guide missing: not applicable"); return;
    }
    const fighter = await ctx.token("Guerrier");
    const zombi = await ctx.token("Zombi");
    const hp0 = await ctx.hp(zombi);
    const home = await ctx.position(zombi);
    ctx.restore(() => ctx.setHp(zombi, hp0));
    ctx.restore(() => ctx.call("move-token", { tokenId: zombi.id, x: home.x, y: home.y, elevation: home.elevation }).catch(() => null));

    // 1. Ring of the Ram.
    const ram = await ctx.ensureItem(fighter, `${DMG}dmgRingOfTheRam0`, { ready: true });   // Guide 3.0.0: activities visible if attuned
    let pushed = null;
    for ( let i = 0; (i < 20) && (pushed === null); i++ ) {
      await ctx.call("move-token", { tokenId: zombi.id, x: home.x, y: home.y, elevation: home.elevation }).catch(() => null);
      await ctx.setHp(zombi, hp0);
      await pause(400);
      const used = await ctx.use({ tokenId: fighter.id, itemId: ram, activityType: "attack", consume: false, targetTokenIds: [zombi.id],
        usageConfig: { [MODULE_ID]: { confirmed: true } } });
      const r = await ctx.settle(used.usageMessageId).catch(() => null);
      if ( r?.targets?.find(t => t.name === "Zombi")?.hit !== true ) continue;
      await pause(1500);
      const at = await ctx.position(zombi);
      pushed = Math.hypot(at.x - home.x, at.y - home.y);
    }
    const grid = await ctx.gridSize();
    ctx.expect((pushed !== null) && (Math.abs(pushed - grid) < grid / 2), `Anneau du bélier: hit, the Zombi is pushed back one square (${pushed} px, square ${grid} px)`);

    // 2. Attached rules.
    await ctx.ensureItem(fighter, `${DMG}dmgStaffOfStriki`, { ready: true });
    const sword = await ctx.ensureItem(fighter, `${PHB}phbwepLongsword0`);
    const sharp = await ctx.ensureItem(fighter, `${DMG}dmgSwordOfSharpn`);
    const { effectId } = await ctx.engine("enchant", { tokenId: fighter.id, itemId: sharp, activityId: "ximpnpVgz8dZ2q9R", targetItemId: sword }).catch(err => ({ error: err.message }));
    ctx.expect(!!effectId, "the Épée acérée enchants the Épée longue");
    const rules = (await ctx.engine("identify", { tokenId: fighter.id })) ?? [];
    const staff = rules.find(r => r.identifier === "staff-of-striking");
    ctx.expect((staff?.rules ?? []).includes("hitRider"), `Bâton percussif: rider on hit (${(staff?.rules ?? []).join(", ")})`);
    const enchanted = rules.find(r => r.id === sword);
    ctx.expect((enchanted?.triggers ?? []).some(t => t.if?.["hit.critical"] === true), `Épée longue enchanted: Exhaustion on a critical (${JSON.stringify(enchanted?.triggers ?? null).slice(0, 160)})`);
    if ( effectId ) {
      const { data: tok } = await ctx.call("get-scene-object", { type: "Token", objectId: fighter.id });
      await ctx.call("remove-embedded-item", { documentType: "Actor", id: tok.actorId, itemId: sword }).catch(() => null);
    }
  }
};
