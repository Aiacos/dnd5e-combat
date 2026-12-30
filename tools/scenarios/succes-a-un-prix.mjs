/**
 * Issue #32: "Success at a Cost" (Dungeon Master's Guide 2024, chapter 2), a world setting off by default. Played in the
 * "Arène du succès à un prix" (`node tools/arene-prix.mjs` sets it up): the Héros (pre-generated Fighter, a player character) in
 * contact with the Mannequin (999 HP, AC 15), the Lanceur (NPC) 4 squares away. Rigged dice (`rigD20`): the first try of each kind
 * reads the total, the next one is made to miss by exactly 1.
 *  - an attack missed by 1 or 2, offered and accepted (no player connected: the GM decides): the pause opens, the blow hits "at a
 *    cost", without a critical, the damage is applied only once, the public card is posted;
 *  - an attack missed by 1 or 2, pill closed by the GM: the failure stays, no damage roll;
 *  - a pause that runs out with no action: the failure stays;
 *  - a save asked by a resolution (the Lanceur's Sacred Flame) missed by 1 or 2, accepted: succeeded, no damage;
 *  - a roll requested by the GM (§242, Athletics DC 15) missed by 1 or 2: the line turns into a success at a cost, the verdict
 *    follows;
 *  - the aid off: no pause.
 * Puts back settings, HP, positions (the scenario runner puts the arena's tokens back beforehand).
 */
const MODULE_ID = "dnd5e-combat";
const SACRED_FLAME = "Compendium.dnd-players-handbook.spells.Item.phbsplSacredFlam";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "succès à un prix — attaque, pastille, pause, sauvegarde, jet demandé",
  scene: "Arène du succès à un prix",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const need = ["Héros du prix", "Mannequin", "Lanceur du prix"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required (node tools/arene-prix.mjs): not applicable`); return; }
    const hero = await ctx.token("Héros du prix");
    const dummy = await ctx.token("Mannequin");
    const caster = await ctx.token("Lanceur du prix");
    const homes = new Map();
    for ( const t of [hero, dummy, caster] ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });
    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before })); return r; };
    const remettre = async () => {
      for ( const [id, h] of homes ) {
        await ctx.call("move-token", { tokenId: id, x: h.pos.x, y: h.pos.y, elevation: h.pos.elevation ?? 0 }).catch(() => {});
        await ctx.setHp(tokens.find(x => x.id === id), h.hp);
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

    // The pre-generated Fighter's weapon: the first one that has an attack.
    const actor = await ctx.call("get-actor", { actorId: hero.actorId });
    const weapon = (actor.items ?? []).find(i => (i.type === "weapon") && Object.values(i.system?.activities ?? {}).some(a => a.type === "attack"));
    if ( !ctx.expect(!!weapon, "the Héros has a weapon") ) return;
    const flame = await ctx.ensureItem(caster, SACRED_FLAME);
    const candidates = () => ctx.engine("atCost", { action: "list" });
    const pauseOn = async (token, ms) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; await pause(250) ) {
        const c = (await candidates()).find(x => x.token?.endsWith(`Token.${token.id}`));
        if ( c ) return c;
      }
      return null;
    };

    /** The d20 face that misses by 1, per kind of roll: 2 at first (a sure, wide miss), corrected by what that roll totalled. */
    const faces = { attack: 2, save: 2, check: 2 };
    const rig = kind => ctx.engine("rigD20", { face: faces[kind], count: 1 });
    const correct = (kind, total, needed) => {
      if ( !Number.isFinite(total) || !Number.isFinite(needed) ) { ctx.log(`${kind}: total not read (${total} against ${needed})`); return; }
      faces[kind] = Math.min(19, Math.max(2, faces[kind] + needed - 1 - total));
    };
    /**
     * Uses an activity, its d20 rigged to miss by 1, until the pause opens on `on`, then `onPause(candidate)`. `read(resolution, since)`:
     * `[total, needed]` of a roll without a pause. Returns `{ resolution, since, candidate }`, or null after 3 tries.
     */
    const nearMiss = async (kind, use, on, onPause, read) => {
      for ( let n = 0; n < 3; n++ ) {
        await rig(kind);
        const since = await ctx.lastMessageId();
        const used = use();
        const candidate = await pauseOn(on, 6000);
        const u = await used;
        if ( candidate ) await onPause(candidate);
        const resolution = await ctx.settle(u.usageMessageId, { timeoutMs: 60000 }).catch(() => null);
        if ( candidate ) return { resolution, since, candidate };
        correct(kind, ...await read(resolution, since));
        await pause(400);
      }
      return null;
    };
    const strike = () => ctx.use({ tokenId: hero.id, itemId: weapon._id, activityType: "attack", targetTokenIds: [dummy.id] });
    const AC = 15;   // the Mannequin's (tools/arene-prix.mjs)
    const nearMissAttack = onPause => nearMiss("attack", strike, hero, onPause,
      async (r, since) => [(await ctx.messagesSince(since)).find(m => m.type === "attack")?.rolls?.[0]?.total, AC]);
    const targetOf = (r, token) => r?.resolution?.targets?.find(t => t.name === token.name) ?? null;
    const damageMessages = msgs => msgs.filter(m => m.type === "damage");

    await part("Attack accepted", async () => {
      await setting("successAtCost", true); await setting("successAtCostHold", 10);
      // The HP read during the pause: the tries before may have hit normally.
      let hp0 = null;
      const r = await nearMissAttack(async c => {
        hp0 = await ctx.hp(dummy);
        ctx.expect((c.by === 1) || (c.by === 2), `the pause states the gap (${c.by}, ${c.total} against ${c.needed})`);
        const offered = await ctx.engine("atCost", { action: "offer", id: c.id, cost: "Test : vous tombez à terre." });
        ctx.expect(offered.accepted === true, "with no player connected, the GM decides: accepted");
      });
      if ( !ctx.expect(!!r, "an attack fails by 1") ) return;
      const t = targetOf(r, dummy);
      ctx.expect(t?.hit === true && t.reason === "atCost" && !t.critical, `hit at a cost, not a critical (${t?.reason}, critical ${t?.critical})`);
      ctx.expect(r.resolution?.atCost?.cost === "Test : vous tombez à terre.", "the cost is noted on the resolution");
      await pause(2500);
      const msgs = await ctx.messagesSince(r.since);
      ctx.expect(damageMessages(msgs).length === 1, `a single damage roll (${damageMessages(msgs).length})`);
      ctx.expect(msgs.some(m => m.flags?.[MODULE_ID]?.atCostCard), "public card of the success at a cost");
      const hp1 = await ctx.hp(dummy);
      const dealt = t?.damage?.applied ?? null;
      ctx.expect(hp1 < hp0, `Mannequin's HP: ${hp0} → ${hp1}`);
      if ( Number.isFinite(dealt) ) ctx.expect(hp0 - hp1 === dealt, `loss = damage applied once (${hp0 - hp1} = ${dealt})`);
    });

    await part("Chip closed", async () => {
      await setting("successAtCost", true); await setting("successAtCostHold", 10);
      const r = await nearMissAttack(c => ctx.engine("atCost", { action: "dismiss", id: c.id }));
      if ( !ctx.expect(!!r, "an attack fails by 1") ) return;
      ctx.expect(r.resolution?.step === "missed" && targetOf(r, dummy)?.hit === false, `the failure stays (${r.resolution?.step})`);
      await pause(1500);
      ctx.expect(!damageMessages(await ctx.messagesSince(r.since)).length, "no damage roll");
    });

    await part("Pause expired", async () => {
      await setting("successAtCost", true); await setting("successAtCostHold", 2);
      const r = await nearMissAttack(async () => {});
      if ( !ctx.expect(!!r, "an attack fails by 1") ) return;
      ctx.expect(r.resolution?.step === "missed", `with no action from the GM, the failure stays (${r.resolution?.step})`);
      ctx.expect(!(await candidates()).length, "no pause open any more");
    });

    await part("Save accepted", async () => {
      await setting("successAtCost", true); await setting("successAtCostHold", 10);
      let hp0 = null;
      const cast = () => ctx.use({ tokenId: caster.id, itemId: flame, targetTokenIds: [hero.id] });
      const r = await nearMiss("save", cast, hero, async c => {
        hp0 = await ctx.hp(hero);   // earlier attempts may have dealt damage
        ctx.expect(c.kind === "save", `pause on a save (${c.kind}, ${c.total} against DC ${c.needed})`);
        await ctx.engine("atCost", { action: "offer", id: c.id, cost: "Test : votre arme tombe." });
      }, async res => { const save = targetOf({ resolution: res }, hero)?.save; return [save?.total, res?.plan?.save?.dc]; });
      if ( !ctx.expect(!!r, "a save fails by 1") ) return;
      const t = targetOf(r, hero);
      ctx.expect(t?.save?.success === true && !!t.save.atCost, `save succeeded at a cost (${t?.save?.total})`);
      await pause(1500);
      const hp1 = await ctx.hp(hero);
      ctx.expect(hp1 === hp0 && !(t?.damage?.applied > 0), `no damage (Flamme sacrée: nothing on a success; ${hp0} → ${hp1})`);
    });

    await part("Roll requested by the GM", async () => {
      await setting("successAtCost", true);
      let done = null;
      for ( let n = 0; (n < 3) && !done; n++ ) {
        await rig("check");
        const card = await ctx.engine("groupRoll", { tokenIds: [hero.id], type: "skill", key: "ath", dc: 15, wait: true });
        const id = card?.id;
        if ( !id ) continue;
        const r = await ctx.engine("atCost", { action: "row", card: id, tokenId: hero.id, cost: "Test : la corde lâche." });
        if ( !r.candidate ) { correct("check", r.total, r.dc); continue; }
        ctx.expect(r.accepted === true, "accepted (the GM decides)");
        await pause(1500);
        done = await ctx.engine("groupRollState", { id });
      }
      if ( !ctx.expect(!!done, "an Athlétisme check fails by 1") ) return;
      const entry = done.entries?.[0];
      ctx.expect(entry?.success === true && !!entry.atCost, `the line turns into a success at a cost (${entry?.total} against 15)`);
      ctx.expect(done.success === true, "the verdict follows");
    });

    await part("Help turned off", async () => {
      await setting("successAtCost", false);
      let seen = 0;
      for ( let n = 0; n < 2; n++ ) {
        await rig("attack");   // misses by 1: the pause would open if the aid were on
        const used = strike();
        if ( await pauseOn(hero, 3000) ) seen++;
        const u = await used;
        await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      }
      ctx.expect(seen === 0, "no pause when the help is turned off");
    });
  }
};
