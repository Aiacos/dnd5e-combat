/**
 * Frightened, "you can't willingly move closer to the source of fear", on the PLAYER side (the GM is never held): a real "claude player"
 * client, owner of the Magicien. Sylaene (a linked token) is the source; in a Wolf's form her token carries another actor, and she is still
 * the source: a step towards her opens the refusal window, a step away does not. Control: the same step before she changes shape.
 * The GM is not held. Then the player reverts with dnd5e's own button: the form's sheet stays in the world, and an effect placed by one of
 * its items still names a source that stands there.
 * Then a source used from the sheet of the world, with one unlinked copy on the scene: that copy. Forced ("do it anyway"), the step is taken.
 * The Frightened effects are placed by hand, from an item of each source. Off the bench (no player client), not applicable.
 * Restored: the form, its sheet left behind, the sheet created and its token, Sylaene's ownership, the effect, both places, the pause.
 */
const MODULE_ID = "dnd5e-combat";
const LEGALITY = "dnd5e-combat-legality";
const WOLF = "Compendium.dnd-monster-manual.actors.mmWolf0000000000";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Frightened, its source in a Wild Shape: the player is held when moving closer to the Wolf, not when moving away",
  players: true,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Sylaene"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien and Sylaene required: not applicable"); return; }
    const [mage, druid] = await Promise.all(["Magicien", "Sylaene"].map(n => ctx.token(n)));
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 })).result;
    const homes = [[mage, await ctx.position(mage)], [druid, await ctx.position(druid)]];
    const grid = await ctx.gridSize();
    const original = druid.actorId;
    let shaped = null, ownership = null, sheet = null;
    const who = await ctx.asPlayer(`return { owner: !!game.actors.get(args.id)?.isOwner, gm: game.user.isGM, paused: game.paused };`, { id: mage.actorId });
    if ( !ctx.expect(who?.owner && !who.gm, `a player client owning the Magicien (${JSON.stringify(who)})`) ) return;
    if ( who.paused ) {
      await gm("game.togglePause(false, { broadcast: true }); return true;");
      ctx.restore(() => gm("game.togglePause(true, { broadcast: true }); return true;"));
    }

    const put = (token, at) => gm(`await canvas.scene.tokens.get(args.id).move([{ x: args.x, y: args.y, action: "displace" }], { animate: false, constrainOptions: { ignoreWalls: true, ignoreCost: true } });
      return true;`, { id: token.id, ...at });
    const form = () => gm(`return canvas.scene.tokens.get(args.id).actor.id;`, { id: druid.id });
    const until = async test => { for ( let i = 0; i < 12; i++ ) { await pause(1000); if ( test(await form()) ) return true; } return false; };
    /** Sylaene's owner for the time of the scenario: her form's sheet takes her ownership, and the player can revert it. */
    const lend = () => gm(`const actor = game.actors.get(args.id), was = { ...actor.ownership };
      await actor.update({ ["ownership." + game.users.find(u => !u.isGM && u.active).id]: 3 }); return was;`, { id: original });
    const calm = () => gm(`const actor = canvas.scene.tokens.get(args.id).actor, held = actor.effects.filter(e => e.statuses.has("frightened")).map(e => e.id);
      if ( held.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", held); return true;`, { id: mage.id });
    ctx.restore(async () => {
      await calm().catch(() => {});
      if ( (await form()) !== original ) {
        const itemId = await gm(`return canvas.scene.tokens.get(args.id).actor.items.find(i => i.flags?.["${MODULE_ID}"]?.revertForm)?.id ?? null;`, { id: druid.id });
        if ( itemId ) await ctx.use({ tokenId: druid.id, itemId, activityType: "utility" });
        await until(id => id === original);
      }
      if ( sheet ) await gm(`const ids = canvas.scene.tokens.filter(t => t.actorId === args.id).map(t => t.id); if ( ids.length ) await canvas.scene.deleteEmbeddedDocuments("Token", ids);
        await game.actors.get(args.id)?.delete(); return true;`, { id: sheet }).catch(() => {});
      if ( shaped ) await gm(`await game.actors.get(args.id)?.delete(); return true;`, { id: shaped }).catch(() => {});
      if ( ownership ) await gm(`await game.actors.get(args.id).update({ ownership: args.ownership }, { diff: false, recursive: false }); return true;`, { id: original, ownership }).catch(() => {});
      for ( const [token, home] of homes ) await put(token, home).catch(() => {});
    });
    ctx.restorePlayer(`for ( const app of foundry.applications.instances.values() ) if ( app.element?.classList?.contains("${LEGALITY}") ) await app.close(); return true;`);

    // A straight line of free squares around the Magicien: one behind, four ahead, Sylaene on the last.
    const line = await gm(`const t = canvas.tokens.get(args.id), doc = t.document, g = args.grid;
      const free = (x, y) => !canvas.scene.tokens.some(o => (o !== doc) && (o.id !== args.druid) && (x < o.x + (o.width * g)) && (x + g > o.x) && (y < o.y + (o.height * g)) && (y + g > o.y))
        && !CONFIG.Canvas.polygonBackends.move.testCollision(t.center, { x: x + (g / 2), y: y + (g / 2) }, { type: "move", mode: "any", source: t.movement });
      return [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dy]) => [-1, 1, 2, 3, 4].every(n => free(doc.x + (n * dx * g), doc.y + (n * dy * g)))) ?? null;`,
      { id: mage.id, druid: druid.id, grid });
    if ( !ctx.expect(!!line, "a free line around the Magicien") ) return;
    const home = homes[0][1];
    const square = n => ({ x: home.x + (n * line[0] * grid), y: home.y + (n * line[1] * grid) });
    await put(druid, square(4));
    const frighten = async source => {
      await calm();
      await gm(`const item = game.actors.get(args.source).items.find(i => !i.flags?.["${MODULE_ID}"]?.revertForm).uuid;
        await canvas.scene.tokens.get(args.mage).actor.createEmbeddedDocuments("ActiveEffect", [{ name: "DAS test - fear", type: "base", img: "icons/svg/terror.svg",
          statuses: ["frightened"], origin: item, system: { origin: { item } } }]); return true;`, { mage: mage.id, source });
    };
    await frighten(original);
    ownership = await lend();
    await pause(1500);

    /** The player walks the Magicien to this square: the refusal window's text (answered with `button`), or null; and where he is then. */
    const step = async (n, button="cancel") => {
      const text = await ctx.asPlayer(`canvas.tokens.get(args.id).document.move([{ ...args.to, action: "walk" }]);
        for ( let i = 0; i < 12; i++ ) {
          await new Promise(r => setTimeout(r, 300));
          const app = [...foundry.applications.instances.values()].find(a => a.element?.classList?.contains("${LEGALITY}"));
          if ( !app ) continue;
          const text = app.element.innerText.replace(/\\s+/g, " ").slice(0, 200);
          app.element.querySelector('button[data-action="' + args.button + '"]')?.click();
          return text;
        }
        return null;`, { id: mage.id, to: square(n), button });
      await pause(1200);
      const at = await ctx.position(mage);
      const out = { text, moved: (at.x === square(n).x) && (at.y === square(n).y) };
      await put(mage, home);
      await pause(800);
      return out;
    };

    const near = await step(1);
    if ( !ctx.expect(!!near.text && !near.moved, `control, Sylaene in her own form: one step closer is refused (${JSON.stringify(near)})`) ) return;
    const used = await ctx.use({ tokenId: druid.id, identifier: "wild-shape", activityType: "transform",
      usageConfig: { transform: { profile: MODULE_ID }, [MODULE_ID]: { wildForm: WOLF } } });
    if ( !ctx.expect(used.used && await until(id => id !== original), "Sylaene takes a Wolf's form") ) return;
    shaped = await form();
    await pause(1500);
    const closer = await step(1);
    ctx.expect(!!closer.text && !closer.moved, `in the Wolf's form: one step closer is refused (${JSON.stringify(closer)})`);
    const away = await step(-1);
    ctx.expect(!away.text && away.moved, `opposite: one step away is free (${JSON.stringify(away)})`);
    // Only the windows this step opens: an earlier scenario of the pass may have left a refusal of its own at the GM's client.
    const byGM = await gm(`const refusals = () => [...foundry.applications.instances.values()].filter(a => a.element?.classList?.contains("${LEGALITY}"));
      const known = new Set(refusals().map(a => a.id));
      canvas.scene.tokens.get(args.id).move([{ ...args.to, action: "walk" }]); await new Promise(r => setTimeout(r, 2500));
      const doc = canvas.scene.tokens.get(args.id);
      return { held: refusals().filter(a => !known.has(a.id)).map(a => a.title), before: known.size, moved: (doc.x === args.to.x) && (doc.y === args.to.y) };`, { id: mage.id, to: square(1) });
    ctx.expect(!byGM.held.length && byGM.moved, `the GM takes the same step: never held (${JSON.stringify(byGM)})`);
    await put(mage, home);

    // Reverted by the player, with what dnd5e's own button calls.
    await frighten(shaped);
    await ctx.asPlayer(`await canvas.tokens.get(args.id).actor.revertOriginalForm({ renderSheet: false }); return true;`, { id: druid.id });
    if ( !ctx.expect(await until(id => id === original), "the player reverts Sylaene") ) return;
    await pause(1500);
    const left = await gm(`const actor = game.actors.get(args.shaped), bearer = canvas.scene.tokens.get(args.mage);
      const rolls = await bearer.actor.rollAbilityCheck({ ability: "str" }, { configure: false }, { create: false });
      return { kept: !!actor, polymorphed: actor?.isPolymorphed ?? null, sees: game.modules.get("${MODULE_ID}").api.vision.canSee(bearer, canvas.scene.tokens.get(args.druid)), check: rolls[0].hasDisadvantage };`,
      { shaped, mage: mage.id, druid: druid.id });
    if ( !ctx.expect(left.kept && !left.polymorphed && (left.sees === true), `the form's sheet stays, no longer polymorphed; Sylaene in sight (${JSON.stringify(left)})`) ) return;
    ctx.expect(left.check === true, "frightened by the form, Sylaene back in her own: Disadvantage kept");
    const back = await step(1);
    ctx.expect(!!back.text && !back.moved, `and one step closer is refused (${JSON.stringify(back)})`);

    // A sheet of the world with one unlinked copy, on the free line.
    sheet = await gm(`return (await Actor.create({ name: "DAS test - dread", type: "npc", items: [{ name: "DAS test - dread", type: "feat" }] })).id;`);
    await gm(`await canvas.scene.createEmbeddedDocuments("Token", [{ name: "DAS test - copy", actorId: args.id, actorLink: false, x: args.x, y: args.y, width: 1, height: 1 }]); return true;`, { id: sheet, ...square(3) });
    await frighten(sheet);
    await pause(1500);
    const copy = await step(1);
    ctx.expect(!!copy.text && !copy.moved, `the only unlinked copy of the sheet: one step closer is refused (${JSON.stringify(copy)})`);
    // Last: the engine keeps this answer for 60 s and does not ask again (`forcedMoves`, runtime/movement/move-gate.mjs).
    const forced = await step(1, "go");
    ctx.expect(!!forced.text && forced.moved, `forced by the player: the step is taken (${JSON.stringify(forced)})`);
  }
};
