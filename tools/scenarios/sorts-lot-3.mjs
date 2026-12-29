/**
 * §285: work items of 2026-10-30, batch 3 (control), world `dnd-6`, Test Arena. The Cleric receives the Player's Handbook spells;
 * their effects are placed on the Zombie as a failed saving throw would place them (`api.mcp.placeItemEffect`: the item's effect,
 * its id, the item as origin), then a Cleric (20) / Zombie (10) combat. Checks:
 *  - Fear, Evil Eye (Panicked): on the Zombie's turn, Dash and flight — farther from the Cleric than before;
 *  - Confusion: the d10 at the start of its turn, its behavior and the budget (no Bonus Action; nothing / wandering: no
 *    more action);
 *  - Crown of Madness: the reminder on the Zombie's turn; the Cleric's upkeep — offered on the next turn, taken (action),
 *    then forgotten: his Concentration drops at the end of that turn;
 *  - Tasha's Hideous Laughter: standing up refused; damage → saving throw replayed with Advantage (per-target mode).
 * Puts back positions, effects, combat.
 */
const MODULE_ID = "dnd5e-combat";
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const SPELLS = { fear: "phbsplFear000000", eyebite: "phbsplEyebite000", confusion: "phbsplConfusion0", crown: "phbsplCrownofMad", tasha: "phbsplTashasHide" };
const EFFECTS = { fear: "ijiWLu6EJZmEJPOZ", eyebite: "Kj1GwWXD5k0Zen75", confusion: "VxmsgUz9OIUet6WC", crown: "0zixJ8ZoYFgSJtMV", tasha: "5nrcjxzmy3FCLCkV" };

export default {
  name: "sorts lot 3 — Terreur, Mauvais œil, Confusion, Couronne du dément, Fou rire de Tasha (contrôle)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( ["Clerc", "Zombi"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Clerc and Zombi required: not applicable"); return; }
    const cleric = await ctx.token("Clerc");
    const zombi = await ctx.token("Zombi");
    const grid = await ctx.gridSize();
    const ids = {};
    for ( const [k, id] of Object.entries(SPELLS) ) ids[k] = await ctx.ensureItem(cleric, PHB + id, { system: { method: "atwill" } });
    const zhp = await ctx.hp(zombi);
    const sceneId = (await ctx.scene()).sceneId;
    const targetOf = async t => {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: t.id });
      return data.actorLink ? { documentType: "Actor", id: data.actorId } : { uuid: `Scene.${sceneId}.Token.${t.id}.Actor.${data.actorId}` };
    };
    const all = [cleric, zombi];
    const home = new Map(), effects0 = new Map();
    for ( const t of all ) { home.set(t.id, await ctx.position(t)); effects0.set(t.id, new Set((await ctx.effects(t)).map(e => e._id ?? e.id))); }
    const reset = async () => {
      if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
      for ( const t of all ) {
        const target = await targetOf(t);
        for ( const e of (await ctx.effects(t)).filter(e => !effects0.get(t.id).has(e._id ?? e.id) && !e.flags?.[MODULE_ID]?.aura) ) {
          await ctx.call("remove-embedded-effect", { ...target, effectId: e._id ?? e.id }).catch(() => {});
        }
        const h = home.get(t.id), now = await ctx.position(t);
        if ( (now.x !== h.x) || (now.y !== h.y) ) await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
      }
      await ctx.setHp(zombi, zhp);
      await pause(800);
    };
    ctx.restore(reset);
    const part = async (label, fn) => {
      if ( process.env.PART && !label.includes(process.env.PART) ) return;
      try { await reset(); await fn(); }
      catch(err) { ctx.expect(false, `${label}: ${err.message}`); }
      await pause(600);
      const errors = await ctx.clientErrors();
      ctx.expect(!errors.length, `${label}: no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
    };
    const gap = async () => {
      const a = await ctx.position(cleric), b = await ctx.position(zombi);
      return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) / grid - 1;
    };
    /** The Zombie `cells` cells east of the Cleric. */
    const placeZombi = async cells => {
      const c = await ctx.position(cleric);
      await ctx.call("move-token", { tokenId: zombi.id, x: c.x + ((cells + 1) * grid), y: c.y, elevation: c.elevation ?? 0 });
      await pause(800);
    };
    const place = key => ctx.engine("placeItemEffect", { tokenId: zombi.id, casterId: cleric.id, itemId: ids[key], effectId: EFFECTS[key] });
    /** Cleric (20) / Zombie (10) combat, on the Cleric's turn. */
    const fight = async () => {
      await ctx.startCombat([cleric, zombi]);
      const c = await ctx.combat();
      for ( const [t, value] of [[cleric, 20], [zombi, 10]] ) {
        const cb = (c.combatants ?? []).find(x => (x.tokenId === t.id) || (x.name === t.name));
        if ( cb ) await ctx.call("set-initiative", { combatId: ctx.ownCombat, combatantId: cb.id, value });
      }
      const now = await ctx.combat();
      if ( (now.combatants ?? []).find(x => x.isCurrent || x.current)?.name !== cleric.name ) await ctx.nextTurn();
      await pause(800);
    };
    /** Goes to the next turn and waits for the engine's card of this `kind` (20 s at most). */
    const next = async (kind, ms=20000) => {
      const since = await ctx.lastMessageId();
      await ctx.nextTurn();
      if ( !kind ) { await pause(2000); return null; }
      for ( const until = Date.now() + ms; Date.now() < until; ) {
        await pause(700);
        const found = (await ctx.messagesSince(since)).map(m => m.flags?.[MODULE_ID]?.control ?? m.flags?.control).find(c => c?.kind === kind);
        if ( found ) { await pause(1500); return found; }
      }
      return null;
    };
    const budget = () => ctx.engine("budget", { tokenId: zombi.id });

    for ( const key of ["fear", "eyebite"] ) {
      await part(key === "fear" ? "Terreur" : "Mauvais œil", async () => {
        await placeZombi(2);
        await place(key);
        const before = await gap();
        await fight();
        const fled = await next("panic");
        if ( !ctx.expect(!!fled, "on the Zombi's turn: the flight is played") ) return;
        const after = await gap();
        ctx.expect(after > before, `the Zombi moves away from the Clerc (${before} → ${after} squares; the engine's card: ${fled.from} → ${fled.to})`);
        ctx.expect((await budget())?.dashed === true, "it took the Foncer action");
        if ( key === "eyebite" ) ctx.expect(fled.ended === false, "Mauvais œil: still seen by the Clerc, the effect stays");
      });
    }

    await part("Confusion", async () => {
      await placeZombi(3);
      await place("confusion");
      await fight();
      const c = await next("confusion", 30000);
      if ( !ctx.expect(!!c, "on the Zombi's turn: the Confusion d10 is played") ) return;
      const kind = c.roll <= 1 ? "wander" : c.roll <= 6 ? "idle" : c.roll <= 8 ? "lash" : "free";
      ctx.expect(c.behavior === kind, `d10 ${c.roll} → ${c.behavior} (expected ${kind})`);
      const b = await budget();
      ctx.expect(b?.bonus === 0, "no Bonus Action either");
      if ( ["wander", "idle"].includes(kind) ) ctx.expect(b?.action === 0 && b?.stopped === true, `no more action or movement (${JSON.stringify({ action: b?.action, stopped: b?.stopped })})`);
      if ( kind === "lash" ) ctx.expect(b?.stopped === true && (b?.action === (c.target ? 1 : 0)), `random strike: ${c.target ? "a target drawn, the action kept" : "no target, no more action"}`);
    });

    await part("Couronne du dément", async () => {
      await placeZombi(1);
      await ctx.engine("concentrate", { tokenId: cleric.id, itemId: ids.crown });
      await place("crown");
      await fight();
      const reminded = await next("forcedAttack");   // end of the Cleric's turn (the cast), Zombie's turn
      ctx.expect(!!reminded, "on the Zombi's turn: the forced attack is recalled");
      let state = await ctx.engine("upkeep", { tokenId: cleric.id });
      ctx.expect(!!state[0]?.flag?.since && !state[0].offered, "the casting turn is recorded; nothing to maintain outside its turn");
      await next(null);   // round 2, the Clerc's turn
      state = await ctx.engine("upkeep", { tokenId: cleric.id, maintain: true });
      ctx.expect(state[0]?.offered === true && state[0]?.maintained === true, `the upkeep is offered then taken (${JSON.stringify(state[0])})`);
      await next(null);   // end of the Cleric's turn, upkept: the spell stays
      state = await ctx.engine("upkeep", { tokenId: cleric.id });
      ctx.expect(state.length === 1, "maintained: the concentration holds");
      await next(null);   // round 3, Cleric's turn — no upkeep
      const lost = await next("upkeepLost");
      ctx.expect(!!lost, "without upkeep, the spell ends at the end of the Clerc's turn");
      state = await ctx.engine("upkeep", { tokenId: cleric.id });
      ctx.expect(!state.length, "no more concentration on the Couronne");
    });

    await part("Fou rire de Tasha", async () => {
      await place("tasha");
      await pause(800);
      const s = await ctx.engine("stand", { tokenId: zombi.id });
      ctx.expect(!s.offered && !s.stood, `standing up: neither offered nor done (${JSON.stringify(s)})`);
      const since = await ctx.lastMessageId();
      await ctx.engine("hurt", { tokenId: zombi.id, amount: 1 });
      let resave = null;
      for ( const until = Date.now() + 15000; !resave && (Date.now() < until); ) {
        await pause(700);
        resave = (await ctx.messagesSince(since)).find(m => m.flags?.[MODULE_ID]?.resave?.moment === "isDamaged");
      }
      if ( !ctx.expect(!!resave, "damage: the save is replayed") ) return;
      const modes = resave.flags[MODULE_ID].targetModes ?? [];
      ctx.expect(modes.some(m => m.mode === "advantage"), `with Advantage (${JSON.stringify(modes)})`);
      await ctx.settle(resave._id ?? resave.id, { timeoutMs: 30000 }).catch(() => null);
    });
  }
};
