/**
 * §889: on a sheet translated by Babele, the rules read in a monster feature's English text still hold. FRENCH CLIENT ONLY (bench: LANGUE=fr);
 * otherwise not applicable. « Arène des refus », creatures imported from their compendium as a GM does (Babele and dnd5e at work):
 *  - Hunter Shark, Bite (its condition is translated, the English kept): no Advantage on an unhurt target, Advantage on a hurt one;
 *  - Dire Worg, Warp Step (its target and range are translated, no English kept): recognized as a teleport that takes one creature along,
 *    3 squares accepted, 8 squares (35 ft between the two spaces, range 30 ft) refused.
 * All of the features concerned: tests/french-monster-rules.test.mjs.
 */
import { setUp } from "../lib/aiacos-review.mjs";

const MM = "dnd-monster-manual.actors";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "§889 — on a French sheet, a monster's Advantage by its condition and a teleport that quotes its target",
  scene: "Arène des refus",

  async run(ctx) {
    const k = await setUp(ctx, ["Mage des refus", "Mannequin des refus"], { settings: { reactionPrompts: "off" } });
    if ( !k ) return;
    const [mage, dummy] = k.tokens;
    if ( (await k.gm(`return game.i18n.lang;`)) !== "fr" ) { ctx.log("French client required (LANGUE=fr): not applicable"); return; }
    const home = await ctx.position(mage), g = k.grid;
    const actors = [];
    ctx.restore(() => k.gm(`const gone = args.actors.filter(id => game.actors.has(id)); if ( gone.length ) await Actor.deleteDocuments(gone); return true;`, { actors }));
    const bring = async (id, identifier, cols, rows) => {
      const c = await k.gm(`const pack = game.packs.get(args.pack);
        if ( !pack?.index.has(args.id) ) return null;
        const actor = await game.actors.importFromCompendium(pack, args.id, {}, { renderSheet: false });
        const data = await actor.getTokenDocument({ x: args.x, y: args.y, hidden: false });
        const [token] = await canvas.scene.createEmbeddedDocuments("Token", [data.toObject()]);
        const { contentOf, identifierOf } = await import("/modules/dnd5e-combat/scripts/adapter/content/content.mjs");
        const item = token.actor.items.find(i => identifierOf(i).id === args.identifier);
        const activity = item?.system.activities.contents[0];
        const entry = item ? contentOf(item).entry : null;
        return { actor: actor.id, id: token.id, name: token.name, actorId: token.actorId, item: item?.id ?? null, itemName: item?.name ?? null,
          condition: activity?.activation?.condition ?? "", special: activity?.target?.affects?.special ?? "",
          teleport: entry?.teleport ?? null, moments: (entry?.triggers ?? []).map(t => t.on) };`,
      { pack: MM, id, identifier, x: home.x + (cols * g), y: home.y + (rows * g) });
      if ( c?.actor ) actors.push(c.actor);
      return c;
    };

    const shark = await bring("mmHunterShark000", "bite", 8, -4);
    if ( !shark ) { ctx.log("Monster Manual missing: not applicable"); return; }
    ctx.expect(/Avantage/i.test(shark.condition), `${shark.name}, « ${shark.itemName} »: the sheet is translated (« ${shark.condition} »)`);
    ctx.expect(shark.moments.includes("preAttackRoll"), `its Advantage is read all the same (${shark.moments.join(", ") || "nothing"})`);
    // The Mannequin in contact, east of the shark (a Large creature).
    await k.put(dummy, home.x + (10 * g), home.y - (4 * g));
    await k.fight([shark, dummy]);
    const max = await k.gm(`const hp = canvas.scene.tokens.get(args.id).actor.system.attributes.hp; return hp.effectiveMax ?? hp.max;`, { id: dummy.id });
    const bite = async hp => {
      await ctx.setHp(dummy, hp);
      await pause(600);
      const known = await k.gm(`return game.messages.contents.map(m => m.id);`);
      const u = await k.use(shark, shark.item, null, [dummy], {}, { wait: 1200 });
      return k.gm(`const m = game.messages.contents.filter(m => !args.known.includes(m.id)).reverse().find(m => (m.type === "attack") && (m.speaker.token === args.id));
        return { made: !!m?.rolls?.[0], advantage: m?.rolls?.[0]?.hasAdvantage ?? null, formula: m?.rolls?.[0]?.formula ?? null, error: args.error };`, { known, id: shark.id, error: u.error ?? null });
    };
    const unhurt = await bite(max);
    ctx.expect(unhurt.made && (unhurt.advantage === false), `a target at full Hit Points: a plain roll (${JSON.stringify(unhurt)})`);
    const hurt = await bite(max - 1);
    ctx.expect(hurt.made && (hurt.advantage === true), `a target that lost 1 Hit Point: Advantage (${JSON.stringify(hurt)})`);
    await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
    ctx.ownCombat = null;

    await k.gm(`await canvas.scene.deleteEmbeddedDocuments("Token", [args.id]); return true;`, { id: shark.id });
    const worg = await bring("mmDireWorg000000", "warp-step", 8, -4);
    ctx.expect(/rayon/i.test(worg.special), `${worg.name}, « ${worg.itemName} »: the sheet is translated (« ${worg.special} »)`);
    ctx.expect(worg.teleport?.passengers?.count === 1, `it is a teleport that takes one creature along (${JSON.stringify(worg.teleport)})`);
    const from = await ctx.position(worg);
    const go = { x: from.x - (3 * g), y: from.y };
    const near = await ctx.engine("teleport", { tokenId: worg.id, itemId: worg.item, ...go }).catch(err => ({ error: err.message }));
    await pause(1500);
    const at = await ctx.position(worg);
    ctx.expect(near?.accepted && (at.x === go.x) && (at.y === go.y), `3 squares (15 ft): it teleports (${near?.error ?? `${(at.x - from.x) / g} square(s)`})`);
    // The Core counts between the nearest squares of the two spaces: for a Large creature, 7 squares away is still 30 ft.
    const far = await ctx.engine("teleport", { tokenId: worg.id, itemId: worg.item, x: at.x + (8 * g), y: at.y }).catch(err => ({ error: err.message }));
    await pause(1000);
    const still = await ctx.position(worg);
    ctx.expect(!far?.error && !far?.accepted && (still.x === at.x), `8 squares (35 ft between the two spaces, range 30 ft): refused, it stays (${far?.error ?? JSON.stringify(far?.accepted ?? null)})`);
    await k.noErrors();
  }
};
