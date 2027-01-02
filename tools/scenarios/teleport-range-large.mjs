/**
 * §891: « teleports up to N feet » is the creature's own displacement, whatever its size. The Dire Worg (Huge, 30 ft) and the Blink Dog
 * (Medium, 40 ft) of the Monster Manual, imported and removed at the end: the last space in range has nothing against its distance and the
 * creature goes there; one square more is too far, refused, the creature stays.
 * The Large and Gargantuan sizes, Blink, gridless and hexagonal scenes: tests/teleport-range.test.mjs.
 */
import { pause, setUp } from "../lib/aiacos-review.mjs";

const MM = "dnd-monster-manual.actors";
const PLAYED = [{ id: "mmDireWorg000000", feet: 30, width: 3 }, { id: "mmBlinkDog000000", feet: 40, width: 1 }];

export default {
  name: "§891 — a teleport's range is the creature's own displacement: a Huge creature goes no farther than a Medium one",
  scene: "Arène des refus",

  async run(ctx) {
    const k = await setUp(ctx, ["Mage des refus"]);
    if ( !k ) return;
    const home = await ctx.position(k.tokens[0]), g = k.grid;
    const actors = [];
    ctx.restore(() => k.gm(`const gone = args.actors.filter(id => game.actors.has(id)); if ( gone.length ) await Actor.deleteDocuments(gone); return true;`, { actors }));
    for ( const { id, feet, width } of PLAYED ) {
      const c = await k.gm(`const pack = game.packs.get(args.pack);
        if ( !pack?.index.has(args.id) ) return null;
        const actor = await game.actors.importFromCompendium(pack, args.id, {}, { renderSheet: false });
        const data = await actor.getTokenDocument({ x: args.x, y: args.y, hidden: false });
        const [token] = await canvas.scene.createEmbeddedDocuments("Token", [data.toObject()]);
        const { selfTeleportOf } = await import("/modules/dnd5e-combat/scripts/runtime/movement/teleport.mjs");
        const item = token.actor.items.find(i => i.system.activities?.contents.some(a => selfTeleportOf(a)));
        return { actor: actor.id, id: token.id, name: token.name, width: token.width, item: item?.id ?? null, feet: selfTeleportOf(item?.system.activities.contents.find(a => selfTeleportOf(a)))?.distance ?? null };`,
      { pack: MM, id, x: home.x + (9 * g), y: home.y - (4 * g) });
      if ( !c ) { ctx.log("Monster Manual missing: not applicable"); return; }
      actors.push(c.actor);
      ctx.expect((c.width === width) && (c.feet === feet), `${c.name}: ${c.width} square(s) wide, its teleport goes ${c.feet} ft`);
      const from = await ctx.position(c), last = feet / 5;
      /** What the engine says of the distance of this space, without moving. */
      const tooFar = n => k.gm(`const { selfTeleportOf, teleportIssues } = await import("/modules/dnd5e-combat/scripts/runtime/movement/teleport.mjs");
        const token = canvas.scene.tokens.get(args.id), activity = token.actor.items.get(args.item).system.activities.contents.find(a => selfTeleportOf(a));
        return teleportIssues(activity, token, { x: args.x, y: args.y }).some(i => i.notice === "Retour.TropLoin");`, { id: c.id, item: c.item, x: from.x - (n * g), y: from.y });
      const jump = async n => {
        const r = await ctx.engine("teleport", { tokenId: c.id, itemId: c.item, x: from.x - (n * g), y: from.y }).catch(err => ({ error: err.message }));
        await pause(1500);
        const at = await ctx.position(c);
        return { ...r, squares: (from.x - at.x) / g };
      };
      ctx.expect(await tooFar(last + 1) === true, `${last + 1} squares (${feet + 5} ft): too far`);
      const beyond = await jump(last + 1);
      ctx.expect(!beyond.error && !beyond.accepted && (beyond.squares === 0), `refused, it stays (${beyond.error ?? beyond.squares})`);
      ctx.expect(await tooFar(last) === false, `${last} squares (${feet} ft): in range`);
      const reached = await jump(last);
      ctx.expect(reached.accepted && (reached.squares === last), `it goes there (${reached.error ?? reached.squares} square(s))`);
      await k.gm(`await canvas.scene.deleteEmbeddedDocuments("Token", [args.id]); return true;`, { id: c.id });
    }
    await k.noErrors();
  }
};
