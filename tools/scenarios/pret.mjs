/**
 * §211: Ready — Fighter and Wizard of `dnd-6` against the Zombie (Arena).
 *  1. "Comes within range": the Fighter readies his sword; on the Zombie's turn, it walks toward a cell beyond the Fighter.
 *     Its walk stops at the cell where it arrives within reach, the Reaction is offered (accepted), the attack goes off with
 *     `readiedRelease`, then the walk resumes to the end; the plan is served, the Reaction spent.
 *  2. Declining leaves the plan armed.
 *  3. "Attack": the Fighter readies his sword against an attack; the Zombie attacks the Fighter; the Reaction is offered after.
 *  4. Readied spell: the Wizard readies Magic Missile — a spell slot spent, Concentration placed; at the start of his next
 *     turn, not released, it is lost (Concentration removed, plan dropped).
 * Restores positions, HP, spell slots, Concentration.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "se tenir prêt — arrive à portée, attaque, sort préparé",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const need = ["Guerrier", "Magicien", "Zombi"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    const hero = await ctx.token("Guerrier");
    const mage = await ctx.token("Magicien");
    const zombie = await ctx.token("Zombi");
    const grid = await ctx.gridSize();
    const homes = new Map();
    for ( const t of [hero, mage, zombie] ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });
    const g = homes.get(hero.id).pos;
    const cellOf = pos => ({ i: Math.round(pos.y / grid), j: Math.round(pos.x / grid) });
    const home = cellOf(g);

    const mageActor = await ctx.call("get-actor", { actorId: mage.actorId });
    const slots0 = Object.fromEntries(Object.entries(mageActor.system?.spells ?? {}).map(([k, v]) => [k, v?.value ?? 0]));
    const setSlots = slots => ctx.call("update-actor", { actorId: mage.actorId, actorData: Object.fromEntries(Object.entries(slots).map(([k, v]) => [`system.spells.${k}.value`, v])) });
    ctx.restore(() => setSlots(slots0).catch(() => {}));

    const remettre = async () => {
      for ( const [id, h] of homes ) {
        const t = tokens.find(x => x.id === id);
        await ctx.call("move-token", { tokenId: id, x: h.pos.x, y: h.pos.y, elevation: h.pos.elevation ?? 0 }).catch(() => {});
        await ctx.removeEffectsNamed(t, /Concentr/i);
        for ( const st of ["prone", "dead", "unconscious"] ) await ctx.removeStatusEffects(t, st);
        if ( id !== zombie.id ) await ctx.setHp(t, h.hp);
      }
      await setSlots(slots0);
    };
    ctx.restore(remettre);
    // The Zombie absorbs (300 HP for the time of the test): dead, it would not finish its walk.
    const { data: zdata } = await ctx.call("get-scene-object", { type: "Token", objectId: zombie.id });
    const max0 = zdata.delta?.system?.attributes?.hp?.max ?? null;
    ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: zombie.id, data: { "delta.system.attributes.hp.max": max0 } }).catch(() => {}));
    const tough = () => ctx.call("update-scene-object", { type: "Token", objectId: zombie.id, data: { "delta.system.attributes.hp.max": 300, "delta.system.attributes.hp.value": 300 } });
    const part = async (name, fn) => {
      if ( process.env.PART && !name.includes(process.env.PART) ) return;
      await tough();
      try { await fn(); } catch ( err ) { ctx.expect(false, `${name}: ${err.message}`); }
      if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
      await remettre();
      await pause(1000);
      const errors = await ctx.clientErrors();
      ctx.expect(!errors.length, `${name}: no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
    };
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const fight = async order => {
      await ctx.startCombat(order.map(([t]) => t));
      const combat = await state();
      for ( const [t, v] of order ) await ctx.call("set-initiative", { combatantId: combat.combatants.find(x => x.tokenId === t.id).id, value: v, combatId: ctx.ownCombat });
      for ( let i = 0; (i < 4) && ((await current()) !== order[0][0].id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
      return (await current()) === order[0][0].id;
    };
    const ready = (t, args) => ctx.engine("ready", { tokenId: t.id, ...args });
    const budget = t => ctx.engine("budget", { tokenId: t.id });
    const known = async () => (await ctx.call("list-dialogs", {})).windows.map(w => w.id);
    /** Waits for the reaction window; `button`: /regex/ of the button (or "Do not react"). Returns what was seen, and the Zombie's position then. */
    const answer = async (ids, button, ms=15000) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: ids, waitMs: 1500, details: true }).catch(() => null);
        const d = (r?.windows ?? []).find(w => /Réaction|Reaction|prêt|ready/i.test(`${w.title ?? ""} ${w.content ?? w.text ?? ""}`));
        if ( !d ) continue;
        const at = await ctx.position(zombie);
        const b = (d.buttons ?? []).find(x => button.test(x.label ?? ""));
        if ( b ) await ctx.call("answer-dialog", { id: d.id, button: b.action ?? b.label }).catch(() => {});
        return { text: `${d.title ?? ""} ${d.content ?? d.text ?? ""}`, at: cellOf(at), buttons: (d.buttons ?? []).map(x => x.label) };
      }
      return null;
    };
    const released = async since => (await ctx.messagesSince(since)).find(m => m.flags?.[MODULE_ID]?.readiedRelease === true) ?? null;

    await part("Arrive à portée", async () => {
      await ctx.call("move-token", { tokenId: zombie.id, x: g.x + 4 * grid, y: g.y, elevation: 0 }); await pause(700);
      if ( !ctx.expect(await fight([[hero, 20], [zombie, 10]]), "combat: the Guerrier's turn") ) return;
      const r = await ready(hero, { name: "Épée", trigger: "enters" });
      ctx.expect(r.set && (r.plan?.trigger === "enters"), `plan stored: ${r.plan?.name} — ${r.plan?.trigger}`);
      await ctx.nextTurn(); await pause(1500);
      const since = await ctx.lastMessageId();
      const ids = await known();
      const goal = { i: home.i + 1, j: home.j };   // 4 cells (Speed 20 ft): the last one after entering range
      const walking = ctx.engine("move", { tokenId: zombie.id, cell: goal });
      const seen = await answer(ids, /Épée|sword/i);
      await walking.catch(() => null);
      await pause(3000);
      if ( !ctx.expect(!!seen, "the Reaction is offered during the Zombi's walk") ) return;
      const dist = Math.max(Math.abs(seen.at.i - home.i), Math.abs(seen.at.j - home.j));
      ctx.expect(dist === 1, `the Zombi is stopped at reach when it is offered (square ${dist} square(s) from the Guerrier)`);
      ctx.expect(!!(await released(since)), "the readied attack goes off (« readiedRelease » card)");
      const end = cellOf(await ctx.position(zombie));
      ctx.expect((end.i === goal.i) && (end.j === goal.j) && ((seen.at.i !== end.i) || (seen.at.j !== end.j)),
        `the walk resumes to the end: stopped at (${seen.at.i}, ${seen.at.j}), arrived at (${end.i}, ${end.j})`);
      const b = await budget(hero);
      ctx.expect(!b.readied && (b.reaction === 0), `plan served, Reaction spent (readied ${JSON.stringify(b.readied)}, reaction ${b.reaction})`);
    });

    await part("Refuser", async () => {
      await ctx.call("move-token", { tokenId: zombie.id, x: g.x + 4 * grid, y: g.y, elevation: 0 }); await pause(700);
      if ( !ctx.expect(await fight([[hero, 20], [zombie, 10]]), "combat: the Guerrier's turn") ) return;
      await ready(hero, { name: "Épée", trigger: "enters" });
      await ctx.nextTurn(); await pause(1500);
      const since = await ctx.lastMessageId();
      const ids = await known();
      const walking = ctx.engine("move", { tokenId: zombie.id, cell: { i: home.i, j: home.j + 1 } });
      const seen = await answer(ids, /Ne pas|Don't|not react/i);
      await walking.catch(() => null);
      await pause(1500);
      ctx.expect(!!seen && !(await released(since)), "offered, declined: no attack");
      const b = await budget(hero);
      ctx.expect(b.readied?.trigger === "enters" && (b.reaction === 1), `the plan stays armed, the Reaction too (${b.readied?.name}, reaction ${b.reaction})`);
    });

    await part("Attaque", async () => {
      await ctx.call("move-token", { tokenId: zombie.id, x: g.x + grid, y: g.y, elevation: 0 }); await pause(700);
      if ( !ctx.expect(await fight([[hero, 20], [zombie, 10]]), "combat: the Guerrier's turn") ) return;
      await ready(hero, { name: "Épée", trigger: "attacks", targetId: zombie.id });
      await ctx.nextTurn(); await pause(1500);
      const since = await ctx.lastMessageId();
      const ids = await known();
      const using = ctx.use({ tokenId: zombie.id, identifier: "slam", activityType: "attack", targetTokenIds: [hero.id] });
      const seen = await answer(ids, /Épée|sword/i, 40000);
      await using.catch(() => null);
      await pause(4000);
      if ( !ctx.expect(!!seen && /attaqu|attacked/i.test(seen.text), `offered after the Zombi's attack (${seen?.text?.slice(0, 80) ?? "nothing"})`) ) return;
      ctx.expect(!!(await released(since)), "the readied attack goes off");
    });

    await part("Sort préparé perdu", async () => {
      await setSlots({ ...slots0, spell1: 2 });
      if ( !ctx.expect(await fight([[mage, 20], [zombie, 10]]), "combat: the Magicien's turn") ) return;
      const r = await ready(mage, { name: "Projectile", trigger: "casts" });
      ctx.expect(r.set && (r.slots.spell1 === 1), `level 1 slot spent (${r.slots.spell1} left)`);
      ctx.expect(!!r.held, `Concentration set (${r.held?.name ?? "none"})`);
      await ctx.nextTurn(); await pause(1500);
      await ctx.nextTurn(); await pause(3000);
      const after = await ready(mage, {});
      ctx.expect(!after.held, "at the start of their turn, the spell not released is lost (Concentration removed)");
      ctx.expect(!after.plan, `the plan is gone (${JSON.stringify(after.plan)})`);
    });

    await part("Sort préparé libéré", async () => {
      await setSlots({ ...slots0, spell1: 2 });
      await ctx.call("move-token", { tokenId: zombie.id, x: g.x + grid, y: g.y, elevation: 0 }); await pause(700);
      await ctx.call("move-token", { tokenId: mage.id, x: g.x, y: g.y + 4 * grid, elevation: 0 }); await pause(700);
      if ( !ctx.expect(await fight([[mage, 20], [zombie, 10]]), "combat: the Magicien's turn") ) return;
      const r = await ready(mage, { name: "Projectile", trigger: "attacks" });
      await ctx.nextTurn(); await pause(1500);
      const since = await ctx.lastMessageId();
      const ids = await known();
      // It hits the Fighter: on a hit, the Wizard would make his Concentration check (failed, the spell would be lost —
      // the rule).
      const using = ctx.use({ tokenId: zombie.id, identifier: "slam", activityType: "attack", targetTokenIds: [hero.id] });
      const seen = await answer(ids, /Projectile|Missile/i, 40000);
      await using.catch(() => null);
      await pause(6000);
      if ( !ctx.expect(!!seen, "offered after the Zombi's attack") ) return;
      ctx.expect(!!(await released(since)), "the readied spell goes off (« readiedRelease » card)");
      const after = await ready(mage, {});
      ctx.expect(after.slots.spell1 === r.slots.spell1, `no other slot spent (${r.slots.spell1} → ${after.slots.spell1})`);
      ctx.expect(!after.held && !after.plan, "Concentration of the readied action removed, plan served");
    });
  }
};
