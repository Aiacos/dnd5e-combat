/**
 * Heroes of Faerun F2, Spellfire Flare (`spellfire-flare`), « Arène de test »: the Ensorceleur is lent the spell.
 *  - Cover: the Guerrier interposed (half cover from a creature) and the cover conditions set by hand (three-quarters, total) on the Zombi.
 *    With the spell the cover that counts is none for half and three-quarters, and still total for total cover; the contrary: an
 *    ordinary spell attack (Fire Bolt) keeps the half cover.
 *  - Rays: cast at slot 3, three attack rolls (one per slot level), each its own card; at slot 1, one.
 */
import { coveringCell } from "./abri.mjs";
import { lend } from "../lib/arcana.mjs";

const HOF = id => `Compendium.dnd-heroes-faerun.options.Item.${id}`;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const COVER = ["coverHalf", "coverThreeQuarters", "coverTotal", "coverNone"];

export default {
  name: "faerun F2 — Spellfire Flare: half and three-quarters cover ignored, total cover not, one ray per slot level",

  async run(ctx) {
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.options");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun absent: not applicable"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Ensorceleur", "Zombi", "Guerrier", "Bandit"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Ensorceleur, Zombi, Guerrier, Bandit required: not applicable"); return; }
    const sorc = await ctx.token("Ensorceleur");
    const zombi = await ctx.token("Zombi");
    const guerrier = await ctx.token("Guerrier");
    const bandit = await ctx.token("Bandit");
    const flare = (await lend(ctx, sorc, HOF("hofSpellfireFlar"))).itemId;
    const bolt = await ctx.itemId(sorc.id, "fire-bolt");
    for ( const t of [zombi, bandit] ) { const v = await ctx.hp(t); ctx.restore(() => ctx.setHp(t, v)); }
    const home = { x: guerrier.x, y: guerrier.y };
    ctx.restore(() => ctx.call("move-token", { tokenId: guerrier.id, x: home.x, y: home.y }).catch(() => {}));
    const statuses = async () => (await ctx.call("run-script", { code: `return [...(canvas.scene.tokens.get("${zombi.id}").actor.statuses ?? [])];` }))?.result ?? [];
    const put = async (statusId, active=true) => { await ctx.call("set-status", { tokenId: zombi.id, statusId, active }); await pause(500); };
    const clear = async () => { for ( const id of (await statuses()).filter(x => COVER.includes(x)) ) await put(id, false).catch(() => {}); };
    ctx.restore(clear);
    await clear();
    const degree = async itemId => (await ctx.engine("cover", { attackerId: sorc.id, targetId: zombi.id, itemId, effective: true }))?.degree ?? "none";

    const cell = coveringCell({ sorc, zombi, guerrier, tokens, size: await ctx.gridSize() });
    if ( cell ) {
      await ctx.call("move-token", { tokenId: guerrier.id, x: cell.x, y: cell.y });
      await pause(800);
      const plain = await degree(bolt);
      if ( ctx.expect(plain === "half", `the creature gives half cover to an ordinary spell attack (${plain})`) ) {
        const own = await degree(flare);
        ctx.expect(own === "none", `Spellfire Flare: the half cover of a creature does not count (${own})`);
      }
      await ctx.call("move-token", { tokenId: guerrier.id, x: home.x, y: home.y });
      await pause(600);
    } else ctx.log("no free cell where the Guerrier would cover: the creature-cover step is not played");
    await put("coverThreeQuarters");
    let d = await degree(flare);
    ctx.expect(d === "none", `Spellfire Flare: three-quarters cover does not count (${d})`);
    d = await degree(bolt);
    ctx.expect(d === "threeQuarters", `the contrary: Fire Bolt keeps the three-quarters cover (${d})`);
    await put("coverTotal");
    d = await degree(flare);
    ctx.expect(d === "total", `Spellfire Flare: total cover still blocks (${d})`);
    await clear();

    // Rays: one attack card per slot level.
    const rays = async slot => {
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { face: 20, count: 8 });
      await ctx.use({ tokenId: sorc.id, itemId: flare, activityType: "attack", consume: false, targetTokenIds: [zombi.id],
        usageConfig: { spell: { slot: `spell${slot}` } } }).catch(err => ctx.log(`ray cast: ${err.message}`));
      await pause(9000);
      const msgs = await ctx.messagesSince(since);
      return { cards: msgs.filter(m => m.type === "usage").length, attacks: msgs.filter(m => m.rolls?.some(r => /^1d20/.test(r.formula ?? ""))).length };
    };
    let r = await rays(3);
    ctx.log(`rays at slot 3: ${JSON.stringify(r)}`);
    ctx.expect(r.cards === 3 || r.attacks === 3, `slot 3: three rays, one attack each (${JSON.stringify(r)})`);
    r = await rays(1);
    ctx.expect(r.cards === 1 || r.attacks === 1, `slot 1: one ray (${JSON.stringify(r)})`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
