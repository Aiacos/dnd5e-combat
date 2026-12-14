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
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} requis (node tools/arene-prix.mjs) : non applicable`); return; }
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
      try { await fn(); } catch ( err ) { ctx.expect(false, `${name} : ${err.message}`); }
      await remettre();
      await pause(1000);
      const errors = await ctx.clientErrors();
      ctx.expect(!errors.length, `${name} : aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
    };

    // The pre-generated Fighter's weapon: the first one that has an attack.
    const actor = await ctx.call("get-actor", { actorId: hero.actorId });
    const weapon = (actor.items ?? []).find(i => (i.type === "weapon") && Object.values(i.system?.activities ?? {}).some(a => a.type === "attack"));
    if ( !ctx.expect(!!weapon, "le Héros a une arme") ) return;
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

    await part("Attaque acceptée", async () => {
      await setting("successAtCost", true); await setting("successAtCostHold", 10);
      // Les PV lus pendant la pause : les essais d'avant ont pu toucher normalement.
      let hp0 = null;
      const r = await nearMissAttack(async c => {
        hp0 = await ctx.hp(dummy);
        ctx.expect((c.by === 1) || (c.by === 2), `la pause dit l'écart (${c.by}, ${c.total} contre ${c.needed})`);
        const offered = await ctx.engine("atCost", { action: "offer", id: c.id, cost: "Test : vous tombez à terre." });
        ctx.expect(offered.accepted === true, "sans joueur connecté, le MJ tranche : accepté");
      });
      if ( !ctx.expect(!!r, "une attaque rate de 1") ) return;
      const t = targetOf(r, dummy);
      ctx.expect(t?.hit === true && t.reason === "atCost" && !t.critical, `touché à un prix, pas critique (${t?.reason}, critique ${t?.critical})`);
      ctx.expect(r.resolution?.atCost?.cost === "Test : vous tombez à terre.", "le prix est noté sur la résolution");
      await pause(2500);
      const msgs = await ctx.messagesSince(r.since);
      ctx.expect(damageMessages(msgs).length === 1, `un seul jet de dégâts (${damageMessages(msgs).length})`);
      ctx.expect(msgs.some(m => m.flags?.[MODULE_ID]?.atCostCard), "carte publique du succès à un prix");
      const hp1 = await ctx.hp(dummy);
      const dealt = t?.damage?.applied ?? null;
      ctx.expect(hp1 < hp0, `PV du Mannequin : ${hp0} → ${hp1}`);
      if ( Number.isFinite(dealt) ) ctx.expect(hp0 - hp1 === dealt, `perte = dégâts appliqués une fois (${hp0 - hp1} = ${dealt})`);
    });

    await part("Pastille fermée", async () => {
      await setting("successAtCost", true); await setting("successAtCostHold", 10);
      const r = await nearMissAttack(c => ctx.engine("atCost", { action: "dismiss", id: c.id }));
      if ( !ctx.expect(!!r, "une attaque rate de 1") ) return;
      ctx.expect(r.resolution?.step === "missed" && targetOf(r, dummy)?.hit === false, `l'échec reste (${r.resolution?.step})`);
      await pause(1500);
      ctx.expect(!damageMessages(await ctx.messagesSince(r.since)).length, "aucun jet de dégâts");
    });

    await part("Pause expirée", async () => {
      await setting("successAtCost", true); await setting("successAtCostHold", 2);
      const r = await nearMissAttack(async () => {});
      if ( !ctx.expect(!!r, "une attaque rate de 1") ) return;
      ctx.expect(r.resolution?.step === "missed", `sans geste du MJ, l'échec reste (${r.resolution?.step})`);
      ctx.expect(!(await candidates()).length, "plus aucune pause ouverte");
    });

    await part("Sauvegarde acceptée", async () => {
      await setting("successAtCost", true); await setting("successAtCostHold", 10);
      let hp0 = null;
      const cast = () => ctx.use({ tokenId: caster.id, itemId: flame, targetTokenIds: [hero.id] });
      const r = await nearMiss("save", cast, hero, async c => {
        hp0 = await ctx.hp(hero);   // earlier attempts may have dealt damage
        ctx.expect(c.kind === "save", `pause sur une sauvegarde (${c.kind}, ${c.total} contre DD ${c.needed})`);
        await ctx.engine("atCost", { action: "offer", id: c.id, cost: "Test : votre arme tombe." });
      }, async res => { const save = targetOf({ resolution: res }, hero)?.save; return [save?.total, res?.plan?.save?.dc]; });
      if ( !ctx.expect(!!r, "une sauvegarde rate de 1") ) return;
      const t = targetOf(r, hero);
      ctx.expect(t?.save?.success === true && !!t.save.atCost, `sauvegarde réussie à un prix (${t?.save?.total})`);
      await pause(1500);
      const hp1 = await ctx.hp(hero);
      ctx.expect(hp1 === hp0 && !(t?.damage?.applied > 0), `aucun dégât (Flamme sacrée : rien sur une réussite ; ${hp0} → ${hp1})`);
    });

    await part("Jet demandé par le MJ", async () => {
      await setting("successAtCost", true);
      let done = null;
      for ( let n = 0; (n < 3) && !done; n++ ) {
        await rig("check");
        const card = await ctx.engine("groupRoll", { tokenIds: [hero.id], type: "skill", key: "ath", dc: 15, wait: true });
        const id = card?.id;
        if ( !id ) continue;
        const r = await ctx.engine("atCost", { action: "row", card: id, tokenId: hero.id, cost: "Test : la corde lâche." });
        if ( !r.candidate ) { correct("check", r.total, r.dc); continue; }
        ctx.expect(r.accepted === true, "accepté (le MJ tranche)");
        await pause(1500);
        done = await ctx.engine("groupRollState", { id });
      }
      if ( !ctx.expect(!!done, "un test d'Athlétisme rate de 1") ) return;
      const entry = done.entries?.[0];
      ctx.expect(entry?.success === true && !!entry.atCost, `la ligne passe en réussite à un prix (${entry?.total} contre 15)`);
      ctx.expect(done.success === true, "le verdict suit");
    });

    await part("Aide éteinte", async () => {
      await setting("successAtCost", false);
      let seen = 0;
      for ( let n = 0; n < 2; n++ ) {
        await rig("attack");   // misses by 1: the pause would open if the aid were on
        const used = strike();
        if ( await pauseOn(hero, 3000) ) seen++;
        const u = await used;
        await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      }
      ctx.expect(seen === 0, "aucune pause quand l'aide est éteinte");
    });
  }
};
