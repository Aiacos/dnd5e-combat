/**
 * §214: Armor Training — the Wizard of `dnd-6` (no armor training) dons chain mail and a shield from the dnd5e SRD 2024
 * compendium.
 *  1. Shield without training: the engine's effect removes its bonus — AC 16 (chain mail), not 18.
 *  2. Armor without training: Disadvantage on Dexterity saving throws (not Wisdom), reason "Armor without training" on a
 *     Strength or Dexterity attack, and casting a spell is a legality issue.
 *  3. Armor and shield removed: no more effect, no more issue.
 * Removes the lent items.
 */
const MODULE_ID = "dnd5e-combat";
const SRD = "Compendium.dnd5e.equipment24.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "armure sans formation — Désavantage Force/Dextérité, pas de sorts, bouclier sans bonus",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( ["Magicien", "Zombi"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Magicien and Zombi required: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const zombie = await ctx.token("Zombi");
    const stats = () => ctx.engine("stats", { tokenId: mage.id });
    const ac0 = (await stats()).ac;
    const lent = [];
    ctx.restore(async () => { for ( const id of lent ) await ctx.call("remove-embedded-item", { documentType: "Actor", id: mage.actorId, itemId: id }).catch(() => {}); });
    const items = async () => (await ctx.call("get-actor", { actorId: mage.actorId })).items ?? [];
    const penalty = async () => (await ctx.effects(mage)).find(e => e.flags?.[MODULE_ID]?.untrainedShield || /sans formation|without training/i.test(e.name ?? "")) ?? null;

    // Chain mail and a shield from the SRD, equipped, marked by the scenario: never found by name (the Wizard's "Shield" spell
    // has the same English name as the shield — `ensureItem` would have picked it).
    const wear = async (id, mark) => {
      const uuid = `${SRD}${id}`;
      const { data } = await ctx.call("get-compendium-entry", { uuid });
      const { _id, folder, ownership, _stats, ...itemData } = data;
      itemData.system = { ...itemData.system, equipped: true };
      itemData.flags = { ...(itemData.flags ?? {}), [MODULE_ID]: { scenarioArmor: mark } };
      const r = await ctx.call("upsert-actor-item", { actorId: mage.actorId, itemData, match: { path: `flags.${MODULE_ID}.scenarioArmor`, value: mark } });
      lent.push(r.id);
      return r.id;
    };
    const equip = (id, on) => ctx.call("upsert-actor-item", { actorId: mage.actorId, itemData: { "system.equipped": on }, match: { path: "_id", value: id } });
    const mail = await wear("phbarmChainMail0", "mail");
    const shield = await wear("phbarmShield0000", "shield");
    await pause(2000);

    const s = await stats();
    const effect = await penalty();
    ctx.expect(!!effect, `effect « bouclier sans formation » placed (${effect?.name ?? "none"})`);
    ctx.expect(s.ac === 16, `AC 16: the chain mail, without the shield bonus (${s.ac}, before ${ac0})`);

    const dex = await ctx.engine("rollSave", { tokenId: mage.id, ability: "dex" });
    ctx.expect(/kl|dis/.test(dex.formula ?? ""), `Dexterity save with Disadvantage (${dex.formula})`);
    const wis = await ctx.engine("rollSave", { tokenId: mage.id, ability: "wis" });
    ctx.expect(!/kl|dis/.test(wis.formula ?? ""), `normal Wisdom save (${wis.formula})`);

    const weapon = (await items()).find(i => (i.type === "weapon") && Object.values(i.system?.activities ?? {}).some(a => a.type === "attack")
      && !i.flags?.[MODULE_ID]?.basicAction);
    if ( weapon ) {
      const r = await ctx.engine("attackReasons", { attackerId: mage.id, targetId: zombie.id, itemId: weapon._id });
      ctx.expect(r.disadvantage.includes("situation.untrainedArmor"), `attack (${weapon.name}): reason « Armure sans formation » (${r.disadvantage.join(", ") || "none"})`);
    } else ctx.log("no weapon on the sheet: attack not checked");

    const spell = (await items()).find(i => (i.type === "spell") && ((i.system?.level ?? 0) >= 1));
    if ( spell ) {
      const lines = await ctx.engine("issues", { tokenId: mage.id, itemId: spell._id });
      ctx.expect(lines.some(l => /formation|training/i.test(l)), `spell (${spell.name}): problem « sans formation » (${lines.join(" ; ") || "none"})`);
    }

    for ( const id of [mail, shield] ) await equip(id, false);
    await pause(2000);
    ctx.expect(!(await penalty()), "armor and shield removed: the effect drops");
    ctx.expect((await stats()).ac === ac0, `AC back to ${ac0}`);
    if ( spell ) {
      const lines = await ctx.engine("issues", { tokenId: mage.id, itemId: spell._id });
      ctx.expect(!lines.some(l => /formation|training/i.test(l)), "the spell no longer has this problem");
    }
  }
};
