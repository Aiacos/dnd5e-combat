/**
 * §655, issue #358: Topple and Slow are choices of the attacker ("you can force…", "you can reduce its Speed…"), like Push (§21).
 * World `dnd-6`: the Fighter's greatsword switches to Topple, the javelin carries Slow; the Bandit gets 300 HP. Checks:
 *  - Topple, hit, answered "force": the question opens, the Constitution save is rolled, Prone ⇔ failed;
 *  - Topple, hit, answered "no": the question opens, no save, not Prone;
 *  - Topple, target immune to Prone, answered "force": never Prone;
 *  - Topple, miss: no question, no save;
 *  - Slow, hit, answered "no": the question opens, Speed unchanged, no mark;
 *  - Slow, hit, answered "reduce": Speed −10 ft; hit again and reduce: still −10 ft;
 *  - Slow, miss: no question.
 * Puts the greatsword, positions, HP, immunities and states back.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "bottes-choix — Topple and Slow ask the attacker (#358)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const need = ["Guerrier", "Bandit"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    const fighter = await ctx.token("Guerrier");
    const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const homes = new Map();
    for ( const t of [fighter, bandit] ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });
    const g = homes.get(fighter.id).pos;

    const sword = await ctx.itemId(fighter.id, "greatsword");
    const javelin = await ctx.itemId(fighter.id, "javelin");
    const setMastery = m => ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData: { "system.mastery": m }, match: { path: "_id", value: sword } });
    ctx.restore(() => setMastery("graze").catch(() => {}));

    const { data: bdata } = await ctx.call("get-scene-object", { type: "Token", objectId: bandit.id });
    const max0 = bdata.delta?.system?.attributes?.hp?.max ?? null;
    const ci0 = bdata.delta?.system?.traits?.ci?.value ?? null;
    ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id,
      data: max0 === null ? { "delta.system.attributes.hp.-=max": null } : { "delta.system.attributes.hp.max": max0 } }).catch(() => {}));
    const immune = on => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id,
      data: { "delta.system.traits.ci.value": on ? ["prone"] : (ci0 ?? []) } });
    ctx.restore(() => immune(false).catch(() => {}));
    const tough = () => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id, data: { "delta.system.attributes.hp.max": 300, "delta.system.attributes.hp.value": 300 } });

    const place = async (t, x, y) => { await ctx.call("move-token", { tokenId: t.id, x, y, elevation: 0 }); await pause(700); };
    const remettre = async () => {
      for ( const [id, h] of homes ) {
        const t = tokens.find(x => x.id === id);
        await ctx.call("move-token", { tokenId: id, x: h.pos.x, y: h.pos.y, elevation: h.pos.elevation ?? 0 }).catch(() => {});
        await ctx.removeStatusEffects(t, "prone"); await ctx.call("set-status", { tokenId: id, statusId: "prone", active: false }).catch(() => {});
        await ctx.removeEffectsNamed(t, /^(Ralentissement|Slow) /i);
        if ( id !== bandit.id ) await ctx.setHp(t, h.hp);
      }
    };
    ctx.restore(remettre);
    const part = async (name, fn) => {
      try { await fn(); } catch ( err ) { ctx.expect(false, `${name}: ${err.message}`); }
      await remettre();
      await pause(1000);
      const errors = await ctx.clientErrors();
      ctx.expect(!errors.length, `${name}: no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
    };

    // §516: the Fighter's Savage Attacker window opens before any other question; confirmed as is, it is not an answer.
    const savageDialog = d => /Savage Attacker|Sauvagerie martiale/i.test(`${d.title ?? ""} ${d.content ?? d.text ?? ""}`);
    const confirmSavage = async d => {
      const b = (d.buttons ?? []).find(x => /Confirm|Frapper|Valider/i.test(x.label ?? ""));
      await ctx.call("answer-dialog", { id: d.id, button: b?.action ?? b?.label }).catch(() => {});
    };
    const masteryDialog = d => /Topple|Renversement|Slow|Ralentissement/i.test(`${d.content ?? d.text ?? ""}`);

    /**
     * One attack; the mastery question (if any) is answered with the button whose label matches `answer`.
     * Returns the hit, whether the question was asked, and the messages.
     */
    const attack = async (itemId, answer) => {
      const since = await ctx.lastMessageId();
      const known = (await ctx.call("list-dialogs", {})).windows.map(w => w.id);
      const u = await ctx.use({ tokenId: fighter.id, itemId, activityType: "attack", targetTokenIds: [bandit.id] });
      let asked = false;
      let done = false;
      const watch = (async () => {
        while ( !done ) {
          const w = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: known, waitMs: 1500, details: true }).catch(() => null);
          for ( const d of w?.windows ?? [] ) {
            known.push(d.id);
            if ( savageDialog(d) ) { await confirmSavage(d); continue; }
            if ( !masteryDialog(d) ) continue;
            asked = true;
            const b = (d.buttons ?? []).find(x => answer.test(x.label ?? ""));
            await ctx.call("answer-dialog", { id: d.id, button: b?.action ?? b?.label }).catch(() => {});
          }
        }
      })();
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(4000);   // the mastery plays after the resolution: leave its question time to open
      done = true;
      await watch;
      await pause(1500);
      const msgs = await ctx.messagesSince(since);
      return { hit: r?.targets?.find(t => t.name === bandit.name)?.hit ?? null, asked, msgs,
        save: msgs.find(m => m.flags?.[MODULE_ID]?.mastery?.kind === "topple") ?? null };
    };
    const until = async (want, fn, tries=20) => { for ( let i = 0; i < tries; i++ ) { const a = await fn(); if ( a.hit === want ) return a; } return null; };
    const stats = t => ctx.engine("stats", { tokenId: t.id });
    const prone = async () => !!(await stats(bandit))?.statuses?.includes("prone");
    const slowMarks = async () => (await ctx.effects(bandit)).filter(e => e.flags?.[MODULE_ID]?.mastery?.kind === "slow").length;
    const right = () => place(bandit, g.x + grid, g.y);
    const FORCE = /Force|Forcer/i, REDUCE = /Reduce|Réduire/i, NO = /^(Don't|Ne pas)/i;

    await part("Topple, force", async () => {
      await tough(); await right(); await setMastery("topple");
      const a = await until(true, () => attack(sword, FORCE));
      if ( !ctx.expect(!!a, "greatsword (Topple): hit (20 tries at most)") ) return;
      ctx.expect(a.asked, "hit: the Topple question opens for the attacker");
      if ( !ctx.expect(!!a.save, "answered « force »: the Bandit's Constitution save is rolled") ) return;
      const dc = a.save.flags[MODULE_ID].mastery.dc;
      const total = a.save.rolls?.[0]?.total;
      const p = await prone();
      ctx.expect(p === (total < dc), `Prone ⇔ failed (${total} vs DC ${dc}, prone: ${p})`);
    });

    await part("Topple, no", async () => {
      await tough(); await right(); await setMastery("topple");
      const a = await until(true, () => attack(sword, NO));
      if ( !ctx.expect(!!a, "greatsword (Topple): hit (20 tries at most)") ) return;
      ctx.expect(a.asked, "hit: the Topple question opens");
      ctx.expect(!a.save, "answered « no »: no Constitution save");
      ctx.expect(!(await prone()), "answered « no »: the Bandit is not Prone");
    });

    await part("Topple, immune to Prone", async () => {
      await tough(); await right(); await setMastery("topple"); await immune(true);
      for ( let i = 0; i < 3; i++ ) {
        const a = await until(true, () => attack(sword, FORCE));
        if ( !ctx.expect(!!a, `greatsword (Topple) vs immune: hit ${i + 1} (20 tries at most)`) ) return;
        ctx.expect(a.asked, `hit ${i + 1}: the question opens`);
        ctx.expect(!(await prone()), `hit ${i + 1}: immune to Prone, never Prone (save ${a.save?.rolls?.[0]?.total ?? "none"})`);
      }
      await immune(false);
    });

    await part("Topple, miss", async () => {
      await tough(); await right(); await setMastery("topple");
      const a = await until(false, () => attack(sword, NO));
      if ( !ctx.expect(!!a, "greatsword (Topple): miss (20 tries at most)") ) return;
      ctx.expect(!a.asked, "miss: no Topple question");
      ctx.expect(!a.save, "miss: no save");
    });

    await part("Slow, no", async () => {
      await tough(); await right();
      const speed0 = (await stats(bandit))?.speed?.walk ?? null;
      const a = await until(true, () => attack(javelin, NO));
      if ( !ctx.expect(!!a, "javelin (Slow): hit (20 tries at most)") ) return;
      ctx.expect(a.asked, "hit and damage: the Slow question opens");
      ctx.expect(!(await slowMarks()), "answered « no »: no Slow mark");
      const speed1 = (await stats(bandit))?.speed?.walk ?? null;
      ctx.expect(speed1 === speed0, `answered « no »: Speed unchanged (${speed0} → ${speed1})`);
    });

    await part("Slow, reduce", async () => {
      await tough(); await right();
      const speed0 = (await stats(bandit))?.speed?.walk ?? null;
      const a = await until(true, () => attack(javelin, REDUCE));
      if ( !ctx.expect(!!a, "javelin (Slow): hit (20 tries at most)") ) return;
      ctx.expect(a.asked, "hit and damage: the Slow question opens");
      const speed1 = (await stats(bandit))?.speed?.walk ?? null;
      ctx.expect(speed1 === speed0 - 10, `answered « reduce »: Speed ${speed0} → ${speed1}`);
      await until(true, () => attack(javelin, REDUCE));
      const speed2 = (await stats(bandit))?.speed?.walk ?? null;
      ctx.expect(speed2 === speed0 - 10, `hit twice: still −10 (${speed2})`);
    });

    await part("Slow, miss", async () => {
      await tough(); await right();
      const a = await until(false, () => attack(javelin, NO));
      if ( !ctx.expect(!!a, "javelin (Slow): miss (20 tries at most)") ) return;
      ctx.expect(!a.asked, "miss: no Slow question");
      ctx.expect(!(await slowMarks()), "miss: no Slow mark");
    });
  }
};
