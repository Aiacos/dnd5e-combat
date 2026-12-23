/**
 * Fear, a source that changes shape in plain sight. Sylaene (a linked token) frightens the Guerrier, then takes a Wolf's form: dnd5e gives
 * her token the form's actor. She is still there and seen: Disadvantage kept, no save at the end of the Guerrier's turns.
 * A wall between them: not seen any more, no Disadvantage. Then a source that was never placed (a hazard used from an actor with no token): it did not leave the scene, the Disadvantage stays.
 * Then that same sheet with two unlinked copies, one behind the wall: which one frightened cannot be told, the Disadvantage stays.
 * Restored: the form, the concentration, the fight, the Guerrier's place and effects, the areas, the wall, the actor created and its tokens, the lent spell.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const MODULE_ID = "dnd5e-combat";
const WOLF = "Compendium.dnd-monster-manual.actors.mmWolf0000000000";
const FEAR = "Compendium.dnd-players-handbook.spells.Item.phbsplFear000000";

export default {
  name: "Fear, its caster in a Wild Shape in plain sight: Disadvantage kept, no save; a source never placed: Disadvantage kept",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Sylaene", "Guerrier"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Sylaene and Guerrier required: not applicable"); return; }
    await ctx.closeWindowsAfter();
    const [druid, fighter] = await Promise.all(["Sylaene", "Guerrier"].map(n => ctx.token(n)));
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 })).result;
    const grid = await ctx.gridSize();
    const homes = [[druid, await ctx.position(druid)], [fighter, await ctx.position(fighter)]];
    const original = druid.actorId;
    const areas = [];
    let hazard = null, wall = null;
    const unwall = () => gm(`await canvas.scene.walls.get(args.wall)?.delete(); return true;`, { wall });

    const form = () => gm(`return canvas.scene.tokens.get(args.id).actor.id;`, { id: druid.id });
    const until = async test => { for ( let i = 0; i < 12; i++ ) { await pause(1000); if ( test(await form()) ) return true; } return false; };
    const leave = async () => {
      if ( (await form()) === original ) return;
      const itemId = await gm(`return canvas.scene.tokens.get(args.id).actor.items.find(i => i.flags?.["${MODULE_ID}"]?.revertForm)?.id ?? null;`, { id: druid.id });
      if ( itemId ) await ctx.use({ tokenId: druid.id, itemId, activityType: "utility" });
      await until(id => id === original);
    };
    const unfrighten = () => gm(`const actor = canvas.scene.tokens.get(args.id).actor, held = actor.effects.filter(e => ["frightened", "restrained"].some(s => e.statuses.has(s))).map(e => e.id);
      if ( held.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", held); return true;`, { id: fighter.id });
    ctx.restore(async () => {
      await ctx.endCombat();
      await leave().catch(() => {});
      await unwall().catch(() => {});
      await gm(`const twins = canvas.scene.tokens.filter(t => t.actorId === args.hazard).map(t => t.id); if ( twins.length ) await canvas.scene.deleteEmbeddedDocuments("Token", twins);
        await game.actors.get(args.id).endConcentration(); const ids = args.areas.filter(id => canvas.scene.regions.has(id));
        if ( ids.length ) await canvas.scene.deleteEmbeddedDocuments("Region", ids); await game.actors.get(args.hazard)?.delete(); return true;`,
        { id: original, areas, hazard }).catch(() => {});
      await unfrighten().catch(() => {});
      for ( const [token, home] of homes ) await ctx.call("move-token", { tokenId: token.id, ...home }).catch(() => {});
    });
    await unfrighten();
    await ctx.ensureItem(druid, FEAR);

    let usage = null;
    for ( let i = 0; (i < 20) && !usage; i++ ) {
      const box = await ctx.box(fighter);
      const used = await ctx.use({ tokenId: druid.id, identifier: "fear", activityType: "save", consume: false,
        area: { shape: "circle", x: box.x + (box.width / 2), y: box.y + (box.height / 2), radius: grid / 2 } });
      if ( used.regionId ) areas.push(used.regionId);
      const r = await ctx.settle(used.usageMessageId, { timeoutMs: 45000 });
      if ( r.targets.find(t => t.name === "Guerrier")?.save?.success === false ) usage = used.usageMessageId;
    }
    if ( !ctx.expect(!!usage, "Fear: the Guerrier fails a save") ) return;
    await pause(1500);
    // Restrained, the Guerrier cannot flee out of sight at the start of its turn.
    await gm(`await canvas.scene.tokens.get(args.id).actor.toggleStatusEffect("restrained", { active: true }); return true;`, { id: fighter.id });

    const facts = () => gm(`const bearer = canvas.scene.tokens.get(args.fighter), source = canvas.scene.tokens.get(args.druid);
      const rolls = await bearer.actor.rollAbilityCheck({ ability: "str" }, { configure: false }, { create: false });
      return { frightened: bearer.actor.statuses.has("frightened"), check: rolls[0].hasDisadvantage, linked: source.actorLink, polymorphed: source.actor.isPolymorphed,
        sees: game.modules.get("${MODULE_ID}").api.vision.canSee(bearer, source) };`, { fighter: fighter.id, druid: druid.id });
    const before = await facts();
    if ( !ctx.expect(before.frightened && before.linked && before.check && (before.sees === true), `control: Frightened by a linked caster it sees, Disadvantage (${JSON.stringify(before)})`) ) return;

    const used = await ctx.use({ tokenId: druid.id, identifier: "wild-shape", activityType: "transform",
      usageConfig: { transform: { profile: MODULE_ID }, [MODULE_ID]: { wildForm: WOLF } } });
    if ( !ctx.expect(used.used && await until(id => id !== original), "Sylaene takes a Wolf's form") ) return;
    await pause(1500);
    const after = await facts();
    if ( !ctx.expect(after.frightened && after.polymorphed && (after.sees === true), `the Guerrier is still Frightened and sees the Wolf (${JSON.stringify(after)})`) ) return;
    ctx.expect(after.check === true, "in a form, in plain sight: Disadvantage kept on its ability check");

    await ctx.startCombat([fighter, druid]);
    let asked = false;
    for ( let i = 0; (i < 3) && !asked; i++ ) {
      await ctx.nextTurn();
      await pause(2500);
      asked = (await ctx.messagesSince(usage)).some(m => (m.type === "usage") && (m.flags?.[MODULE_ID]?.resave ?? m.flags?.resave));
    }
    ctx.expect(!asked, "in a form, in plain sight: no save at the end of its turns");
    await ctx.endCombat();

    // A long wall across the middle of the line between them.
    const raise = () => gm(`const a = canvas.tokens.get(args.a).center, b = canvas.tokens.get(args.b).center, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const d = Math.hypot(b.x - a.x, b.y - a.y), ux = -(b.y - a.y) / d * args.half, uy = (b.x - a.x) / d * args.half;
      return (await canvas.scene.createEmbeddedDocuments("Wall", [{ c: [mx - ux, my - uy, mx + ux, my + uy].map(Math.round) }]))[0].id;`, { a: fighter.id, b: druid.id, half: 12 * grid });
    wall = await raise();
    await pause(1500);
    const walled = await facts();
    ctx.expect(walled.frightened && (walled.sees === false) && (walled.check === false), `the Wolf behind a wall: not seen, no Disadvantage (${JSON.stringify(walled)})`);
    await unwall();

    // A source with no token anywhere: the card of a real use from its sheet, and the effect it would place.
    await unfrighten();
    hazard = await gm(`return (await Actor.create({ name: "DAS test - hazard", type: "npc", items: [{ name: "DAS test - dread", type: "feat",
      system: { activities: { dasTestDread0000: { _id: "dasTestDread0000", type: "save", save: { ability: ["wis"], dc: { calculation: "", formula: "15" } },
        target: { affects: { type: "creature", count: "1" } } } } } }] })).id;`);
    const placed = await gm(`const activity = game.actors.get(args.hazard).items.contents[0].system.activities.contents[0], since = Date.now();
      canvas.tokens.get(args.fighter).setTarget(true, { releaseOthers: true });
      activity.use({ consume: false }, { configure: false });
      let message = null;
      for ( let i = 0; (i < 40) && !message; i++ ) {
        await new Promise(resolve => setTimeout(resolve, 250));
        message = game.messages.contents.find(m => (m.timestamp >= since) && (m.type === "usage") && (m.speaker.actor === args.hazard));
      }
      canvas.tokens.get(args.fighter).setTarget(false);
      if ( !message ) return null;
      await canvas.scene.tokens.get(args.fighter).actor.createEmbeddedDocuments("ActiveEffect", [{ name: "DAS test - fear", type: "base", img: "icons/svg/terror.svg",
        statuses: ["frightened"], origin: activity.uuid, system: { origin: { activity: activity.uuid, message: message.uuid } } }]);
      return { id: message.id, speaker: message.speaker };`, { hazard, fighter: fighter.id });
    if ( placed ) await ctx.settle(placed.id, { timeoutMs: 30000 }).catch(() => {});   // its save card answered, not left open
    await pause(1000);
    if ( !ctx.expect(!!placed && !placed.speaker.token, `a source never placed: its card names no token (${JSON.stringify(placed)})`) ) return;
    const trapped = await facts();
    ctx.expect(trapped.frightened && (trapped.check === true), `a source never placed: Disadvantage kept (${JSON.stringify(trapped)})`);

    // Two unlinked copies of that sheet: the first where Sylaene stands, behind a wall; the second beside the Guerrier, in plain sight.
    wall = await raise();
    const copies = await gm(`const at = [args.druid, args.fighter].map(id => canvas.scene.tokens.get(id)), ids = [];
      for ( const t of at ) ids.push((await canvas.scene.createEmbeddedDocuments("Token", [{ name: "DAS test - copy", actorId: args.hazard, actorLink: false, x: t.x, y: t.y, width: 1, height: 1 }]))[0].id);
      const actor = canvas.scene.tokens.get(args.fighter).actor, item = game.actors.get(args.hazard).items.contents[0].uuid;
      await actor.deleteEmbeddedDocuments("ActiveEffect", actor.effects.filter(e => e.statuses.has("frightened")).map(e => e.id));
      await actor.createEmbeddedDocuments("ActiveEffect", [{ name: "DAS test - fear", type: "base", img: "icons/svg/terror.svg", statuses: ["frightened"], origin: item, system: { origin: { item } } }]);
      await new Promise(resolve => setTimeout(resolve, 1500));
      const bearer = canvas.scene.tokens.get(args.fighter);
      return ids.map(id => game.modules.get("${MODULE_ID}").api.vision.canSee(bearer, canvas.scene.tokens.get(id)));`, { hazard, fighter: fighter.id, druid: druid.id });
    if ( !ctx.expect((copies[0] === false) && (copies[1] === true), `two unlinked copies: one behind the wall, one in sight (${JSON.stringify(copies)})`) ) return;
    const twins = await facts();
    ctx.expect(twins.frightened && (twins.check === true), `cast from their sheet, which one cannot be told: Disadvantage kept (${JSON.stringify(twins)})`);
  }
};
