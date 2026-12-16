/**
 * Issue #395, §728, turn spec TRN-75 (rule `PHB-dodge`): the Dodge action's benefits are lost when the creature has the Incapacitated
 * condition or its Speed is 0 — lost for good (the user's reading, 2026-12-16): the Dodge does not come back when the condition ends
 * before the creature's next turn. The engine clears the budget's `dodging` (runtime/effects/dodge-loss.mjs), the `dodging` status
 * follows, and dnd5e's own part (Advantage on Dexterity saves) goes with it; each loss is one notice to the table.
 * Arène de test (Magicien, a player character that gets the basic actions; Zombi), in combat, on the Magicien's turn:
 *  1. Dodge (the basic action): the Zombi's attack against the Magicien has the Disadvantage "target.dodging", dnd5e gives the
 *     Advantage on Dexterity saves (opposite: Dodge still works on a creature that can act and move).
 *  2. Incapacitated: no "target.dodging", no Dexterity Advantage, the budget's Dodge cleared, one notice.
 *  3. The condition removed in the same turn: the Dodge does not come back.
 *  4. Grappled (Speed 0 by a condition): no "target.dodging", no Dexterity Advantage, the budget's Dodge cleared.
 *  5. Speed 0 by an effect (walking Speed set to 0, no condition): the same, dnd5e's Advantage gone with the status.
 *  6. Opposites: a Speed lowered to 5 ft, and Prone (crawling is not a Speed of 0): "target.dodging" stays.
 *  7. The Magicien's next turn: Dodge is over.
 *  8. Grappled, the Dodge action taken: a forceable refusal with the reason (the use's issues); not grappled: no such issue.
 *  9. On the Zombi's turn (outside the Magicien's turn): Incapacitated ends the Dodge; then a drop to 0 Hit Points ends it without
 *     a notice.
 * Each step after the first sets the Dodge again through the budget (Dodge is once per turn). Puts back: statuses, the effect, HP,
 * the combat.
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
    const budgetDodging = async () => (await ctx.engine("budget", { tokenId: mage.id }))?.dodging === true;
    /** Counts the engine's Dodge-loss feedback on the GM's client from now on (one per loss, never two). */
    const countFeedback = () => script(`globalThis.__dodgeLost = 0;
      globalThis.__dodgeHook ??= Hooks.on("${MODULE_ID}.feedback", f => { if ( f?.action === "dodgeLost" ) globalThis.__dodgeLost++; });
      return true;`);
    const feedbacks = () => script(`return globalThis.__dodgeLost ?? 0;`);
    ctx.restore(() => script(`if ( globalThis.__dodgeHook ) Hooks.off("${MODULE_ID}.feedback", globalThis.__dodgeHook); delete globalThis.__dodgeHook; return true;`).catch(() => {}));
    const status = async (statusId, active) => {
      await ctx.call("set-status", { tokenId: mage.id, statusId, active });
      await pause(600);
    };
    ctx.restore(async () => { for ( const s of ["incapacitated", "grappled", "prone", "unconscious"] ) await status(s, false).catch(() => {}); });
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
    await countFeedback();
    await status("incapacitated", true);
    await waitDodging(false);
    const s2 = await state();
    show("2. Dodging and Incapacitated", s2);
    ctx.expect(!s2.dodge, "2. Incapacitated: no Dodge Disadvantage on attacks against it");
    ctx.expect(!s2.dexAdvantage, "2. Incapacitated: no Advantage on Dexterity saves (dnd5e)");
    ctx.expect(!(await budgetDodging()), "2. Incapacitated: the budget's Dodge is cleared");
    await pause(1000);
    const n2 = await feedbacks();
    ctx.expect(n2 === 1, `2. one Dodge-loss notice to the table (${n2})`);

    // 3. The condition ends before the next turn: the open question (lost for good, or back once it can act).
    await status("incapacitated", false);
    const s3 = await state();
    show("3. Incapacitated removed, same turn", s3);
    ctx.expect(!s3.dodge && !(await budgetDodging()), "3. the condition ended before the next turn: the Dodge stays lost");
    ctx.expect(!s3.dexAdvantage, "3. no Advantage on Dexterity saves either");

    // 4. Grappled: Speed 0 by a condition.
    await redodge();
    await status("grappled", true);
    await waitDodging(false);
    const s4 = await state();
    show("4. Dodging and Grappled", s4);
    ctx.expect(!s4.dodge, "4. Grappled (Speed 0): no Dodge Disadvantage on attacks against it");
    ctx.expect(!s4.dexAdvantage, "4. Grappled (Speed 0): no Advantage on Dexterity saves (dnd5e)");
    ctx.expect(!(await budgetDodging()), "4. Grappled: the budget's Dodge is cleared");
    await status("grappled", false);

    // 5. Speed 0 by an effect, no condition.
    await redodge();
    await speedEffect(0);
    await waitDodging(false);
    const s5 = await state();
    show("5. Dodging, walking Speed set to 0 by an effect", s5);
    ctx.expect(!s5.dodge, "5. Speed 0 by an effect: no Dodge Disadvantage on attacks against it");
    ctx.expect(!s5.dexAdvantage, "5. Speed 0 by an effect: no Advantage on Dexterity saves (the dodging status is gone)");
    ctx.expect(!(await budgetDodging()), "5. Speed 0 by an effect: the budget's Dodge is cleared");

    // 6. Opposites: a low Speed that is not 0, and Prone.
    await speedEffect(5);
    await redodge();
    const s6 = await state();
    show("6a. Dodging, walking Speed 5 ft", s6);
    ctx.expect(s6.dodge && (await budgetDodging()), "6a. opposite: Speed 5 ft is not 0, the Dodge stays");
    await speedEffect(null);
    await status("prone", true);
    const s6b = await state();
    show("6b. Dodging and Prone", s6b);
    ctx.expect(s6b.dodge && (await budgetDodging()), "6b. opposite: Prone (crawling, Speed not 0), the Dodge stays");
    await status("prone", false);

    // 7. The next turn of the Magicien: Dodge is over.
    for ( let i = 0; (i < 4) && (await current() === mage.id); i++ ) { await ctx.nextTurn(); await pause(800); }
    for ( let i = 0; (i < 4) && (await current() !== mage.id); i++ ) { await ctx.nextTurn(); await pause(800); }
    ctx.expect(await waitDodging(false), "7. the Magicien's next turn: no longer Dodging");

    // 8. The Dodge action taken while Grappled: a forceable refusal with the reason.
    const refusal = /Dodge has no effect|Esquive sans effet|Esquiva sem efeito|Schivata senza effetto/;
    await status("grappled", true);
    const i8 = await ctx.engine("issues", { tokenId: mage.id, itemId: dodgeItem._id });
    ctx.log(`8. issues of Dodge while Grappled: ${JSON.stringify(i8)}`);
    ctx.expect((i8 ?? []).some(l => refusal.test(l)), "8. Dodge taken while Grappled: refused with the reason (Speed 0), forceable");
    await status("grappled", false);
    const i8b = await ctx.engine("issues", { tokenId: mage.id, itemId: dodgeItem._id });
    ctx.expect(!(i8b ?? []).some(l => refusal.test(l)), "8. opposite: free to move, no such refusal");

    // 9. Outside the Magicien's turn: Incapacitated, then 0 Hit Points.
    for ( let i = 0; (i < 4) && (await current() === mage.id); i++ ) { await ctx.nextTurn(); await pause(800); }
    ctx.expect(await current() !== mage.id, "9. another creature's turn");
    await redodge();
    await countFeedback();
    await status("incapacitated", true);
    ctx.expect(await waitDodging(false) && !(await budgetDodging()), "9. outside its turn: Incapacitated ends the Dodge");
    await pause(1000);
    const n9 = await feedbacks();
    ctx.expect(n9 === 1, `9. one notice (${n9})`);
    await status("incapacitated", false);
    const hp0 = await ctx.hp(mage);
    ctx.restore(async () => { await ctx.setHp(mage, hp0).catch(() => {}); });
    await redodge();
    await countFeedback();
    await ctx.setHp(mage, 0);
    await pause(1500);
    const down = await state();
    show("9. dropped to 0 Hit Points", down);
    ctx.expect(!(await budgetDodging()), `9. at 0 Hit Points (${down.statuses.includes("unconscious") ? "Unconscious" : "statuses: " + down.statuses.join(", ")}): the Dodge ends`);
    const n9b = await feedbacks();
    ctx.expect(n9b === 0, `9. at 0 Hit Points: no Dodge-loss notice, the fall says enough (${n9b})`);
    await ctx.setHp(mage, hp0);
    // dnd5e may already have taken Unconscious away with the Hit Points: only what is still there.
    await pause(2000);
    const left = (await state()).statuses;
    for ( const st of ["unconscious", "prone"] ) {
      if ( left.includes(st) ) await status(st, false).catch(err => ctx.log(`${st} already gone: ${err.message}`));
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
