/**
 * §92 — Steps of the Fey and Misty Escape (Archfey Patron), Avenging Angel (Oath of Vengeance). Lent from the Player's Handbook
 * compendium, with Misty Step.
 *  - The Warlock teleports (`api.mcp.teleport`, the engine's validation): the effects question added; Taunting Step on the
 *    Bandit left next to the cell left behind (Wisdom, "Taunted" ⇔ failed; it then attacks the Cleric at Disadvantage, the Warlock
 *    without); Dreadful Step on arrival (Wisdom, 2d10 psychic ⇔ failed); Refreshing Step (Temporary Hit Points); Disappearing
 *    Step (Invisible, until its first attack — §438; Taunted, for its part, does not end when the Bandit attacks).
 *  - The Paladin becomes Avenging Angel; the Bandit starts its turn in the aura: Wisdom, Frightened ⇔ failed; the Paladin's attack
 *    against it has Advantage; wounded, it is no longer Frightened.
 */
const MODULE_ID = "dnd5e-combat";
const CLASSES = "Compendium.dnd-players-handbook.classes.Item";
const SPELLS = "Compendium.dnd-players-handbook.spells.Item";
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "Foulée des fées, Échappatoire brumeuse, Ange vengeur",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Occultiste", "Bandit", "Clerc", "Paladin"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Occultiste, Bandit, Clerc or Paladin missing: not applicable"); return; }
    const warlock = await ctx.token("Occultiste");
    const bandit = await ctx.token("Bandit");
    const cleric = await ctx.token("Clerc");
    const paladin = await ctx.token("Paladin");
    const grid = await ctx.gridSize();
    for ( const t of [warlock, bandit, cleric, paladin] ) {
      const p = await ctx.position(t);
      ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: p.x, y: p.y, elevation: p.elevation }));
    }
    const { data: bdata } = await ctx.call("get-scene-object", { type: "Token", objectId: bandit.id });
    const max0 = bdata.delta?.system?.attributes?.hp?.max ?? null;
    ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id,
      data: max0 === null ? { "delta.system.attributes.hp.-=max": null } : { "delta.system.attributes.hp.max": max0 } }).catch(() => {}));
    const tough = () => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id, data: { "delta.system.attributes.hp.max": 300, "delta.system.attributes.hp.value": 300 } });
    const lend = async (token, uuid) => {
      const { data } = await ctx.call("get-compendium-entry", { uuid });
      const { _id, folder, ownership, _stats, ...itemData } = data;
      itemData.flags = { ...(itemData.flags ?? {}), dnd5e: { ...(itemData.flags?.dnd5e ?? {}), sourceId: uuid } };
      const r = await ctx.call("upsert-actor-item", { actorId: token.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: uuid } });
      ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: token.actorId, itemId: r.id }).catch(() => {}));
      return r.id;
    };
    const known = async () => (await ctx.call("list-dialogs", {})).windows.map(w => w.id);
    const answer = async (ids, re, ms=9000) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: ids, waitMs: 1500, details: true }).catch(() => null);
        for ( const d of r?.windows ?? [] ) {
          const b = (d.buttons ?? []).find(x => re.test(x.label ?? ""));
          if ( b ) { await ctx.call("answer-dialog", { id: d.id, button: b.action ?? b.label }); return { labels: (d.buttons ?? []).map(x => x.label) }; }
          // Many options: a drop-down list (adapter/engine/choices.mjs, §113) and a "Validate" button.
          for ( const f of (d.fields ?? []).filter(x => x.type === "select") ) {
            const o = (f.options ?? []).find(x => re.test(x.label ?? ""));
            if ( !o ) continue;
            await ctx.call("answer-dialog", { id: d.id, fields: { [f.name]: o.value }, button: "list" });
            return { labels: (f.options ?? []).map(x => x.label) };
          }
        }
      }
      return null;
    };
    const named = async (t, re) => (await ctx.effects(t)).filter(e => !e.disabled && re.test(e.name ?? ""));
    const clear = async () => {
      await ctx.removeEffectsNamed(bandit, /Nargu|Taunt|Effray|Frighten/i);
      await ctx.removeEffectsNamed(warlock, /évanescente|Disappear|Invisible/i);
      await ctx.removeStatusEffects(bandit, "frightened");
      await ctx.removeStatusEffects(warlock, "invisible");
    };
    ctx.restore(clear);
    const temp0 = (await ctx.call("get-actor", { actorId: warlock.actorId })).system?.attributes?.hp?.temp ?? 0;
    ctx.restore(() => ctx.call("update-actor", { actorId: warlock.actorId, actorData: { "system.attributes.hp.temp": temp0 } }).catch(() => {}));

    // 1. Steps of the Fey.
    // §438: Manual 3.0.0 — the Misty Escape steps (disappearing, dreadful) are Steps of the Fey activities
    // visible at Warlock level 6: the Warlock spends the scenario's duration there (restored afterwards).
    const wcls = ((await ctx.call("get-actor", { actorId: warlock.actorId })).items ?? []).find(i => (i.type === "class") && (i.system?.identifier === "warlock"));
    if ( wcls && ((wcls.system?.levels ?? 0) < 6) ) {
      const lv0 = wcls.system.levels;
      const setLv = n => ctx.call("upsert-actor-item", { actorId: warlock.actorId, itemData: { "system.levels": n }, match: { path: "_id", value: wcls._id } });
      ctx.restore(() => setLv(lv0).catch(() => {}));
      await setLv(6);
    }
    await lend(warlock, `${CLASSES}.phbwlkStepsOfThe`);
    await lend(warlock, `${CLASSES}.phbwlkMistyEscap`);
    const misty = await ctx.ensureItem(warlock, `${SPELLS}.phbsplMistyStep0`);
    await pause(1200);
    const w0 = await ctx.position(warlock);
    const home = async () => {
      await ctx.call("move-token", { tokenId: warlock.id, x: w0.x, y: w0.y, elevation: 0 });
      await ctx.call("move-token", { tokenId: bandit.id, x: w0.x + grid, y: w0.y, elevation: 0 });
      await ctx.call("move-token", { tokenId: cleric.id, x: w0.x + grid, y: w0.y + grid, elevation: 0 });
      await pause(800);
    };
    /** Teleports 4 cells to the west (or next to the Bandit: `near`) and picks the option; returns what the question saw. */
    const step = async (re, { near=false }={}) => {
      await home(); await tough(); await clear();
      const ids = await known();
      const since = await ctx.lastMessageId();
      const to = near ? { x: w0.x + 2 * grid, y: w0.y } : { x: w0.x - 4 * grid, y: w0.y };
      if ( near ) await ctx.call("move-token", { tokenId: warlock.id, x: w0.x - 4 * grid, y: w0.y, elevation: 0 });
      const r = await ctx.engine("teleport", { tokenId: warlock.id, itemId: misty, ...to });
      const asked = await answer(ids, re);
      await pause(1500);
      const msg = (await ctx.messagesSince(since)).find(m => (m.type === "usage") && m.flags?.[MODULE_ID]?.resolution);
      const res = msg ? await ctx.settle(msg.id, { timeoutMs: 45000 }).catch(() => null) : null;
      await pause(1500);
      return { accepted: r?.accepted, asked, res, since };
    };

    // Taunting Step: until the Bandit fails.
    let taunted = null;
    for ( let n = 0; (n < 12) && !taunted; n++ ) {
      const s = await step(/narquoise|Taunting/i);
      if ( n === 0 ) {
        ctx.expect(s.accepted === true, "teleportation accepted");
        ctx.expect((s.asked?.labels ?? []).length === 6, `the question: Aucun + 5 options (${(s.asked?.labels ?? []).join(", ")})`);
      }
      const t = s.res?.targets?.find(x => x.name === "Bandit");
      const marked = (await named(bandit, /Nargu|Taunt/i)).length > 0;
      if ( n === 0 ) ctx.expect(s.res?.plan?.save?.ability === "wis" && !!t?.save && (marked === (t.save.success === false)), `Foulée narquoise: the Bandit's Sagesse (${t?.save?.total}), Narguée ⇔ failed`);
      if ( marked ) taunted = s;
    }
    if ( ctx.expect(!!taunted, "the Bandit Nargué (12 tries at most)") ) {
      const scimitar = await ctx.itemId(bandit.id, "scimitar");
      const modeAgainst = async target => {
        const since = await ctx.lastMessageId();
        await ctx.use({ tokenId: bandit.id, itemId: scimitar, activityType: "attack", targetTokenIds: [target.id] });
        await pause(3500);
        return (await ctx.messagesSince(since)).find(m => m.type === "attack")?.rolls?.[0]?.options?.advantageMode ?? null;
      };
      ctx.expect((await modeAgainst(cleric)) === -1, "Nargué: its attack against the Clerc has Disadvantage");
      ctx.expect((await modeAgainst(warlock)) !== -1, "Nargué: its attack against the Occultiste has no Disadvantage");
      // §438: Taunted does not end when the Bandit attacks (ending on attack applies only to Disappearing Step,
      // `breaksOnActivity`).
      ctx.expect((await named(bandit, /Nargu|Taunt/i)).length > 0, "Nargué stays after the Bandit's attacks");
    }

    // Dreadful Step, on arrival next to the Bandit.
    const dread = await step(/effroyable.*arriv|Dreadful.*(arriv|destination)/i, { near: true });
    const td = dread.res?.targets?.find(x => x.name === "Bandit");
    ctx.expect(dread.res?.plan?.save?.ability === "wis" && !!td?.save, `Foulée effroyable: the Bandit's Sagesse (${td?.save?.total})`);
    ctx.expect((td?.save?.success === false) ? ((td?.damage?.applied ?? 0) > 0) : ((td?.damage?.applied ?? 0) === 0), `2d10 psychic ⇔ failed (${td?.damage?.applied ?? 0})`);

    // Refreshing Step: Temporary Hit Points.
    await ctx.call("update-actor", { actorId: warlock.actorId, actorData: { "system.attributes.hp.temp": 0 } });
    await step(/revigorante|Refreshing/i);
    await pause(1500);
    const temp1 = (await ctx.call("get-actor", { actorId: warlock.actorId })).system?.attributes?.hp?.temp ?? 0;
    ctx.expect((temp1 >= 1) && (temp1 <= 10), `Foulée revigorante: ${temp1} temporary HP`);

    // Disappearing Step: Invisible.
    await step(/évanescente|Disappearing/i);
    const invisible = (await ctx.effects(warlock)).some(e => !e.disabled && (e.statuses ?? []).includes("invisible"));
    ctx.expect(invisible, "Foulée évanescente: the Occultiste is Invisible");
    // §438: "until you make an attack roll, deal damage, or cast a spell" — the Warlock attacks the Bandit.
    if ( invisible ) {
      const weapon = (await ctx.call("get-actor", { actorId: warlock.actorId })).items.find(i => (i.type === "weapon")
        && Object.values(i.system?.activities ?? {}).some(a => a.type === "attack"));
      if ( ctx.expect(!!weapon, "a weapon for the Occultiste") ) {
        const ids = await known();
        await ctx.use({ tokenId: warlock.id, itemId: weapon._id, activityType: "attack", targetTokenIds: [bandit.id] });
        await answer(ids, /^Rien$|^Aucun|^None|^Non/i, 3000);
        await pause(3500);
        const still = (await ctx.effects(warlock)).some(e => !e.disabled && (e.statuses ?? []).includes("invisible"));
        ctx.expect(!still, "Foulée évanescente: the Occultiste attacks, it is no longer Invisible");
      }
    }
    await clear();

    // 2. Avenging Angel.
    const angel = await lend(paladin, `${CLASSES}.phbpdnAvengingAn`);
    await pause(1200);
    ctx.restore(() => ctx.removeEffectsNamed(paladin, /Ange vengeur|Avenging/i));
    const p0 = await ctx.position(paladin);
    await ctx.call("move-token", { tokenId: bandit.id, x: p0.x + grid, y: p0.y, elevation: 0 });
    await pause(800);
    await tough();
    await ctx.use({ tokenId: paladin.id, itemId: angel, activityId: "PUWfXLPucizXR8p0" });
    await pause(2000);
    ctx.expect((await named(paladin, /Ange vengeur|Avenging/i)).length > 0, "the Ange vengeur effect is on the Paladin");
    await ctx.startCombat([paladin, bandit]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const combat = await state();
    for ( const [t, v] of [[paladin, 20], [bandit, 10]] ) await ctx.call("set-initiative", { combatantId: combat.combatants.find(x => x.tokenId === t.id).id, value: v, combatId: ctx.ownCombat });
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    let frightened = false, saw = false;
    for ( let n = 0; (n < 16) && !frightened; n++ ) {
      await clear();
      // The bound before the Bandit's turn: the aura acts from the start of its turn.
      const since = await ctx.lastMessageId();
      for ( let i = 0; (i < 3) && ((await current()) !== bandit.id); i++ ) { await ctx.nextTurn(); await pause(2000); }
      await pause(3000);
      const msg = (await ctx.messagesSince(since)).find(m => (m.type === "usage") && m.flags?.[MODULE_ID]?.resolution);
      if ( !msg ) { await ctx.nextTurn(); await pause(1500); continue; }
      const r = await ctx.settle(msg.id, { timeoutMs: 45000 }).catch(() => null);
      const t = r?.targets?.find(x => x.name === "Bandit");
      await pause(1200);
      frightened = (await ctx.effects(bandit)).some(e => !e.disabled && (e.statuses ?? []).includes("frightened"));
      if ( !saw ) { saw = true; ctx.expect(r?.plan?.save?.ability === "wis" && !!t?.save && (frightened === (t.save.success === false)), `start of the Bandit's turn in the aura: Sagesse (${t?.save?.total}), Effrayé ⇔ failed`); }
      if ( !frightened ) { await ctx.nextTurn(); await pause(1500); }
    }
    if ( ctx.expect(frightened, "the Bandit Effrayé (16 tries at most)") ) {
      const since = await ctx.lastMessageId();
      const sword = (await ctx.call("get-actor", { actorId: paladin.actorId })).items.find(i => (i.type === "weapon") && i.system?.equipped
        && Object.values(i.system?.activities ?? {}).some(a => a.type === "attack"));
      await ctx.use({ tokenId: paladin.id, itemId: sword._id, activityType: "attack", targetTokenIds: [bandit.id] });
      await answer(await known(), /^Rien$|^Aucun|^None|^Non/i, 3000);
      await pause(5000);
      const attack = (await ctx.messagesSince(since)).find(m => m.type === "attack");
      ctx.expect(attack?.rolls?.[0]?.options?.advantageMode === 1, `the Paladin's attack against the Effrayé has Advantage (mode ${attack?.rolls?.[0]?.options?.advantageMode})`);
      await ctx.engine("hurt", { tokenId: bandit.id, amount: 3 });
      await pause(2500);
      const still = (await ctx.effects(bandit)).some(e => !e.disabled && (e.statuses ?? []).includes("frightened"));
      ctx.expect(!still, "hurt, the Bandit is no longer Effrayé");
    }
  }
};
