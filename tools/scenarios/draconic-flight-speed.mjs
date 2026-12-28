/**
 * The Fly Speed of the two winged features of a Dragonborn Draconic Sorcerer, and what the token's menu makes of it. Report on Discord:
 * « the character gets the Draconic Flight effect but no Fly Speed, so Take off never shows », while Winged Boots work.
 * A level 14 character is built for the scenario from the installed Player's Handbook (species, class, subclass, the two features), owned
 * by « claude player », on the scene in view.
 *  1. Draconic Flight (the Dragonborn's trait, a Fly Speed equal to the Speed), used by the GM: before, no Fly Speed and no « Take off »;
 *     after, the effect, the Fly Speed, « Take off » in the menu at the GM's client and at the player's. The effect removed: all gone.
 *  2. The same used by the player, who takes off and lands from the menu; Incapacitated: the effect, the Speed and the entry are gone.
 *  3. Dragon Wings (the sorcerer's feature, a fixed Fly Speed), used by the player: the same checks, the effect switched off at the end.
 *  4. The feature as dnd5e's own SRD compendium shipped it before: same name, same ids, but an effect that changes nothing. This is the
 *     report: the effect is there, no Fly Speed, no « Take off ». Replaced by a fresh copy of the Handbook's, it flies.
 * Put back: the characters and their tokens.
 */
const PLAYER = "claude player";
const PHB = "Compendium.dnd-players-handbook";
const FLIGHT = `${PHB}.origins.Item.phbsptDraconicFl`;
const SRD_FLIGHT = "Compendium.dnd5e.origins24.Item.phbsptDraconicFl";
const WINGS = `${PHB}.classes.Item.phbscrDragonWing`;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** The character, its features and its token; `args.old`: Draconic Flight as the SRD shipped it before (no change). */
const BUILD = `
  const copy = async (uuid, extra={}) => {
    const source = await fromUuid(uuid);
    if ( !source ) throw new Error("absent: " + uuid);
    const data = foundry.utils.mergeObject(game.items.fromCompendium(source, { keepId: true }), extra);
    data._id = source.id;
    return data;
  };
  const species = await copy(args.phb + ".origins.Item.phbspDragonborn0");
  const flight = await copy(args.flight);
  if ( args.old ) {
    flight._stats.compendiumSource = args.srd;
    for ( const e of flight.effects ) e.system.changes = [];
  }
  const items = [species, await copy(args.phb + ".classes.Item.phbscrSorcerer00", { system: { levels: 14 } }),
    await copy(args.phb + ".classes.Item.phbscrDraconicSo"), flight, await copy(args.wings)];
  const user = game.users.getName(args.player);
  const actor = await Actor.implementation.create({ name: args.name, type: "character", items,
    system: { details: { race: species._id }, attributes: { hp: { value: 60, max: 60 } } }, ownership: { [user.id]: 3 },
    prototypeToken: { name: args.name, actorLink: true, disposition: 1 }, flags: { "dnd5e-combat": { scenario: "draconic-flight-speed" } } }, { keepEmbeddedIds: true });
  const td = (await actor.getTokenDocument({ x: args.x, y: args.y })).toObject();
  td.level = args.level ?? td.level;
  const [token] = await canvas.scene.createEmbeddedDocuments("Token", [td]);
  return { actorId: actor.id, tokenId: token.id };`;

/** The token as a client sees it (GM or player): its Speeds, its effects, the flight entries of its own menu; `args.run`: that entry is clicked. */
const READ = `
  const token = canvas.tokens.get(args.token);
  if ( !token?.actor ) return { error: "no token" };
  token.control({ releaseOthers: true });
  const entries = game.modules.get("dnd5e-combat").api.ui.tokenMenu(token.document);
  const [off, land] = ["SEnvoler", "Atterrir"].map(k => game.i18n.localize("DND5ECOMBAT.Menu." + k));
  if ( args.run ) await entries.find(e => e.label === (args.run === "land" ? land : off))?.run();
  const speeds = token.actor.system.attributes.movement.speeds;
  return { gm: game.user.isGM, owner: token.document.isOwner, walk: speeds.walk, fly: speeds.fly,
    takeOff: entries.some(e => e.label === off), land: entries.some(e => e.label === land), entries: entries.length,
    effects: [...token.actor.allApplicableEffects()].filter(e => e.active).map(e => e.name),
    mode: token.document._source.movementAction, elevation: token.document._source.elevation };`;

const USE = `const item = canvas.tokens.get(args.token).actor.items.find(i => i.system.identifier === args.identifier);
  const activity = item.system.activities.find(a => a.effects?.length);
  await item.update({ "system.uses.spent": 0 });
  await activity.use({ "dnd5e-combat": { confirmed: true, autoReact: "none" } }, { configure: false }, {});
  return true;`;

/** The wings put away: the effects this feature gave are removed (or switched off when they live on the item). */
const RETRACT = `const actor = canvas.tokens.get(args.token).actor;
  const item = actor.items.find(i => i.system.identifier === args.identifier);
  const names = new Set(item.effects.map(e => e.name));
  await actor.deleteEmbeddedDocuments("ActiveEffect", actor.effects.filter(e => names.has(e.name)).map(e => e.id));
  for ( const e of item.effects ) if ( e.transfer && !e.disabled ) await e.update({ disabled: true });
  return true;`;

export default {
  name: "Draconic Flight and Dragon Wings — the Fly Speed and « Take off », GM and player; an SRD copy without the Speed",
  players: true,

  async run(ctx) {
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    const { sceneId } = await ctx.scene();
    const size = await ctx.gridSize();
    const mage = await ctx.position(await ctx.token("Magicien"));
    const actors = [];
    ctx.restore(() => ctx.engine("diagnosticForget", { actors }));
    ctx.restore(() => gm(`const ids = canvas.scene.tokens.filter(t => args.actors.includes(t.actorId)).map(t => t.id);
      if ( ids.length ) await canvas.scene.deleteEmbeddedDocuments("Token", ids); return true;`, { actors }));
    const build = async (name, old, dx) => {
      const made = await gm(BUILD, { name, old, phb: PHB, flight: FLIGHT, srd: SRD_FLIGHT, wings: WINGS, player: PLAYER, x: mage.x + (dx * size), y: mage.y - (5 * size), level: mage.level });
      if ( made?.actorId ) actors.push(made.actorId);
      return made;
    };
    const hero = await build("Winged Sorcerer (scenario)", false, 0);
    if ( !ctx.expect(!!hero?.tokenId, "a level 14 Dragonborn Draconic Sorcerer, from the installed Player's Handbook") ) return;

    const readers = { GM: (args={}) => gm(READ, args), player: (args={}) => ctx.asPlayer(READ, args) };
    const line = s => `Speed ${s?.walk}, Fly Speed ${s?.fly}, Take off ${s?.takeOff ? "offered" : "absent"}, effects: ${s?.effects?.join(", ") || "none"}${s?.error ? ` (${s.error})` : ""}`;
    /** Both clients until `test` holds, 8 s at most each. */
    const check = async (token, test, label) => {
      for ( const [who, read] of Object.entries(readers) ) {
        let s;
        for ( let i = 0; i < 16; i++ ) { s = await read({ token }); if ( test(s) ) break; await pause(500); }
        ctx.expect(test(s), `${label}, ${who}: ${line(s)}`);
      }
    };
    let ready = null;
    for ( let i = 0; (i < 12) && !ready?.owner; i++ ) {
      await pause(1000);
      ready = await ctx.asPlayer(`if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene).view(); await new Promise(r => setTimeout(r, 4000)); } ${READ}`, { scene: sceneId, token: hero.tokenId });
    }
    if ( !ctx.expect(ready?.owner && !ready.gm, "the player owns the character") ) return;

    const grounded = s => (s?.walk === 30) && (s.fly === 0) && !s.takeOff && (s.entries > 0);
    const winged = (name, fly) => s => (s?.fly === fly) && s.takeOff && s.effects.includes(name);
    const gone = name => s => grounded(s) && !s.effects.includes(name);
    const flight = { token: hero.tokenId, identifier: "draconic-flight" }, wings = { token: hero.tokenId, identifier: "dragon-wings" };

    // 1. Draconic Flight, the GM.
    await check(hero.tokenId, grounded, "nothing used");
    await gm(USE, flight);
    await check(hero.tokenId, winged("Draconic Flight", 30), "Draconic Flight used by the GM");
    await gm(RETRACT, flight);
    await check(hero.tokenId, gone("Draconic Flight"), "wings retracted");

    // 2. Draconic Flight, the player; up and down from the menu; Incapacitated.
    await ctx.asPlayer(USE, flight);
    await check(hero.tokenId, winged("Draconic Flight", 30), "Draconic Flight used by the player");
    const until = async test => { let s; for ( let i = 0; i < 20; i++ ) { s = await readers.GM({ token: hero.tokenId }); if ( test(s) ) break; await pause(400); } return s; };
    await readers.player({ token: hero.tokenId, run: "off" });
    let s = await until(s => (s.mode === "fly") && (s.elevation === 5));
    ctx.expect((s.mode === "fly") && (s.elevation === 5), `the player takes off from the menu: ${s.mode}, ${s.elevation} ft`);
    await readers.player({ token: hero.tokenId, run: "land" });
    s = await until(s => (s.mode === "walk") && (s.elevation === 0));
    ctx.expect((s.mode === "walk") && (s.elevation === 0), `then lands: ${s.mode}, ${s.elevation} ft`);
    await ctx.call("set-status", { tokenId: hero.tokenId, statusId: "incapacitated", active: true });
    await check(hero.tokenId, s => (s?.fly === 0) && !s.takeOff && !s.effects.includes("Draconic Flight"), "Incapacitated");
    await ctx.call("set-status", { tokenId: hero.tokenId, statusId: "incapacitated", active: false });
    await check(hero.tokenId, gone("Draconic Flight"), "no longer Incapacitated, the wings do not come back");

    // 3. Dragon Wings, the player.
    await ctx.asPlayer(USE, wings);
    await check(hero.tokenId, winged("Winged", 60), "Dragon Wings used by the player");
    await gm(RETRACT, wings);
    await check(hero.tokenId, gone("Winged"), "Dragon Wings dismissed");

    // 4. The SRD's former copy: the report, then a fresh copy.
    const old = await build("Older Sorcerer (scenario)", true, 2);
    const older = { token: old.tokenId, identifier: "draconic-flight" };
    await gm(USE, older);
    await check(old.tokenId, s => (s?.fly === 0) && !s.takeOff && (s.entries > 0) && s.effects.includes("Draconic Flight"), "the SRD's former copy: the effect, no Fly Speed");
    await gm(RETRACT, older);
    await gm(`const actor = canvas.tokens.get(args.token).actor;
      await actor.items.find(i => i.system.identifier === args.identifier).delete();
      await actor.createEmbeddedDocuments("Item", [game.items.fromCompendium(await fromUuid(args.fresh))]); return true;`, { ...older, fresh: FLIGHT });
    await gm(USE, older);
    await check(old.tokenId, winged("Draconic Flight", 30), "a fresh copy of the Handbook's instead");
  }
};
