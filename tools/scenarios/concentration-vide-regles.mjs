/**
 * §627, the cases decided by a rule rather than by a hand:
 *  1. Hunter's Mark and Hex keep a slot-free activity that moves the mark (`consumption.spellSlot: false`): the marked creature at
 *     0 HP, then the mark removed by hand — no question, the concentration stays (the caster may still move the mark).
 *  2. Hold Person on one target: when it succeeds its repeated save at the end of its turn, the effect goes and the question opens
 *     (here at the GM's: no player is connected); "end it" ends the concentration.
 * Saves rigged (`rigD20`): a natural 1 on the cast, a natural 20 on the repeated save.
 */
const pause = ms => new Promise(r => setTimeout(r, ms));
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const TITLE = /nothing to sustain|sans objet/i;

export default {
  name: "concentration with nothing left to sustain — movable marks ask nothing, a repeated save that frees the last target asks (§627)",

  async run(ctx) {
    const { tokens, sceneId } = await ctx.scene();
    const names = ["Magicien", "Clerc", "Guerrier", "Bandit", "Zombi"];
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log("tokens missing: not applicable"); return; }
    const [mage, cleric, fighter, bandit, zombi] = await Promise.all(names.map(n => ctx.token(n)));
    const all = [mage, cleric, fighter, bandit, zombi];
    const targetOf = async t => {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: t.id });
      return data.actorLink ? { documentType: "Actor", id: data.actorId } : { uuid: `Scene.${sceneId}.Token.${t.id}.Actor.${data.actorId}` };
    };
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t), effects: new Set((await ctx.effects(t)).map(e => e._id ?? e.id)) });
    const conc = async t => (await ctx.effects(t)).filter(e => (e.statuses ?? []).includes("concentrating"));
    const bearing = async (t, id) => (await ctx.effectsFrom(t, id)).filter(e => !(e.statuses ?? []).includes("concentrating"));
    const question = async (ms=5000) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 1000 }).catch(() => null);
        const d = (r?.windows ?? []).find(w => TITLE.test(w.title ?? ""));
        if ( d ) return d;
      }
      return null;
    };
    const dismiss = async d => { if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "keep" }).catch(() => {}); };
    const clean = async () => {
      if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
      for ( const t of all ) {
        const target = await targetOf(t);
        for ( const e of await conc(t) ) if ( !homes.get(t.id).effects.has(e._id ?? e.id) ) await ctx.call("remove-embedded-effect", { ...target, effectId: e._id ?? e.id }).catch(() => {});
      }
      await pause(1200);
      for ( const t of all ) {
        await ctx.setHp(t, homes.get(t.id).hp).catch(() => {});
        const target = await targetOf(t);
        for ( const e of (await ctx.effects(t)).filter(e => !homes.get(t.id).effects.has(e._id ?? e.id)) ) await ctx.call("remove-embedded-effect", { ...target, effectId: e._id ?? e.id }).catch(() => {});
      }
      await dismiss(await question(1500));
    };
    ctx.restore(async () => {
      await clean();
      for ( const t of all ) { const p = homes.get(t.id).pos; await ctx.call("move-token", { tokenId: t.id, x: p.x, y: p.y, elevation: p.elevation }).catch(() => {}); }
    });
    const activities = async (t, itemId) => (await ctx.call("run-script", { code: `const a = game.actors.get(${JSON.stringify(t.actorId)}); const tok = canvas.scene.tokens.get(${JSON.stringify(t.id)}); const i = (tok?.actor ?? a).items.get(${JSON.stringify(itemId)});
      return i.system.activities.map(x => ({ id: x.id, name: x.name, type: x.type, slot: x.consumption?.spellSlot, requires: x.requiresSpellSlot, targets: x.consumption?.targets?.length ?? 0 }));` }))?.result;
    const grid = await ctx.gridSize();
    const c = await ctx.position(cleric);
    await ctx.call("move-token", { tokenId: bandit.id, x: c.x + 2 * grid, y: c.y, elevation: 0 });
    await ctx.call("move-token", { tokenId: zombi.id, x: c.x + 2 * grid, y: c.y + 2 * grid, elevation: 0 });
    await pause(1500);

    for ( const [label, source, identifier] of [["Hunter's Mark", "phbsplHuntersMar", "hunters-mark"], ["Hex", "phbsplHex0000000", "hex"]] ) {
      try {
        const itemId = await ctx.ensureItem(cleric, `${PHB}${source}`, { system: { method: "atwill" } });
        const acts = await activities(cleric, itemId);
        ctx.expect((acts ?? []).some(a => a.slot === false), `${label}: an activity that costs no slot (${(acts ?? []).map(a => `${a.name}:${a.slot}`).join(", ")})`);
        const first = acts?.[0]?.id;
        const u = await ctx.use({ tokenId: cleric.id, itemId, activityId: first, targetTokenIds: [bandit.id], consume: false });
        if ( u.usageMessageId ) await ctx.settle(u.usageMessageId, { timeoutMs: 20000 }).catch(() => null);
        await pause(2500);
        const raw = await ctx.effects(bandit);
        const marks = await bearing(bandit, identifier);
        ctx.log(`${label}: on the Bandit ${marks.map(b => `${b.effect} dependentOn=${raw.find(x => (x._id ?? x.id) === b.id)?.flags?.dnd5e?.dependentOn ?? "none"}`).join(" | ") || "NONE"} ; caster concentrates: ${(await conc(cleric)).length}`);
        if ( !ctx.expect(marks.length > 0 && (await conc(cleric)).length > 0, `${label}: the Bandit is marked, the caster concentrates`) ) { await clean(); continue; }
        // (a) the marked target dies.
        await ctx.setHp(bandit, 0);
        await pause(3000);
        let d = await question(4000);
        ctx.expect(!d && (await conc(cleric)).length > 0, `${label}, marked creature at 0 HP: no question, concentration kept (mark still on it: ${(await bearing(bandit, identifier)).length > 0})`);
        await dismiss(d);
        await ctx.setHp(bandit, homes.get(bandit.id).hp);
        await ctx.removeStatusEffects(bandit, "dead").catch(() => {});
        await pause(1000);
        // (b) the mark removed by hand.
        if ( (await bearing(bandit, identifier)).length && (await conc(cleric)).length ) {
          const target = await targetOf(bandit);
          for ( const e of await bearing(bandit, identifier) ) await ctx.call("remove-embedded-effect", { ...target, effectId: e.id });
          d = await question(4000);
          ctx.expect(!d && (await conc(cleric)).length > 0, `${label}, mark removed by hand: no question, concentration kept`);
          await dismiss(d);
        }
      } catch ( err ) { ctx.expect(false, `${label}: ${err.message}`); }
      await clean();
    }

    // Hold Person, the only target succeeds its repeated save.
    try {
      await ctx.ensureItem(mage, "Compendium.dnd5e.spells24.Item.phbsplHoldPerson");
      await ctx.engine("rigD20", { face: 1, count: 1 });
      const used = await ctx.use({ tokenId: mage.id, identifier: "hold-person", activityType: "save", targetTokenIds: [fighter.id] });
      const r = await ctx.settle(used.usageMessageId);
      await pause(1500);
      const held = (await bearing(fighter, "hold-person")).length > 0;
      if ( ctx.expect(held && (await conc(mage)).length > 0, `Hold Person: the Fighter failed (${r.targets?.[0]?.save?.success === false}) and is held, the Wizard concentrates`) ) {
        await ctx.startCombat([mage, fighter]);
        for ( let i = 0; (i < 6) && (await bearing(fighter, "hold-person")).length; i++ ) {
          await ctx.engine("rigD20", { face: 20, count: 1 });
          await ctx.nextTurn();
          await pause(3500);
        }
        const d = await question(5000);
        ctx.expect(!(await bearing(fighter, "hold-person")).length, "Hold Person: the repeated save succeeded, the effect is gone");
        ctx.expect((await conc(mage)).length > 0, "Hold Person: the concentration is not ended silently");
        if ( ctx.expect(!!d, "Hold Person: the question opens") ) {
          await ctx.call("answer-dialog", { id: d.id, button: "end" });
          await pause(1800);
          ctx.expect(!(await conc(mage)).length, "Hold Person, \"end it\": the Wizard no longer concentrates");
        }
      }
    } catch ( err ) { ctx.expect(false, `Hold Person: ${err.message}`); }
    await clean();
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
