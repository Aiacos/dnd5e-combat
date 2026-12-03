/**
 * Bug guard (journal §612, found by the text-reader loop §611): `hasEffectFrom` (adapter/facts.mjs) also counts the CASTER's
 * concentration effect, whose origin is the same spell (dnd5e `createConcentrationEffectData`: `origin: item.uuid`). So a rule
 * carried by the spell's effect and conditioned on `target.hasEffect` / `source.hasEffect` also holds for the concentrating caster.
 * Shipped content only, reasons read with `api.mcp.attackReasons` (the same `attackModifiers` the roll uses) plus one real attack.
 *  1. Faerie Fire (`target.hasEffect: "faerie-fire"`): the Wizard concentrates on it, the Zombie failed the save (outlined), the
 *     Bandit is outside the cube.
 *     a. Wizard -> Zombie: Advantage (content). b. Zombie -> Wizard: NO Advantage (the bug gives it). c. Wizard -> Bandit: none.
 *     d. control, Bandit -> Wizard: none (the rule only reaches the caster through the attacker's own Faerie Fire effect).
 *  2. Compelled Duel (`source.hasEffect` + `not source.hasEffectFromTarget`): the Paladin concentrates, the Zombie is compelled.
 *     a. Zombie -> Bandit: Disadvantage (right). b. Zombie -> Paladin: none (right).
 *     c. Paladin -> Zombie: NO Disadvantage (the bug gives it: the Paladin "bears" Compelled Duel through his concentration).
 * Saves forced to a natural 1 (`rigD20`), so one cast is enough.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "concentration effect of the caster counted as the spell's effect (Faerie Fire, Compelled Duel) — to fix",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const need = ["Magicien", "Zombi", "Bandit", "Paladin"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    const [mage, zombi, bandit, pal] = await Promise.all(need.map(n => ctx.token(n)));
    const grid = await ctx.gridSize();
    for ( const t of [zombi, bandit] ) {
      const p = await ctx.position(t); const hp = await ctx.hp(t);
      ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: p.x, y: p.y, elevation: p.elevation }).catch(() => {}));
      ctx.restore(() => ctx.setHp(t, hp));
    }
    const concentrations = async tok => (await ctx.effects(tok)).filter(e => (e.statuses ?? []).includes("concentrating"));
    const drop = async tok => {
      for ( const e of await concentrations(tok) ) await ctx.call("remove-embedded-effect", { uuid: `Actor.${tok.actorId}`, effectId: e._id ?? e.id }).catch(() => {});
    };
    ctx.restore(() => drop(mage));
    ctx.restore(() => drop(pal));
    ctx.restore(() => ctx.removeEffectsFrom(zombi, "faerie-fire"));
    ctx.restore(() => ctx.removeEffectsFrom(zombi, "compelled-duel"));
    await ctx.setHp(zombi, 200); await ctx.setHp(bandit, 200);

    // Zombie three cells below the Wizard (free column, as in `avantage-declare`), Bandit five cells east of it (outside the cube).
    const m = await ctx.position(mage);
    const zPos = { x: m.x, y: m.y + 3 * grid, elevation: 0 };
    await ctx.call("move-token", { tokenId: zombi.id, ...zPos });
    await ctx.call("move-token", { tokenId: bandit.id, x: zPos.x + 5 * grid, y: zPos.y, elevation: 0 });
    await pause(1000);

    const attackItem = async tok => {
      const actor = await ctx.call("get-actor", { actorId: tok.actorId });
      return (actor.items ?? []).find(i => ["weapon", "feat"].includes(i.type)
        && Object.values(i.system?.activities ?? {}).some(a => a.type === "attack") && !i.flags?.[MODULE_ID]?.basicAction)?._id ?? null;
    };
    await ctx.ensureItem(mage, "Compendium.dnd5e.spells24.Item.phbsplFaerieFire");
    const frost = await ctx.itemId(mage.id, "ray-of-frost");
    const slam = await attackItem(zombi);
    const banditWeapon = await attackItem(bandit);
    if ( !ctx.expect(!!(frost && slam && banditWeapon), `attack items found (Ray of Frost ${frost}, Zombie ${slam}, Bandit ${banditWeapon})`) ) return;

    const reasons = (attacker, target, itemId) => ctx.engine("attackReasons", { attackerId: attacker.id, targetId: target.id, itemId });
    const content = list => (list ?? []).filter(r => r.startsWith("content."));
    const show = r => `adv [${r.advantage.join(", ") || "none"}] / dis [${r.disadvantage.join(", ") || "none"}]`;

    // 1. Faerie Fire on the Zombie only.
    await drop(mage);
    await ctx.engine("rigD20", { face: 1, count: 1 });
    const box = await ctx.box(zombi);
    const used = await ctx.use({ tokenId: mage.id, identifier: "faerie-fire", activityType: "save", area: { shape: "rectangle", ...box } });
    if ( used.regionId ) ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: used.regionId }).catch(() => {}));
    const cast = await ctx.settle(used.usageMessageId);
    const zs = cast.targets.find(t => t.name === "Zombi");
    ctx.log(`Faerie Fire targets: ${cast.targets.map(t => `${t.name} ${t.save?.success === false ? "failed" : "saved"}`).join(", ")}`);
    await pause(1200);
    const lit = (await ctx.effectsFrom(zombi, "faerie-fire")).length > 0;
    const conc = await concentrations(mage);
    if ( !ctx.expect(zs?.save?.success === false && lit, "Zombie failed the save and bears the Faerie Fire effect") ) return;
    if ( !ctx.expect(conc.length > 0, `Wizard concentrates (${conc.map(e => e.name).join(", ")})`) ) return;
    ctx.expect(!(await ctx.effectsFrom(bandit, "faerie-fire")).length, "Bandit is not outlined");

    let r = await reasons(mage, zombi, frost);
    ctx.expect(content(r.advantage).length > 0, `1a. Wizard -> outlined Zombie: Advantage from Faerie Fire (${show(r)})`);
    r = await reasons(zombi, mage, slam);
    ctx.expect(!content(r.advantage).length, `1b. outlined Zombie -> concentrating Wizard: no Advantage (${show(r)})`);
    r = await reasons(mage, bandit, frost);
    ctx.expect(!content(r.advantage).length, `1c. Wizard -> Bandit (not outlined): no Advantage (${show(r)})`);
    r = await reasons(bandit, mage, banditWeapon);
    ctx.expect(!content(r.advantage).length, `1d. Bandit (not outlined) -> Wizard: no Advantage (${show(r)})`);

    // 1b on a real roll: the modifiers written under the attack card.
    const atk = await ctx.use({ tokenId: zombi.id, itemId: slam, activityType: "attack", targetTokenIds: [mage.id] });
    await ctx.settle(atk.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
    const roll = (await ctx.messagesSince(atk.usageMessageId)).find(x => x.type === "attack");
    const mods = roll?.flags?.[MODULE_ID]?.modifiers ?? roll?.flags?.modifiers ?? { advantage: [] };
    const cardAdv = (mods.advantage ?? []).filter(x => x.who === "content").map(x => `${x.who}.${x.key}`);
    ctx.expect(!!roll && !cardAdv.length, `1b (card). Zombie's attack roll on the Wizard has no content Advantage (${cardAdv.join(", ") || "none"})`);
    await drop(mage);
    await ctx.removeEffectsFrom(zombi, "faerie-fire");
    await pause(800);

    // 2. Compelled Duel: Paladin -> Zombie.
    const p = await ctx.position(pal);
    await ctx.call("move-token", { tokenId: zombi.id, x: p.x + grid, y: p.y, elevation: 0 });
    await ctx.call("move-token", { tokenId: bandit.id, x: p.x, y: p.y + grid, elevation: 0 });
    await pause(1000);
    await ctx.ensureItem(pal, "Compendium.dnd-players-handbook.spells.Item.phbsplCompelledD", { system: { method: "atwill" } });
    const sword = await ctx.itemId(pal.id, "longsword");
    await drop(pal);
    await ctx.engine("rigD20", { face: 1, count: 1 });
    const duel = await ctx.use({ tokenId: pal.id, identifier: "compelled-duel", activityType: "save", targetTokenIds: [zombi.id] });
    const dr = await ctx.settle(duel.usageMessageId).catch(() => null);
    await pause(1500);
    const dueled = dr?.targets?.find(t => t.name === "Zombi")?.save?.success === false && (await ctx.effectsFrom(zombi, "compelled-duel")).length > 0;
    if ( !ctx.expect(dueled && (await concentrations(pal)).length > 0, "Zombie compelled, Paladin concentrates") ) return;

    r = await reasons(zombi, bandit, slam);
    ctx.expect(content(r.disadvantage).length > 0, `2a. compelled Zombie -> Bandit: Disadvantage (${show(r)})`);
    r = await reasons(zombi, pal, slam);
    ctx.expect(!content(r.disadvantage).length, `2b. compelled Zombie -> Paladin: no Disadvantage (${show(r)})`);
    r = await reasons(pal, zombi, sword);
    ctx.expect(!content(r.disadvantage).length, `2c. concentrating Paladin -> his dueled Zombie: no Disadvantage (${show(r)})`);
    await drop(pal);
    await ctx.removeEffectsFrom(zombi, "compelled-duel");

    // 3. Probe for the fix (logged, not checked): Conjure Minor Elementals' bonus damage reads `source.hasEffect` on the caster
    //    himself through an owned-item rule. Does the caster bear an effect of the spell besides concentration?
    await ctx.ensureItem(mage, "Compendium.dnd-players-handbook.spells.Item.phbsplConjureMin");
    ctx.restore(() => ctx.removeEffectsFrom(mage, "conjure-minor-elementals"));
    await drop(mage);
    await ctx.use({ tokenId: mage.id, identifier: "conjure-minor-elementals", activityId: "VSwMJFQoi3KU3Ais" }).catch(e => ctx.log(`CME cast: ${e.message}`));
    await pause(2500);
    const own = await ctx.effectsFrom(mage, "conjure-minor-elementals");
    ctx.log(`3. after Conjure Minor Elementals, Wizard's effects from it: ${own.map(e => `${e.effect ?? e.name} [${(e.statuses ?? []).join(",")}]`).join(" | ") || "none"}`);
    const all = await ctx.effects(mage);
    ctx.log(`3. all Wizard effects: ${all.map(e => `${e.name} [${(e.statuses ?? []).join(",")}]`).join(" | ") || "none"}`);
    await drop(mage);
  }
};
