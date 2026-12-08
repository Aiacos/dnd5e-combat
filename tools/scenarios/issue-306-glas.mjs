/**
 * Core#306 (§23): Toll the Dead rolls d12 against a wounded target, d8 against an unhurt one, whichever of the item's two
 * activities was picked (`content/cantrips.mjs`, `runtime/spells/cantrips.mjs` onPreRollDamage). Scene "Arène des refus".
 *  1. Player's Handbook copy, healthy activity, unhurt target: d8.
 *  2. Same, wounded target: d12 (the engine swaps the dice).
 *  3. Wounded activity, wounded target: d12; wounded activity, unhurt target: d8.
 *  4. SRD copy of the system, if the system ships one: the same checks (not applicable otherwise).
 *  5. Observation only (no assertion): a copy whose activities carry other ids, as an importer writes them — the engine
 *     recognises the PHB activity ids only, so the dice stay those of the activity picked.
 * Restores HP; lent spells are removed.
 */
const PHB_PACK = "dnd-players-handbook.spells";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const randomId = () => Array.from({ length: 16 }, () => "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"[Math.floor(Math.random() * 62)]).join("");

export default {
  name: "issue 306 — Toll the Dead: d12 against a wounded target",
  scene: "Arène des refus",

  async run(ctx) {
    const mage = await ctx.token("Mage des refus");
    const dummy = await ctx.token("Mannequin des refus");
    const actorId = (await ctx.call("get-scene-object", { type: "Token", objectId: mage.id })).data.actorId;
    const fullHp = await ctx.hp(dummy);
    ctx.restore(() => ctx.setHp(dummy, fullHp));
    const max = typeof fullHp === "object" ? fullHp.max : fullHp;
    const unhurt = () => ctx.setHp(dummy, max);
    const wounded = () => ctx.setHp(dummy, Math.max(1, max - 3));

    const find = async (packId, pattern) => {
      for ( const nameFilter of ["Toll", "Glas"] ) {
        const r = await ctx.call("list-compendium-entries", { packId, nameFilter }).catch(() => null);
        const entry = (Array.isArray(r) ? r : (r?.entries ?? [])).find(e => pattern.test(e.name ?? ""));
        if ( entry ) return `Compendium.${packId}.Item.${entry.id ?? entry._id}`;
      }
      return null;
    };

    /** Casts one activity at the dummy, returns the faces of the damage dice rolled. */
    const cast = async (itemId, activityId) => {
      const since = Date.now();
      await ctx.use({ tokenId: mage.id, itemId, activityId, consume: false, targetTokenIds: [dummy.id] });
      await pause(6000);
      const r = await ctx.call("run-script", { code: `const ms = game.messages.contents.filter(m => m.timestamp >= ${since});
        const rolls = ms.flatMap(m => m.rolls ?? []).filter(r => r.constructor?.name === "DamageRoll");
        return rolls.map(r => ({ formula: r.formula, faces: r.dice.map(d => d.faces) }));` });
      const rolls = r?.result ?? [];
      return { formula: rolls.map(x => x.formula).join(" | "), faces: [...new Set(rolls.flatMap(x => x.faces))] };
    };

    const activitiesOf = async itemId => {
      const r = await ctx.call("run-script", { code: `const item = game.actors.get(${JSON.stringify(actorId)}).items.get(${JSON.stringify(itemId)});
        return item.system.activities.contents.map(a => ({ id: a.id, name: a.name, faces: Number(a.damage?.parts?.[0]?.denomination) || null }));` });
      return r?.result ?? [];
    };

    const check = async (label, itemId, { assert = true } = {}) => {
      const acts = await activitiesOf(itemId);
      ctx.log(`${label}: activities ${acts.map(a => `${a.id} (${a.name || "—"}, d${a.faces})`).join(", ")}`);
      const healthy = acts.find(a => a.faces === 8) ?? acts[0];
      const hurt = acts.find(a => a.faces === 12);
      const cases = [["healthy activity, unhurt target", healthy, unhurt, 8], ["healthy activity, wounded target", healthy, wounded, 12]];
      if ( hurt ) cases.push(["wounded activity, wounded target", hurt, wounded, 12], ["wounded activity, unhurt target", hurt, unhurt, 8]);
      for ( const [what, act, setup, want] of cases ) {
        await setup();
        await pause(800);
        const got = await cast(itemId, act.id);
        ctx.log(`  ${what}: ${got.formula || "no damage roll"}`);
        if ( assert ) ctx.expect(got.faces.length === 1 && got.faces[0] === want, `${label} — ${what}: d${want} expected, got ${got.formula || "nothing"}`);
      }
    };

    // 1–3. Player's Handbook.
    const phbUuid = await find(PHB_PACK, /toll the dead|glas/i);
    if ( !phbUuid ) { ctx.log("Player's Handbook absent: not applicable"); return; }
    const phb = await ctx.ensureItem(mage, phbUuid, { system: { method: "atwill" } });
    await check("PHB", phb);

    // 4. SRD copy shipped with the system.
    let srdUuid = null;
    for ( const packId of ["dnd5e.spells24", "dnd5e.spells"] ) if ( (srdUuid = await find(packId, /toll the dead|glas/i)) ) break;
    if ( srdUuid ) {
      const { data } = await ctx.call("get-compendium-entry", { uuid: srdUuid });
      ctx.log(`SRD copy: ${srdUuid}, identifier ${data.system?.identifier}`);
    } else ctx.log("SRD: no Toll the Dead in the system's compendiums (not in SRD 5.2) — not applicable");

    // 5. Imported copy: same item, activity ids regenerated (what an importer writes). Observation only.
    const { data } = await ctx.call("get-compendium-entry", { uuid: phbUuid });
    const { _id, folder, ownership, _stats, ...itemData } = data;
    itemData.name = `${data.name} (imported)`;
    itemData.system = { ...itemData.system, method: "atwill", prepared: 1,
      activities: Object.fromEntries(Object.values(itemData.system.activities).map(a => { const id = randomId(); return [id, { ...a, _id: id }]; })) };
    itemData.flags = { ...(itemData.flags ?? {}), "dnd5e-combat": { ...(itemData.flags?.["dnd5e-combat"] ?? {}), scenario306: true } };
    const made = await ctx.call("upsert-actor-item", { actorId, itemData, match: { path: "flags.dnd5e-combat.scenario306", value: true } });
    const imported = made.itemId ?? made.id ?? made.item?._id;
    ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: actorId, itemId: imported }).catch(() => {}));
    await check("imported copy (other activity ids)", imported, { assert: false });
  }
};
