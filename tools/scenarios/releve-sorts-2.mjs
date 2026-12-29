/**
 * Spell survey, batch 1, second half (SPEC §157), world `dnd-6`, arena — spells lent from the Player's Handbook:
 *  - Melf's Acid Arrow missed: half damage, no lingering acid;
 *  - Shatter on a Construct (the Zombie becomes one for the test): save with Disadvantage;
 *  - Heroism (combat): the Temporary Hit Points return at the start of the Fighter's turn;
 *  - Sleep (combat, the Bandit): at the end of its turn, succeeded → the effect ends, failed → Unconscious;
 *  - Haste (combat): at the start of its turn, the Fighter has the limited action;
 *  - Shield against Magic Missile (the Zombie casts it on the Wizard, reaction taken automatically): Shield placed, no damage.
 * Restores positions, HP, effects, spell slots, creature type, combat.
 */
const MODULE_ID = "dnd5e-combat";
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "relevé des sorts, lot 1 (suite) — Melf, Fracassement, Héroïsme, Sommeil, Hâte, Bouclier",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const names = ["Magicien", "Guerrier", "Clerc", "Bandit", "Zombi"];
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required: not applicable`); return; }
    const [mage, fighter, cleric, bandit, zombi] = await Promise.all(names.map(n => ctx.token(n)));
    const all = [mage, fighter, cleric, bandit, zombi];
    const homes = new Map();
    const effects0 = new Map();
    for ( const t of all ) {
      homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });
      effects0.set(t.id, new Set((await ctx.effects(t)).map(e => e._id ?? e.id)));
    }
    const sceneId = (await ctx.scene()).sceneId;
    const targetOf = async t => {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: t.id });
      return data.actorLink ? { documentType: "Actor", id: data.actorId } : { uuid: `Scene.${sceneId}.Token.${t.id}.Actor.${data.actorId}` };
    };
    const clearNew = async t => {
      const target = await targetOf(t);
      for ( const e of (await ctx.effects(t)).filter(e => !effects0.get(t.id).has(e._id ?? e.id) && !e.flags?.["dnd5e-combat"]?.aura) ) {
        await ctx.call("remove-embedded-effect", { ...target, effectId: e._id ?? e.id }).catch(() => {});
      }
    };
    const temp = async t => {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: t.id });
      if ( !data.actorLink ) return data.delta?.system?.attributes?.hp?.temp ?? 0;
      return (await ctx.call("get-actor", { actorId: data.actorId })).system?.attributes?.hp?.temp ?? 0;
    };
    const setTemp = async (t, value) => {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: t.id });
      if ( data.actorLink ) await ctx.call("update-actor", { actorId: t.actorId, actorData: { "system.attributes.hp.temp": value } });
      else await ctx.call("update-scene-object", { type: "Token", objectId: t.id, data: { "delta.system.attributes.hp.temp": value } });
    };
    const temps0 = new Map();
    for ( const t of all ) temps0.set(t.id, await temp(t));
    const endCombat = async () => {
      if ( ctx.ownCombat ) await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
      ctx.ownCombat = null;
    };
    const reset = async () => {
      await endCombat();
      for ( const t of all ) {
        await clearNew(t);
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.pos.x, y: h.pos.y, elevation: h.pos.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp);
        await setTemp(t, temps0.get(t.id)).catch(() => {});
      }
      await pause(800);
    };
    ctx.restore(reset);
    const part = async (name, fn) => {
      try { await fn(); } catch ( err ) { ctx.expect(false, `${name}: ${err.message}`); }
      await reset();
    };
    const lend = (t, id) => ctx.ensureItem(t, PHB + id, { system: { method: "atwill" } });
    const settled = async used => (await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null));
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId; };
    /** Combat in the given order (initiatives 20, 15, 10…), the first one's turn. */
    const fight = async order => {
      await ctx.startCombat(order);
      const c = await state();
      for ( const [i, t] of order.entries() ) {
        await ctx.call("set-initiative", { combatantId: c.combatants.find(x => x.tokenId === t.id).id, value: 20 - 5 * i, combatId: ctx.ownCombat });
      }
      for ( let i = 0; (i < 4) && ((await current()) !== order[0].id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1200); }
      return (await current()) === order[0].id;
    };
    const next = async () => { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(3000); };

    await part("Flèche acide de Melf", async () => {
      const id = await lend(mage, "phbsplMelfsAcidA");
      for ( let n = 1; n <= 20; n++ ) {
        await clearNew(zombi);
        await ctx.setHp(zombi, homes.get(zombi.id).hp);
        const r = await settled(await ctx.use({ tokenId: mage.id, itemId: id, activityType: "attack", targetTokenIds: [zombi.id], consume: false }));
        await pause(1500);
        const t = r?.targets?.find(x => x.name === "Zombi");
        if ( t?.hit !== false ) continue;
        const lost = homes.get(zombi.id).hp - await ctx.hp(zombi);
        ctx.expect(lost > 0, `Melf missed (${r.attack?.roll?.total} vs AC ${t.ac}): ${lost} HP lost (half)`);
        ctx.expect(!(await ctx.effectsFrom(zombi, "melfs-acid-arrow")).length, "Melf missed: no persistent acid");
        return;
      }
      ctx.expect(false, "Melf: no miss in 20 tries");
    });

    await part("Fracassement", async () => {
      const id = await lend(mage, "phbsplShatter000");
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: zombi.id });
      const type0 = data.delta?.system?.details?.type?.value ?? null;
      await ctx.call("update-scene-object", { type: "Token", objectId: zombi.id, data: { "delta.system.details.type.value": "construct" } });
      ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: zombi.id,
        data: type0 === null ? { "delta.system.details.type.-=value": null } : { "delta.system.details.type.value": type0 } }).catch(() => {}));
      const g = await ctx.position(zombi);
      const grid = await ctx.gridSize();
      await settled(await ctx.use({ tokenId: mage.id, itemId: id, activityType: "save", targetTokenIds: [zombi.id], consume: false,
        area: { shape: "circle", x: g.x + grid / 2, y: g.y + grid / 2, radius: grid } }));
      await pause(1500);
      const log = (await ctx.engineLog()).filter(l => /Shatter|Fracassement/.test(l) && /Disadvantage/.test(l));
      ctx.expect(log.length > 0, `Fracassement: the Zombi (Créature artificielle) saves with Disadvantage (${log.at(-1) ?? "nothing in the log"})`);
    });

    await part("Héroïsme", async () => {
      const id = await lend(cleric, "phbsplHeroism000");
      if ( !ctx.expect(await fight([cleric, fighter]), "Héroïsme: the Clerc's turn") ) return;
      // The Temporary Hit Points wait for the click on the card's "Healing" (api.mcp.rollCard), as in the cleric scenario.
      const u = await ctx.use({ tokenId: cleric.id, itemId: id, targetTokenIds: [fighter.id], consume: false });
      await pause(1500);
      await ctx.engine("rollCard", { messageId: u.usageMessageId }).catch(() => null);
      await settled(u);
      await pause(2000);
      ctx.expect((await ctx.effectsFrom(fighter, "heroism")).length > 0, "Héroïsme: the effect is on the Guerrier");
      const given = await temp(fighter);
      ctx.expect(given > 0, `Héroïsme: ${given} temporary HP when set`);
      await setTemp(fighter, 0);
      await next();
      ctx.expect((await current()) === fighter.id, "Héroïsme: the Guerrier's turn");
      ctx.expect((await temp(fighter)) === given, `Héroïsme: start of the Guerrier's turn → ${await temp(fighter)} temporary HP`);
    });

    await part("Sommeil", async () => {
      const id = await lend(mage, "phbsplSleep00000");
      if ( !ctx.expect(await fight([mage, bandit]), "Sommeil: the Magicien's turn") ) return;
      const g = await ctx.position(bandit);
      const grid = await ctx.gridSize();
      let asleep = false;
      for ( let n = 1; (n <= 15) && !asleep; n++ ) {
        await clearNew(bandit);
        const r = await settled(await ctx.use({ tokenId: mage.id, itemId: id, activityType: "save", targetTokenIds: [bandit.id], consume: false,
          area: { shape: "circle", x: g.x + grid / 2, y: g.y + grid / 2, radius: grid } }));
        await pause(1500);
        asleep = r?.targets?.find(x => x.name === "Bandit")?.save?.success === false;
      }
      if ( !ctx.expect(asleep, "Sommeil: the Bandit fails (15 tries at most)") ) return;
      ctx.expect((await ctx.effectsFrom(bandit, "sleep")).some(e => (e.statuses ?? []).includes("incapacitated")), "Sommeil: Neutralisé");
      await next();   // the Bandit's turn
      await next();   // end of its turn: the second save
      await pause(2500);
      const fx = await ctx.effectsFrom(bandit, "sleep");
      const unconscious = fx.some(e => (e.statuses ?? []).includes("unconscious"));
      ctx.expect(!fx.length || unconscious, `Sommeil: second save → ${!fx.length ? "success, the effect drops" : unconscious ? "failure, Inconscient" : "nothing (defect)"}`);
    });

    await part("Hâte", async () => {
      const id = await lend(mage, "phbsplHaste00000");
      if ( !ctx.expect(await fight([mage, fighter]), "Hâte: the Magicien's turn") ) return;
      await settled(await ctx.use({ tokenId: mage.id, itemId: id, activityType: "utility", targetTokenIds: [fighter.id], consume: false }));
      await pause(1500);
      ctx.expect((await ctx.effectsFrom(fighter, "haste")).length > 0, "Hâte: the effect is on the Guerrier");
      await next();
      const b = await ctx.engine("budget", { tokenId: fighter.id });
      ctx.expect(b?.limited === 1, `Hâte: start of the Guerrier's turn, limited action (${b?.limited}), action ${b?.action}`);
      // B10: the action taken (Dodge), the limited action allows Utilize on a nonmagical object, not a magic item (Magic action).
      const dodge = await ctx.itemId(fighter.id, "dnd5e-combat-dodge");
      if ( !ctx.expect(!!dodge, "Hâte: the Guerrier has the Esquiver action") ) return;
      await settled(await ctx.use({ tokenId: fighter.id, itemId: dodge, consume: false }));
      await pause(800);
      const spent = await ctx.engine("budget", { tokenId: fighter.id });
      ctx.expect((spent?.action === 0) && (spent?.limited === 1), `Hâte: after Esquiver, action ${spent?.action}, limited action ${spent?.limited}`);
      const kit = await ctx.ensureItem(fighter, "Compendium.dnd-players-handbook.equipment.Item.phbagHealersKit0");
      const bead = await ctx.ensureItem(fighter, "Compendium.dnd-dungeon-masters-guide.equipment.Item.dmgBeadOfForce00");
      const kitIssues = await ctx.engine("issues", { tokenId: fighter.id, itemId: kit });
      const beadIssues = await ctx.engine("issues", { tokenId: fighter.id, itemId: bead });
      ctx.expect(!kitIssues.length, `Hâte: Utiliser la trousse de soins (${kitIssues.join(" ; ") || "no problem"})`);
      ctx.expect(beadIssues.length > 0, `Hâte: not the perle de force, magic item (${beadIssues.join(" ; ") || "no problem"})`);
    });

    await part("Bouclier against Projectile magique", async () => {
      await lend(mage, "phbsplShield0000").then(() => null);
      const shieldId = await ctx.itemId(mage.id, "shield");
      await ctx.call("upsert-actor-item", { actorId: mage.actorId, itemData: { "system.method": "spell" }, match: { path: "_id", value: shieldId } }).catch(() => {});
      const slot0 = (await ctx.call("get-actor", { actorId: mage.actorId })).system?.spells?.spell1?.value ?? 0;
      await ctx.call("update-actor", { actorId: mage.actorId, actorData: { "system.spells.spell1.value": Math.max(1, slot0) } });
      ctx.restore(() => ctx.call("update-actor", { actorId: mage.actorId, actorData: { "system.spells.spell1.value": slot0 } }).catch(() => {}));
      const mm = await lend(zombi, "phbsplMagicMissi");
      const hp = await ctx.hp(mage);
      const since = await ctx.lastMessageId();
      await ctx.use({ tokenId: zombi.id, itemId: mm, targetTokenIds: [mage.id], consume: false, usageConfig: { [MODULE_ID]: { autoReact: "first" } } });
      await pause(12000);
      ctx.expect((await ctx.effectsFrom(mage, "shield")).length > 0, "Bouclier: taken as a reaction, the effect is on the Magicien");
      ctx.expect((await ctx.hp(mage)) === hp, `Bouclier: no damage from Projectile magique (${hp} → ${await ctx.hp(mage)})`);
      const usages = (await ctx.messagesSince(since)).filter(m => m.type === "usage").length;
      ctx.log(`${usages} usage card(s) (projectiles and Bouclier)`);
    });
  }
};
