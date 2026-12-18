/**
 * ROLLS spec (prive/specs/ROLLS.md), dice that act after a roll, « Arène de test », GM side:
 *  1. ROL-98: a feature that acts on a natural 1 (a test feat lent to the Guerrier, declared `onNatural1` through the world overlay,
 *     as the Dark Gifts are): its activity is used after an attack roll, a saving throw and a death saving throw whose d20 is a 1
 *     (rigged); not after an Initiative roll of 1.
 *  2. ROL-108: Ambush (Battle Master manoeuvre, lent with the subclass to a level 3 Guerrier): its die is offered on the Guerrier's
 *     first Initiative; a second value given to the same combatant is not offered the die.
 *  3. ROL-107: Alert (a test feat declared `initiativeSwap`) on the Guerrier: after his Initiative roll, the swap is offered with the
 *     Clerc, not with the Paladin at 0 Hit Points; the Clerc is not asked; the two Initiatives are swapped.
 * The Guerrier's level, items, Hit Points, death saves and statuses are put back.
 */
const PHB = "Compendium.dnd-players-handbook.classes";
const ONE_ID = "essai-un-naturel";
const ONE_NAME = "Test: natural one";
const ONE_ACTIVITY = "essaiUnNaturel01";
const ALERT = "essai-vigilant";
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "rolls spec — dice: a natural 1 on an attack, a save, a death save, not Initiative; the Ambush die on the first Initiative only",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( ["Guerrier", "Zombi", "Bandit"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Guerrier, Zombi, Bandit required: not applicable"); return; }
    const fighter = await ctx.token("Guerrier");
    const zombi = await ctx.token("Zombi");
    const bandit = await ctx.token("Bandit");
    const script = async code => (await ctx.call("run-script", { code }))?.result;
    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before })); return r; };
    await setting("successAtCost", false);
    await setting("heroicInspiration", "off");
    await setting("savageAttackerMode", "auto");
    await setting("sneakAttackMode", "auto").catch(() => null);
    await setting("autoFall", "off");
    const hp0 = new Map();
    for ( const t of [fighter, zombi] ) { hp0.set(t.id, await ctx.hp(t)); ctx.restore(() => ctx.setHp(t, hp0.get(t.id))); }
    const actor0 = await ctx.call("get-actor", { actorId: fighter.actorId });
    const death0 = actor0.system?.attributes?.death ?? { success: 0, failure: 0 };
    ctx.restore(() => ctx.call("update-actor", { actorId: fighter.actorId, actorData: {
      "system.attributes.death.success": death0.success ?? 0, "system.attributes.death.failure": death0.failure ?? 0 } }).catch(() => {}));
    ctx.restore(async () => { for ( const s of ["unconscious", "prone", "incapacitated"] ) await ctx.removeStatusEffects(fighter, s).catch(() => {}); });
    const grid = await ctx.gridSize();
    const homes = [];
    for ( const t of [fighter, zombi, bandit] ) homes.push([t, await ctx.position(t)]);
    ctx.restore(async () => { for ( const [t, p] of homes ) await ctx.call("move-token", { tokenId: t.id, x: p.x, y: p.y }).catch(() => {}); });
    const g = homes[0][1];
    await ctx.call("move-token", { tokenId: zombi.id, x: g.x + grid, y: g.y });
    await ctx.call("move-token", { tokenId: bandit.id, x: g.x - 2 * grid, y: g.y });
    const part = async (name, fn) => {
      try { await fn(); } catch ( err ) { ctx.expect(false, `${name}: ${err.message}`); }
      await pause(800);
    };

    await part("ROL-98", async () => {
      const itemData = { name: ONE_NAME, type: "feat", img: "icons/svg/d20-black.svg",
        system: { identifier: ONE_ID, activities: { [ONE_ACTIVITY]: { _id: ONE_ACTIVITY, type: "utility", name: ONE_NAME,
          activation: { type: "special" }, target: { affects: { type: "self" } } } } } };
      await ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData, match: { path: "system.identifier", value: ONE_ID } });
      const lent = await ctx.itemId(fighter.id, ONE_ID);
      ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: fighter.actorId, itemId: lent }).catch(() => {}));
      const { before } = await ctx.engine("overrideContent", { identifier: ONE_ID, entry: { onNatural1: { activity: ONE_ACTIVITY } } });
      ctx.restore(() => ctx.engine("overrideContent", { identifier: ONE_ID, entry: before }).catch(() => {}));
      await pause(1000);
      // The engine's log line for each natural 1 acted on (runtime/rolls/natural-one.mjs), counted from here.
      let seenLogs = (await ctx.engineLog()).filter(l => l.includes("natural 1 (") && l.includes(ONE_NAME)).length;
      /** Rolls with the next d20 rigged to `face`; did the test feat's activity follow? */
      const after = async (face, roll) => {
        await pause(1500);
        const since = await ctx.lastMessageId();
        await ctx.engine("rigD20", { face, count: 1, ms: 15000 });
        const rolled = await roll();
        await pause(3500);
        const msgs = await ctx.messagesSince(since);
        const logged = (await ctx.engineLog()).filter(l => l.includes(`natural 1 (`) && l.includes(ONE_NAME)).length;
        const used = msgs.some(m => JSON.stringify(m).includes(ONE_NAME)) || (logged > seenLogs);
        seenLogs = logged;
        return { rolled, used };
      };
      const sword = await ctx.itemId(fighter.id, "greatsword");
      const attack = await after(1, async () => {
        const u = await ctx.use({ tokenId: fighter.id, itemId: sword, activityType: "attack", targetTokenIds: [zombi.id] });
        return ctx.settle(u.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      });
      ctx.expect(attack.used, "ROL-98: a natural 1 on an attack roll — the feature acts");
      const save = await after(1, () => ctx.engine("rollSave", { tokenId: fighter.id, ability: "dex" }));
      ctx.expect(save.rolled?.d20 === 1 && save.used, `ROL-98: a natural 1 on a saving throw — the feature acts (d20 ${save.rolled?.d20})`);
      const control = await after(10, () => ctx.engine("rollSave", { tokenId: fighter.id, ability: "dex" }));
      ctx.expect(control.rolled?.d20 === 10 && !control.used, `ROL-98: a 10 on a saving throw — nothing (d20 ${control.rolled?.d20})`);
      await ctx.setHp(fighter, 0);
      await pause(1500);
      const death = await after(1, () => script(`const a = canvas.tokens.get(${JSON.stringify(fighter.id)}).actor;
        const r = await a.rollDeathSave({}, { configure: false }); const roll = Array.isArray(r) ? r[0] : r;
        return { total: roll?.total ?? null, d20: roll?.d20?.total ?? null };`));
      ctx.expect(death.rolled?.d20 === 1 && death.used, `ROL-98: a natural 1 on a death saving throw — the feature acts (${JSON.stringify(death.rolled)})`);
      await ctx.setHp(fighter, hp0.get(fighter.id));
      // Healed, the engine takes its own Unconscious off (clearDeathMarks, adapter/health/death.mjs): wait for it before the clean-up
      // below, which deleted the same effect at the same moment now and then ("ActiveEffect dnd5eunconscious does not exist", 2026-12-15).
      const downed = async () => ((await ctx.call("get-actor", { actorId: fighter.actorId })).effects ?? []).some(e => (e.statuses ?? []).includes("unconscious"));
      let still = await downed();
      for ( let i = 0; (i < 20) && still; i++ ) { await pause(250); still = await downed(); }
      ctx.expect(!still, "ROL-98: healed, the Guerrier is no longer Unconscious");
      await ctx.call("update-actor", { actorId: fighter.actorId, actorData: { "system.attributes.death.success": 0, "system.attributes.death.failure": 0 } });
      for ( const s of ["unconscious", "prone", "incapacitated"] ) await ctx.removeStatusEffects(fighter, s).catch(() => {});
      await pause(1000);
      await ctx.startCombat([fighter, bandit]);
      const initiative = await after(1, () => script(`const c = game.combats.get(${JSON.stringify(ctx.ownCombat)});
        const k = c.combatants.find(x => x.tokenId === ${JSON.stringify(fighter.id)});
        await c.rollInitiative([k.id]); return c.combatants.get(k.id).initiative;`));
      ctx.expect(Number.isFinite(initiative.rolled) && !initiative.used, `ROL-98: a 1 on the Initiative roll — nothing (initiative ${initiative.rolled})`);
      await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
      ctx.ownCombat = null;
      await ctx.call("remove-embedded-item", { documentType: "Actor", id: fighter.actorId, itemId: lent }).catch(() => {});
    });

    await part("ROL-108", async () => {
      const cls = (actor0.items ?? []).find(i => (i.type === "class") && (i.system?.identifier === "fighter"));
      if ( !ctx.expect(!!cls, "the Guerrier has his fighter class") ) return;
      ctx.restore(() => ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData: { "system.levels": cls.system.levels }, match: { path: "_id", value: cls._id } }).catch(() => {}));
      await ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData: { "system.levels": Math.max(3, cls.system.levels) }, match: { path: "_id", value: cls._id } });
      const lend = async id => {
        const uuid = `${PHB}.Item.${id}`;
        const { data } = await ctx.call("get-compendium-entry", { uuid });
        const { _id, folder, ownership, _stats, ...itemData } = data;
        itemData.flags = { ...(itemData.flags ?? {}), dnd5e: { ...(itemData.flags?.dnd5e ?? {}), sourceId: uuid } };
        const r = await ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: uuid } });
        ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: fighter.actorId, itemId: r.id }).catch(() => {}));
        return r.id;
      };
      const lentIds = [await lend("phbftrBattleMast"), await lend("phbftrCombatSupe"), await lend("phbmnvAmbush0000")];
      await pause(1500);
      await ctx.startCombat([fighter, bandit]);
      const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
      const cid = (combat, t) => combat.combatants.find(x => x.tokenId === t.id)?.id;
      /** Gives the Guerrier an Initiative value; was the Ambush die offered (and taken)? */
      const give = async value => {
        const known = (await ctx.call("list-dialogs", {})).windows.map(w => w.id);
        await ctx.call("set-initiative", { combatantId: cid(await state(), fighter), value, combatId: ctx.ownCombat });
        let asked = false;
        for ( const stop = Date.now() + 8000; !asked && (Date.now() < stop); ) {
          const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: known, waitMs: 1000, details: true }).catch(() => null);
          for ( const d of r?.windows ?? [] ) {
            const b = (d.buttons ?? []).find(x => /^(Ajouter|Add)/i.test(x.label ?? ""));
            if ( b ) { await ctx.call("answer-dialog", { id: d.id, button: b.action ?? b.label }); asked = true; }
          }
        }
        await pause(2000);
        return { asked, now: (await state()).combatants.find(x => x.tokenId === fighter.id)?.initiative };
      };
      const first = await give(20);
      ctx.expect(first.asked && (first.now > 20) && (first.now <= 28), `ROL-108: the first Initiative is offered the Ambush die (20 → ${first.now})`);
      const second = await give(12);
      ctx.expect(!second.asked && (second.now === 12), `ROL-108: a second value — no die offered (12 → ${second.now})`);
      await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
      ctx.ownCombat = null;
      for ( const itemId of lentIds ) await ctx.call("remove-embedded-item", { documentType: "Actor", id: fighter.actorId, itemId }).catch(() => {});
      await ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData: { "system.levels": cls.system.levels }, match: { path: "_id", value: cls._id } });
      await pause(1000);
    });

    await part("ROL-107", async () => {
      if ( !tokens.some(t => t.name === "Clerc") || !tokens.some(t => t.name === "Paladin") ) { ctx.log("ROL-107: Clerc and Paladin required"); return; }
      const cleric = await ctx.token("Clerc");
      const paladin = await ctx.token("Paladin");
      const php = await ctx.hp(paladin);
      ctx.restore(() => ctx.setHp(paladin, php));
      ctx.restore(async () => { for ( const st of ["unconscious", "prone", "incapacitated"] ) await ctx.removeStatusEffects(paladin, st).catch(() => {}); });
      const itemData = { name: "Test: alert", type: "feat", img: "icons/svg/eye.svg", system: { identifier: ALERT } };
      await ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData, match: { path: "system.identifier", value: ALERT } });
      const lent = await ctx.itemId(fighter.id, ALERT);
      ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: fighter.actorId, itemId: lent }).catch(() => {}));
      const { before } = await ctx.engine("overrideContent", { identifier: ALERT, entry: { initiativeSwap: true } });
      ctx.restore(() => ctx.engine("overrideContent", { identifier: ALERT, entry: before }).catch(() => {}));
      await ctx.startCombat([fighter, cleric, paladin, bandit]);
      const state = async () => { const st = await ctx.combat(); return st.combat ?? st.combats?.[0] ?? st; };
      let combat = await state();
      const cid = t => combat.combatants.find(x => x.tokenId === t.id)?.id;
      for ( const [t, v] of [[cleric, 18], [paladin, 22], [bandit, 3]] ) await ctx.call("set-initiative", { combatantId: cid(t), value: v, combatId: ctx.ownCombat });
      await ctx.setHp(paladin, 0);
      await pause(1500);
      const ids = (await ctx.call("list-dialogs", {})).windows.map(w => w.id);
      await script(`const c = game.combats.get(${JSON.stringify(ctx.ownCombat)}); await c.rollInitiative([${JSON.stringify(cid(fighter))}]); return true;`);
      const asked = [];
      for ( const stop = Date.now() + 15000; !asked.length && (Date.now() < stop); ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: ids, waitMs: 1500, details: true }).catch(() => null);
        for ( const d of r?.windows ?? [] ) asked.push(d);
      }
      const q = asked.find(d => (d.buttons ?? []).some(b => /Clerc|Paladin/.test(b.label ?? "")));
      const labels = (q?.buttons ?? []).map(b => b.label ?? "");
      ctx.expect(!!q && labels.some(l => /Clerc/.test(l)) && !labels.some(l => /Paladin/.test(l)),
        `ROL-107: the swap is offered with the Clerc, not with the Paladin at 0 Hit Points (${labels.join(" / ") || "no question"})`);
      if ( !q ) return;
      const mine = (await state()).combatants.find(x => x.tokenId === fighter.id)?.initiative;
      const b = q.buttons.find(x => /Clerc/.test(x.label ?? ""));
      await ctx.call("answer-dialog", { id: q.id, button: b.action ?? b.label });
      await pause(2500);
      const more = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: [...ids, ...asked.map(d => d.id)], waitMs: 1500 }).catch(() => null);
      ctx.expect(asked.length === 1 && !(more?.windows ?? []).length, `ROL-107: the Clerc is not asked (${asked.length + (more?.windows?.length ?? 0)} question(s))`);
      combat = await state();
      const f = combat.combatants.find(x => x.tokenId === fighter.id)?.initiative;
      const c = combat.combatants.find(x => x.tokenId === cleric.id)?.initiative;
      ctx.expect((f === 18) && (c === mine), `ROL-107: Initiatives swapped (Guerrier ${mine} → ${f}, Clerc 18 → ${c})`);
    });

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
