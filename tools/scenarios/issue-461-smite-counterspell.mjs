/**
 * Issue #461: a smite spell chosen on a hit is a spell being cast, so a hostile creature that sees the caster may answer with Counterspell.
 * The Paladin (world `dnd-6`) hits the Bandit; the Bandit is lent Counterspell at will and has 300 Hit Points.
 *  - Control: Divine Smite used from the sheet (dnd5e's `use()`) offers Counterspell. The table is right: range, sight, Reaction, hostility.
 *  - The smite window of a hit offers it too: Divine Smite with a slot, Divine Smite's free use, Thunderous Smite, Ensnaring Strike.
 * `autoReact: false`: the runner declines reactions by default ("none"), here the windows must open.
 * Written before the fix: only the offer is checked here. Every Counterspell window is declined, so the smite goes through each time.
 */
const MODULE_ID = "dnd5e-combat";
const PHB = id => `Compendium.dnd-players-handbook.spells.Item.${id}`;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "issue 461 — Counterspell is offered against a smite spell chosen on a hit",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( ["Paladin", "Bandit"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Paladin, Bandit required: non applicable"); return; }
    const packs = await ctx.call("list-compendiums", {}).catch(() => null);
    if ( !JSON.stringify(packs ?? "").includes("dnd-players-handbook.spells") ) { ctx.log("Player's Handbook absent: non applicable"); return; }
    const pal = await ctx.token("Paladin");
    const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();

    // Everything touched goes back: position, Hit Points, slots, the free use, lent spells (`ensureItem`), effects.
    const home = await ctx.position(bandit);
    ctx.restore(() => ctx.call("move-token", { tokenId: bandit.id, x: home.x, y: home.y, elevation: home.elevation }).catch(() => {}));
    const hp0 = await ctx.hp(bandit);
    const { data: bdata } = await ctx.call("get-scene-object", { type: "Token", objectId: bandit.id });
    const max0 = bdata.delta?.system?.attributes?.hp?.max ?? null;
    ctx.restore(() => ctx.setHp(bandit, hp0));
    ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id,
      data: max0 === null ? { "delta.system.attributes.hp.-=max": null } : { "delta.system.attributes.hp.max": max0 } }).catch(() => {}));
    for ( const status of ["prone", "restrained"] ) ctx.restore(() => ctx.removeStatusEffects(bandit, status));
    ctx.restore(() => ctx.removeEffectsFrom(bandit, "ensnaring-strike"));
    ctx.restore(() => ctx.removeEffectsFrom(pal, "ensnaring-strike"));
    const tough = () => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id,
      data: { "delta.system.attributes.hp.max": 300, "delta.system.attributes.hp.value": 300 } });

    const paladin = () => ctx.call("get-actor", { actorId: pal.actorId });
    const actor0 = await paladin();
    const slot0 = actor0.system?.spells?.spell1?.value ?? 0;
    const divine = await ctx.itemId(pal.id, "divine-smite");
    const uses0 = (actor0.items ?? []).find(i => i._id === divine)?.system?.uses?.spent ?? 0;
    const setSlots = value => ctx.call("update-actor", { actorId: pal.actorId, actorData: { "system.spells.spell1.value": value } });
    const setSpent = spent => ctx.call("upsert-actor-item", { actorId: pal.actorId, itemData: { "system.uses.spent": spent }, match: { path: "_id", value: divine } });
    ctx.restore(() => setSlots(slot0).catch(() => {}));
    ctx.restore(() => setSpent(uses0).catch(() => {}));

    await ctx.ensureItem(bandit, PHB("phbsplCounterspe"), { system: { method: "atwill" } });
    await ctx.ensureItem(pal, PHB("phbsplThunderous"));
    await ctx.ensureItem(pal, PHB("phbsplEnsnaringS"));
    const sword = await ctx.itemId(pal.id, "longsword");

    const g = await ctx.position(pal);
    await ctx.call("move-token", { tokenId: bandit.id, x: g.x + grid, y: g.y, elevation: g.elevation });
    await pause(1000);

    const COUNTER = /Counterspell|Contresort/i;
    /**
     * Runs `use` and answers the windows: the smite window with `pick`, any window offering Counterspell with "none". Stops when the use
     * and the windows are quiet. Rend `{ offered, picked, titles }`.
     */
    const windowsOf = async (use, pick) => {
      const known = (await ctx.call("list-dialogs", {})).windows.map(w => w.id);
      const out = { offered: false, picked: null, titles: [] };
      const done = [];
      const running = use();
      let quiet = 0;
      for ( const stop = Date.now() + 40000; (Date.now() < stop) && (quiet < 4); ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: [...known, ...done], waitMs: 1500, details: true }).catch(() => null);
        const fresh = r?.windows ?? [];
        quiet = fresh.length ? 0 : quiet + 1;
        for ( const d of fresh ) {
          done.push(d.id);
          const buttons = d.buttons ?? [];
          out.titles.push(d.title);
          const counter = buttons.some(b => COUNTER.test(b.label ?? ""));
          if ( counter ) out.offered = true;
          const wanted = (!counter && pick) ? buttons.find(b => pick.test(b.label ?? "")) : null;
          if ( wanted ) out.picked = wanted.label;
          const b = wanted ?? buttons.find(x => x.action === "none");
          if ( b ) await ctx.call("answer-dialog", { id: d.id, button: b.action ?? b.label }).catch(() => {});
        }
      }
      out.used = await running;
      return out;
    };

    // Control: the same spell, used from the sheet, goes through dnd5e's `use()`.
    await tough(); await setSlots(4); await setSpent(1);
    const control = await windowsOf(() => ctx.use({ tokenId: pal.id, itemId: divine, targetTokenIds: [bandit.id],
      usageConfig: { [MODULE_ID]: { confirmed: true, autoReact: false } } }), null);
    ctx.expect(control.offered, `control, Divine Smite used from the sheet: Counterspell offered to the Bandit (windows: ${control.titles.join(" | ") || "none"})`);

    const onHit = async (name, pick, { slots, spent }) => {
      for ( let n = 0; n < 10; n++ ) {
        await tough(); await setSlots(slots); await setSpent(spent);
        const since = await ctx.lastMessageId();
        const run = await windowsOf(() => ctx.use({ tokenId: pal.id, itemId: sword, activityType: "attack", targetTokenIds: [bandit.id],
          usageConfig: { [MODULE_ID]: { autoReact: false } } }), pick);
        if ( !run.picked ) continue;   // a miss: no smite window
        const actor = await paladin();
        const damage = (await ctx.messagesSince(since)).find(m => m.type === "damage");
        const flag = damage?.flags?.[MODULE_ID]?.smite;
        ctx.log(`${name}: "${run.picked}"; slots ${slots} → ${actor.system.spells.spell1.value}; free use ${spent} → `
          + `${actor.items.find(i => i._id === divine)?.system?.uses?.spent}; smite dice ${flag?.formula ?? "none"} ${flag?.type ?? ""}; windows: ${run.titles.join(" | ")}`);
        ctx.expect(!!flag, `${name}: the smite was cast on the hit`);
        ctx.expect(run.offered, `${name}: Counterspell offered to the Bandit`);
        return;
      }
      ctx.expect(false, `${name}: no hit with a smite window in 10 attacks`);
    };
    await onHit("Divine Smite, level 1 slot", /(Divine Smite|Châtiment divin).*(level|niveau) 1/i, { slots: 4, spent: 1 });
    await onHit("Divine Smite, free use", /(Divine Smite|Châtiment divin).*(free|gratuit)/i, { slots: 0, spent: 0 });
    await onHit("Thunderous Smite", /(Thunderous Smite|tonnerre|tonitruant).*(level|niveau) 1/i, { slots: 4, spent: 1 });
    await onHit("Ensnaring Strike", /(Ensnaring Strike|piégeuse).*(level|niveau) 1/i, { slots: 4, spent: 1 });
  }
};
