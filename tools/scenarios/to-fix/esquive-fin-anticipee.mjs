/**
 * Issue #395, turn spec TRN-75 (rule `PHB-dodge`): the Dodge action's benefits are lost when the creature has the Incapacitated
 * condition or its Speed is 0. Today the engine keeps the Disadvantage on attacks against the dodger (core/effects/conditions.mjs
 * `TARGET_DISADVANTAGE`, the `dodging` status synced from the budget); dnd5e drops only its own part, the Advantage on Dexterity
 * saves (`Actor5e#hasConditionEffect`), and only for Incapacitated and the conditions of its `noMovement` list.
 * Arène de test (Magicien, a player character that gets the basic actions; Zombi), in combat, on the Magicien's turn:
 *  1. Dodge (the basic action): the Zombi's attack against the Magicien has the Disadvantage "target.dodging", dnd5e gives the
 *     Advantage on Dexterity saves (opposite: Dodge still works on a creature that can act and move).
 *  2. Incapacitated: no "target.dodging" (fails today); dnd5e's Dexterity Advantage gone.
 *  3. The condition removed before the next turn: logged only — whether Dodge comes back is the open question of the sheet.
 *  4. Grappled (Speed 0 by a condition): no "target.dodging" (fails today); dnd5e's Dexterity Advantage gone.
 *  5. Speed 0 by an effect (walking Speed set to 0, no condition): no "target.dodging" (fails today); dnd5e's part logged.
 *  6. Opposites: a Speed lowered to 5 ft, and Prone (crawling is not a Speed of 0): "target.dodging" stays.
 *  7. The Magicien's next turn: Dodge is over (the duration, already held today).
 * Each step after the first sets the Dodge again through the budget (Dodge is once per turn), so the steps do not depend on how
 * the fix reads "lose". Written before the fix: steps 2, 4 and 5 fail on purpose. Puts back: statuses, the effect, the combat.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "esquive-fin-anticipee — Dodge: its benefits are lost while Incapacitated or at Speed 0 (issue #395)",

  async run(ctx) {
    const mage = await ctx.token("Magicien");
    const zombi = await ctx.token("Zombi");
    const script = async (code, args) => (await ctx.call("run-script", { code, args }))?.result;

    const weapon = await script(`const a = canvas.tokens.get(args.t)?.actor;
      return a?.items.find(i => i.system.activities?.some?.(x => x.type === "attack"))?.id ?? null;`, { t: zombi.id });
    if ( !ctx.expect(!!weapon, "the Zombi has an attack") ) return;

    /** What the engine and dnd5e say now: the reasons of the Zombi's attack against the Magicien, dnd5e's Dexterity Advantage. */
    const state = async () => {
      const reasons = await ctx.engine("attackReasons", { attackerId: zombi.id, targetId: mage.id, itemId: weapon });
      const info = await script(`const a = canvas.tokens.get(args.t)?.actor;
        const s = a?.system.attributes.movement;
        return { dexAdvantage: !!a?.hasConditionEffect("dexteritySaveAdvantage"), statuses: Array.from(a?.statuses ?? []),
          speeds: s?.speeds ? { ...s.speeds } : null };`, { t: mage.id });
      return { dodge: (reasons?.disadvantage ?? []).includes("target.dodging"), disadvantage: reasons?.disadvantage ?? [], ...info };
    };
    const show = (label, s) => ctx.log(`${label}: disadvantage=${JSON.stringify(s.disadvantage)}, dnd5e Dex save Advantage=${s.dexAdvantage}, `
      + `statuses=${JSON.stringify(s.statuses)}, speeds=${JSON.stringify(s.speeds)}`);
    const waitDodging = async want => {
      for ( let i = 0; i < 24; i++ ) {
        const has = await script(`return !!canvas.tokens.get(args.t)?.actor?.statuses.has("dodging");`, { t: mage.id });
        if ( has === want ) return true;
        await pause(250);
      }
      return false;
    };

    // Combat, the Magicien first.
    await ctx.startCombat([mage, zombi]);
    const combat = await ctx.combat();
    const c = combat.combat ?? combat.combats?.[0] ?? combat;
    const ids = {};
    for ( const [t, v] of [[mage, 20], [zombi, 10]] ) {
      ids[t.id] = c.combatants?.find(x => x.tokenId === t.id)?.id ?? null;
      if ( ids[t.id] ) await ctx.call("set-initiative", { combatantId: ids[t.id], value: v, combatId: ctx.ownCombat });
    }
    const current = async () => {
      const s = await ctx.combat();
      const cc = s.combat ?? s.combats?.[0] ?? s;
      return cc.combatants?.find(x => x.id === cc.currentCombatantId)?.tokenId ?? null;
    };
    for ( let i = 0; (i < 4) && (await current() !== mage.id); i++ ) { await ctx.nextTurn(); await pause(800); }
    if ( !ctx.expect(await current() === mage.id, "combat: the Magicien's turn") ) return;

    /** Dodge again, through the budget (the Dodge action is once per turn): the step starts from a dodging Magicien. */
    const redodge = async () => {
      const budget = await ctx.engine("budget", { tokenId: mage.id });
      const { combatantId: _c, cap: _cap, ...b } = budget ?? {};
      await script(`const c = game.combats.get(args.cid).combatants.get(args.mc);
        await c.setFlag("${MODULE_ID}", "turn", { ...args.budget, dodging: true }); return true;`, { cid: ctx.ownCombat, mc: ids[mage.id], budget: b });
      await waitDodging(true);
    };
    const status = async (statusId, active) => {
      await ctx.call("set-status", { tokenId: mage.id, statusId, active });
      await pause(600);
    };
    ctx.restore(async () => { for ( const s of ["incapacitated", "grappled", "prone"] ) await status(s, false).catch(() => {}); });
    const EFFECT = "Scenario: Speed set";
    const speedEffect = async walk => {
      await script(`const a = canvas.tokens.get(args.t).actor;
        const old = a.effects.filter(e => e.name === args.name).map(e => e.id);
        if ( old.length ) await a.deleteEmbeddedDocuments("ActiveEffect", old);
        if ( args.walk !== null ) await a.createEmbeddedDocuments("ActiveEffect", [{ name: args.name, img: "icons/svg/downgrade.svg",
          changes: [{ key: "system.attributes.movement.speeds.walk", mode: 5, value: String(args.walk) }] }]);
        return true;`, { t: mage.id, name: EFFECT, walk });
      await pause(600);
    };
    ctx.restore(() => speedEffect(null).catch(() => {}));

    // 1. Dodge, the basic action.
    let dodgeItem = null;
    for ( let i = 0; (i < 15) && !dodgeItem; i++ ) {
      dodgeItem = ((await ctx.call("get-actor", { actorId: mage.actorId })).items ?? []).find(x => x.flags?.[MODULE_ID]?.basicAction === "dodge") ?? null;
      if ( !dodgeItem ) await pause(400);
    }
    if ( !ctx.expect(!!dodgeItem, "the basic action Dodge is on the Magicien") ) return;
    await ctx.use({ tokenId: mage.id, itemId: dodgeItem._id, activityType: "utility" });
    if ( !ctx.expect(await waitDodging(true), "Dodge: the Magicien is Dodging") ) return;
    const s1 = await state();
    show("1. Dodging, free to act and move", s1);
    ctx.expect(s1.dodge, "1. opposite: an attack against a dodging creature that can act and move has the Dodge Disadvantage");
    ctx.expect(s1.dexAdvantage, "1. opposite: dnd5e gives it Advantage on Dexterity saves");

    // 2. Incapacitated.
    await status("incapacitated", true);
    const s2 = await state();
    show("2. Dodging and Incapacitated", s2);
    ctx.expect(!s2.dodge, "2. Incapacitated: no Dodge Disadvantage on attacks against it");
    ctx.expect(!s2.dexAdvantage, "2. Incapacitated: no Advantage on Dexterity saves (dnd5e)");

    // 3. The condition ends before the next turn: the open question (lost for good, or back once it can act).
    await status("incapacitated", false);
    const s3 = await state();
    show("3. Incapacitated removed, same turn (open question: lost for good, or back)", s3);

    // 4. Grappled: Speed 0 by a condition.
    await redodge();
    await status("grappled", true);
    const s4 = await state();
    show("4. Dodging and Grappled", s4);
    ctx.expect(!s4.dodge, "4. Grappled (Speed 0): no Dodge Disadvantage on attacks against it");
    ctx.expect(!s4.dexAdvantage, "4. Grappled (Speed 0): no Advantage on Dexterity saves (dnd5e)");
    await status("grappled", false);

    // 5. Speed 0 by an effect, no condition.
    await redodge();
    await speedEffect(0);
    const s5 = await state();
    show("5. Dodging, walking Speed set to 0 by an effect", s5);
    ctx.expect(!s5.dodge, "5. Speed 0 by an effect: no Dodge Disadvantage on attacks against it");
    ctx.log(`5. dnd5e's Advantage on Dexterity saves with a Speed of 0 from an effect: ${s5.dexAdvantage} (dnd5e reads conditions only)`);

    // 6. Opposites: a low Speed that is not 0, and Prone.
    await speedEffect(5);
    await redodge();
    const s6 = await state();
    show("6a. Dodging, walking Speed 5 ft", s6);
    ctx.expect(s6.dodge, "6a. opposite: Speed 5 ft is not 0, the Dodge Disadvantage stays");
    await speedEffect(null);
    await status("prone", true);
    const s6b = await state();
    show("6b. Dodging and Prone", s6b);
    ctx.expect(s6b.dodge, "6b. opposite: Prone (crawling, Speed not 0), the Dodge Disadvantage stays");
    await status("prone", false);

    // 7. The next turn of the Magicien: Dodge is over.
    for ( let i = 0; (i < 4) && (await current() === mage.id); i++ ) { await ctx.nextTurn(); await pause(800); }
    for ( let i = 0; (i < 4) && (await current() !== mage.id); i++ ) { await ctx.nextTurn(); await pause(800); }
    ctx.expect(await waitDodging(false), "7. the Magicien's next turn: no longer Dodging");

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
