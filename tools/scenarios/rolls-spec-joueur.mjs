/**
 * ROLLS spec (prive/specs/ROLLS.md), the player's side, from a real player client (« claude player », opened by the test bench:
 * `players: true`), owner of the « Magicien » of the « Arène de test ». The Bandit (an NPC, rolled by the GM) is the author.
 *  1. ROL-03: the Bandit's Sacred Flame on the Magicien — the save window opens on the player's client; untouched, it closes at the
 *     end of the combat window delay (`combatWindowSeconds`, fixed at 5) and the roll is made for the player; the save is resolved.
 *  2. ROL-04: Bane on the Magicien and the Zombi — the player closes the window: the Zombi's save is not held; a dnd5e request card
 *     linked to the use (`requestFor`) is posted; the player rolls from it (as dnd5e's button does) and the save is resolved.
 *  3. ROL-07: the Paladin grapples the Magicien — the player's choice window offers Strength and Dexterity with their bonus; the
 *     player picks the worse one and that is the ability rolled; with no answer, the better one is rolled.
 *  4. ROL-120 (V8): a GM request for an Athletics check of the Magicien, `groupRollSeconds` fixed at 5 — untouched, the window rolls
 *     by itself; closed by the player, nothing is rolled and the line waits.
 *  5. ROL-142: a contest declared on a synthetic item of the Bandit (world overlay), the Magicien its target — the target's
 *     Deception is rolled on the player's client; the card shows both totals.
 * Settings fixed and restored; the Magicien's Heroic Inspiration taken off for the scenario (no extra question), items lent removed.
 */
const MODULE_ID = "dnd5e-combat";
const SPELLS = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(r => setTimeout(r, ms));
const CONTEST_ID = "essai-opposition-das";
const CONTEST_ACTIVITY = "essaiOppositio01";
const CONTEST_EFFECT = "essaiOppoEffet01";

/** On the player's client: note every roll window, and what to do with it (`none`: leave it, `close`: close it). */
const WATCH = `
  if ( window.__dasRollHooks ) for ( const [h, id] of window.__dasRollHooks ) Hooks.off(h, id);
  window.__dasRolls = { opened: [], closed: [], choices: [], skills: [] };
  const act = args.action;
  window.__dasRollHooks = [
    ["renderRollConfigurationDialog", Hooks.on("renderRollConfigurationDialog", app => {
      window.__dasRolls.opened.push({ at: Date.now(), title: String(app.title ?? "") });
      if ( act === "close" ) setTimeout(() => app.close(), 500);
    })],
    ["closeRollConfigurationDialog", Hooks.on("closeRollConfigurationDialog", () => window.__dasRolls.closed.push(Date.now()))],
    ["renderDialogV2", Hooks.on("renderDialogV2", app => {
      const buttons = Array.from(app.element?.querySelectorAll?.("button[data-action]") ?? []).map(b => b.dataset.action);
      if ( !buttons.includes("str") || !buttons.includes("dex") ) return;
      const bonus = {};
      for ( const b of app.element.querySelectorAll("button[data-action]") ) {
        const inner = (b.textContent.split("(")[1] ?? "").split(")")[0].replace("−", "-").split(" ").join("");
        if ( inner && ["str", "dex"].includes(b.dataset.action) ) bonus[b.dataset.action] = Number(inner);
      }
      const worse = (bonus.str ?? 0) <= (bonus.dex ?? 0) ? "str" : "dex";
      window.__dasRolls.choices.push({ buttons, bonus, worse });
      if ( args.pick === "worse" ) setTimeout(() => app.element.querySelector('button[data-action="' + worse + '"]')?.click(), 500);
    })],
    ["dnd5e.rollSkill", Hooks.on("dnd5e.rollSkill", (rolls, data) => window.__dasRolls.skills.push({ skill: data?.skill, total: rolls?.[0]?.total }))]
  ];
  return true;`;
const SEEN = "return window.__dasRolls ?? null;";

/** On the GM's client: dnd5e's roll windows from now on (ROL-140). */
const GM_WATCH = `
  if ( window.__dasGmRollHook ) Hooks.off("renderRollConfigurationDialog", window.__dasGmRollHook);
  window.__dasGmRolls = [];
  window.__dasGmRollHook = Hooks.on("renderRollConfigurationDialog", app => window.__dasGmRolls.push(String(app.title ?? "")));
  return true;`;
const GM_UNWATCH = `if ( window.__dasGmRollHook ) Hooks.off("renderRollConfigurationDialog", window.__dasGmRollHook);
  window.__dasGmRollHook = null; return window.__dasGmRolls ?? [];`;

export default {
  name: "rolls spec — the player's side: save window delay, closed window and request card, ability choice, group roll delay, contest (both rolls without a window)",
  players: true,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const need = ["Magicien", "Bandit", "Zombi", "Paladin"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    await ctx.closeWindowsAfter();   // « Rolls in progress », the GM's follow-up window
    const mage = await ctx.token("Magicien");
    const bandit = await ctx.token("Bandit");
    const zombi = await ctx.token("Zombi");
    const paladin = await ctx.token("Paladin");
    const who = await ctx.asPlayer(`return { gm: game.user.isGM, owner: !!game.actors.get(args.actorId)?.isOwner, name: game.user.name };`, { actorId: mage.actorId });
    if ( !ctx.expect(!who.gm && who.owner, `a player client that owns the Magicien (${JSON.stringify(who)})`) ) return;
    const pal = await ctx.asPlayer(`return !!game.actors.get(args.actorId)?.isOwner;`, { actorId: paladin.actorId });
    ctx.log(`the player owns the Paladin: ${pal}`);

    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before })); return r; };
    await setting("combatWindowSeconds", 5);
    await setting("combatWindowUnlimited", false);
    await setting("groupRollSeconds", 5);
    await setting("successAtCost", false);
    await setting("legendaryResistance", "never");
    const actor = await ctx.call("get-actor", { actorId: mage.actorId });
    if ( actor.system?.attributes?.inspiration ) {
      await ctx.call("update-actor", { actorId: mage.actorId, actorData: { "system.attributes.inspiration": false } });
      ctx.restore(() => ctx.call("update-actor", { actorId: mage.actorId, actorData: { "system.attributes.inspiration": true } }));
    }
    ctx.restorePlayer(`if ( window.__dasRollHooks ) for ( const [h, id] of window.__dasRollHooks ) Hooks.off(h, id); return true;`);
    const grid = await ctx.gridSize();
    const homes = [];
    for ( const t of [mage, bandit, zombi, paladin] ) homes.push([t, await ctx.position(t)]);
    ctx.restore(async () => { for ( const [t, p] of homes ) await ctx.call("move-token", { tokenId: t.id, x: p.x, y: p.y }).catch(() => {}); });
    const place = (t, x, y) => ctx.call("move-token", { tokenId: t.id, x, y });
    const m = homes[0][1];
    await place(bandit, m.x + 2 * grid, m.y);
    await place(zombi, m.x + 2 * grid, m.y + grid);
    await place(paladin, m.x - grid, m.y);
    const atWill = { system: { method: "atwill" } };
    const flame = await ctx.ensureItem(bandit, `${SPELLS}phbsplSacredFlam`, atWill);
    const bane = await ctx.ensureItem(bandit, `${SPELLS}phbsplBane000000`, atWill);
    ctx.restore(async () => {
      await ctx.removeEffectsFrom(mage, "bane").catch(() => {});
      await ctx.removeEffectsFrom(zombi, "bane").catch(() => {});
      await ctx.removeStatusEffects(bandit, "concentrating").catch(() => {});
      await ctx.removeStatusEffects(mage, "grappled").catch(() => {});
    });
    const targetOf = (r, t) => r?.targets?.find(x => x.name === t.name) ?? null;
    const part = async (name, fn) => {
      try { await fn(); } catch ( err ) { ctx.expect(false, `${name}: ${err.message}`); }
      await pause(800);
    };

    await part("ROL-03", async () => {
      await ctx.asPlayer(WATCH, { action: "none" });
      const start = Date.now();
      const u = await ctx.use({ tokenId: bandit.id, itemId: flame, targetTokenIds: [mage.id] });
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 60000 });
      const seen = await ctx.asPlayer(SEEN, {});
      const opened = seen?.opened?.[0];
      ctx.expect(!!opened, `ROL-03: the save window opens on ${who.name}'s client (${JSON.stringify(seen?.opened ?? [])})`);
      const held = opened && seen.closed[0] ? (seen.closed[0] - opened.at) / 1000 : null;
      ctx.expect(Number.isFinite(held) && (held >= 4) && (held < 15), `ROL-03: untouched, it closes by itself after the delay (5 s; ${held} s)`);
      const t = targetOf(r, mage);
      ctx.expect(Number.isFinite(t?.save?.total), `ROL-03: the roll is made for the player and the save resolved (${JSON.stringify(t?.save)}, ${Math.round((Date.now() - start) / 1000)} s)`);
    });

    await part("ROL-04", async () => {
      await ctx.asPlayer(WATCH, { action: "close" });
      const since = await ctx.lastMessageId();
      const u = await ctx.use({ tokenId: bandit.id, itemId: bane, activityType: "save", targetTokenIds: [mage.id, zombi.id] });
      let card = null;
      for ( const stop = Date.now() + 20000; !card && (Date.now() < stop); await pause(500) ) {
        card = (await ctx.messagesSince(since)).find(x => x.type === "request" && x.flags?.[MODULE_ID]?.requestFor === u.usageMessageId);
      }
      ctx.expect(!!card, "ROL-04: the player closed the window — a dnd5e request card linked to the use is posted");
      const zSave = (await ctx.messagesSince(since)).some(x => (x.type === "save") && (x.alias === zombi.name || x.speaker?.alias === zombi.name));
      ctx.expect(zSave, "ROL-04: the Zombi's save was rolled without waiting for the player");
      if ( !card ) return;
      const rolled = await ctx.asPlayer(`
        const actor = game.actors.get(args.actorId);
        const data = { flags: { dnd5e: { requestResult: { actorUuid: actor.uuid, requestId: args.card } } } };
        const [roll] = (await actor.rollSavingThrow({ ability: "cha" }, { configure: false }, { data })) ?? [];
        return roll?.total ?? null;`, { actorId: mage.actorId, card: card.id });
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 30000 });
      const t = targetOf(r, mage);
      ctx.expect(Number.isFinite(rolled) && (t?.save?.total === rolled), `ROL-04: rolled from the card (${rolled}), the save is resolved (${JSON.stringify(t?.save)})`);
    });

    await part("ROL-07", async () => {
      await ctx.startCombat([paladin, mage]);
      let unarmed = null;
      for ( const until = Date.now() + 6000; !unarmed && (Date.now() < until); await pause(400) ) {
        unarmed = ((await ctx.call("get-actor", { actorId: paladin.actorId })).items ?? []).find(i => i.flags?.[MODULE_ID]?.basicAction === "unarmed");
      }
      if ( !ctx.expect(!!unarmed, "the Paladin has the engine's unarmed strike") ) return;
      const abilityOf = async save => save?.messageId
        ? (await ctx.call("run-script", { code: `return game.messages.get(${JSON.stringify(save.messageId)})?.system?.ability ?? null;` }))?.result ?? null
        : null;
      const grapple = async pick => {
        await ctx.asPlayer(WATCH, { action: "none", pick });
        const u = await ctx.use({ tokenId: paladin.id, itemId: unarmed._id, activityType: "save", targetTokenIds: [mage.id],
          usageConfig: { [MODULE_ID]: { confirmed: true, choice: "dnd5eCombatGrapl" } } });
        const r = await ctx.settle(u.usageMessageId, { timeoutMs: 60000 });
        await ctx.removeStatusEffects(mage, "grappled").catch(() => {});
        return { r, seen: await ctx.asPlayer(SEEN, {}), ability: await abilityOf(targetOf(r, mage)?.save) };
      };
      const a = await grapple("worse");
      const choice = a.seen?.choices?.[0];
      const shown = !!choice && Number.isFinite(choice.bonus.str) && Number.isFinite(choice.bonus.dex);
      ctx.expect(shown, `ROL-07: the player's window offers Strength and Dexterity, each with its bonus (${JSON.stringify(choice?.bonus)})`);
      if ( !shown ) return;
      const better = choice.worse === "str" ? "dex" : "str";
      ctx.expect(a.ability === choice.worse, `ROL-07: the player's pick, the worse one, is rolled (${choice.worse}: ${a.ability})`);
      const b = await grapple(null);
      ctx.expect(b.ability === better, `ROL-07: no answer — the better ability (${better}: ${b.ability})`);
    });

    await part("ROL-120", async () => {
      const ui = await ctx.asPlayer(`const key = "darsh-dnd-ui.rollWindow"; if ( !game.settings.settings.has(key) ) return null;
        const before = game.settings.get("darsh-dnd-ui", "rollWindow"); await game.settings.set("darsh-dnd-ui", "rollWindow", false); return before;`, {});
      if ( ui !== null ) ctx.restorePlayer(`await game.settings.set("darsh-dnd-ui", "rollWindow", args.v); return true;`, { v: ui });
      ctx.log(`Combat UI's roll window on the player's client: ${ui === null ? "absent" : `switched off for the scenario (was ${ui})`}`);
      const ask = async action => {
        await ctx.asPlayer(WATCH, { action });
        const card = await ctx.engine("groupRoll", { tokenIds: [mage.id], type: "skill", key: "ath", label: "DAS test — rolls spec", wait: false });
        await pause(9000);
        return { state: await ctx.engine("groupRollState", { id: card.id }), seen: await ctx.asPlayer(SEEN, {}), id: card.id };
      };
      const a = await ask("none");
      const dnd5eWindow = (a.seen?.opened?.length ?? 0) > 0;
      ctx.log(`group roll window: ${dnd5eWindow ? "dnd5e's" : "another module's"} (${JSON.stringify(a.seen?.opened)})`);
      ctx.expect(Number.isFinite(a.state?.entries?.[0]?.total), `ROL-120: untouched, the player's window rolls by itself after 5 s (${JSON.stringify(a.state?.entries)})`);
      if ( !dnd5eWindow ) { ctx.log("ROL-120: the window is not dnd5e's on this client: the closed case is not played"); return; }
      const b = await ask("close");
      ctx.expect(!Number.isFinite(b.state?.entries?.[0]?.total) && !b.state?.done, `ROL-120: closed, nothing is rolled and the line waits (${JSON.stringify(b.state?.entries)})`);
    });

    await part("ROL-142", async () => {
      const itemData = { name: "Test: contest", type: "feat", img: "icons/svg/upgrade.svg",
        effects: [{ _id: CONTEST_EFFECT, name: "Test: contest won", img: "icons/svg/upgrade.svg", transfer: false }],
        system: { identifier: CONTEST_ID, activities: { [CONTEST_ACTIVITY]: { _id: CONTEST_ACTIVITY, type: "utility", name: "Contest",
          activation: { type: "action", value: 1 }, effects: [{ _id: CONTEST_EFFECT }], target: { affects: { type: "creature", count: "1" } } } } } };
      await ctx.call("upsert-actor-item", { actorId: bandit.actorId, itemData, match: { path: "system.identifier", value: CONTEST_ID } });
      const lent = await ctx.itemId(bandit.id, CONTEST_ID);
      ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: bandit.actorId, itemId: lent }).catch(() => {}));
      const { before } = await ctx.engine("overrideContent", { identifier: CONTEST_ID,
        entry: { contest: { skill: "ins", against: ["dec"], effect: CONTEST_EFFECT } } });
      ctx.restore(() => ctx.engine("overrideContent", { identifier: CONTEST_ID, entry: before }).catch(() => {}));
      ctx.restore(() => ctx.removeEffectsNamed(mage, /Test: contest/).catch(() => {}));
      await ctx.asPlayer(WATCH, { action: "none" });
      await ctx.call("run-script", { code: GM_WATCH });
      ctx.restore(() => ctx.call("run-script", { code: GM_UNWATCH }).catch(() => {}));
      const since = await ctx.lastMessageId();
      await ctx.use({ tokenId: bandit.id, itemId: lent, targetTokenIds: [mage.id] });
      let card = null;
      for ( const stop = Date.now() + 20000; !card && (Date.now() < stop); await pause(500) ) {
        card = (await ctx.messagesSince(since)).find(x => x.flags?.[MODULE_ID]?.contest);
      }
      const seen = await ctx.asPlayer(SEEN, {});
      const dec = seen?.skills?.find(s => s.skill === "dec");
      ctx.expect(!!dec, `ROL-142: the target's Deception is rolled on ${who.name}'s client (${JSON.stringify(seen?.skills)})`);
      const c = card?.flags?.[MODULE_ID]?.contest;
      ctx.expect(!!c && (c.theirs === dec?.total) && Number.isFinite(c.mine), `ROL-142: the card shows both totals, the target's from the player (${JSON.stringify(c)})`);
      // ROL-140: both rolls without a window — none on the GM's client (the author's), none on the player's (the target's).
      const gmWindows = (await ctx.call("run-script", { code: GM_UNWATCH }))?.result ?? null;
      ctx.expect(Array.isArray(gmWindows) && !gmWindows.length, `ROL-140: the author's roll opens no window on the GM's client (${JSON.stringify(gmWindows)})`);
      ctx.expect(Array.isArray(seen?.opened) && !seen.opened.length, `ROL-140: the target's roll opens no window on the player's client (${JSON.stringify(seen?.opened)})`);
    });

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
