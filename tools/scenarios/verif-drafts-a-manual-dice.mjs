/**
 * Draft check A (Discord reply, 2026-12-18): "each player can type in their own dice results — Game Settings, Configure Dice, Manual —
 * and DAS goes on with that result". Foundry's manual fulfillment is a CLIENT setting (`core.diceConfiguration`) read by `Roll#evaluate`
 * through its RollResolver (client/dice/roll.mjs `_evaluate`), and only for a user holding the "Make Manual Rolls" permission
 * (`MANUAL_ROLLS`, default role: Trusted Player; client/dice/roll.mjs `identifyFulfillableTerms`). On the real player client
 * ("claude player", owner of the Mage des refus, `players: true`), "Arène des refus":
 *  0. the player's role and permission as the world has them; their dice set to "Manual Input" (`default: "manual"`);
 *  1. without the permission (if the role lacks it): the Mage's weapon attack — does a RollResolver open, or is the d20 rolled digitally?
 *  2. with the permission granted to the Player role (core permissions setting, put back after): the weapon attack waits for the typed
 *     d20 (17), the attack card carries 17; on a hit the damage waits too (every die typed 3) and the GM applies that total;
 *  3. a saving throw DAS asks the player for (Sacred Flame cast by the GM's Mannequin at the Mage): the player's roll window is
 *     confirmed, a RollResolver opens, the typed d20 (4) is the save's d20.
 * Put back: the player's dice configuration, the permissions, the settings, the Mannequin's and the Mage's HP, the lent spell.
 */
const MODULE_ID = "dnd5e-combat";
const PHB = "dnd-players-handbook.spells";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Player client: waits for a RollResolver, types `values[denomination]` (or `values.default`) in every open field, submits it. */
const RESOLVE = `
  const until = Date.now() + args.wait;
  while ( Date.now() < until ) {
    const open = [...Roll.defaultImplementation.RESOLVERS.values()].filter(r => r.rendered && r.element);
    if ( open.length ) {
      const r = open[0];
      const inputs = [...r.element.querySelectorAll("input:not(:disabled)")];
      const asked = inputs.map(i => i.closest("label")?.dataset.denomination ?? null);
      for ( const i of inputs ) i.value = String(args.values[i.closest("label")?.dataset.denomination] ?? args.values.default);
      const formula = r.roll.formula;
      // As a user does: the form's own "Submit Rolls" button.
      r.element.requestSubmit(r.element.querySelector('button[type="submit"]'));
      for ( let i = 0; (i < 25) && !r.roll._evaluated; i++ ) await new Promise(res => setTimeout(res, 200));
      return { opened: true, formula, asked, evaluated: !!r.roll._evaluated, total: r.roll._evaluated ? r.roll.total : null,
        results: r.roll.dice.map(d => d.results.map(x => x.result)) };
    }
    await new Promise(res => setTimeout(res, 200));
  }
  return { opened: false };`;

export default {
  name: "draft check A — manual dice on a player's client: DAS attack, damage and save wait for the typed result",
  scene: "Arène des refus",
  players: true,

  async run(ctx) {
    const { sceneId } = await ctx.scene();
    const mage = await ctx.token("Mage des refus");
    const dummy = await ctx.token("Mannequin des refus");
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
    const show = x => JSON.stringify(x);
    const hpDummy = await ctx.hp(dummy);
    const hpMage = await ctx.hp(mage);
    ctx.restore(() => ctx.setHp(dummy, hpDummy));
    ctx.restore(() => ctx.setHp(mage, hpMage));
    const { data: mtok } = await ctx.call("get-scene-object", { type: "Token", objectId: mage.id });
    const weapon = ((await ctx.call("get-actor", { actorId: mtok.actorId })).items ?? []).find(i => (i.type === "weapon") && i.system?.equipped
      && Object.values(i.system?.activities ?? {}).some(a => a.type === "attack"));
    if ( !ctx.expect(!!weapon, `the Mage has an equipped weapon (${weapon?.name})`) ) return;
    const weaponUuid = `Actor.${mtok.actorId}.Item.${weapon._id}`;

    // Settings: damage rolled by the author on a hit; questions that could stand in front of the rolls answered by the engine.
    for ( const [key, value] of [["damageFlow", "auto"], ["savageAttackerMode", "auto"], ["heroicInspiration", "off"], ["successAtCost", false]] ) {
      const before = await ctx.engine("setting", { key }).catch(() => null);
      if ( !before || !("now" in before) ) continue;
      ctx.restore(() => ctx.engine("setting", { key, value: before.now }));
      await ctx.engine("setting", { key, value });
    }

    // 0. The player client, its role and permission, its dice set to manual.
    const who = await ctx.asPlayer(`
      const scene = game.scenes.get(args.scene);
      if ( canvas.scene?.id !== scene.id ) { await scene.view(); await new Promise(r => setTimeout(r, 4000)); }
      const item = await fromUuid(args.weapon);
      return { user: game.user.name, gm: game.user.isGM, role: game.user.role, manual: game.user.hasPermission("MANUAL_ROLLS"),
        owner: !!item?.isOwner, dice: foundry.utils.deepClone(game.settings.get("core", "diceConfiguration") ?? {}),
        manualOffered: "manual" in CONFIG.Dice.fulfillment.methods };`, { scene: sceneId, weapon: weaponUuid });
    ctx.log(`player client: ${show(who)}`);
    if ( !ctx.expect(!who.gm && who.owner, "a player client that owns the Mage") ) return;
    ctx.restorePlayer(`await game.settings.set("core", "diceConfiguration", args.dice); return true;`, { dice: who.dice });
    await ctx.asPlayer(`await game.settings.set("core", "diceConfiguration", { ...args.dice, default: "manual" }); return true;`, { dice: who.dice });
    ctx.log(`role ${who.role} (1 = Player, 2 = Trusted): "Make Manual Rolls" ${who.manual ? "granted" : "NOT granted"} by the world`);

    // The player's weapon attack on the Mannequin, launched without waiting (a RollResolver holds the roll until it is answered).
    const launch = () => ctx.asPlayer(`
      canvas.tokens.get(args.dummy)?.setTarget(true, { releaseOthers: true });
      const item = await fromUuid(args.item);
      const activity = item.system.activities.find(a => a.type === "attack");
      window.__verifUse = null;
      activity.use({ "${MODULE_ID}": { confirmed: true, autoReact: "none", cost: "free" } }, { configure: false }, {})
        .then(() => window.__verifUse = "ok").catch(err => window.__verifUse = String(err?.message ?? err));
      return true;`, { item: weaponUuid, dummy: dummy.id });
    /** Dice of a chat message, read by the GM: `[{ formula, total, dice: [{ faces, results }] }]`. */
    const diceOf = id => gm(`const m = game.messages.get(args.id);
      return (m?.rolls ?? []).map(r => ({ formula: r.formula, total: r.total, dice: r.dice.map(d => ({ faces: d.faces, results: d.results.map(x => x.result) })) }));`, { id });
    const waitFor = async (since, test, ms=20000) => {
      let msgs = [];
      for ( const stop = Date.now() + ms; Date.now() < stop; await pause(500) ) {
        msgs = await ctx.messagesSince(since);
        const found = msgs.find(test);
        if ( found ) return found;
      }
      return null;
    };

    // 1. Without the permission (the world as it is), if the role lacks it.
    if ( !who.manual ) {
      await ctx.setHp(dummy, hpDummy);
      const since = await ctx.lastMessageId();
      await launch();
      const resolver = await ctx.asPlayer(RESOLVE, { wait: 6000, values: { d20: 17, default: 3 } });
      const attack = await waitFor(since, m => m.type === "attack", 15000);
      const dice = attack ? await diceOf(attack.id) : null;
      ctx.log(`without "Make Manual Rolls": resolver ${show(resolver)}, attack card ${show(dice)}`);
      ctx.expect(!resolver.opened && !!attack, `without the permission, no roll window asks for the dice: the attack is rolled digitally (resolver ${resolver.opened}, card ${!!attack})`);
      // Let the resolution end (a hit's damage is rolled digitally too) before granting the permission.
      await pause(5000);
      for ( let i = 0; i < 4; i++ ) { const r = await ctx.asPlayer(RESOLVE, { wait: 500, values: { default: 3 } }); if ( !r.opened ) break; }
    }

    // 2. With the permission granted to the Player role.
    const before = await gm(`return foundry.utils.deepClone(game.permissions);`);
    ctx.restore(() => gm(`await game.settings.set("core", "permissions", args.p); return true;`, { p: before }));
    await gm(`const p = foundry.utils.deepClone(game.permissions);
      p.MANUAL_ROLLS = [...new Set([...(p.MANUAL_ROLLS ?? []), CONST.USER_ROLES.PLAYER, CONST.USER_ROLES.TRUSTED, CONST.USER_ROLES.ASSISTANT, CONST.USER_ROLES.GAMEMASTER])];
      await game.settings.set("core", "permissions", p); return true;`);
    await pause(1500);
    const granted = await ctx.asPlayer(`return game.user.hasPermission("MANUAL_ROLLS");`);
    if ( !ctx.expect(granted === true, `the player now holds "Make Manual Rolls" (${granted})`) ) return;

    let hit = null;
    for ( let k = 1; (k <= 3) && !hit; k++ ) {
      await ctx.setHp(dummy, hpDummy);
      const since = await ctx.lastMessageId();
      await launch();
      const asked = await ctx.asPlayer(RESOLVE, { wait: 15000, values: { d20: 17, default: 3 } });
      ctx.expect(asked.opened && asked.asked.includes("d20"), `attack ${k}: the roll waits for the typed d20 (${show(asked)})`);
      if ( !asked.opened ) return;
      const attack = await waitFor(since, m => m.type === "attack");
      const adice = attack ? await diceOf(attack.id) : null;
      const d20 = adice?.[0]?.dice?.find(d => d.faces === 20)?.results ?? [];
      ctx.expect(d20.length && d20.every(v => v === 17), `attack ${k}: the attack card carries the typed 17 (${show(adice)})`);
      // The engine's verdict, then the damage roll on a hit.
      let res = null;
      for ( const stop = Date.now() + 15000; Date.now() < stop; await pause(500) ) {
        res = (await ctx.messagesSince(since)).map(m => m.flags?.[MODULE_ID]?.resolution).filter(Boolean).pop() ?? null;
        if ( res && (res.step !== "attack") && (res.step !== "rolls") ) break;
        if ( res?.targets?.some(t => t.hit !== undefined && t.hit !== null) ) break;
      }
      const target = res?.targets?.[0];
      ctx.log(`attack ${k}: verdict ${show({ step: res?.step, hit: target?.hit, ac: target?.ac, total: res?.attack?.roll?.total })}`);
      if ( !target?.hit ) { await pause(2000); continue; }
      const dmg = await ctx.asPlayer(RESOLVE, { wait: 15000, values: { default: 3 } });
      ctx.expect(dmg.opened, `attack ${k}, hit: the damage roll waits for the typed dice (${show(dmg)})`);
      const card = await waitFor(since, m => m.type === "damage");
      const ddice = card ? await diceOf(card.id) : null;
      const results = (ddice ?? []).flatMap(r => r.dice.flatMap(d => d.results));
      ctx.expect(results.length && results.every(v => v === 3), `attack ${k}: every damage die carries the typed 3 (${show(ddice)})`);
      await pause(2500);
      const after = await ctx.hp(dummy);
      const rolled = (ddice ?? []).reduce((s, r) => s + Math.max(0, Number(r.total) || 0), 0);
      ctx.expect(after === hpDummy - rolled, `attack ${k}: the GM applies the typed damage (${hpDummy} − ${rolled} → ${after})`);
      hit = true;
    }
    ctx.expect(!!hit, "a typed 17 hits the Mannequin (AC 15) within three attacks");

    // 3. A saving throw DAS asks the player for: Sacred Flame (DEX) cast by the GM's Mannequin at the Mage.
    const packs = await ctx.call("list-compendiums", {}).catch(() => null);
    if ( !JSON.stringify(packs ?? "").includes(PHB) ) { ctx.log("Player's Handbook absent: the save part is not applicable"); return; }
    const flame = await ctx.ensureItem(dummy, `Compendium.${PHB}.Item.phbsplSacredFlam`);
    await ctx.setHp(mage, hpMage);
    const since = await ctx.lastMessageId();
    const cast = ctx.use({ tokenId: dummy.id, itemId: flame, activityType: "save", targetTokenIds: [mage.id] }).catch(err => ({ error: err.message }));
    // The player's roll window (DAS opens it on their screen): confirmed with its "Normal" button, then the dice are typed.
    const dialog = await ctx.asPlayer(`
      const Dialog = dnd5e.applications.dice.RollConfigurationDialog;
      for ( const stop = Date.now() + 20000; Date.now() < stop; await new Promise(r => setTimeout(r, 200)) ) {
        const app = [...foundry.applications.instances.values()].find(a => (a instanceof Dialog) && a.rendered);
        if ( !app ) continue;
        const button = app.element.querySelector('button[data-action="normal"]') ?? app.element.querySelector('button[type="submit"]');
        const title = app.title;
        button?.click();
        return { opened: true, title };
      }
      return { opened: false };`);
    const save = await ctx.asPlayer(RESOLVE, { wait: 15000, values: { d20: 4, default: 4 } });
    ctx.log(`save: roll window ${show(dialog)}, resolver ${show(save)}, cast ${show(await Promise.race([cast, pause(100).then(() => "pending")]))}`);
    ctx.expect(save.opened && save.asked.includes("d20"), `the saving throw DAS asks for waits for the typed d20 (${show(save)})`);
    const saveCard = await waitFor(since, m => (m.type === "save") || (m.flags?.dnd5e?.roll?.type === "save"), 20000);
    if ( !saveCard ) ctx.log(`messages since the cast: ${show((await ctx.messagesSince(since)).map(m => ({ type: m.type, author: m.author, flags: m.flags?.dnd5e ?? null })))}`);
    const sdice = saveCard ? await diceOf(saveCard.id) : null;
    const sd20 = sdice?.[0]?.dice?.find(d => d.faces === 20)?.results ?? [];
    ctx.expect(sd20.length && sd20.every(v => v === 4), `the save card carries the typed 4 (${show(sdice)})`);
    await cast;
    await pause(2000);
    for ( let i = 0; i < 3; i++ ) { const r = await ctx.asPlayer(RESOLVE, { wait: 500, values: { default: 3 } }); if ( !r.opened ) break; }
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
