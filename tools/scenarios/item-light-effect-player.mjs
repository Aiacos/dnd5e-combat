/**
 * An item's own light effect wins, from a PLAYER's client (« claude player », `players: true`), « Arène de test »: the Guerrier belongs to
 * the player, who uses a Lamp carrying the GM's light effect. Lit: the player and the GM both see the GM's light; used again: out for both.
 * Then the GM disables the effect: the player's Lamp sheds DAS's light, on both clients; enabled again, the GM's light.
 * Puts back: ownership, hands, lent item.
 */
import { script } from "../lib/faerun-f8.mjs";
import { LAMP, OWN, READ, customise, setDisabled, isOwn, lightBearer, pause, same, show } from "../lib/item-light.mjs";

export default {
  name: "an item's own light effect wins over DAS's light, player side: a customised lamp",
  players: true,

  async run(ctx) {
    const s = await lightBearer(ctx);
    if ( !s ) return;
    const { token, actorId, light, base } = s;
    const lamp = await ctx.ensureItem(token, LAMP, { byUuid: true });
    const mine = await customise(ctx, token, lamp);
    const own = await script(ctx, `const a = game.actors.get(args.id); const u = game.users.getName("claude player");
      if ( !u ) return null;
      const before = a.ownership[u.id] ?? null;
      await a.update({ ownership: { [u.id]: 3 } });
      return { u: u.id, before, scene: canvas.scene.id };`, { id: actorId });
    if ( !ctx.expect(!!own, "the player's account exists") ) return;
    ctx.restore(() => script(ctx, `await game.actors.get(args.id).update(args.before === null ? { ["ownership.-=" + args.u]: null } : { ownership: { [args.u]: args.before } });
      return true;`, { id: actorId, ...own }));
    const who = await ctx.asPlayer(`
      if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene).view(); await new Promise(r => setTimeout(r, 4000)); }
      for ( let i = 0; (i < 40) && !(canvas.tokens.get(args.t)?.actor?.isOwner && canvas.tokens.get(args.t).actor.items.get(args.i)); i++ ) await new Promise(r => setTimeout(r, 250));
      return { gm: game.user.isGM, owner: !!canvas.tokens.get(args.t)?.actor?.isOwner };`, { scene: own.scene, t: token.id, i: lamp });
    if ( !ctx.expect(!who.gm && who.owner, `a player's client owning the Guerrier (${JSON.stringify(who)})`) ) return;
    const use = async () => {
      await ctx.asPlayer(`const a = canvas.tokens.get(args.t).actor.items.get(args.i).system.activities.find(a => a.type === "utility");
        await a.use({}, { configure: false }); return true;`, { t: token.id, i: lamp });
      await pause(3000);
      return { player: await ctx.asPlayer(READ, { t: token.id }), gm: await light() };
    };
    let l = await use();
    ctx.expect(isOwn(l.player) && isOwn(l.gm), `lit by the player: the GM's light on both clients (player ${show(l.player)}; GM ${show(l.gm)}; expected ${show(OWN)})`);
    l = await use();
    ctx.expect(same(l.player, base) && same(l.gm, base), `put out by the player: back to the light of before (player ${show(l.player)}; GM ${show(l.gm)})`);
    const isLamp = l => (l.bright === 15) && (l.dim === 45) && (l.type === "torch") && (l.color !== OWN.color);
    await setDisabled(ctx, token, lamp, mine, true);
    l = await use();
    ctx.expect(isLamp(l.player) && isLamp(l.gm), `the GM's effect disabled: DAS's light on both clients (player ${show(l.player)}; GM ${show(l.gm)})`);
    l = await use();
    ctx.expect(same(l.player, base) && same(l.gm, base), `put out: back to the light of before (player ${show(l.player)}; GM ${show(l.gm)})`);
    await setDisabled(ctx, token, lamp, mine, false);
    l = await use();
    ctx.expect(isOwn(l.player) && isOwn(l.gm), `the GM's effect enabled again: the GM's light on both clients (player ${show(l.player)}; GM ${show(l.gm)})`);
    await use();
  }
};
