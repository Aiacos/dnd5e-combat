/**
 * §626: dnd5e links concentration to its effects one way only — ending concentration removes them, removing them never ends it. When
 * the LAST effect a concentration sustained is removed (by hand from Combat UI's effect strip, by a repeated save, by a death), the
 * engine asks the caster (here the GM: no player is connected) whether to end it; without an answer it stays.
 *  1. Bless on two allies: removing it from the first asks nothing (the other still bears it); removing it from the last opens the
 *     question — "keep it" leaves the concentration, and the question is not asked twice.
 *  2. Bless on one ally: removed, the question opens — "end it" ends the concentration.
 *  3. Blur on oneself: removing the caster's own copy opens the question — "end it".
 *  4. Control: ending the concentration removes the effects and asks nothing.
 * The effect is removed as the strip does it: a plain deletion of the ActiveEffect on its bearer.
 */
const pause = ms => new Promise(r => setTimeout(r, ms));
const PHB = "Compendium.dnd-players-handbook.spells.Item.";

export default {
  name: "concentration with nothing left to sustain — the caster is asked whether to end it (§626)",

  async run(ctx) {
    const { tokens, sceneId } = await ctx.scene();
    const names = ["Magicien", "Clerc", "Guerrier"];
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required: not applicable`); return; }
    const [mage, cleric, fighter] = await Promise.all(names.map(n => ctx.token(n)));
    const all = [mage, cleric, fighter];
    const targetOf = async t => {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: t.id });
      return data.actorLink ? { documentType: "Actor", id: data.actorId } : { uuid: `Scene.${sceneId}.Token.${t.id}.Actor.${data.actorId}` };
    };
    const question = async (ms=6000) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 1000 }).catch(() => null);
        const d = (r?.windows ?? []).find(w => /nothing to sustain|sans objet/i.test(w.title ?? ""));
        if ( d ) return d;
      }
      return null;
    };
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, { pos: await ctx.position(t), effects: new Set((await ctx.effects(t)).map(e => e._id ?? e.id)) });
    const conc = async t => (await ctx.effects(t)).filter(e => (e.statuses ?? []).includes("concentrating"));
    const bearing = async (t, id) => (await ctx.effectsFrom(t, id)).filter(e => !(e.statuses ?? []).includes("concentrating"));
    // Concentration first (dnd5e removes what depends on it, no question), then whatever is left.
    const clean = async () => {
      for ( const t of all ) {
        const target = await targetOf(t);
        for ( const e of await conc(t) ) if ( !homes.get(t.id).effects.has(e._id ?? e.id) ) await ctx.call("remove-embedded-effect", { ...target, effectId: e._id ?? e.id }).catch(() => {});
      }
      await pause(1200);
      for ( const t of all ) {
        const target = await targetOf(t);
        for ( const e of (await ctx.effects(t)).filter(e => !homes.get(t.id).effects.has(e._id ?? e.id)) ) {
          await ctx.call("remove-embedded-effect", { ...target, effectId: e._id ?? e.id }).catch(() => {});
        }
      }
      const d = await question(1200);
      if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "keep" }).catch(() => {});
    };
    ctx.restore(async () => {
      await clean();
      for ( const t of all ) { const p = homes.get(t.id).pos; await ctx.call("move-token", { tokenId: t.id, x: p.x, y: p.y, elevation: p.elevation }).catch(() => {}); }
    });
    const grid = await ctx.gridSize();
    const m = await ctx.position(mage);
    await ctx.call("move-token", { tokenId: cleric.id, x: m.x - 7 * grid, y: m.y, elevation: 0 });
    await ctx.call("move-token", { tokenId: fighter.id, x: m.x - 6 * grid, y: m.y, elevation: 0 });
    await ctx.call("move-token", { tokenId: mage.id, x: m.x - 6 * grid, y: m.y + grid, elevation: 0 });
    await pause(1500);

    const remove = async (t, id) => {
      const target = await targetOf(t);
      for ( const e of await bearing(t, id) ) await ctx.call("remove-embedded-effect", { ...target, effectId: e.id });
    };
    const cast = async (caster, itemId, targets) => {
      const u = await ctx.use({ tokenId: caster.id, itemId, targetTokenIds: targets.map(t => t.id), consume: false });
      if ( u.usageMessageId ) await ctx.settle(u.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      await pause(2200);
    };
    const blessId = await ctx.ensureItem(cleric, `${PHB}phbsplBless00000`, { system: { method: "atwill" } });

    // 1. Two bearers.
    await cast(cleric, blessId, [fighter, mage]);
    if ( !ctx.expect((await bearing(fighter, "bless")).length > 0 && (await bearing(mage, "bless")).length > 0 && (await conc(cleric)).length > 0,
      "1. setup: Fighter and Wizard blessed, Cleric concentrates") ) return;
    await remove(fighter, "bless");
    ctx.expect(!(await question(3000)), "1a. Bless removed from one of two bearers: no question");
    ctx.expect((await conc(cleric)).length > 0 && (await bearing(mage, "bless")).length > 0, "1a. concentration held, the Wizard is still blessed");
    await remove(mage, "bless");
    let d = await question();
    if ( ctx.expect(!!d, "1b. Bless removed from the last bearer: the question opens") ) await ctx.call("answer-dialog", { id: d.id, button: "keep" });
    await pause(1500);
    ctx.expect((await conc(cleric)).length > 0, "1b. \"keep it\": the Cleric still concentrates");
    ctx.expect(!(await question(2000)), "1b. the question is not asked a second time");
    await clean();

    // 2. One bearer, "end it".
    await cast(cleric, blessId, [fighter]);
    if ( ctx.expect((await bearing(fighter, "bless")).length > 0 && (await conc(cleric)).length > 0, "2. setup: Fighter blessed, Cleric concentrates") ) {
      await remove(fighter, "bless");
      d = await question();
      if ( ctx.expect(!!d, "2. Bless removed from its only bearer: the question opens") ) await ctx.call("answer-dialog", { id: d.id, button: "end" });
      await pause(1800);
      ctx.expect(!(await conc(cleric)).length, "2. \"end it\": the Cleric no longer concentrates");
    }
    await clean();

    // 3. The caster's own copy.
    await ctx.call("move-token", { tokenId: mage.id, x: m.x, y: m.y, elevation: 0 });
    await pause(1200);
    const blurId = await ctx.ensureItem(mage, `${PHB}phbsplBlur000000`, { system: { method: "atwill" } });
    await cast(mage, blurId, [mage]);
    if ( ctx.expect((await bearing(mage, "blur")).length > 0 && (await conc(mage)).length > 0, "3. setup: Wizard blurred and concentrating") ) {
      await remove(mage, "blur");
      d = await question();
      if ( ctx.expect(!!d, "3. Blur removed from the caster himself: the question opens") ) await ctx.call("answer-dialog", { id: d.id, button: "end" });
      await pause(1800);
      ctx.expect(!(await conc(mage)).length, "3. \"end it\": the Wizard no longer concentrates");
    }
    await clean();

    // 4. The other way: nothing is asked.
    await cast(cleric, blessId, [fighter]);
    if ( ctx.expect((await bearing(fighter, "bless")).length > 0 && (await conc(cleric)).length > 0, "4. setup: Fighter blessed, Cleric concentrates") ) {
      const target = await targetOf(cleric);
      for ( const e of await conc(cleric) ) await ctx.call("remove-embedded-effect", { ...target, effectId: e._id ?? e.id });
      await pause(1500);
      ctx.expect(!(await bearing(fighter, "bless")).length, "4. concentration ended: Bless leaves the Fighter");
      ctx.expect(!(await question(2500)), "4. no question when the concentration itself ends");
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
