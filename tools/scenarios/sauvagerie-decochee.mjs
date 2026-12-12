/**
 * Savage Attacker, "ask" mode: the box UNTICKED in the "On hit" window, then "Strike" (Discord, Slagmoth, 2026-11-30 — "the damage
 * dice are rolled twice even when I untick Savage Attacker on this hit"). World `dnd-6`, the Fighter (the feat lent if missing) against a
 * 300 HP Bandit next to him, greatsword hits. A real player client ("claude player", made owner of the Fighter for the scenario).
 *  1. out of combat, GM client: every hit asks (by design); unticked + Strike → no Savage Attacker; ticked → Savage Attacker;
 *  2. in combat, GM client: first hit unticked + Strike → none, asked again on the second hit, ticked → applied; third: no question;
 *  3. in combat, player client: same as 2, the window answered in the player's page;
 *  4. out of combat, player client: unticked + Strike → none;
 *  5. dnd5e's own Damage button on the attack card after an unticked hit (GM out of combat, GM and player in combat): in "ask" mode, no
 *     Savage Attacker — the roll carries no answer and the window decides (it used to be applied: the reported bug).
 * Restores the setting, the feat, the ownership, positions, HP.
 */
const MODULE_ID = "dnd5e-combat";
const HIT_TITLE = /Au toucher|On hit/i;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "sauvagerie-decochee — Savage Attacker unticked in the On hit window (GM and player, in and out of combat)",
  players: true,

  async run(ctx) {
    const { tokens, sceneId } = await ctx.scene();
    const need = ["Guerrier", "Bandit"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    const fighter = await ctx.token("Guerrier");
    const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const homes = new Map();
    for ( const t of [fighter, bandit] ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });
    const f0 = homes.get(fighter.id).pos;

    const { data: bdata } = await ctx.call("get-scene-object", { type: "Token", objectId: bandit.id });
    const max0 = bdata.delta?.system?.attributes?.hp?.max ?? null;
    ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id,
      data: max0 === null ? { "delta.system.attributes.hp.-=max": null } : { "delta.system.attributes.hp.max": max0 } }).catch(() => {}));
    const tough = () => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id, data: { "delta.system.attributes.hp.max": 300, "delta.system.attributes.hp.value": 300 } });
    const remettre = async () => {
      for ( const [id, h] of homes ) {
        await ctx.call("move-token", { tokenId: id, x: h.pos.x, y: h.pos.y, elevation: h.pos.elevation ?? 0 }).catch(() => {});
        if ( id !== bandit.id ) await ctx.setHp(tokens.find(x => x.id === id), h.hp);
      }
    };
    ctx.restore(remettre);
    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before })); return r; };

    const actor = await ctx.call("get-actor", { actorId: fighter.actorId });
    if ( !(actor.items ?? []).some(i => ["savage-attacker", "soldier-feature"].includes(i.system?.identifier)) ) {
      const made = await ctx.call("upsert-actor-item", { actorId: fighter.actorId,
        itemData: { name: "Savage Attacker (test)", type: "feat", system: { identifier: "savage-attacker" } }, match: { path: "name", value: "Savage Attacker (test)" } });
      const id = made?.item?._id ?? made?._id ?? made?.itemId ?? null;
      ctx.restore(() => (id ? ctx.call("remove-embedded-item", { documentType: "Actor", id: fighter.actorId, itemId: id }).catch(() => {}) : null));
    }
    const clearFlag = () => ctx.call("update-actor", { actorId: fighter.actorId, actorData: { [`flags.${MODULE_ID}.-=savageAttacker`]: null } }).catch(() => {});
    await clearFlag();
    ctx.restore(clearFlag);
    const sword = await ctx.itemId(fighter.id, "greatsword");
    if ( !ctx.expect(!!sword, "the Fighter has his greatsword") ) return;
    const swordUuid = `Actor.${fighter.actorId}.Item.${sword}`;

    // The player client owns the Fighter for the scenario.
    const who = await ctx.asPlayer(`
      const scene = game.scenes.get(args.scene);
      if ( canvas.scene?.id !== scene.id ) { await scene.view(); await new Promise(r => setTimeout(r, 4000)); }
      return { id: game.user.id, name: game.user.name, gm: game.user.isGM };`, { scene: sceneId });
    if ( !ctx.expect(!who.gm, `a player client (${who.name})`) ) return;
    const own0 = actor.ownership?.[who.id] ?? null;
    await ctx.call("update-actor", { actorId: fighter.actorId, actorData: { [`ownership.${who.id}`]: 3 } });
    ctx.restore(() => ctx.call("update-actor", { actorId: fighter.actorId,
      actorData: own0 === null ? { [`ownership.-=${who.id}`]: null } : { [`ownership.${who.id}`]: own0 } }).catch(() => {}));
    await pause(1500);
    await ctx.asPlayer(`window.__dasErreurs = []; if ( !window.__dasEcoute ) { window.__dasEcoute = true;
      window.addEventListener("error", e => window.__dasErreurs.push(String(e.message)));
      window.addEventListener("unhandledrejection", e => window.__dasErreurs.push(String(e.reason?.message ?? e.reason))); } return true;`);

    const part = async (name, fn) => {
      try { await fn(); } catch ( err ) { ctx.expect(false, `${name}: ${err.message}`); }
      if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
      await clearFlag();
      await remettre();
      await pause(1000);
      const errors = await ctx.clientErrors();
      ctx.expect(!errors.length, `${name}: no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
    };

    // The "On hit" window on the GM client: `answer` "untick" (box unticked, Strike), "tick" (box ticked, Strike), null (none expected).
    const known = async () => (await ctx.call("list-dialogs", {})).windows.map(w => w.id);
    const gmDialog = async (ids, waitMs) => {
      for ( const until = Date.now() + waitMs; Date.now() < until; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: ids, waitMs: 2000 }).catch(() => null);
        const d = (r?.windows ?? []).find(w => HIT_TITLE.test(w.title ?? ""));
        if ( d ) return d;
      }
      return null;
    };
    // The same window in the player's page: the box set, then the Strike button clicked, as a player does.
    const playerDialog = (answer, waitMs) => ctx.asPlayer(`
      const re = /Au toucher|On hit/i;
      for ( const until = Date.now() + args.waitMs; Date.now() < until; await new Promise(r => setTimeout(r, 300)) ) {
        const app = [...foundry.applications.instances.values()].find(a => re.test(a.title ?? a.options?.window?.title ?? "") && a.element);
        if ( !app ) continue;
        const box = app.element.querySelector('input[name="savage"]');
        if ( box && args.answer ) box.checked = args.answer === "tick";
        app.element.querySelector('button[data-action="strike"]')?.click();
        return { title: app.title, box: !!box };
      }
      return null;`, { answer, waitMs });

    const attack = async (answer, { player=false }={}) => {
      const since = await ctx.lastMessageId();
      const ids = await known();
      let usage = null;
      if ( player ) {
        const r = await ctx.asPlayer(`
          try {
            canvas.tokens.get(args.target)?.setTarget(true, { releaseOthers: true });
            const item = await fromUuid(args.item);
            const activity = item.system.activities.find(a => a.type === "attack");
            const r = await activity.use({ "${MODULE_ID}": { confirmed: true, autoReact: "none", cost: "free" } }, { configure: false }, {});
            return { message: r?.message?.id ?? null };
          } catch(err) { return { error: String(err?.stack ?? err).slice(0, 600) }; }`, { item: swordUuid, target: bandit.id });
        if ( r?.error ) throw new Error(`player use: ${r.error}`);
        usage = r?.message ?? null;
      }
      else usage = (await ctx.use({ tokenId: fighter.id, itemId: sword, activityType: "attack", targetTokenIds: [bandit.id],
        usageConfig: { [MODULE_ID]: { confirmed: true, cost: "free" } } })).usageMessageId;
      let hit = null;
      let dialog = null;
      for ( const until = Date.now() + 20000; usage && (Date.now() < until); await pause(400) ) {
        const res = await ctx.resolution(usage);
        const t = res?.targets?.find(x => x.name === bandit.name);
        if ( (t?.hit === false) || ["missed", "undone"].includes(res?.step) ) { hit = false; break; }
        if ( t?.hit === true ) {
          hit = true;
          if ( player ) dialog = await playerDialog(answer, answer ? 8000 : 3000);
          else {
            dialog = await gmDialog(ids, answer ? 8000 : 3000);
            if ( dialog ) await ctx.call("answer-dialog", { id: dialog.id, fields: { savage: answer === "tick" }, button: "strike" });
          }
          break;
        }
      }
      if ( usage ) await ctx.settle(usage, { timeoutMs: 45000 }).catch(() => null);
      await pause(1500);
      const damage = (await ctx.messagesSince(since)).find(m => m.type === "damage");
      const formula = damage?.rolls?.[0]?.formula ?? damage?.formula ?? "";
      return { hit, dialog, usage, savage: (damage?.flags?.[MODULE_ID]?.savageAttacker === true) || /kh/.test(formula), formula, author: damage?.author ?? null };
    };
    // dnd5e's own "Damage" button on the attack card (left on the card unless "One row per target" is on), clicked after the engine
    // rolled: the roll carries no answer from the "On hit" window.
    const cardButton = async (usage, { player=false }={}) => {
      const since = await ctx.lastMessageId();
      // The click's own path (dnd5e's chat card listener → `Activity#onChatAction` with the button as target): the chat log may not
      // have the card rendered on a client whose sidebar is closed.
      const code = `
        const message = game.messages.get(args.id);
        const activity = message?.getAssociatedActivity?.();
        if ( !activity ) return { clicked: false };
        const button = document.createElement("button");
        button.dataset.action = "rollDamage";
        activity.onChatAction(new PointerEvent("click"), button, message);
        // dnd5e's damage dialog, if this client shows one: its Normal button.
        for ( let i = 0; i < 20; i++ ) {
          await new Promise(r => setTimeout(r, 250));
          const app = [...foundry.applications.instances.values()].find(a => a.element?.querySelector('button[data-action="normal"]'));
          if ( app ) { app.element.querySelector('button[data-action="normal"]').click(); return { clicked: true, dialog: true }; }
        }
        return { clicked: true, dialog: false };`;
      const r = player ? await ctx.asPlayer(code, { id: usage })
        : (await ctx.call("run-script", { code, args: { id: usage }, waitMs: 15000 }))?.result;
      let damage = null;
      for ( const until = Date.now() + 10000; !damage && (Date.now() < until); await pause(500) ) {
        damage = (await ctx.messagesSince(since)).find(m => m.type === "damage") ?? null;
      }
      const formula = damage?.rolls?.[0]?.formula ?? damage?.formula ?? "";
      const out = { clicked: !!r?.clicked, rolled: !!damage, savage: (damage?.flags?.[MODULE_ID]?.savageAttacker === true) || /kh/.test(formula), formula };
      ctx.log(`card button: ${JSON.stringify(out)}`);
      return out;
    };
    const hitUntil = async (answer, options) => {
      for ( let n = 0; n < 20; n++ ) { const a = await attack(answer, options); if ( a.hit ) { ctx.log(JSON.stringify(a)); return a; } }
      return null;
    };
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const fight = async () => {
      await ctx.startCombat([fighter, bandit]);
      const combat = await state();
      for ( const [t, v] of [[fighter, 20], [bandit, 5]] ) {
        await ctx.call("set-initiative", { combatantId: combat.combatants.find(x => x.tokenId === t.id).id, value: v, combatId: ctx.ownCombat });
      }
      for ( let i = 0; (i < 3) && ((await current()) !== fighter.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }).catch(() => ctx.nextTurn()); await pause(1500); }
      return (await current()) === fighter.id;
    };
    const setup = async () => {
      await tough();
      await ctx.call("move-token", { tokenId: bandit.id, x: f0.x + grid, y: f0.y, elevation: 0 });
      await pause(600);
    };

    await setting("savageAttackerMode", "ask");

    await part("out of combat, GM: unticked then ticked", async () => {
      await setup();
      const off = await hitUntil("untick");
      if ( !ctx.expect(!!off, "first hit (20 tries at most)") ) return;
      ctx.expect(!!off.dialog, "out of combat: the question opens");
      ctx.expect(!off.savage, `unticked + Strike: no Savage Attacker (${off.formula})`);
      const on = await hitUntil("tick");
      if ( !ctx.expect(!!on, "second hit (20 tries at most)") ) return;
      ctx.expect(!!on.dialog && on.savage, `ticked: Savage Attacker (${on.formula})`);
      const again = await hitUntil("untick");
      if ( !ctx.expect(!!again, "third hit (20 tries at most)") ) return;
      ctx.expect(!!again.dialog && !again.savage, `out of combat, asked again, unticked: none (${again.formula})`);
      const card = await cardButton(again.usage);
      if ( ctx.expect(card.clicked && card.rolled, "the card's Damage button rolls again") ) {
        ctx.expect(!card.savage, `"ask" mode, card's Damage button after an unticked hit: no Savage Attacker (${card.formula})`);
      }
    });

    for ( const player of [false, true] ) {
      const who = player ? "player" : "GM";
      await part(`in combat, ${who}: unticked, then the card's Damage button`, async () => {
        await setup();
        if ( !ctx.expect(await fight(), "combat: the Fighter's turn") ) return;
        const kept = await hitUntil("untick", { player });
        if ( !ctx.expect(!!kept, "hit (20 tries at most)") ) return;
        ctx.expect(!kept.savage, `${who}, unticked + Strike: no Savage Attacker (${kept.formula})`);
        const card = await cardButton(kept.usage, { player });
        if ( ctx.expect(card.clicked && card.rolled, `${who}: the card's Damage button rolls again`) ) {
          ctx.expect(!card.savage, `${who}, in combat, card's Damage button after an unticked hit: no Savage Attacker (${card.formula})`);
        }
      });
    }

    for ( const player of [false, true] ) {
      const who = player ? "player" : "GM";
      await part(`in combat, ${who}: unticked, then ticked, then nothing`, async () => {
        await setup();
        if ( !ctx.expect(await fight(), "combat: the Fighter's turn") ) return;
        const kept = await hitUntil("untick", { player });
        if ( !ctx.expect(!!kept, "first hit (20 tries at most)") ) return;
        ctx.expect(!!kept.dialog, `${who}: the question opens`);
        ctx.expect(!kept.savage, `${who}, unticked + Strike: no Savage Attacker (${kept.formula})`);
        const taken = await hitUntil("tick", { player });
        if ( !ctx.expect(!!taken, "second hit (20 tries at most)") ) return;
        ctx.expect(!!taken.dialog && taken.savage, `${who}, second hit: asked again and applied (${taken.formula})`);
        const third = await hitUntil(null, { player });
        if ( !ctx.expect(!!third, "third hit (20 tries at most)") ) return;
        ctx.expect(!third.dialog && !third.savage, `${who}, third hit of the turn: no question, no Savage Attacker (${third.formula})`);
      });
    }

    await part("out of combat, player: unticked", async () => {
      await setup();
      const off = await hitUntil("untick", { player: true });
      if ( !ctx.expect(!!off, "hit (20 tries at most)") ) return;
      ctx.expect(!!off.dialog && !off.savage, `player, out of combat, unticked + Strike: no Savage Attacker (${off.formula})`);
    });

    const errors = await ctx.asPlayer(`return (window.__dasErreurs ?? []).slice(-10);`);
    ctx.expect(!errors.length, `no error in the player console (${JSON.stringify(errors)})`);
  }
};
