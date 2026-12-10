/**
 * #359: an ally aura carried by a summon (`aura.carrier`) picks its allies from the SUMMONER's side, not from the summoned token's own
 * disposition (user's decision, 2026-12-09). Official case: the Eldritch Cannon of the Tasha module comes out as a Hostile token
 * (prototype disposition -1, `match.disposition: false`), and its Fortified Position went to the enemies standing next to it.
 * A synthetic feature is lent to the Clerc, declared by the item's own flag: `aura: { carrier: "summon", summonedBy, radius: 5,
 * affects: "ally", includeSelf: false, changes: [Resistance to Acid] }`. A synthetic summoned actor (`flags.dnd5e.summon.origin` = that
 * item) is placed as a Hostile token, with the Clerc, the Guerrier (ally) and the Zombi (enemy) each 5 feet from it.
 *  1. Carried aura: the Clerc and the Guerrier resist acid, the Zombi does not; the cannon itself does not (`includeSelf: false`).
 *  2. The same Hostile token, no longer a summon, carrying its own ally aura: allies are judged from its own side, unchanged —
 *     the Zombi resists acid, the Clerc and the Guerrier do not.
 * Restores positions, the item, the actor and its token, the copies.
 */
const IDENTIFIER = "das-test-summon-side-aura";
// Name as a constant: the bench and the reference take the first two-space indented "name:" as the scenario's title.
const ITEM_NAME = "Protective Cannon";
const ACTOR_NAME = "DAS test cannon";
const ACID = [{ key: "system.traits.dr.value", value: "acid", type: "add" }];
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** The summoner's feature: an aura its summon carries, declared in the item's flag. */
const LEND = `
const actor = canvas.scene.tokens.get(args.token).actor;
const old = actor.items.filter(i => i.system?.identifier === args.identifier).map(i => i.id);
if ( old.length ) await actor.deleteEmbeddedDocuments("Item", old);
const aura = { carrier: "summon", summonedBy: args.identifier, radius: 5, units: "ft", affects: "ally", includeSelf: false, changes: args.changes };
const [item] = await actor.createEmbeddedDocuments("Item", [{ name: args.name, type: "feat", img: "icons/weapons/guns/gun-blunderbuss-gold.webp",
  flags: { "dnd5e-combat": { aura } }, system: { identifier: args.identifier, type: { value: "class", subtype: "" } } }]);
return item.uuid;
`;
/** The summon: a world actor whose dnd5e summon flag names the summoner's item, placed as a Hostile token. */
const SUMMON = `
const actor = await Actor.create({ name: args.name, type: "npc", img: "icons/weapons/guns/gun-blunderbuss-gold.webp",
  flags: { dnd5e: { summon: { origin: args.origin } } }, prototypeToken: { disposition: -1, actorLink: false } });
const data = (await actor.getTokenDocument({ x: args.x, y: args.y, elevation: args.z, disposition: -1 })).toObject();
const [token] = await canvas.scene.createEmbeddedDocuments("Token", [data]);
return { actorId: actor.id, tokenId: token.id, disposition: token.disposition };
`;
/** Case 2: the cannon is no longer a summon and carries its own ally aura (an item on its base actor, the token unlinked). */
const UNSUMMON = `
const actor = game.actors.get(args.actorId);
await actor.unsetFlag("dnd5e", "summon");
await actor.createEmbeddedDocuments("Item", [{ name: args.name, type: "feat", img: "icons/weapons/guns/gun-blunderbuss-gold.webp",
  flags: { "dnd5e-combat": { aura: { radius: 5, units: "ft", affects: "ally", includeSelf: false, changes: args.changes } } },
  system: { identifier: args.identifier, type: { value: "monster", subtype: "" } } }]);
return !!canvas.scene.tokens.get(args.tokenId)?.actor?.items.some(i => i.system?.identifier === args.identifier);
`;
const CLEANUP = `
const actor = canvas.scene.tokens.get(args.token)?.actor;
const ids = actor?.items.filter(i => i.system?.identifier === args.identifier).map(i => i.id) ?? [];
if ( ids.length ) await actor.deleteEmbeddedDocuments("Item", ids);
for ( const t of canvas.scene.tokens.filter(t => t.name === args.name) ) await t.delete();
for ( const a of game.actors.filter(a => a.name === args.name) ) await a.delete();
return true;
`;

export default {
  name: "Aura carried by a summon — allies judged from the summoner's side, not the summon's disposition (#359)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const names = ["Clerc", "Guerrier", "Zombi"];
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required: not applicable`); return; }
    const [cleric, fighter, zombie] = await Promise.all(names.map(n => ctx.token(n)));
    const all = [cleric, fighter, zombie];
    const grid = await ctx.gridSize();
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, await ctx.position(t));
    const script = (code, args) => ctx.call("run-script", { code, args }).then(r => r?.result);
    ctx.restore(async () => {
      await script(CLEANUP, { token: cleric.id, identifier: IDENTIFIER, name: ACTOR_NAME }).catch(() => {});
      for ( const t of all ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
      }
      await pause(1500);
      for ( const t of all ) await ctx.removeEffectsFrom(t, IDENTIFIER).catch(() => {});
    });
    const resistsAcid = async id => ((await ctx.call("run-script", {
      code: `return Array.from(canvas.scene.tokens.get(args.t)?.actor?.system?.traits?.dr?.value ?? []);`, args: { t: id } }))?.result ?? []).includes("acid");
    for ( const t of all ) if ( await resistsAcid(t.id) ) { ctx.log(`${t.name} already resists acid: not applicable`); return; }
    const dispositions = await script(`return args.ids.map(id => canvas.scene.tokens.get(id)?.disposition);`, { ids: all.map(t => t.id) });
    ctx.log(`dispositions Clerc/Guerrier/Zombi: ${JSON.stringify(dispositions)}`);
    if ( !ctx.expect((dispositions[0] === 1) && (dispositions[1] === 1) && (dispositions[2] === -1), "Clerc and Guerrier Friendly, Zombi Hostile") ) return;

    // The cannon one square east of the Clerc; the Guerrier east of it, the Zombi south of it: all three 5 feet from the cannon.
    const home = homes.get(cleric.id);
    const z = home.elevation ?? 0;
    await ctx.call("move-token", { tokenId: fighter.id, x: home.x + (2 * grid), y: home.y, elevation: z });
    await ctx.call("move-token", { tokenId: zombie.id, x: home.x + grid, y: home.y + grid, elevation: z });
    await pause(1000);
    const origin = await script(LEND, { token: cleric.id, identifier: IDENTIFIER, name: ITEM_NAME, changes: ACID });
    const cannon = await script(SUMMON, { name: ACTOR_NAME, origin, x: home.x + grid, y: home.y, z });
    ctx.log(`summon: ${JSON.stringify(cannon)}`);
    if ( !ctx.expect(!!cannon?.tokenId && (cannon.disposition === -1), "the summoned cannon is a Hostile token") ) return;
    await pause(3000);

    // 1. The carried aura: the summoner's side.
    const seen1 = { Clerc: await resistsAcid(cleric.id), Guerrier: await resistsAcid(fighter.id), Zombi: await resistsAcid(zombie.id),
      cannon: await resistsAcid(cannon.tokenId) };
    ctx.log(`carried aura (resists acid): ${JSON.stringify(seen1)}`);
    ctx.expect(seen1.Clerc, "carried aura: the Clerc, the summoner, 5 feet from its Hostile cannon, gets it");
    ctx.expect(seen1.Guerrier, "carried aura: the Guerrier, the summoner's ally, gets it");
    ctx.expect(!seen1.Zombi, "carried aura: the Zombi, the summoner's enemy (same side as the cannon's token), does not");
    ctx.expect(!seen1.cannon, "carried aura: the cannon itself does not (includeSelf: false)");

    // 2. A Hostile carrier that is not a summon: its own side, unchanged.
    const own = await script(UNSUMMON, { actorId: cannon.actorId, tokenId: cannon.tokenId, identifier: IDENTIFIER, name: ITEM_NAME, changes: ACID });
    ctx.expect(own === true, "the cannon is no longer a summon and carries its own ally aura");
    await ctx.call("move-token", { tokenId: fighter.id, x: home.x + (2 * grid), y: home.y + grid, elevation: z });   // a move refreshes the auras
    await pause(3000);
    const seen2 = { Clerc: await resistsAcid(cleric.id), Guerrier: await resistsAcid(fighter.id), Zombi: await resistsAcid(zombie.id) };
    ctx.log(`own aura of a Hostile non-summon (resists acid): ${JSON.stringify(seen2)}`);
    ctx.expect(seen2.Zombi, "own aura: the Zombi, on the Hostile carrier's side, gets it");
    ctx.expect(!seen2.Clerc && !seen2.Guerrier, "own aura: the Clerc and the Guerrier, the other side, do not");

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
