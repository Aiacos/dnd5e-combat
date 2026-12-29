/**
 * §289: work items of 2026-10-30, batch 7 (feats), `dnd-6` world, Test Arena. The Paladin receives Ravenloft's dark feats and
 * Boon of Fortitude; their effects are placed as the failed save would place them (`api.mcp.placeItemEffect`). Checks:
 *  - Aberrant Anatomy: Stunned until the END of its next turn (the data ended it at the start);
 *  - Collected Whispers: Voice from Beyond the Grave also gives Disadvantage on attack rolls;
 *  - Living Shadow: Incapacitated until the start of its next turn, then the "Shadow's Will" table is rolled;
 *  - Second Skin: the catalyst declared by the GM, the Charisma save at the start of its following turn; failed, alternate form
 *    already spent: Stunned until the start of the turn after;
 *  - Boon of Fortitude: the Constitution bonus once until the start of its next turn, not on every other creature's turn.
 * Restores effects, combat, uses; removes the lent items.
 */
const MODULE_ID = "dnd5e-combat";
const RAVENLOFT = "Compendium.dnd-ravenloft-horrors-within.options.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

function setPath(obj, path, value) {
  const keys = path.split(".");
  let o = obj;
  for ( const k of keys.slice(0, -1) ) o = (o[k] ??= {});
  o[keys.at(-1)] = value;
}

export default {
  name: "dons lot 7 — fins des dons sombres de Ravenloft, Seconde peau, Faveur de vigueur",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const need = ["Paladin", "Zombi"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    const packs = await ctx.call("list-compendiums", {}).catch(() => null);
    if ( !JSON.stringify(packs ?? "").includes("dnd-ravenloft-horrors-within.options") ) { ctx.log("Ravenloft missing: not applicable"); return; }
    const pal = await ctx.token("Paladin");
    const zombi = await ctx.token("Zombi");
    const sceneId = (await ctx.scene()).sceneId;
    const effects0 = new Set((await ctx.effects(pal)).map(e => e._id ?? e.id));
    const palTarget = { documentType: "Actor", id: pal.actorId };
    const lend = async uuid => {
      const { data } = await ctx.call("get-compendium-entry", { uuid });
      const { _id, folder, ownership, _stats, ...itemData } = data;
      setPath(itemData, "flags.dnd5e.sourceId", uuid);
      const r = await ctx.call("upsert-actor-item", { actorId: pal.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: uuid } });
      ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: pal.actorId, itemId: r.id }).catch(() => {}));
      return r.id;
    };
    const ids = {
      aberrant: await lend(`${RAVENLOFT}rhwAberrantAnato`),
      whispers: await lend(`${RAVENLOFT}rhwGatheredWhisp`),
      shadow: await lend(`${RAVENLOFT}rhwLivingShadow2`),
      skin: await lend(`${RAVENLOFT}rhwSecondSkinkc1`),
      fortitude: await lend("Compendium.dnd-players-handbook.feats.Item.phbBoonofFortitu")
    };
    const sword = await ctx.itemId(pal.id, "longsword");
    const reset = async () => {
      if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
      for ( const e of (await ctx.effects(pal)).filter(e => !effects0.has(e._id ?? e.id) && !e.flags?.[MODULE_ID]?.aura && !e.transfer) ) {
        await ctx.call("remove-embedded-effect", { ...palTarget, effectId: e._id ?? e.id }).catch(() => {});
      }
      await ctx.call("update-actor", { actorId: pal.actorId, actorData: { [`flags.${MODULE_ID}.-=catalyst`]: null, [`flags.${MODULE_ID}.-=fortifiedHealing`]: null } }).catch(() => {});
      await pause(800);
    };
    ctx.restore(reset);
    const part = async (label, fn) => {
      if ( process.env.PART && !label.includes(process.env.PART) ) return;
      try { await reset(); await fn(); }
      catch(err) { ctx.expect(false, `${label}: ${err.message}`); }
      await pause(600);
      const errors = await ctx.clientErrors();
      ctx.expect(!errors.length, `${label}: no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
    };
    /** Combat Paladin (20) / Zombie (10), on the Paladin's turn. */
    const fight = async () => {
      await ctx.startCombat([pal, zombi]);
      const c = await ctx.combat();
      for ( const [t, value] of [[pal, 20], [zombi, 10]] ) {
        const cb = (c.combatants ?? []).find(x => (x.tokenId === t.id) || (x.name === t.name));
        if ( cb ) await ctx.call("set-initiative", { combatId: ctx.ownCombat, combatantId: cb.id, value });
      }
      const now = await ctx.combat();
      if ( (now.combatants ?? []).find(x => x.isCurrent || x.current)?.name !== pal.name ) await ctx.nextTurn();
      await pause(800);
    };
    const next = async () => { await ctx.nextTurn(); await pause(2000); };
    const place = (key, effectId) => ctx.engine("placeItemEffect", { tokenId: pal.id, casterId: pal.id, itemId: ids[key], effectId });
    const has = async (re) => (await ctx.effects(pal)).some(e => re.test(e.name ?? ""));

    await part("Anatomie aberrante", async () => {
      await fight();
      await place("aberrant", "ON3Q0GCwGVqeS0WV");
      await pause(800);
      const STUN = /Warping Flesh|Chair déformante/i;
      ctx.expect(await has(STUN), "Étourdi placed (on the Paladin's turn)");
      await next();   // end of the Paladin's turn (the one of the placement), Zombie's turn
      ctx.expect(await has(STUN), "the end of the turn it was placed on does not count");
      await next();   // round 2, Paladin's turn: the data made it end here
      ctx.expect(await has(STUN), "at the start of their next turn, still Étourdi");
      await next();   // end of this turn
      ctx.expect(!(await has(STUN)), "at the end of their next turn, the effect drops");
    });

    await part("Murmures recueillis", async () => {
      const base = await ctx.engine("attackReasons", { attackerId: pal.id, targetId: zombi.id, itemId: sword });
      await place("whispers", "T67RGbFPYgYo6Ics");
      await pause(800);
      const r = await ctx.engine("attackReasons", { attackerId: pal.id, targetId: zombi.id, itemId: sword });
      ctx.expect(r.disadvantage.length === base.disadvantage.length + 1, `Voix d'outre-tombe: Disadvantage on attack rolls (${JSON.stringify(r.disadvantage)})`);
    });

    await part("Ombre vivante", async () => {
      await fight();
      await place("shadow", "MmYLSlBTwu1FC8UR");
      await pause(800);
      const WILL = /Ominous Will|Volonté funeste/i;
      ctx.expect(await has(WILL), "Neutralisé placed");
      await next();   // the Zombi's turn
      ctx.expect(await has(WILL), "still Neutralisé during the Zombi's turn");
      const since = await ctx.lastMessageId();
      await next();   // round 2, the Paladin's turn
      ctx.expect(!(await has(WILL)), "at the start of their turn, the effect drops");
      let drawn = null;
      for ( const stop = Date.now() + 10000; !drawn && (Date.now() < stop); await pause(700) ) {
        drawn = (await ctx.messagesSince(since)).find(m => /Shadow|Volonté|ombre/i.test(`${m.flavor ?? ""} ${m.text ?? ""}`));
      }
      ctx.expect(!!drawn, `the « Volonté de l'ombre » table is drawn (« ${(drawn?.text ?? drawn?.flavor ?? "").slice(0, 80)} »)`);
    });

    await part("Seconde peau", async () => {
      // Alternate form already spent, and the Charisma save certain to fail (try).
      // §295: the free use of Alternate Form is counted on its activity (ZrjtFFSbJZTj8Cfm) in the Ravenloft data.
      await ctx.call("upsert-actor-item", { actorId: pal.actorId, itemData: { "system.uses.spent": 1, "system.activities.ZrjtFFSbJZTj8Cfm.uses.spent": 1 }, match: { path: "_id", value: ids.skin } });
      await ctx.call("upsert-embedded-effect", { ...palTarget, effectData: { name: "Essai : âme vacillante", img: "icons/svg/daze.svg", transfer: false,
        changes: [{ key: "system.abilities.cha.bonuses.save", value: "-40", type: "add" }] } });
      await fight();
      const armed = await ctx.engine("catalyst", { tokenId: pal.id });
      ctx.expect(armed?.armed === true, `in combat, the catalyst is noted (${JSON.stringify(armed)})`);
      await next();   // the Zombi's turn
      const since = await ctx.lastMessageId();
      await next();   // round 2, Paladin's turn: the save
      let card = null;
      for ( const stop = Date.now() + 20000; !card && (Date.now() < stop); await pause(700) ) card = (await ctx.messagesSince(since)).find(m => m.flags?.[MODULE_ID]?.catalyst);
      const c = card?.flags?.[MODULE_ID]?.catalyst;
      ctx.expect(c?.success === false && c?.outcome === "stunned", `at the start of their turn, the save failed, form spent: Étourdi (${JSON.stringify(c ?? null)})`);
      // Effect name depending on the client's language: "Transformation involontaire (Étourdi)" in the Ravenloft-fr translation.
      const STUN = /Involuntary Change|Changement involontaire|Transformation involontaire/i;
      ctx.expect(await has(STUN), "the item's Étourdi effect is placed");
      await next(); await next();   // the Zombi's turn, then round 3: its next turn begins
      ctx.expect(!(await has(STUN)), "at the start of their next turn, no longer Étourdi");
    });

    await part("Faveur de vigueur", async () => {
      await fight();
      const first = await ctx.engine("fortified", { tokenId: pal.id });
      if ( !(first.con > 0) ) { ctx.log(`Constitution modifier ${first.con}: nothing to check`); return; }
      ctx.expect(first.extra === first.con, `first heal of their turn: +${first.extra}`);
      ctx.expect((await ctx.engine("fortified", { tokenId: pal.id })).extra === 0, "second heal of the same turn: nothing");
      await next();   // Zombie's turn: the old rule (once per combat turn) gave it here
      ctx.expect((await ctx.engine("fortified", { tokenId: pal.id })).extra === 0, "during the Zombi's turn: still nothing");
      await next();   // its next turn
      ctx.expect((await ctx.engine("fortified", { tokenId: pal.id })).extra === first.con, "at the start of their next turn: again");
    });
  }
};
