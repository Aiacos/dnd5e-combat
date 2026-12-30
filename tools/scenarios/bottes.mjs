/**
 * Weapon mastery properties (SPEC §21), world `dnd-6`. The Guerrier has mastery of the greatsword (Graze), the flail (Sap) and the
 * javelin (Slow); the sword changes its mastery property for one part (Cleave, Push, Topple, Vex). The Bandit gets 300 HP. Checks:
 *  - Graze: on a miss, the Bandit loses the Guerrier's Strength modifier;
 *  - Sap: hit, the Bandit carries the mark; its next attack has Disadvantage, and the mark drops;
 *  - Vex: hit and wounded, the Guerrier's next attack against it has Advantage, and the mark drops;
 *  - Slow: the question opens (§655); the Bandit's Speed drops by 10 ft, once only;
 *  - Topple: the question opens (§655); the Bandit's Constitution save (DC 8 + Str + proficiency), Prone ⇔ failed;
 *  - Push: the distance question opens (§714); "10 ft" pushes it 10 ft away;
 *  - Cleave: the second attack (flag `cleave`, no cost) rolls its damage without the Strength modifier;
 *  - in combat: Sap drops at the start of the Guerrier's next turn, Vex at the end of his next turn.
 * Puts back the sword, positions, HP, conditions.
 */
import { askTheGm } from "../lib/push-question.mjs";

const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "bottes — Écorchure, Sape, Ouverture, Ralentissement, Renversement, Poussée, Enchaînement",

  async run(ctx) {
    await askTheGm(ctx);   // the bench's characters have no player owner (§715): the Push question goes to the GM
    const { tokens } = await ctx.scene();
    const need = ["Guerrier", "Bandit"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    const fighter = await ctx.token("Guerrier");
    const bandit = await ctx.token("Bandit");
    const zombi = tokens.find(t => (t.name === "Zombi") && (t.level === fighter.level) && !t.hidden) ?? null;
    const grid = await ctx.gridSize();
    const homes = new Map();
    for ( const t of [fighter, bandit, zombi].filter(Boolean) ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });
    const g = homes.get(fighter.id).pos;

    const sword = await ctx.itemId(fighter.id, "greatsword");
    const flail = await ctx.itemId(fighter.id, "flail");
    const javelin = await ctx.itemId(fighter.id, "javelin");
    const setMastery = m => ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData: { "system.mastery": m }, match: { path: "_id", value: sword } });
    ctx.restore(() => setMastery("graze").catch(() => {}));

    const { data: bdata } = await ctx.call("get-scene-object", { type: "Token", objectId: bandit.id });
    const max0 = bdata.delta?.system?.attributes?.hp?.max ?? null;
    ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id,
      data: max0 === null ? { "delta.system.attributes.hp.-=max": null } : { "delta.system.attributes.hp.max": max0 } }).catch(() => {}));
    const tough = () => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id, data: { "delta.system.attributes.hp.max": 300, "delta.system.attributes.hp.value": 300 } });

    // `move-token` ("displace" move): an update of x/y is constrained by the scene's walls.
    const place = async (t, x, y) => { await ctx.call("move-token", { tokenId: t.id, x, y, elevation: 0 }); await pause(700); };
    const remettre = async () => {
      for ( const [id, h] of homes ) {
        const t = tokens.find(x => x.id === id);
        await ctx.call("move-token", { tokenId: id, x: h.pos.x, y: h.pos.y, elevation: h.pos.elevation ?? 0 }).catch(() => {});
        for ( const s of ["prone"] ) { await ctx.removeStatusEffects(t, s); await ctx.call("set-status", { tokenId: id, statusId: s, active: false }).catch(() => {}); }
        await ctx.removeEffectsNamed(t, /^(Sape|Sap|Ouverture|Vex|Ralentissement|Slow) /i);
        if ( id !== bandit.id ) await ctx.setHp(t, h.hp);
      }
    };
    ctx.restore(remettre);
    const part = async (name, fn) => {
      try { await fn(); } catch ( err ) { ctx.expect(false, `${name}: ${err.message}`); }
      if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
      await remettre();
      await pause(1000);
      const errors = await ctx.clientErrors();
      ctx.expect(!errors.length, `${name}: no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
    };

    // §516: the Fighter's "Savage Attacker" window "On hit" (checked in advance) opens before any other question;
    // validated as is, it does not count as an answer from the scenario.
    const savageDialog = d => /Savage Attacker|Sauvagerie martiale/i.test(`${d.title ?? ""} ${d.content ?? d.text ?? ""}`);
    const confirmSavage = async d => {
      const b = (d.buttons ?? []).find(x => /Confirm|Frapper|Valider/i.test(x.label ?? ""));
      await ctx.call("answer-dialog", { id: d.id, button: b?.action ?? b?.label }).catch(() => {});
    };

    const masteryDialog = d => /Topple|Renversement|Slow|Ralentissement/i.test(`${d.content ?? d.text ?? ""}`);

    /** An attack; returns the resolution, the messages, the mode and the verdict. */
    const attack = async (attacker, itemId, target, usage={}) => {
      const since = await ctx.lastMessageId();
      const known = (await ctx.call("list-dialogs", {})).windows.map(w => w.id);
      const u = await ctx.use({ tokenId: attacker.id, itemId, activityType: "attack", targetTokenIds: [target.id], usageConfig: { [MODULE_ID]: usage } });
      let done = false;
      const watch = (async () => {
        while ( !done ) {
          const w = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: known, waitMs: 1500, details: true }).catch(() => null);
          for ( const d of (w?.windows ?? []).filter(savageDialog) ) { await confirmSavage(d); known.push(d.id); }
          // §655 (#358): Topple and Slow ask the attacker; here the answer is always "use it" (bottes-choix plays "no").
          for ( const d of (w?.windows ?? []).filter(masteryDialog) ) {
            known.push(d.id);
            const b = (d.buttons ?? []).find(x => /Force|Forcer|Reduce|Réduire/i.test(x.label ?? ""));
            await ctx.call("answer-dialog", { id: d.id, button: b?.action ?? b?.label }).catch(() => {});
          }
        }
      })();
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(3000);   // the mastery question opens after the resolution
      done = true;
      await watch;
      await pause(1500);
      const msgs = await ctx.messagesSince(since);
      const att = msgs.find(m => m.type === "attack");
      return { r, msgs, since, usage: u.usageMessageId, hit: r?.targets?.find(t => t.name === target.name)?.hit ?? null,
        mode: att?.rolls?.[0]?.options?.advantageMode ?? null, mastery: att?.flags?.dnd5e?.mastery ?? null };
    };
    const until = async (want, fn, tries=20) => { for ( let i = 0; i < tries; i++ ) { const a = await fn(); if ( a.hit === want ) return a; } return null; };
    const effects = async t => (await ctx.effects(t)).filter(e => e.flags?.[MODULE_ID]?.mastery);
    const stats = t => ctx.engine("stats", { tokenId: t.id });
    const right = () => place(bandit, g.x + grid, g.y);

    await part("Écorchure", async () => {
      await tough(); await right();
      const str = (await stats(fighter))?.mods?.str ?? 0;
      let before = 300;
      const a = await until(false, async () => { await tough(); before = 300; return attack(fighter, sword, bandit); });
      if ( !ctx.expect(!!a, "two-handed sword: miss (20 tries at most)") ) return;
      const card = a.msgs.find(m => m.flags?.[MODULE_ID]?.mastery?.kind === "graze");
      ctx.expect(!!card, "Écorchure card");
      const after = await ctx.hp(bandit);
      ctx.expect(before - after === Math.max(0, str), `miss: the Bandit loses ${before - after} HP (Str ${str})`);
    });

    await part("Sape", async () => {
      await tough(); await right();
      const a = await until(true, () => attack(fighter, flail, bandit));
      if ( !ctx.expect(!!a, "flail: hit (20 tries at most)") ) return;
      ctx.expect((await effects(bandit)).some(e => e.flags[MODULE_ID].mastery.kind === "sap"), "the Bandit carries the Sape");
      const b = await attack(bandit, await ctx.itemId(bandit.id, "scimitar"), fighter);
      ctx.expect(b.mode === -1, `the Bandit's next attack has Disadvantage (mode ${b.mode})`);
      ctx.expect(!(await effects(bandit)).some(e => e.flags[MODULE_ID].mastery.kind === "sap"), "the Sape drops on that roll");
    });

    await part("Ouverture", async () => {
      await tough(); await right(); await setMastery("vex");
      const a = await until(true, () => attack(fighter, sword, bandit));
      if ( !ctx.expect(!!a, "sword (Ouverture): hit (20 tries at most)") ) return;
      ctx.expect((await effects(fighter)).some(e => e.flags[MODULE_ID].mastery.kind === "vex"), "the Guerrier carries the Ouverture against the Bandit");
      const b = await attack(fighter, sword, bandit);
      ctx.expect(b.mode === 1, `its next attack against it has Advantage (mode ${b.mode})`);
      const left = (await effects(fighter)).filter(e => e.flags[MODULE_ID].mastery.kind === "vex");
      ctx.expect(!left.length || (b.hit === true), `the consumed Ouverture drops (${left.length} left${b.hit ? ", placed again by this new hit" : ""})`);
    });

    await part("Ralentissement", async () => {
      await tough(); await right();
      const speed0 = (await stats(bandit))?.speed?.walk ?? null;
      const a = await until(true, () => attack(fighter, javelin, bandit));
      if ( !ctx.expect(!!a, "javelin: hit (20 tries at most)") ) return;
      const speed1 = (await stats(bandit))?.speed?.walk ?? null;
      ctx.expect(speed1 === speed0 - 10, `Bandit's Speed ${speed0} → ${speed1}`);
      await until(true, () => attack(fighter, javelin, bandit));
      const speed2 = (await stats(bandit))?.speed?.walk ?? null;
      ctx.expect(speed2 === speed0 - 10, `hit twice: still −10 (${speed2})`);
    });

    await part("Renversement", async () => {
      await tough(); await right(); await setMastery("topple");
      const a = await until(true, () => attack(fighter, sword, bandit));
      if ( !ctx.expect(!!a, "sword (Renversement): hit (20 tries at most)") ) return;
      const save = (await ctx.messagesSince(a.since)).find(m => m.flags?.[MODULE_ID]?.mastery?.kind === "topple");
      if ( !ctx.expect(!!save, "the Bandit's Constitution save is rolled") ) return;
      const dc = save.flags[MODULE_ID].mastery.dc;
      const total = save.rolls?.[0]?.total;
      const prone = (await stats(bandit))?.statuses?.includes("prone");
      ctx.expect(prone === (total < dc), `À terre ⇔ failed (${total} against DC ${dc}, à terre: ${prone})`);
    });

    await part("Poussée", async () => {
      // Downward: to the right of the Fighter, a wall stops the push in Restored Keep.
      await tough(); await place(bandit, g.x, g.y + grid); await setMastery("push");
      const known = (await ctx.call("list-dialogs", {})).windows.map(w => w.id);
      const since = await ctx.lastMessageId();
      let answered = false;
      for ( let i = 0; (i < 20) && !answered; i++ ) {
        const u = await ctx.use({ tokenId: fighter.id, itemId: sword, activityType: "attack", targetTokenIds: [bandit.id] });
        for ( const stop = Date.now() + 15000; Date.now() < stop; ) {
          const r = await ctx.resolution(u.usageMessageId);
          if ( r?.step === "missed" ) break;
          const d = (await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: known, waitMs: 2000, details: true }).catch(() => null))?.windows?.[0];
          if ( d && savageDialog(d) ) { await confirmSavage(d); known.push(d.id); continue; }
          if ( d ) {
            const b = (d.buttons ?? []).find(x => /^10 ft/i.test(x.label ?? ""));
            await ctx.call("answer-dialog", { id: d.id, button: b?.action ?? b?.label });
            answered = true;
            break;
          }
        }
        await ctx.settle(u.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      }
      if ( !ctx.expect(answered, "hit: the Poussée question opens and it pushes back") ) return;
      await pause(3000);
      const p = await ctx.position(bandit);
      ctx.expect(p.y === g.y + 3 * grid, `the Bandit moves back 10 ft (${(p.y - g.y) / grid} squares from the Guerrier)`);
      void since;
    });

    if ( zombi ) await part("Enchaînement", async () => {
      await tough(); await right(); await setMastery("cleave");
      await place(zombi, g.x + grid, g.y - grid);
      const str = (await stats(fighter))?.mods?.str ?? 0;
      const first = `Scene.${(await ctx.scene()).sceneId}.Token.${bandit.id}`;
      const a = await until(true, () => attack(fighter, sword, zombi, { cost: "free", cleave: first }));
      if ( !ctx.expect(!!a, "second Enchaînement attack: hit (20 tries at most)") ) return;
      const dmg = a.msgs.find(m => m.type === "damage");
      const formula = (dmg?.rolls ?? []).map(r => r.formula).join(" | ");
      ctx.expect(!new RegExp(`\\+ ${str}(\\D|$)`).test(formula) && (str > 0), `damage without the Strength modifier (+${str}): « ${formula} »`);
    });

    await part("marks in combat", async () => {
      await tough(); await right(); await setMastery("vex");
      await ctx.startCombat([fighter, bandit]);
      const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
      const combat = await state();
      for ( const [t, v] of [[fighter, 20], [bandit, 10]] ) await ctx.call("set-initiative", { combatantId: combat.combatants.find(x => x.tokenId === t.id).id, value: v, combatId: ctx.ownCombat });
      const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
      for ( let i = 0; (i < 3) && ((await current()) !== fighter.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
      const s = await until(true, () => attack(fighter, flail, bandit));
      const v = await until(true, () => attack(fighter, sword, bandit));
      if ( !ctx.expect(!!s && !!v, "flail and sword (Ouverture): hit") ) return;
      const kinds = async () => [...(await effects(bandit)), ...(await effects(fighter))].map(e => e.flags[MODULE_ID].mastery.kind).sort().join(",");
      ctx.expect((await kinds()) === "sap,vex", `marks placed: ${await kinds()}`);
      await ctx.nextTurn(); await pause(2500);   // end of the Fighter's turn (the one of the placing), the Bandit's turn
      ctx.expect((await kinds()) === "sap,vex", `Bandit's turn: still ${await kinds()}`);
      await ctx.nextTurn(); await pause(2500);   // start of the Fighter's next turn
      ctx.expect((await kinds()) === "vex", `start of the Guerrier's next turn: the Sape drops (${await kinds() || "nothing"})`);
      await ctx.nextTurn(); await pause(2500);   // end of the Guerrier's next turn
      ctx.expect((await kinds()) === "", `end of its next turn: the Ouverture drops (${await kinds() || "nothing"})`);
    });
  }
};
