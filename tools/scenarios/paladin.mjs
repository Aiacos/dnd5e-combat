/**
 * The Paladin and the smite spells (SPEC §25), world `dnd-6`. The Paladin (level 8, Divine Smite and Vow of Enmity on their
 * sheet) receives, lent from the Player's Handbook compendium, Thunderous Smite; the Bandit receives 300 HP. Checks:
 *  - Free Divine Smite: the question on the longsword hit, +2d8 radiant to the damage roll, the use spent, the Bonus
 *    Action spent;
 *  - Thunderous Smite through a level 2 spell slot: +3d6 thunder, the slot spent, the Strength saving throw played on
 *    the Bandit (Prone ⇔ failed);
 *  - "No smite": nothing added, nothing spent;
 *  - Vow of Enmity: the next attack against the marked creature has Advantage.
 * Restores positions, HP, spell slots, uses, conditions; removes the lent item.
 */
const MODULE_ID = "dnd5e-combat";
const SPELLS = "dnd-players-handbook.spells";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

function setPath(obj, path, value) {
  const keys = path.split(".");
  let o = obj;
  for ( const k of keys.slice(0, -1) ) o = (o[k] ??= {});
  o[keys.at(-1)] = value;
}

export default {
  name: "paladin — Châtiment divin, Châtiment de tonnerre (sauvegarde), refus, Vœu d'inimitié",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const need = ["Paladin", "Bandit"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    const packs = await ctx.call("list-compendiums", {}).catch(() => null);
    if ( !JSON.stringify(packs ?? "").includes(SPELLS) ) { ctx.log("Player's Handbook missing: not applicable"); return; }
    const pal = await ctx.token("Paladin");
    const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const homes = new Map();
    for ( const t of [pal, bandit] ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });
    const g = homes.get(pal.id).pos;

    const { data: bdata } = await ctx.call("get-scene-object", { type: "Token", objectId: bandit.id });
    const max0 = bdata.delta?.system?.attributes?.hp?.max ?? null;
    ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id,
      data: max0 === null ? { "delta.system.attributes.hp.-=max": null } : { "delta.system.attributes.hp.max": max0 } }).catch(() => {}));
    const tough = () => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id, data: { "delta.system.attributes.hp.max": 300, "delta.system.attributes.hp.value": 300 } });
    const place = async (t, x, y) => { await ctx.call("move-token", { tokenId: t.id, x, y, elevation: 0 }); await pause(700); };

    const actor0 = await ctx.call("get-actor", { actorId: pal.actorId });
    const slots0 = Object.fromEntries(Object.entries(actor0.system?.spells ?? {}).map(([k, v]) => [k, v?.value ?? 0]));
    const setSlots = slots => ctx.call("update-actor", { actorId: pal.actorId, actorData: Object.fromEntries(Object.entries(slots).map(([k, v]) => [`system.spells.${k}.value`, v])) });
    const slots = async () => Object.fromEntries(Object.entries((await ctx.call("get-actor", { actorId: pal.actorId })).system?.spells ?? {}).map(([k, v]) => [k, v?.value ?? 0]));
    ctx.restore(() => setSlots(slots0).catch(() => {}));

    const divine = await ctx.itemId(pal.id, "divine-smite");
    const setUses = spent => ctx.call("upsert-actor-item", { actorId: pal.actorId, itemData: { "system.uses.spent": spent }, match: { path: "_id", value: divine } });
    const usesSpent = async () => ((await ctx.call("get-actor", { actorId: pal.actorId })).items ?? []).find(i => i._id === divine)?.system?.uses?.spent ?? null;
    const lend = async id => {
      const uuid = `Compendium.${SPELLS}.Item.${id}`;
      const { data } = await ctx.call("get-compendium-entry", { uuid });
      const { _id, folder, ownership, _stats, ...itemData } = data;
      setPath(itemData, "flags.dnd5e.sourceId", uuid);
      // Prepared, as on a paladin's sheet: an unprepared spell is not offered as a smite (issue #144).
      setPath(itemData, "system.prepared", 1);
      const r = await ctx.call("upsert-actor-item", { actorId: pal.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: uuid } });
      ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: pal.actorId, itemId: r.id }).catch(() => {}));
      return r.id;
    };
    await lend("phbsplThunderous");
    await lend("phbsplBanishingS");

    const remettre = async () => {
      for ( const [id, h] of homes ) {
        const t = tokens.find(x => x.id === id);
        await ctx.call("move-token", { tokenId: id, x: h.pos.x, y: h.pos.y, elevation: h.pos.elevation ?? 0 }).catch(() => {});
        await ctx.removeStatusEffects(t, "prone"); await ctx.call("set-status", { tokenId: id, statusId: "prone", active: false }).catch(() => {});
        await ctx.removeEffectsNamed(t, /Vow|Vœu|Voeu|Inimitié|Enmity/i);
        if ( id !== bandit.id ) await ctx.setHp(t, h.hp);
      }
      await setUses(0);
      await setSlots(slots0);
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
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const fight = async () => {
      await ctx.startCombat([pal, bandit]);
      const combat = await state();
      for ( const [t, v] of [[pal, 20], [bandit, 10]] ) await ctx.call("set-initiative", { combatantId: combat.combatants.find(x => x.tokenId === t.id).id, value: v, combatId: ctx.ownCombat });
      for ( let i = 0; (i < 3) && ((await current()) !== pal.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
      return (await current()) === pal.id;
    };
    const budget = () => ctx.engine("budget", { tokenId: pal.id });
    const known = async () => (await ctx.call("list-dialogs", {})).windows.map(w => w.id);
    const answerAll = async (ids, answers, ms=9000) => {
      const seen = [];
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: [...ids, ...seen.map(d => d.id)], waitMs: 1500, details: true }).catch(() => null);
        for ( const d of r?.windows ?? [] ) {
          const text = `${d.title ?? ""} ${d.content ?? d.text ?? ""}`;
          const rule = answers.find(([re]) => re.test(text));
          const b = rule ? (d.buttons ?? []).find(x => rule[1].test(x.label ?? "")) : null;
          if ( b ) await ctx.call("answer-dialog", { id: d.id, button: b.action ?? b.label }).catch(() => {});
          seen.push({ id: d.id, text, answered: b?.label ?? null, buttons: (d.buttons ?? []).map(x => x.label) });
        }
        if ( seen.some(d => d.answered) ) break;
      }
      return seen;
    };
    const sword = await ctx.itemId(pal.id, "longsword");
    const attack = async (attacker, itemId, target, usage={}) => {
      const since = await ctx.lastMessageId();
      const u = await ctx.use({ tokenId: attacker.id, itemId, activityType: "attack", targetTokenIds: [target.id], usageConfig: { [MODULE_ID]: usage } });
      return { since, usage: u.usageMessageId };
    };
    /** Strikes until a hit (10 attempts), answering `button` to the smite question; returns the damage roll and what was seen. */
    const smiteHit = async button => {
      for ( let n = 0; n < 10; n++ ) {
        const ids = await known();
        const a = await attack(pal, sword, bandit, {});
        const asked = await answerAll(ids, [[/Châtiment|Smite/i, button]], 8000);
        const r = await ctx.settle(a.usage, { timeoutMs: 45000 }).catch(() => null);
        if ( r?.targets?.find(t => t.name === bandit.name)?.hit !== true ) continue;
        await pause(1500);
        const damage = (await ctx.messagesSince(a.since)).find(m => m.type === "damage");
        return { a, asked, damage };
      }
      return null;
    };

    await part("free Châtiment divin", async () => {
      await tough(); await place(bandit, g.x + grid, g.y);
      await setSlots({ ...slots0, spell1: 0, spell2: 0 });
      if ( !ctx.expect(await fight(), "combat: the Paladin's turn") ) return;
      const res = await smiteHit(/divin|Divine/i);
      if ( !ctx.expect(!!res, "the longsword hits the Bandit (10 tries at most)") ) return;
      const smite = res.damage?.flags?.[MODULE_ID]?.smite;
      const formulas = (res.damage?.rolls ?? []).map(r => r.formula).join(" + ");
      ctx.expect(smite?.formula === "2d8" && smite?.type === "radiant", `damage rolls: ${formulas}; smite ${smite?.formula} ${smite?.type}`);
      ctx.expect((await usesSpent()) === 1, `free use spent (${await usesSpent()})`);
      ctx.expect((await budget())?.bonus === 0, `Bonus action spent (${(await budget())?.bonus})`);
    });

    // §273: "Smite of Protection" — the Divine Smite that hits gives Half Cover to the paladin and to the allies of their Aura of
    // Protection, until the start of their next turn.
    await part("Châtiment de protection", async () => {
      const guerrier = tokens.find(t => t.name === "Guerrier");
      if ( !guerrier ) { ctx.log("Guerrier absent: part skipped"); return; }
      const gHome = await ctx.position(guerrier);
      ctx.restore(() => ctx.call("move-token", { tokenId: guerrier.id, x: gHome.x, y: gHome.y, elevation: gHome.elevation }).catch(() => {}));
      const { data } = await ctx.call("get-compendium-entry", { uuid: "Compendium.dnd-players-handbook.classes.Item.phbpdnSmiteOfPro" });
      const { _id, folder, ownership, _stats, ...itemData } = data;
      setPath(itemData, "flags.dnd5e-combat.scenarioLent", "smite-of-protection");
      const lent = await ctx.call("upsert-actor-item", { actorId: pal.actorId, itemData, match: { path: "flags.dnd5e-combat.scenarioLent", value: "smite-of-protection" } });
      ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: pal.actorId, itemId: lent.id }).catch(() => {}));
      ctx.restore(() => ctx.removeEffectsFrom(pal, "smite-of-protection"));
      ctx.restore(() => ctx.removeEffectsFrom(guerrier, "smite-of-protection"));
      await tough(); await place(bandit, g.x + grid, g.y);
      await place(guerrier, g.x, g.y + grid);
      await setSlots({ ...slots0, spell1: 0, spell2: 0 });
      if ( !ctx.expect(await fight(), "combat: the Paladin's turn") ) return;
      const covered = async t => (await ctx.effectsFrom(t, "smite-of-protection")).filter(e => !e.disabled && (e.statuses ?? []).includes("coverHalf")).length > 0;
      ctx.expect(!(await covered(pal)) && !(await covered(guerrier)), "before the smite: no Abri partiel");
      const res = await smiteHit(/divin|Divine/i);
      if ( !ctx.expect(!!res, "the longsword hits the Bandit (10 tries at most)") ) return;
      await pause(3000);
      ctx.expect(await covered(pal), "after the Châtiment divin: the Paladin has the Abri partiel");
      ctx.expect(await covered(guerrier), "the Guerrier, in the Aura de protection: Abri partiel too");
    });

    await part("Châtiment de tonnerre (level 2)", async () => {
      await tough(); await place(bandit, g.x + grid, g.y);
      await setUses(1);
      await setSlots({ ...slots0, spell1: 0, spell2: 1 });
      if ( !ctx.expect(await fight(), "combat: the Paladin's turn") ) return;
      const res = await smiteHit(/tonnerre \(niveau 2\)|Thunderous Smite \(level 2\)/i);
      if ( !ctx.expect(!!res, "the longsword hits the Bandit (10 tries at most)") ) return;
      const smite = res.damage?.flags?.[MODULE_ID]?.smite;
      ctx.expect(smite?.formula === "3d6" && smite?.type === "thunder" && smite?.level === 2, `smite ${smite?.formula} ${smite?.type} at level ${smite?.level}`);
      ctx.expect((await slots()).spell2 === 0, `level 2 slot spent (${(await slots()).spell2})`);
      let save = null;
      for ( const stop = Date.now() + 15000; !save && (Date.now() < stop); await pause(500) ) {
        save = (await ctx.messagesSince(res.a.since)).find(m => m.flags?.[MODULE_ID]?.areaTick?.event === "cunningStrike");
      }
      const r = save ? await ctx.settle(save.id, { timeoutMs: 30000 }).catch(() => null) : null;
      const t = r?.targets?.[0];
      await pause(1500);
      const prone = (await ctx.engine("stats", { tokenId: bandit.id }))?.statuses?.includes("prone");
      ctx.expect(!!t?.save && (prone === !t.save.success), `Strength ${t?.save?.total} (${t?.save?.success ? "success" : "failure"}), À terre ${prone}`);
    });

    // §262: Banishing Smite — the Charisma saving throw is only played if the hit leaves the target at 50 HP or fewer. A level
    // 5 spell slot lent (`override`: the level 8 Paladin has none).
    const banish = async (hp, expectSave) => {
      await tough(); await place(bandit, g.x + grid, g.y);
      if ( hp !== 300 ) await ctx.call("update-scene-object", { type: "Token", objectId: bandit.id, data: { "delta.system.attributes.hp.value": hp } });
      await setUses(1);
      await ctx.call("update-actor", { actorId: pal.actorId, actorData: { "system.spells.spell5.override": 1, "system.spells.spell5.value": 1 } });
      ctx.restore(() => ctx.call("update-actor", { actorId: pal.actorId, actorData: { "system.spells.spell5.override": null } }).catch(() => {}));
      if ( !ctx.expect(await fight(), "combat: the Paladin's turn") ) return;
      const res = await smiteHit(/bannissant|Banishing/i);
      if ( !ctx.expect(!!res, "the longsword hits the Bandit (10 tries at most)") ) return;
      ctx.expect(res.damage?.flags?.[MODULE_ID]?.smite?.formula === "5d10", `+5d10 force (${res.damage?.flags?.[MODULE_ID]?.smite?.formula})`);
      let save = null;
      for ( const stop = Date.now() + (expectSave ? 15000 : 6000); !save && (Date.now() < stop); await pause(500) ) {
        save = (await ctx.messagesSince(res.a.since)).find(m => m.flags?.[MODULE_ID]?.areaTick?.event === "cunningStrike");
      }
      const left = await ctx.hp(bandit);
      if ( expectSave && (left <= 0) ) { ctx.log(`the Bandit is down (${left} HP): no save, as it should be`); return; }
      ctx.expect(!!save === expectSave, `${left} HP after the hit: Charisma save ${save ? "played" : "not played"}`);
    };
    await part("Châtiment bannissant, target above 50 HP", () => banish(300, false));
    await part("Châtiment bannissant, target at 50 HP or less", () => banish(52, true));

    await part("No smite", async () => {
      await tough(); await place(bandit, g.x + grid, g.y);
      await setSlots({ ...slots0, spell1: 1 });
      if ( !ctx.expect(await fight(), "combat: the Paladin's turn") ) return;
      const res = await smiteHit(/Pas de châtiment|No smite/i);
      if ( !ctx.expect(!!res, "the longsword hits the Bandit (10 tries at most)") ) return;
      ctx.expect(res.asked.some(d => d.answered), `the question asked (${res.asked.map(d => d.buttons.join(" / ")).join(" ; ")})`);
      ctx.expect(!res.damage?.flags?.[MODULE_ID]?.smite && (await usesSpent()) === 0 && (await slots()).spell1 === 1 && (await budget())?.bonus === 1,
        `nothing added nor spent (use ${await usesSpent()}, level 1: ${(await slots()).spell1}, Bonus action ${(await budget())?.bonus})`);
    });

    await part("Vœu d'inimitié", async () => {
      await tough(); await place(bandit, g.x + grid, g.y);
      await setUses(1);
      await setSlots({ ...slots0, spell1: 0, spell2: 0 });
      if ( !ctx.expect(await fight(), "combat: the Paladin's turn") ) return;
      const attackFormula = async () => {
        const a = await attack(pal, sword, bandit, {});
        await ctx.settle(a.usage, { timeoutMs: 45000 }).catch(() => null);
        return (await ctx.messagesSince(a.since)).find(m => m.type === "attack")?.rolls?.[0]?.formula ?? "";
      };
      const before = await attackFormula();
      ctx.expect(!/adv|kh/.test(before), `before the vow: ${before}`);
      await remettre(); await tough(); await place(bandit, g.x + grid, g.y);
      const vow = await ctx.itemId(pal.id, "vow-of-enmity");
      const u = await ctx.use({ tokenId: pal.id, itemId: vow, targetTokenIds: [bandit.id], usageConfig: { [MODULE_ID]: { confirmed: true } } });
      await ctx.settle(u.usageMessageId, { timeoutMs: 20000 }).catch(() => null);
      await pause(2000);
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: bandit.id });
      const marked = (data.delta?.effects ?? []).map(e => e.name).filter(n => /Vow|Vœu|Inimitié|Enmity/i.test(n));
      ctx.expect(marked.length > 0, `the Bandit carries the vow (${marked.join(", ")})`);
      const after = await attackFormula();
      ctx.expect(/adv|kh/.test(after), `attack against the marked Bandit: ${after}`);
    });
  }
};
