/**
 * Great Weapon Fighting raises every die written on the weapon's own sheet, and only those (§654, reported on Discord by Ceddy:
 * a greataxe with an extra 1d4 lightning and 1d4 thunder). Monde `dnd-6`, Arène de test: Guerrier, Bandit (300 HP).
 * The Fighter is lent the Great Weapon Fighting feat and a copy of his greatsword whose attack activity carries two extra damage
 * parts (1d4 lightning, 1d4 thunder). Checks:
 *  1. a hit: the base roll reads `2d6min3`, and both extra parts of the weapon read `1d4min3`;
 *  2. contrary — the same hit with Hunter's Mark on the Bandit: the spell's 1d6 force stays plain (no `min3`), the weapon's dice are
 *     still raised;
 *  3. contrary — without the feat: no `min3` anywhere.
 * Remis en état : items prêtés, la marque, positions, PV.
 */
const FEATS = "dnd-players-handbook.feats";
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Great Weapon Fighting — the weapon's own extra dice raised, a spell's dice left alone (§654)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Guerrier", "Bandit"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Guerrier or Bandit missing: not applicable"); return; }
    const packs = await ctx.call("list-compendiums", {}).catch(() => null);
    if ( !JSON.stringify(packs ?? "").includes(FEATS) ) { ctx.log("Player's Handbook missing: not applicable"); return; }
    const fighter = await ctx.token("Guerrier");
    const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const home = { fighter: await ctx.position(fighter), bandit: await ctx.position(bandit) };
    const hp0 = await ctx.hp(bandit);
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const { data: bdata } = await ctx.call("get-scene-object", { type: "Token", objectId: bandit.id });
    const max0 = bdata.delta?.system?.attributes?.hp?.max ?? null;
    ctx.restore(async () => {
      await ctx.call("update-scene-object", { type: "Token", objectId: bandit.id,
        data: max0 === null ? { "delta.system.attributes.hp.-=max": null } : { "delta.system.attributes.hp.max": max0 } }).catch(() => {});
      await ctx.setHp(bandit, hp0?.value ?? hp0).catch(() => {});
      for ( const [t, p] of [[fighter, home.fighter], [bandit, home.bandit]] ) {
        await ctx.call("move-token", { tokenId: t.id, x: p.x, y: p.y, elevation: p.elevation ?? 0 }).catch(() => {});
      }
    });
    const tough = () => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id,
      data: { "delta.system.attributes.hp.max": 300, "delta.system.attributes.hp.value": 300 } });
    await ctx.call("move-token", { tokenId: bandit.id, x: home.fighter.x + grid, y: home.fighter.y, elevation: 0 });
    await pause(1000);

    // The weapon: a copy of the greatsword, two extra damage parts written on its attack activity.
    const sword = await ctx.itemId(fighter.id, "greatsword");
    const made = await script(`
      const actor = canvas.tokens.get(args.tokenId)?.actor;
      const data = actor.items.get(args.swordId).toObject();
      delete data._id;
      data.name = "Storm Greataxe (test)";
      data.system.identifier = "storm-greataxe-test";
      const attack = Object.values(data.system.activities).find(a => a.type === "attack");
      attack.damage.parts = [...(attack.damage.parts ?? []),
        { number: 1, denomination: 4, types: ["lightning"], custom: { enabled: false }, scaling: { number: 1 } },
        { number: 1, denomination: 4, types: ["thunder"], custom: { enabled: false }, scaling: { number: 1 } }];
      const [item] = await actor.createEmbeddedDocuments("Item", [data]);
      return { itemId: item.id, parts: item.system.activities.find(a => a.type === "attack")?.damage.parts.map(p => p.formula) };`,
    { tokenId: fighter.id, swordId: sword });
    if ( !ctx.expect(!!made?.itemId, `storm greataxe lent (parts: ${(made?.parts ?? []).join(", ")})`) ) return;
    ctx.restore(() => script(`await canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.delete();`, { t: fighter.id, i: made.itemId }).catch(() => {}));

    const lendFeat = async id => {
      const uuid = `Compendium.${FEATS}.Item.${id}`;
      const { data } = await ctx.call("get-compendium-entry", { uuid });
      const { _id, folder, ownership, _stats, ...itemData } = data;
      itemData.flags = { ...(itemData.flags ?? {}), dnd5e: { ...(itemData.flags?.dnd5e ?? {}), sourceId: uuid } };
      const r = await ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: uuid } });
      const drop = () => ctx.call("remove-embedded-item", { documentType: "Actor", id: fighter.actorId, itemId: r.id }).catch(() => {});
      ctx.restore(drop);
      return drop;
    };

    /** One hit with the storm greataxe (20 tries at most): the damage rolls, formula and types. */
    const hit = async () => {
      for ( let i = 0; i < 20; i++ ) {
        await tough();
        const since = await ctx.lastMessageId();
        const u = await ctx.use({ tokenId: fighter.id, itemId: made.itemId, activityType: "attack", targetTokenIds: [bandit.id] });
        const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
        await pause(1500);
        if ( r?.targets?.find(t => t.name === bandit.name)?.hit !== true ) continue;
        const msgs = await ctx.messagesSince(since);
        const rolls = (msgs.find(m => m.type === "damage")?.rolls ?? []).map(x => ({
          formula: String(x.formula).replace(/\s/g, ""), types: x.options?.types ?? (x.options?.type ? [x.options.type] : []) }));
        if ( rolls.length ) return rolls;
      }
      return null;
    };
    const show = rolls => rolls.map(r => `${r.formula} [${r.types.join("/")}]`).join(" | ");
    const of = (rolls, type) => rolls.filter(r => r.types.includes(type));

    const dropFeat = await lendFeat("phbfstGreatWeapo");

    // 1. The weapon's own dice.
    let rolls = await hit();
    if ( ctx.expect(!!rolls, "storm greataxe: a hit (20 tries at most)") ) {
      ctx.expect(/\d+d6min3/.test(rolls[0]?.formula ?? ""), `base die raised: ${show(rolls)}`);
      for ( const type of ["lightning", "thunder"] ) {
        const r = of(rolls, type)[0];
        ctx.expect(!!r && /\d+d4min3/.test(r.formula), `the weapon's 1d4 ${type} raised: ${r?.formula ?? "absent"}`);
      }
    }

    // 2. Hunter's Mark on the Bandit: its die stays plain.
    try {
      const markId = await ctx.ensureItem(fighter, `${PHB}phbsplHuntersMar`, { system: { method: "atwill" } });
      const u = await ctx.use({ tokenId: fighter.id, itemId: markId, targetTokenIds: [bandit.id], consume: false });
      if ( u.usageMessageId ) await ctx.settle(u.usageMessageId, { timeoutMs: 20000 }).catch(() => null);
      await pause(2500);
      rolls = await hit();
      if ( ctx.expect(!!rolls, "storm greataxe, Bandit marked: a hit") ) {
        const force = of(rolls, "force")[0];
        ctx.expect(!!force && /\d+d6/.test(force.formula) && !/min3/.test(force.formula), `Hunter's Mark die left plain: ${force?.formula ?? "absent"} (${show(rolls)})`);
        ctx.expect(/\d+d6min3/.test(rolls[0]?.formula ?? "") && /\d+d4min3/.test(of(rolls, "lightning")[0]?.formula ?? ""), `the weapon's dice still raised: ${show(rolls)}`);
      }
    } catch ( err ) { ctx.expect(false, `Hunter's Mark: ${err.message}`); }
    await script(`const a = canvas.tokens.get(args.t)?.actor; for ( const e of a?.effects.filter(e => e.statuses?.has("concentrating")) ?? [] ) await e.delete();`, { t: fighter.id }).catch(() => {});
    await pause(1500);

    // 3. Without the feat: nothing raised.
    await dropFeat();
    await pause(1000);
    rolls = await hit();
    if ( ctx.expect(!!rolls, "storm greataxe, no feat: a hit") ) ctx.expect(!rolls.some(r => /min3/.test(r.formula)), `no min3 without the feat: ${show(rolls)}`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
