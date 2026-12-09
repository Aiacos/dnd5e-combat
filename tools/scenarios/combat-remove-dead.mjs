/**
 * 2026-12-09 (PR #340, needed by Combat UI #43): `api.combat.isDead` and `api.combat.removeDead`. On a temporary scene, in initiative:
 * Hero (character, dead), Familiar (NPC owned by a player, dead), Goblin A (NPC at 0 HP), Goblin B (NPC with the dead status, 7 HP),
 * Chief (important NPC at 0 HP: makes death saves), Ogre (alive), and an initiative event. Checks:
 *  1. `isDead` is true for Goblin A and Goblin B only (never the party, the Chief still alive at 0 HP, the Ogre or the event);
 *  2. with the turn on Goblin A, two `removeDead` calls at once both answer 2 and remove exactly Goblin A and Goblin B;
 *  3. every token and actor is still there (the creatures leave the combat, not the scene);
 *  4. the combat still has a current combatant, one that stayed;
 *  5. a second cleanup removes nothing.
 * Put back: the scene, the actors, the combat.
 */
export default {
  name: "dead combatants leave the initiative, tokens kept (api.combat.removeDead)",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;

    const setup = await gm(`
      const TEST = { "dnd5e-combat": { test: true } };
      const player = game.users.find(u => !u.isGM);
      const make = (name, type, hp, extra={}) => Actor.implementation.create({ name, type, img: "icons/svg/mystery-man.svg", flags: TEST,
        system: { attributes: { hp: { value: hp, max: 10 } }, ...(extra.system ?? {}) }, ...(extra.ownership ? { ownership: extra.ownership } : {}) });
      const hero = await make("DAS dead Hero", "character", 0);
      const familiar = await make("DAS dead Familiar", "npc", 0, player ? { ownership: { default: 0, [player.id]: 3 } } : {});
      const ga = await make("DAS dead Goblin A", "npc", 0);
      const gb = await make("DAS dead Goblin B", "npc", 7);
      const chief = await make("DAS dead Chief", "npc", 0, { system: { traits: { important: true } } });
      const ogre = await make("DAS dead Ogre", "npc", 10);
      const actors = [hero, familiar, ga, gb, chief, ogre];
      const scene = await Scene.create({ name: "DAS remove dead (test)", width: 1200, height: 800, padding: 0, grid: { size: 100, distance: 5 },
        tokenVision: false, flags: TEST });
      const tokens = await scene.createEmbeddedDocuments("Token", actors.map((a, i) => ({ name: a.name, actorId: a.id, x: 100 + 100 * i, y: 200 })));
      const of = a => tokens.find(t => t.actorId === a.id);
      await of(hero).actor.toggleStatusEffect("dead", { active: true, overlay: true });
      await of(familiar).actor.toggleStatusEffect("dead", { active: true, overlay: true });
      await of(gb).actor.toggleStatusEffect("dead", { active: true, overlay: true });
      const combat = await Combat.implementation.create({ scene: scene.id, flags: TEST });
      const init = [20, 18, 15, 12, 11, 10];
      await combat.createEmbeddedDocuments("Combatant", actors.map((a, i) => ({ tokenId: of(a).id, sceneId: scene.id, actorId: a.id, initiative: init[i] })));
      const api = game.modules.get("dnd5e-combat").api.combat;
      await api.addEvent({ combat, name: "DAS dead Lair", initiative: 14, rounds: null, key: "das-remove-dead-test" });
      await combat.startCombat();
      return { combat: combat.id, scene: scene.id, actors: actors.map(a => a.id), tokens: tokens.map(t => t.id),
        familiarOwned: !!familiar.hasPlayerOwner };`);
    if ( !ctx.expect(setup?.combat, "test scene, actors and combat ready") ) return;
    ctx.restore(() => gm(`
      await game.combats.get(args.combat)?.delete();
      await game.scenes.get(args.scene)?.delete();
      await Actor.implementation.deleteDocuments(args.actors.filter(id => game.actors.get(id)));
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));
    ctx.expect(setup.familiarOwned, "the Familiar is owned by a player (hasPlayerOwner)");

    // 1. isDead.
    const judged = await gm(`
      const api = game.modules.get("dnd5e-combat").api.combat;
      return Object.fromEntries(game.combats.get(args.combat).combatants.map(c => [c.name, api.isDead(c)]));`, setup);
    const deadNames = Object.entries(judged ?? {}).filter(([, v]) => v).map(([k]) => k).sort();
    ctx.expect(JSON.stringify(deadNames) === JSON.stringify(["DAS dead Goblin A", "DAS dead Goblin B"]),
      `isDead: only Goblin A (0 HP) and Goblin B (dead status) (${JSON.stringify(judged)})`);

    // 2. Turn on Goblin A, two cleanups at once.
    const removed = await gm(`
      const combat = game.combats.get(args.combat);
      const api = game.modules.get("dnd5e-combat").api.combat;
      await combat.update({ turn: combat.turns.findIndex(c => c.name === "DAS dead Goblin A") }, { direction: 0 });
      const counts = await Promise.all([api.removeDead(combat), api.removeDead(combat)]);
      await new Promise(r => setTimeout(r, 500));
      return { counts, left: combat.combatants.map(c => c.name).sort(), current: combat.combatant?.name ?? null,
        tokens: args.tokens.filter(id => game.scenes.get(args.scene)?.tokens.get(id)).length,
        actors: args.actors.filter(id => game.actors.get(id)).length };`, setup);
    ctx.expect(JSON.stringify(removed?.counts) === "[2,2]", `two calls at once both answer 2 (${JSON.stringify(removed?.counts)})`);
    const expected = ["DAS dead Chief", "DAS dead Familiar", "DAS dead Hero", "DAS dead Lair", "DAS dead Ogre"];
    ctx.expect(JSON.stringify(removed?.left) === JSON.stringify(expected),
      `the party, the Chief at 0 HP, the Ogre and the event stay (${JSON.stringify(removed?.left)})`);

    // 3. Tokens and actors kept.
    ctx.expect(removed?.tokens === setup.tokens.length && removed.actors === setup.actors.length,
      `every token and actor kept (${removed?.tokens} tokens, ${removed?.actors} actors)`);

    // 4. A valid current combatant.
    ctx.expect(!!removed?.current && expected.includes(removed.current), `the turn is on a combatant that stayed (${removed?.current})`);

    // 5. Nothing left to remove.
    const again = await gm(`return await game.modules.get("dnd5e-combat").api.combat.removeDead(game.combats.get(args.combat));`, setup);
    ctx.expect(again === 0, `a second cleanup removes nothing (${again})`);
  }
};
