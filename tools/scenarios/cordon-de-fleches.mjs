/**
 * Cordon of Arrows (§75, simple version): the spell's action places the 9 m sphere (dnd5e placement, validated by
 * `api.mcp.placeRegionAt`); a creature that enters it makes the Dexterity save of the sibling activity (2d4 piercing);
 * four projectiles, then the area ends.
 * Caster: a token of the scene whose actor knows the spell (`cordon-of-arrows`), otherwise the Ranger to whom the
 * Player's Handbook lends it.
 * Targets: five hostile Bandits placed for the scenario (`ctx.cast`), moved one by one into the area, then removed.
 */
const MODULE_ID = "dnd5e-combat";
const CORDON = "Compendium.dnd-players-handbook.spells.Item.phbsplCordonofAr";
const sleep = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "cordon de flèches — une sauvegarde à chaque entrée, quatre projectiles puis la fin",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    let caster = null, itemId = null;
    for ( const t of tokens ) {
      const a = await ctx.call("get-actor", { actorId: t.actorId }).catch(() => null);
      const i = (a?.items ?? []).find(x => x.system?.identifier === "cordon-of-arrows");
      if ( i ) { caster = t; itemId = i._id; break; }
    }
    // Nobody knows it in `dnd-6`: lent to the Ranger for the duration of the scenario, from the Player's Handbook 2024
    // (the spell is not in the SRD); without that module, not applicable.
    if ( !caster && tokens.some(t => t.name === "Rôdeur") ) {
      const ranger = await ctx.token("Rôdeur");
      const lent = await ctx.ensureItem(ranger, CORDON).catch(() => null);
      if ( lent ) { caster = ranger; itemId = lent; }
    }
    if ( !caster ) { ctx.log("no Cordon de flèches caster on the scene, nor Player's Handbook to lend it: not applicable"); return; }
    // The targets: five hostile SRD 2024 Bandits, placed for the scenario — the engine spares the caster's allies
    // (seen on 2026-11-14: with the Test Arena characters as targets, no save).
    const names = [1, 2, 3, 4, 5].map(n => `Cible du cordon ${n}`);
    const cast = await ctx.cast(Object.fromEntries(names.map(n => [n, "mmBandit00000000"])), { near: caster.name, disposition: -1 });
    const others = names.map(n => cast[n]).filter(Boolean);
    if ( others.length < 5 ) { ctx.log("no Bandit sheet for the five targets: not applicable"); return; }
    const grid = await ctx.gridSize();
    const at = await ctx.position(caster);
    const center = { x: at.x + (grid / 2), y: at.y + (grid / 2) };
    const api = (fn, args, waitMs) => ctx.call("call-module-api", { moduleId: MODULE_ID, fn, args, ...(waitMs ? { waitMs } : {}) });
    const regions = async () => (await ctx.call("list-scene-objects", { types: ["Region"] })).objects.Region ?? [];

    // The targets far from the area first (beyond 9 m), so that they ENTER it.
    for ( const [n, t] of others.entries() ) await ctx.call("move-token", { tokenId: t.id, x: at.x + ((10 + n) * grid), y: at.y + (8 * grid) });
    await sleep(1500);

    const before = new Set((await regions()).map(r => r.id));
    const since = await ctx.lastMessageId();
    await api("use", { tokenId: caster.id, itemId, activityType: "utility" }, 500);
    await sleep(1500);
    const placed = (await api("placeRegionAt", center)).result;
    ctx.expect(placed?.placed, `the Cordon's sphere is placed on ${caster.name} (${JSON.stringify(placed)})`);
    await sleep(2500);
    const zone = (await regions()).find(r => !before.has(r.id));
    if ( !ctx.expect(!!zone, "the area stays on the scene") ) return;
    ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: zone.id }).catch(() => {}));
    ctx.expect(!(await ctx.messagesSince(since)).some(m => /Dextérité|Dexterity/i.test(m.flavor ?? "")), "at placement: no projectile");

    // Five entries: four projectiles, then nothing more.
    const saves = [];
    for ( const [n, t] of others.entries() ) {
      const s0 = await ctx.lastMessageId();
      await ctx.call("move-token", { tokenId: t.id, x: at.x + grid, y: at.y + (n - 2) * grid });
      await sleep(5000);
      const save = (await ctx.messagesSince(s0)).find(m => /Dextérité|Dexterity/i.test(m.flavor ?? ""));
      saves.push(!!save);
      ctx.log(`${t.name} enters: ${save ? `save ${save.rolls?.[0]?.total}` : "nothing"}`);
      if ( n === 3 ) ctx.expect(!(await regions()).some(r => r.id === zone.id), "at the 4th projectile, the area ends");
    }
    ctx.expect(saves.slice(0, 4).every(Boolean), `the first four entries: one Dexterity save each (${saves.join(", ")})`);
    ctx.expect(!saves[4], "the fifth: no projectile left");
    const damage = (await ctx.messagesSince(since)).filter(m => /dégâts|damage/i.test(m.flavor ?? "") && /Cordon/i.test(m.flavor ?? ""));
    ctx.log(`damage: ${damage.map(m => (m.rolls ?? []).map(r => `${r.formula}=${r.total}`).join(" | ")).join(" ; ") || "no message (all succeeded?)"}`);
  }
};
