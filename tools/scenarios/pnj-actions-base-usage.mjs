/**
 * §15.2, issue #420 (draft row TRN-N03): an NPC uses the base actions it was given, world `dnd-6`. Mode "in combat", an unlinked
 * Goblin beside the Wizard, the Goblin first in the order:
 *  1. Dodge: its Action is spent and `dodging` set in its budget;
 *  2. (next round) Shove with the Unarmed Strike's Grapple / Shove, "pushed" chosen in advance: retried until the Wizard fails his
 *     save (8 tries at most), the Wizard is then pushed away;
 *  3. (next round) Ready: the "Ready" window opens on the GM's client; answered, the plan is written in the Goblin's budget;
 *  4. (next rounds) Hide, Help (on the Wizard) and Escape (not grappled): every window that opens is on the GM's client (it is
 *     listed and answered there), nothing is left waiting, no error;
 *  5. (next round) Nimble Escape, a feature that takes the Disengage action, spends its Bonus Action only (not the Action too).
 * Fixes `provideBasicActions` (on) and `npcBasicActions`; puts the Wizard back, removes the Goblin and its imported actor.
 */
const MODULE_ID = "dnd5e-combat";
const GOBLIN = "mmGoblinWarrior0";
const sleep = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "NPC base actions — an NPC Dodges, Shoves, Readies, Hides, Helps and Escapes",

  async run(ctx) {
    const mage = await ctx.token("Magicien");
    for ( const [key, value] of [["provideBasicActions", true], ["npcBasicActions", "combat"]] ) {
      const { before } = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: before }));
    }
    const home = await ctx.position(mage);
    ctx.restore(() => ctx.call("move-token", { tokenId: mage.id, x: home.x, y: home.y }).catch(() => {}));
    const hp0 = await ctx.hp(mage);
    ctx.restore(() => ctx.setHp(mage, hp0));
    ctx.restore(() => ctx.removeStatusEffects(mage, "prone"));
    ctx.restore(() => ctx.removeEffectsNamed(mage, /Goblin/));   // the Help mark names its helper
    const { Goblin: goblin } = await ctx.cast({ Goblin: GOBLIN }, { near: "Magicien", disposition: -1 });
    if ( !goblin ) { ctx.log("Goblin sheet missing (Monster Manual / SRD): not applicable"); return; }

    await ctx.startCombat([goblin, mage]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const combat = await state();
    for ( const [t, value] of [[goblin, 20], [mage, 5]] ) {
      const cb = combat.combatants.find(x => x.tokenId === t.id);
      if ( cb ) await ctx.call("set-initiative", { combatId: ctx.ownCombat, combatantId: cb.id, value });
    }
    const currentId = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    /** The Goblin's turn (a fresh budget): turns go on until it is its turn again. */
    const goblinTurn = async (fresh=true) => {
      if ( fresh ) { await ctx.nextTurn(); await sleep(800); }
      for ( let i = 0; (i < 4) && ((await currentId()) !== goblin.id); i++ ) { await ctx.nextTurn(); await sleep(800); }
      return (await currentId()) === goblin.id;
    };
    /** The Goblin's own items (its token's actor: the token delta), by base action. */
    const items = async () => {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: goblin.id });
      return data.delta?.items ?? [];
    };
    let mine = [];
    for ( const until = Date.now() + 8000; Date.now() < until; await sleep(400) ) {
      mine = await items();
      if ( mine.filter(i => i.flags?.[MODULE_ID]?.basicAction).length >= 10 ) break;
    }
    const kind = k => mine.find(i => i.flags?.[MODULE_ID]?.basicAction === k);
    const unarmed = mine.find(i => i.type === "weapon" && i.system?.identifier === "unarmed-strike");
    if ( !ctx.expect(!!kind("dodge") && !!kind("ready") && !!unarmed, `the Goblin carries its base actions (${mine.filter(i => i.flags?.[MODULE_ID]?.basicAction).length})`) ) return;
    const budget = () => ctx.engine("budget", { tokenId: goblin.id });
    const known = async () => (await ctx.call("list-dialogs", {})).windows.map(w => w.id);
    /** Every window opened on the GM's client since `ids`, answered with its first button; their titles. */
    const answerAll = async (ids, ms=4000) => {
      const seen = [];
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: [...ids, ...seen.map(s => s.id)], waitMs: 1000, details: true }).catch(() => null);
        for ( const d of r?.windows ?? [] ) {
          seen.push({ id: d.id, title: d.title ?? "?" });
          const b = d.buttons?.[0];
          await ctx.call("answer-dialog", { id: d.id, ...(b ? { button: b.action ?? b.label } : {}) }).catch(() => {});
        }
      }
      return seen;
    };

    // 1. Dodge.
    if ( !ctx.expect(await goblinTurn(false), "the Goblin's turn") ) return;
    await ctx.use({ tokenId: goblin.id, itemId: kind("dodge")._id, activityType: "utility" });
    let b = null;
    for ( const until = Date.now() + 6000; Date.now() < until; await sleep(400) ) { b = await budget(); if ( b?.dodging ) break; }
    ctx.expect(b?.dodging === true && b?.action === 0, `Dodge: dodging ${b?.dodging}, Action ${b?.action}`);

    // 2. Shove the Wizard.
    if ( !ctx.expect(await goblinTurn(), "the Goblin's next turn") ) return;
    let pushed = false;
    for ( let i = 0; (i < 8) && !pushed; i++ ) {
      const before = await ctx.position(mage);
      const used = await ctx.use({ tokenId: goblin.id, itemId: unarmed._id, activityType: "save", targetTokenIds: [mage.id],
        usageConfig: { [MODULE_ID]: { confirmed: true, saveChoice: "best", choice: "dnd5eCombatPush0" } } });
      const r = await ctx.settle(used.usageMessageId).catch(() => null);
      const t = r?.targets?.find(x => x.name === mage.name);
      if ( !t ) { ctx.expect(false, "Shove resolved"); break; }
      await sleep(1200);
      if ( t.save?.success !== false ) continue;
      const after = await ctx.position(mage);
      pushed = (after.x !== before.x) || (after.y !== before.y);
      ctx.expect(pushed, `Shove failed by the Wizard (${t.save?.total} vs DC ${r.plan?.save?.dc}): pushed (${before.x},${before.y} → ${after.x},${after.y})`);
      await ctx.call("move-token", { tokenId: mage.id, x: before.x, y: before.y });
    }
    if ( !pushed ) ctx.log("the Wizard made 8 saves in a row: push not seen");

    // 3. Ready: the window on the GM's client.
    if ( !ctx.expect(await goblinTurn(), "the Goblin's next turn") ) return;
    const ids = await known();
    const readyUse = ctx.use({ tokenId: goblin.id, itemId: kind("ready")._id, activityType: "utility" });
    const r3 = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: ids, waitMs: 8000, details: true }).catch(() => null);
    const win = r3?.windows?.[0] ?? null;
    ctx.expect(!!win, `Ready: the window opens on the GM's client (${win?.title ?? "none"})`);
    if ( win ) await ctx.call("answer-dialog", { id: win.id, button: "ready" });
    await readyUse;
    for ( const until = Date.now() + 6000; Date.now() < until; await sleep(400) ) { b = await budget(); if ( b?.readied?.name ) break; }
    ctx.expect(!!b?.readied?.name && b.action === 0, `Ready: plan in the budget (${b?.readied?.name ?? JSON.stringify(b?.readied)}), Action ${b?.action}`);

    // 4. Hide, Help, Escape: whatever window opens is the GM's.
    for ( const [k, extra] of [["hide", {}], ["help", { targetTokenIds: [mage.id] }], ["escape", {}]] ) {
      if ( !ctx.expect(await goblinTurn(), `the Goblin's turn for ${k}`) ) return;
      const before = await known();
      const use = ctx.use({ tokenId: goblin.id, itemId: kind(k)._id, activityType: "utility", ...extra }).catch(err => ({ error: err.message }));
      const seen = await answerAll(before);
      const out = await use;
      ctx.expect(!out?.error, `${k}: used by the GM for the Goblin${out?.error ? ` — ${out.error}` : ""}${seen.length ? ` (windows on the GM's client: ${seen.map(s => s.title).join(", ")})` : " (no window)"}`);
      const left = (await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: before }).catch(() => null))?.windows ?? [];
      ctx.expect(!left.length, `${k}: nothing left waiting${left.length ? ` (${left.map(w => w.title).join(", ")})` : ""}`);
    }

    // 5. A monster feature that "takes the Disengage action" (Nimble Escape, a Bonus Action) beside the engine's Disengage item: the
    //    feature spends its Bonus Action only, the Action stays.
    // The sheet's own items live on the base actor (the token delta holds only what was added): read by identifier.
    const nimble = await ctx.itemId(goblin.id, "nimble-escape").catch(() => null);
    if ( nimble && await goblinTurn() ) {
      const before = await known();
      await ctx.use({ tokenId: goblin.id, itemId: nimble, activityType: "utility" }).catch(() => null);
      let choice = null;
      for ( const stop = Date.now() + 8000; !choice && (Date.now() < stop); ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: before, waitMs: 1000 }).catch(() => null);
        choice = (r?.windows ?? []).find(w => (w.buttons ?? []).some(x => x.action === "disengage")) ?? null;
      }
      if ( choice ) await ctx.call("answer-dialog", { id: choice.id, button: "disengage" });
      await sleep(3000);
      b = await budget();
      ctx.expect(b?.disengaged === true && b?.bonus === 0 && b?.action === 1,
        `Nimble Escape (Disengage) with the Disengage item on the sheet: Bonus Action ${b?.bonus}, Action ${b?.action} (spent once)`);
    } else ctx.log("no Nimble Escape on this Goblin: step 5 not played");

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.join(" | ").slice(0, 300)}` : ""}`);
  }
};
