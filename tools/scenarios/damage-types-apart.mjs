/**
 * Damage spec DAM-02, DAM-32 (journal §16): two damage types on one hit stay apart up to dnd5e's application, in the Arène de test
 * (Magicien, Bandit). Ray of Frost (cold) with Spirit Shroud (a synthetic item, as in `degats-bonus`) adds a necrotic part: one roll,
 * two types. Each hit is played for real (no Critical Hit kept) and the Bandit's loss is compared with the per-type amounts of the
 * resolution's roll:
 *  1. no defence → cold + necrotic;
 *  2. Resistance to necrotic → cold + half the necrotic (rounded down per type), not half of the whole;
 *  3. Immunity to cold and Vulnerability to necrotic → twice the necrotic;
 *  4. a flat reduction of 3 to cold → the cold part lowered by 3 (not below 0), the necrotic whole;
 *  5. 5 Temporary Hit Points → they go first; 6. a damage threshold above the hit → nothing; opposite: no threshold → the whole.
 * The Bandit gets 200 more maximum HP while the scenario runs. Put back: HP, Temporary HP, maximum HP, traits, threshold, effects,
 * items, position.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "damage — two damage types on one hit, each type through Resistance, Vulnerability, Immunity, reduction, threshold",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( ["Magicien", "Bandit"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Magicien and Bandit needed: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const script = async (code, args) => (await ctx.call("run-script", { code, args }))?.result;

    const original = await script(`const a = canvas.tokens.get(args.t).actor; const s = a._source.system;
      return { hp: a.system.attributes.hp.value, temp: s.attributes.hp.temp ?? 0, tempmax: s.attributes.hp.tempmax ?? 0,
        dt: s.attributes.hp.dt ?? 0, traits: foundry.utils.deepClone(s.traits), effects: a.effects.map(e => e.id) };`, { t: bandit.id });
    const home = await ctx.position(bandit);
    ctx.restore(async () => {
      await script(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.temp": args.o.temp,
        "system.attributes.hp.tempmax": args.o.tempmax, "system.attributes.hp.dt": args.o.dt, "system.traits": args.o.traits,
        "system.traits.dm.amount.cold": args.o.traits?.dm?.amount?.cold ?? "" });
        const a = canvas.tokens.get(args.t).actor;
        const extra = a.effects.filter(e => !args.o.effects.includes(e.id) && !e.statuses.has("bloodied") && !e.statuses.has("dead")).map(e => e.id);
        if ( extra.length ) await a.deleteEmbeddedDocuments("ActiveEffect", extra);
        return true;`,
      { t: bandit.id, o: original });
      await ctx.setHp(bandit, original.hp);
      await ctx.call("move-token", { tokenId: bandit.id, x: home.x, y: home.y, elevation: home.elevation ?? 0 });
    });

    const itemData = {
      name: "Spirit Shroud (scenario)", type: "feat", img: "icons/svg/aura.svg",
      system: { identifier: "spirit-shroud" },
      effects: [{ name: "Spirit Shroud", img: "icons/svg/aura.svg", transfer: true, disabled: false, changes: [] }]
    };
    const up = await ctx.call("upsert-actor-item", { actorId: mage.actorId, itemData, match: { path: "system.identifier", value: "spirit-shroud" } });
    const shroudId = up.itemId ?? up.id ?? up.item?._id ?? await ctx.itemId(mage.id, "spirit-shroud");
    ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: mage.actorId, itemId: shroudId }));
    const m = await ctx.position(mage);
    await ctx.call("move-token", { tokenId: bandit.id, x: m.x - grid, y: m.y, elevation: m.elevation ?? 0 });
    await pause(700);

    /** Sets the Bandit's defences, then hits until a non-critical hit lands; returns the per-type amounts and the loss. */
    const hitWith = async ({ dr=[], di=[], dv=[], amount={}, temp=0, dt=0 }) => {
      const update = { "system.traits.dr.value": dr, "system.traits.di.value": di, "system.traits.dv.value": dv,
        "system.traits.dm.amount.cold": amount.cold ?? "", "system.attributes.hp.dt": dt, "system.attributes.hp.temp": temp,
        "system.attributes.hp.tempmax": 200 };
      for ( let i = 0; i < 20; i++ ) {
        await script("await canvas.tokens.get(args.t).actor.update(args.u); return true;", { t: bandit.id, u: update });
        await ctx.setHp(bandit, 200);
        await pause(300);
        const used = await ctx.use({ tokenId: mage.id, identifier: "ray-of-frost", activityType: "attack", targetTokenIds: [bandit.id] });
        const r = await ctx.settle(used.usageMessageId);
        const target = r.targets.find(t => t.name === "Bandit");
        if ( !target?.hit || target.critical ) continue;
        const per = {};
        for ( const d of r.damageRoll?.damages ?? [] ) per[d.type] = (per[d.type] ?? 0) + (d.value ?? 0);
        let after = await script(`const hp = canvas.tokens.get(args.t).actor.system.attributes.hp; return { hp: hp.value, temp: hp.temp ?? 0 };`, { t: bandit.id });
        for ( let n = 0; (n < 20) && (after.hp === 200) && (after.temp === temp); n++ ) {
          await pause(400);
          after = await script(`const hp = canvas.tokens.get(args.t).actor.system.attributes.hp; return { hp: hp.value, temp: hp.temp ?? 0 };`, { t: bandit.id });
        }
        await pause(800);
        after = await script(`const hp = canvas.tokens.get(args.t).actor.system.attributes.hp; return { hp: hp.value, temp: hp.temp ?? 0 };`, { t: bandit.id });
        return { cold: per.cold ?? 0, necrotic: per.necrotic ?? 0, types: Object.keys(per), lost: 200 - after.hp, temp: after.temp };
      }
      return null;
    };
    const told = h => `cold ${h.cold}, necrotic ${h.necrotic}, ${h.lost} HP lost`;

    const plain = await hitWith({});
    if ( !ctx.expect(!!plain && (plain.cold > 0) && (plain.necrotic > 0),
      `one hit carries two types, cold and necrotic (${plain ? plain.types.join(", ") : "no hit in 20 tries"})`) ) return;
    ctx.expect(plain.lost === plain.cold + plain.necrotic, `no defence: ${told(plain)}, expected ${plain.cold + plain.necrotic}`);

    const resist = await hitWith({ dr: ["necrotic"] });
    if ( resist ) {
      const want = resist.cold + Math.trunc(resist.necrotic / 2);
      ctx.expect(resist.lost === want, `Resistance to necrotic: ${told(resist)}, expected ${want} (half of the necrotic part only)`);
    }

    const mixed = await hitWith({ di: ["cold"], dv: ["necrotic"] });
    if ( mixed ) ctx.expect(mixed.lost === 2 * mixed.necrotic, `Immunity to cold, Vulnerability to necrotic: ${told(mixed)}, expected ${2 * mixed.necrotic}`);

    const reduced = await hitWith({ amount: { cold: "-3" } });
    if ( reduced ) {
      const want = Math.max(0, reduced.cold - 3) + reduced.necrotic;
      ctx.expect(reduced.lost === want, `cold reduced by 3: ${told(reduced)}, expected ${want}`);
    }

    const shielded = await hitWith({ temp: 5 });
    if ( shielded ) {
      const total = shielded.cold + shielded.necrotic;
      ctx.expect((shielded.lost === Math.max(0, total - 5)) && (shielded.temp === Math.max(0, 5 - total)),
        `5 Temporary HP taken first: ${told(shielded)}, ${shielded.temp} Temporary HP left`);
    }

    const threshold = await hitWith({ dt: 1000 });
    if ( threshold ) ctx.expect(threshold.lost === 0, `a damage threshold of 1000: ${told(threshold)}, expected 0`);
    const noThreshold = await hitWith({ dt: 0 });
    if ( noThreshold ) ctx.expect(noThreshold.lost === noThreshold.cold + noThreshold.necrotic, `opposite, no threshold: ${told(noThreshold)}`);
    ctx.expect([resist, mixed, reduced, shielded, threshold, noThreshold].every(Boolean), "every case found a non-critical hit in 20 tries");
  }
};
