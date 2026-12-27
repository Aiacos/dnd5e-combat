/**
 * TRN-161 (owner, 2026-12-27): an object — here a « Trap »-type NPC, a token with the engine's object flag — never enters a combat.
 * On a temporary scene, with test actors, a player's client connected:
 *  1. the combat launch: the goblin is in a list and in the window, the trap in none;
 *  2. Foundry's Token HUD, its real combat button: on the trap, nothing is added, no empty combat is made and the reason is told; on the
 *     goblin with the trap selected too, the goblin alone enters;
 *  3. Foundry's `createCombatants` and a direct creation: refused for the trap; the public launch adds the goblin, not the trap;
 *  4. the player's client: their own object refused with the reason, their character accepted;
 *  5. the explicit option (`api.combat.allowObject()`) lets the trap in, and the HUD takes it out again;
 *  6. contrary: an initiative event (no token) still enters, and a piloted weapon summoned during the combat still joins it after its
 *     caster (§16.15).
 *  7. contrary (owner, same day): that weapon, on the scene before a launch, is in its lists and its window, and `createCombatants` adds it
 *     without the option.
 *  8. in Theatre of the mind, where the engine's other listeners rest: the Token HUD and `createCombatants` still refuse the trap.
 * Everything created is deleted; the viewed scene is restored. Not applicable while a combat is viewed.
 */
const CORE = "dnd5e-combat";

/** Runs `gesture` and gives the refusals told on this client, once the gathering delay is over. */
const TOLD = `
  const refusal = names => game.i18n.format("DND5ECOMBAT.Lancement.PasUneCreature", { names });
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const telling = async gesture => {
    const told = [], notify = ui.notifications.notify;
    ui.notifications.notify = function(text, ...rest) { told.push(String(text)); return notify.call(this, text, ...rest); };
    try { await gesture(); await wait(1500); } finally { ui.notifications.notify = notify; }
    return told;
  };
  const inCombat = () => game.combats.filter(c => !args.known.includes(c.id)).map(c => c.combatants.map(x => x.name).sort());`;

const HUD = `
  ${TOLD}
  const scene = canvas.scene, doc = scene.tokens.get(args.token);
  canvas.tokens.releaseAll();
  for ( const id of args.selected ) canvas.tokens.get(id).control({ releaseOthers: false });
  const told = await telling(async () => {
    canvas.hud.token.bind(doc.object);
    for ( let i = 0; i < 40 && !canvas.hud.token.element?.querySelector('[data-action="combat"]'); i++ ) await wait(100);
    canvas.hud.token.element.querySelector('[data-action="combat"]').click();
  });
  canvas.hud.token.close();
  return { told, expected: refusal(args.name), combats: inCombat() };`;

export default {
  name: "an object (trap) is never a combatant, a piloted weapon is: launch, Token HUD, createCombatants, explicit option (TRN-161)",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => {
      const r = await ctx.call("run-script", { code, args, waitMs: 30000 });
      if ( r?.result === undefined ) throw new Error(`script: ${JSON.stringify(r).slice(0, 300)}`);
      return r.result;
    };
    if ( await gm(`return !!game.combats.viewed;`) ) { ctx.log("a combat is already viewed: not applicable"); return; }
    const s = await gm(`
      const previous = canvas.scene?.id ?? null, known = game.combats.map(c => c.id);
      const owner = game.users.find(u => u.active && !u.isGM);
      const scene = await Scene.create({ name: "DAS objects out of combat (test)", width: 2000, height: 1500, padding: 0, grid: { size: 100, distance: 5 },
        tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, navigation: true });
      // Viewed before the tokens are made: a token takes the level of the scene on screen.
      await scene.view();
      for ( let i = 0; i < 40 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      const own = owner ? { default: 0, [owner.id]: 3 } : { default: 0 };
      const hp = { attributes: { hp: { value: 10, max: 10 } } };
      const make = data => Actor.implementation.create(data);
      const hero = await make({ name: "TRN-161 hero", type: "character", ownership: own, system: { attributes: { hp: { value: 10 } } },
        items: [{ name: "Test weapon spell", type: "spell", system: { identifier: "spiritual-weapon", level: 2 } }] });
      const goblin = await make({ name: "TRN-161 goblin", type: "npc", system: hp });
      const trap = await make({ name: "TRN-161 trap", type: "npc", system: { ...hp, details: { type: { value: "custom", custom: "Trap" } } } });
      const object = await make({ name: "TRN-161 object", type: "npc", ownership: own, system: hp });
      const weapon = await make({ name: "TRN-161 weapon", type: "npc", ownership: own, system: hp, flags: { dnd5e: { summon: { origin: hero.items.contents[0].uuid } } } });
      const place = async (a, x, more={}) => (await scene.createEmbeddedDocuments("Token", [{ ...(await a.getTokenDocument({ x, y: 500 })).toObject(), ...more }]))[0].id;
      return { previous, known, scene: scene.id, owner: owner?.id ?? null, actors: [hero, goblin, trap, object, weapon].map(a => a.id), weapon: weapon.id,
        hero: await place(hero, 400, { actorLink: true, disposition: 1 }), goblin: await place(goblin, 700, { disposition: -1 }),
        trap: await place(trap, 1000, { disposition: -1 }), object: await place(object, 1300, { disposition: 1, flags: { "${CORE}": { object: true } } }) };`);
    ctx.restore(() => gm(`
      await foundry.applications.instances.get("das-combat-launch")?.close();
      for ( const c of game.combats.filter(c => !args.known.includes(c.id)) ) await c.delete();
      await game.modules.get("${CORE}").api.combatLaunch.cancel();
      if ( game.paused ) game.togglePause(false, { broadcast: true });
      if ( args.previous ) await game.scenes.get(args.previous)?.view();
      await game.scenes.get(args.scene)?.delete();
      for ( const id of args.actors ) await game.actors.get(id)?.delete();
      return true;`, s));
    ctx.expect(!!s.owner, "a player is connected");
    const clear = () => gm(`for ( const c of game.combats.filter(c => !args.known.includes(c.id)) ) await c.delete(); return true;`, s);
    const same = (got, wanted) => JSON.stringify(got) === JSON.stringify(wanted);

    // 1. The launch: lists and window.
    const lists = await gm(`
      const api = game.modules.get("${CORE}").api.combatLaunch, l = api.candidates();
      const listed = [...l.players, ...l.seen, ...l.rest].map(e => e.id);
      await api.open();
      await new Promise(r => setTimeout(r, 1500));
      const app = foundry.applications.instances.get("das-combat-launch");
      const tiles = [...(app?.element.querySelectorAll(".das-launch__tile") ?? [])].map(t => t.dataset.uuid.split(".").pop());
      await app?.close();
      return { listed, tiles };`, s);
    ctx.log(`launch: ${JSON.stringify(lists)}`);
    for ( const [where, ids] of Object.entries(lists) ) {
      ctx.expect(ids.includes(s.goblin) && ids.includes(s.hero), `launch, ${where}: the goblin and the character are there`);
      ctx.expect(!ids.includes(s.trap) && !ids.includes(s.object), `launch, ${where}: neither the trap nor the object`);
    }

    // 2. Foundry's Token HUD.
    let r = await gm(HUD, { ...s, token: s.trap, selected: [s.trap], name: "TRN-161 trap" });
    ctx.log(`HUD, trap: ${JSON.stringify(r)}`);
    ctx.expect(same(r.combats, []), "HUD on the trap: nothing added, no empty combat left");
    ctx.expect(r.told.filter(t => t === r.expected).length === 1, "HUD on the trap: the reason is told once");
    r = await gm(HUD, { ...s, token: s.goblin, selected: [s.goblin, s.trap], name: "TRN-161 trap" });
    ctx.log(`HUD, goblin and trap: ${JSON.stringify(r)}`);
    ctx.expect(same(r.combats, [["TRN-161 goblin"]]), "HUD on the goblin with the trap selected: the goblin alone enters");
    ctx.expect(r.told.includes(r.expected), "HUD on both: the reason is told for the trap");

    // 3. createCombatants, a direct creation, the public launch.
    await clear();
    r = await gm(`${TOLD}
      const scene = canvas.scene, trap = scene.tokens.get(args.trap);
      let made, direct;
      const told = await telling(async () => {
        made = await TokenDocument.implementation.createCombatants([trap, scene.tokens.get(args.goblin)]);
        direct = await game.combats.viewed.createEmbeddedDocuments("Combatant", [{ tokenId: trap.id, sceneId: scene.id, actorId: trap.actorId }]);
      });
      return { made: made.map(c => c.name), direct: direct.length, told, expected: refusal("TRN-161 trap"), combats: inCombat() };`, s);
    ctx.log(`createCombatants: ${JSON.stringify(r)}`);
    ctx.expect(same(r.made, ["TRN-161 goblin"]) && (r.direct === 0) && same(r.combats, [["TRN-161 goblin"]]),
      "createCombatants and a direct creation: the goblin enters, the trap is refused");
    ctx.expect(r.told.includes(r.expected), "createCombatants: the reason is told");
    await clear();
    r = await gm(`${TOLD}
      const scene = canvas.scene;
      await game.modules.get("${CORE}").api.combatLaunch.launch({ participants: [args.trap, args.goblin].map(id => ({ uuid: scene.tokens.get(id).uuid })) });
      await wait(3000);
      return inCombat();`, s);
    ctx.expect(same(r, [["TRN-161 goblin"]]), `the public launch given both adds the goblin alone (${JSON.stringify(r)})`);

    // 4. The player's side: a combat is running.
    r = await ctx.asPlayer(`${TOLD}
      for ( let i = 0; i < 100 && !game.scenes.has(args.scene); i++ ) await wait(100);   // a client opened a moment ago may not hold it yet
      if ( canvas.scene?.id !== args.scene ) await game.scenes.get(args.scene).view();
      for ( let i = 0; i < 100 && !(canvas.ready && (canvas.scene?.id === args.scene)); i++ ) await wait(100);
      const add = id => TokenDocument.implementation.createCombatants([canvas.scene.tokens.get(id)], { combat: game.combats.find(c => !args.known.includes(c.id)) });
      let object, hero;
      const told = await telling(async () => { object = await add(args.object); hero = await add(args.hero); });
      return { object: object.length, hero: hero.length, told, expected: refusal("TRN-161 object") };`, s);
    ctx.log(`player: ${JSON.stringify(r)}`);
    ctx.expect((r.object === 0) && r.told.includes(r.expected), "player: their own object is refused, with the reason");
    ctx.expect(r.hero === 1, "player: their character enters");

    // 5. The explicit option, then the HUD takes it out.
    r = await gm(`const t = canvas.scene.tokens.get(args.trap), api = game.modules.get("${CORE}").api;
      const made = await game.combats.viewed.createEmbeddedDocuments("Combatant", [{ tokenId: t.id, sceneId: t.parent.id, actorId: t.actorId }], api.combat.allowObject());
      return made.length;`, s);
    ctx.expect(r === 1, "the explicit option lets the trap in");
    r = await gm(HUD, { ...s, token: s.trap, selected: [s.trap], name: "TRN-161 trap" });
    ctx.expect(!r.combats.flat().includes("TRN-161 trap") && !r.told.includes(r.expected), "HUD: the trap already there is taken out, no refusal");

    // 6. Contraries: an event, a piloted weapon.
    r = await gm(`
      const combat = game.combats.viewed, scene = canvas.scene, api = game.modules.get("${CORE}").api;
      const event = await api.combat.addEvent({ combat, name: "TRN-161 event", key: "trn156" });
      const weapon = game.actors.get(args.weapon);
      const [token] = await scene.createEmbeddedDocuments("Token", [{ ...(await weapon.getTokenDocument({ x: 400, y: 700 })).toObject(), actorLink: false }]);
      const joined = () => combat.combatants.find(c => c.tokenId === token.id);
      for ( let i = 0; i < 50 && !(joined() && token.flags["${CORE}"]?.object); i++ ) await new Promise(r => setTimeout(r, 100));
      return { token: token.id, started: combat.started, event: !!event && combat.combatants.has(event.id), object: token.flags["${CORE}"]?.object === true, joined: !!joined() };`, s);
    ctx.log(`contraries: ${JSON.stringify(r)}`);
    ctx.expect(r.event, "contrary: an initiative event still enters");
    ctx.expect(r.started && r.object && r.joined, "contrary: a piloted weapon summoned in the combat still joins it");

    // 7. The same weapon, there before a launch.
    await clear();
    r = await gm(`${TOLD}
      const api = game.modules.get("${CORE}").api.combatLaunch, t = canvas.scene.tokens.get(args.piloted), l = api.candidates();
      const listed = [...l.players, ...l.seen, ...l.rest].find(e => e.id === t.id);
      await api.open();
      await wait(1500);
      const app = foundry.applications.instances.get("das-combat-launch");
      const tile = !!app?.element.querySelector('.das-launch__tile[data-uuid="' + t.uuid + '"]');
      await app?.close();
      let made;
      const told = await telling(async () => { made = await TokenDocument.implementation.createCombatants([t]); });
      return { object: t.flags["${CORE}"]?.object === true, summon: listed?.summon ?? null, tile, made: made.length, told };`, { ...s, piloted: r.token });
    ctx.log(`piloted before the launch: ${JSON.stringify(r)}`);
    ctx.expect(r.object && (r.summon === "after") && r.tile, "a piloted weapon placed before the launch is listed, and shown in the window");
    ctx.expect((r.made === 1) && !r.told.length, "createCombatants adds the piloted weapon without the option, nothing refused");

    // 8. Theatre of the mind.
    await clear();
    const theater = await ctx.engine("setting", { key: "theaterOfMind" });
    ctx.restore(() => ctx.engine("setting", { key: "theaterOfMind", value: theater.before ?? false }));
    await ctx.engine("setting", { key: "theaterOfMind", value: true });
    r = await gm(HUD, { ...s, token: s.trap, selected: [s.trap], name: "TRN-161 trap" });
    ctx.expect(same(r.combats, []) && r.told.includes(r.expected), `theatre, HUD on the trap: nothing added, no empty combat, the reason told (${JSON.stringify(r)})`);
    r = await gm(`${TOLD}
      const scene = canvas.scene, active = game.modules.get("${CORE}").api.theater.active();
      const made = await TokenDocument.implementation.createCombatants([args.trap, args.goblin].map(id => scene.tokens.get(id)));
      return { active, made: made.map(c => c.name) };`, s);
    ctx.expect(r.active && same(r.made, ["TRN-161 goblin"]), `theatre, createCombatants: the goblin enters, the trap does not (${JSON.stringify(r)})`);
  }
};
