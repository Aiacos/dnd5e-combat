/**
 * #455 step 1: the "Attack roll" row of the automatic roll table. Two hidden world switches (Players, NPC) are the DEFAULT of the
 * client settings « Mouse attacks skip the dialog » (`fastAttack`) and « Rolls without dialog » (`quickRolls`). « Arène des refus »,
 * a real player client (`players: true`):
 *  1. Players off: the player client reads both settings off, the GM client both on; nothing is stored in either browser;
 *  2. NPC off, Players on: the other way round;
 *  3. a value the player chose (stored on his client) is kept when the switch goes off;
 *  4. the limit (SET-33): Players off, « Damage and healing » automatic — the player's damage roll still opens dnd5e's dialog,
 *     because « Rolls without dialog » also covers damage.
 * Restored: the switches, « Damage and healing », the player's stored values, the dummy's hit points, the windows left open.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const KEYS = ["fastAttack", "quickRolls"];
const READ = `return Object.fromEntries(args.keys.map(k => { const s = game.settings.settings.get("${MODULE_ID}." + k);
  return [k, { value: game.settings.get("${MODULE_ID}", k), stored: s.id in game.settings.storage.get("client") }]; }));`;

export default {
  name: "automatic roll table — attack switches are the default of the client settings, kept when chosen (#455)",
  scene: "Arène des refus",
  players: true,

  async run(ctx) {
    const mage = await ctx.token("Mage des refus");
    const dummy = await ctx.token("Mannequin des refus");
    const hp0 = await ctx.hp(dummy);
    ctx.restore(() => ctx.setHp(dummy, hp0));
    const { sceneId } = await ctx.scene();
    const { data: mtok } = await ctx.call("get-scene-object", { type: "Token", objectId: mage.id });
    const weapon = ((await ctx.call("get-actor", { actorId: mtok.actorId })).items ?? []).find(i => (i.type === "weapon")
      && i.system?.equipped && Object.values(i.system?.activities ?? {}).some(a => a.type === "attack"));
    if ( !ctx.expect(!!weapon, `the Mage has an equipped weapon (${weapon?.name})`) ) return;
    const weaponUuid = `Actor.${mtok.actorId}.Item.${weapon._id}`;

    const setting = (key, value) => ctx.engine("setting", { key, value });
    const was = {};
    for ( const k of ["autoRollAttackPlayers", "autoRollAttackNpc", "damageFlow", "successAtCost"] ) was[k] = (await setting(k))?.now;
    ctx.restore(async () => { for ( const [k, v] of Object.entries(was) ) await setting(k, v); });
    if ( !ctx.expect((was.autoRollAttackPlayers === true) && (was.autoRollAttackNpc === true), `the switches exist, on by default (${JSON.stringify(was)})`) ) return;
    await setting("successAtCost", false);
    await ctx.asPlayer(`const scene = game.scenes.get(args.scene);
      if ( canvas.scene?.id !== scene.id ) { await scene.view(); await new Promise(r => setTimeout(r, 4000)); } return true;`, { scene: sceneId });
    // The player's own stored values go back as found (stored or not).
    const found = await ctx.asPlayer(READ, { keys: KEYS });
    ctx.restore(() => ctx.asPlayer(`for ( const k of args.keys ) { const s = game.settings.settings.get("${MODULE_ID}." + k);
      if ( args.found[k].stored ) await game.settings.set("${MODULE_ID}", k, args.found[k].value); else game.settings.storage.get("client").removeItem(s.id); }
      return true;`, { keys: KEYS, found }));
    // The bench's GM client carries the user's own stored values: put them aside (a stored value is kept, which is not what is checked here).
    const gmFound = (await ctx.call("run-script", { code: READ, args: { keys: KEYS } }))?.result;
    const gmCode = (code, args) => ctx.call("run-script", { code, args }).then(r => r?.result);
    ctx.restore(() => gmCode(`for ( const k of args.keys ) { const s = game.settings.settings.get("${MODULE_ID}." + k);
      if ( args.found[k].stored ) await game.settings.set("${MODULE_ID}", k, args.found[k].value); else game.settings.storage.get("client").removeItem(s.id); }
      return true;`, { keys: KEYS, found: gmFound }));
    await gmCode(`for ( const k of args.keys ) game.settings.storage.get("client").removeItem("${MODULE_ID}." + k); return true;`, { keys: KEYS });
    const both = async () => ({ gm: (await ctx.call("run-script", { code: READ, args: { keys: KEYS } }))?.result, player: await ctx.asPlayer(READ, { keys: KEYS }) });
    const off = o => KEYS.every(k => o?.[k]?.value === false) && KEYS.every(k => !o[k].stored);
    const on = o => KEYS.every(k => o?.[k]?.value === true) && KEYS.every(k => !o[k].stored);

    // 1–2. The two columns.
    await ctx.asPlayer(`for ( const k of args.keys ) game.settings.storage.get("client").removeItem("${MODULE_ID}." + k); return true;`, { keys: KEYS });
    await setting("autoRollAttackPlayers", false);
    await pause(1500);
    let r = await both();
    ctx.expect(off(r.player) && on(r.gm), `1. Players off: the player reads both off, the GM both on, nothing stored (${JSON.stringify(r)})`);
    await setting("autoRollAttackPlayers", true);
    await setting("autoRollAttackNpc", false);
    await pause(1500);
    r = await both();
    ctx.expect(on(r.player) && off(r.gm), `2. NPC off: the GM reads both off, the player both on, nothing stored (${JSON.stringify(r)})`);
    await setting("autoRollAttackNpc", true);

    // 3. A value the player chose is kept.
    await ctx.asPlayer(`await game.settings.set("${MODULE_ID}", "quickRolls", true); return true;`);
    await setting("autoRollAttackPlayers", false);
    await pause(1500);
    r = await both();
    ctx.expect((r.player.quickRolls.value === true) && r.player.quickRolls.stored && (r.player.fastAttack.value === false), `3. the stored quickRolls is kept, fastAttack follows (${JSON.stringify(r.player)})`);
    await ctx.asPlayer(`game.settings.storage.get("client").removeItem("${MODULE_ID}.quickRolls"); return true;`);
    await pause(500);

    // 4. The dialogs, one per roll: the attack follows the Attack switch of the client's side, the damage only « Damage and healing ».
    // The open dnd5e roll dialog on a client: "damage", "attack" (« Normal » pressed with `click`), or false.
    const WINDOW = `const app = [...foundry.applications.instances.values()].find(a => a.rendered && a.element?.querySelector('button[data-action="normal"]'));
      if ( !app ) return false;
      const kind = (/Damage/.test(app.constructor.name) || app.config?.["${MODULE_ID}"]?.dialog) ? "damage" : "attack";
      if ( args.click ) app.element.querySelector('button[data-action="normal"]')?.click();
      return kind;`;
    const USE = `canvas.tokens.get(args.dummy)?.setTarget(true, { releaseOthers: true });
      const item = await fromUuid(args.item);
      item.system.activities.find(a => a.type === "attack").use({ "${MODULE_ID}": { confirmed: true, autoReact: "none", cost: "free" } }, { configure: false }, {});
      return true;`;
    const by = {
      player: { win: click => ctx.asPlayer(WINDOW, { click }).catch(() => false), use: () => ctx.asPlayer(USE, { item: weaponUuid, dummy: dummy.id }) },
      gm: { win: click => gmCode(WINDOW, { click }).catch(() => false), use: () => gmCode(USE, { item: weaponUuid, dummy: dummy.id }) }
    };
    ctx.restore(async () => { await by.player.win(true); await by.gm.win(true); });
    /** One attack until it hits: which dnd5e dialogs opened (the attack's, the damage's), each pressed « Normal ». */
    const probe = async side => {
      for ( let i = 1; i <= 12; i++ ) {
        await ctx.setHp(dummy, hp0);
        const since = await ctx.lastMessageId();
        await by[side].use();
        const seen = { attack: false, damage: false, hit: false };
        for ( const stop = Date.now() + 25000; Date.now() < stop; await pause(500) ) {
          const res = (await ctx.messagesSince(since)).map(m => m.flags?.[MODULE_ID]?.resolution).filter(Boolean).pop() ?? null;
          if ( res?.step === "missed" ) break;
          const kind = await by[side].win(false);
          if ( kind === "attack" ) { seen.attack = true; await by[side].win(true); continue; }
          if ( kind === "damage" ) { seen.damage = true; seen.hit = true; await by[side].win(true); break; }
          if ( res?.step === "done" ) { seen.hit = true; break; }
        }
        if ( seen.hit ) return seen;
        await pause(1000);
      }
      return null;
    };
    const check = (label, seen, attack, damage) => ctx.expect(!!seen && (seen.attack === attack) && (seen.damage === damage),
      `${label}: attack dialog ${attack ? "opens" : "does not open"}, damage dialog ${damage ? "opens" : "does not open"} (${JSON.stringify(seen)})`);
    const clearStored = () => Promise.all([ctx.asPlayer(`game.settings.storage.get("client").removeItem("${MODULE_ID}.quickRolls"); return true;`),
      gmCode(`game.settings.storage.get("client").removeItem("${MODULE_ID}.quickRolls"); return true;`)]);
    await clearStored();

    // (a) Attack off + Damage on, each side.
    await setting("autoRollAttackPlayers", false); await setting("autoRollAttackNpc", false); await setting("damageFlow", "auto"); await pause(1500);
    check("4a. Attack off, Damage on — player", await probe("player"), true, false);
    check("4a. Attack off, Damage on — GM", await probe("gm"), true, false);
    // (b) Attack on + Damage off (on click for both sides).
    await setting("autoRollAttackPlayers", true); await setting("autoRollAttackNpc", true); await setting("damageFlow", "click"); await pause(1500);
    check("4b. Attack on, Damage off — player", await probe("player"), false, true);
    check("4b. Attack on, Damage off — GM", await probe("gm"), false, true);
    // (c) A stored « Rolls without dialog » off keeps both dialogs, as before the table.
    await setting("damageFlow", "auto"); await pause(1000);
    await ctx.asPlayer(`await game.settings.set("${MODULE_ID}", "quickRolls", false); return true;`);
    await gmCode(`await game.settings.set("${MODULE_ID}", "quickRolls", false); return true;`);
    check("4c. stored quickRolls off, table untouched — player", await probe("player"), true, true);
    check("4c. stored quickRolls off, table untouched — GM", await probe("gm"), true, true);
    await clearStored();
  }
};
