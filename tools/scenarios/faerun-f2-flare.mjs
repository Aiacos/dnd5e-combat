/**
 * Heroes of Faerun F2, Spellfire Flare (`spellfire-flare`), « Arène de test »: the Ensorceleur is lent the spell.
 *  - Cover: the Guerrier interposed (half cover from a creature) and the cover conditions set by hand (three-quarters, total) on the Zombi.
 *    With the spell the cover that counts is none for half and three-quarters, and still total for total cover; the contrary: an
 *    ordinary spell attack (Fire Bolt) keeps the half cover.
 *  - The same on the real attack roll: the Armor Class the roll meets (the target's base AC with the spell; plus 2 / plus 5 for a Fire Bolt);
 *  - Rays: cast at slot 3, exactly three attack rolls (one per slot level), the first one the cast and two chained; at slot 1, exactly one;
 *  - Rays split between two targets: cast at slot 3 at the Zombi and the Bandit, the default split (two and one) is played.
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
    const baseAc = (await ctx.call("run-script", { args: { id: zombi.id }, code: `return canvas.tokens.get(args.id).actor.system.attributes.ac.value;` }))?.result;
    /** A real attack roll at the Zombi: the Armor Class the settled roll met. */
    const realAc = async itemId => {
      await ctx.engine("rigD20", { face: 10, count: 2 });
      const u = await ctx.use({ tokenId: sorc.id, itemId, activityType: "attack", consume: false, targetTokenIds: [zombi.id] });
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 40000 }).catch(() => null);
      await pause(1500);
      return r?.targets?.[0] ?? null;
    };
    const degree = async itemId => (await ctx.engine("cover", { attackerId: sorc.id, targetId: zombi.id, itemId, effective: true }))?.degree ?? "none";

    const cell = coveringCell({ sorc, zombi, guerrier, tokens, size: await ctx.gridSize() });
    if ( cell ) {
      await ctx.call("move-token", { tokenId: guerrier.id, x: cell.x, y: cell.y });
      await pause(800);
      const plain = await degree(bolt);
      if ( ctx.expect(plain === "half", `the creature gives half cover to an ordinary spell attack (${plain})`) ) {
        const own = await degree(flare);
        ctx.expect(own === "none", `Spellfire Flare: the half cover of a creature does not count (${own})`);
        const tf = await realAc(flare); const tb = await realAc(bolt);
        ctx.log(`real roll, half cover: flare ${JSON.stringify(tf)} ; bolt ${JSON.stringify(tb)}`);
        ctx.expect(tf?.ac === baseAc && tb?.ac === baseAc + 2, `the real roll, half cover of a creature: Armor Class ${tf?.ac} with the spell (base ${baseAc}), ${tb?.ac} with Fire Bolt (+2)`);
      }
      await ctx.call("move-token", { tokenId: guerrier.id, x: home.x, y: home.y });
      await pause(600);
    } else ctx.log("no free cell where the Guerrier would cover: the creature-cover step is not played");
    await put("coverThreeQuarters");
    let d = await degree(flare);
    ctx.expect(d === "none", `Spellfire Flare: three-quarters cover does not count (${d})`);
    d = await degree(bolt);
    ctx.expect(d === "threeQuarters", `the contrary: Fire Bolt keeps the three-quarters cover (${d})`);
    { const tf = await realAc(flare); const tb = await realAc(bolt);
      ctx.expect(tf?.ac === baseAc && tb?.ac === baseAc + 5, `the real roll, three-quarters cover: Armor Class ${tf?.ac} with the spell (base ${baseAc}), ${tb?.ac} with Fire Bolt (+5)`); }
    await put("coverTotal");
    d = await degree(flare);
    ctx.expect(d === "total", `Spellfire Flare: total cover still blocks (${d})`);
    await clear();

    // Rays: the cast and the chained ones, each its own attack roll.
    const MODULE = "dnd5e-combat";
    const answerSplit = async action => {
      let done = false;
      const result = action().finally(() => { done = true; });
      for ( let after = 0; after < 3; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 1200, details: true }).catch(() => null);
        const d = (r?.windows ?? []).find(w => (w.buttons ?? []).some(b => b.action === "ok") && /\bt0\b|name="t0"/.test(JSON.stringify(w)));
        if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "ok" }).catch(() => {});
        if ( done ) after++;
      }
      return result;
    };
    const rays = async (slot, targets) => {
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { face: 10, count: 12 });
      const u = await answerSplit(() => ctx.use({ tokenId: sorc.id, itemId: flare, activityType: "attack", consume: false, targetTokenIds: targets.map(t => t.id),
        usageConfig: { spell: { slot: `spell${slot}` } } }).catch(err => { ctx.log(`ray cast: ${err.message}`); return null; }));
      if ( u?.usageMessageId ) await ctx.settle(u.usageMessageId, { timeoutMs: 40000 }).catch(() => null);
      for ( const until = Date.now() + 30000; Date.now() < until; await pause(1500) ) {
        const usages = (await ctx.messagesSince(since)).filter(m => m.type === "usage");
        const steps = usages.map(m => (m.flags?.[MODULE] ?? m.flags)?.resolution?.step);
        if ( (usages.length >= slot) && steps.every(x => ["done", "missed"].includes(x)) ) break;
      }
      const msgs = await ctx.messagesSince(since);
      const usages = msgs.filter(m => m.type === "usage");
      const chained = usages.filter(m => m.flags?.[MODULE]?.projectileOf ?? m.flags?.projectileOf);
      const attacks = msgs.filter(m => m.type === "attack");
      const names = usages.map(m => [...(m.targets ?? []), ...(m.flags?.[MODULE]?.resolution?.targets ?? [])].map(t => t.name).find(Boolean) ?? "?");
      return { usages: usages.length, chained: chained.length, attacks: attacks.length, names };
    };
    let r = await rays(3, [zombi]);
    ctx.log(`rays at slot 3: ${JSON.stringify(r)}`);
    ctx.expect(r.attacks === 3 && r.chained === 2, `slot 3: exactly three attack rolls, two of them chained after the cast (${JSON.stringify(r)})`);
    r = await rays(1, [zombi]);
    ctx.expect(r.attacks === 1 && r.chained === 0, `slot 1: exactly one attack roll (${JSON.stringify(r)})`);
    r = await rays(3, [zombi, bandit]);
    ctx.log(`rays at slot 3, two targets: ${JSON.stringify(r)}`);
    ctx.expect(r.attacks === 3 && r.names.filter(n => /Zombi/.test(n)).length === 2 && r.names.filter(n => /Bandit/.test(n)).length === 1,
      `slot 3 at two targets: three rolls, two at the Zombi and one at the Bandit (${r.names.join(", ")})`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
