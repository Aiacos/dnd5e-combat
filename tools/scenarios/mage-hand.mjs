/**
 * Mage Hand: it floats, stays within 30 ft of its caster, is commanded with an action. Arène de test, spell and Mage Hand Legerdemain
 * lent from the Player's Handbook to the Magicien.
 *  1. Placed next to the Magicien: 5 ft up, flying, hovering, never Falling.
 *  2. Range, both sides of the limit: a hand 25 ft away stays when the Magicien is pushed to exactly 30 ft, vanishes when he is pushed
 *     5 ft farther (a push is a `displace` step, as the engine's own); a hand displaced beyond 30 ft vanishes; one placed 40 ft away
 *     vanishes at once.
 *  3. Cast again: the new hand replaces the old one.
 *  4. In combat, the Magicien's turn: asked to go 40 ft the hand goes 30 ft and costs the action, not the Bonus Action; on the Zombi's
 *     turn it does not move. With Mage Hand Legerdemain it costs the Bonus Action, the action when that one is spent, and does not move with neither.
 *  5. Another scene: the Magicien moving there loses the hand left behind; his token removed from a scene, the hand there goes.
 * Fixed: initiative. Restored: combat, position, summoned tokens, lent items, the temporary scene.
 */
import { patchBudget } from "../lib/faerun-f6.mjs";

const PHB = "Compendium.dnd-players-handbook.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Places the hand at a point, without consuming anything (GM page). */
const PLACE = `
const token = canvas.scene.tokens.get(args.caster);
const activity = token?.actor?.items.get(args.item)?.system.activities.find(a => a.type === "summon");
if ( !activity ) return { error: "no summon activity" };
activity.getPlacement = async () => [{ x: args.x, y: args.y, elevation: 0, rotation: 0 }];
try {
  const [t] = (await activity.placeSummons({ profile: activity.profiles[0]?._id })) ?? [];
  return { id: t?.id ?? null, name: t?.name ?? null };
} finally { delete activity.getPlacement; }`;

export default {
  name: "Mage Hand — floats, vanishes beyond 30 ft (push, displacement, placement, scene), replaced, commanded with an action",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien and Zombi required: not applicable"); return; }
    await ctx.closeWindowsAfter();   // "Look of the summon" (DAS Animations)
    const [mage, zombi] = await Promise.all(["Magicien", "Zombi"].map(n => ctx.token(n)));
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 })).result;
    const grid = await ctx.gridSize();
    const tokens0 = new Set(tokens.map(t => t.id));
    const home = await ctx.position(mage);
    let sceneId = null;
    ctx.restore(async () => {
      if ( ctx.ownCombat ) await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
      ctx.ownCombat = null;
      if ( sceneId ) await gm(`await game.scenes.get(args.id)?.delete(); return true;`, { id: sceneId }).catch(() => {});
      for ( const t of await ctx.liveTokens() ) if ( !tokens0.has(t.id) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
      await ctx.call("move-token", { tokenId: mage.id, x: home.x, y: home.y, elevation: 0 }).catch(() => {});
    });
    const spell = await ctx.ensureItem(mage, PHB + "spells.Item.phbsplMageHand00");
    const rect = await gm(`const r = canvas.scene.dimensions.sceneRect; return { x: r.x, y: r.y, w: r.width, h: r.height };`);
    // The hand goes along `dir`, the pushes the other way: 10 squares of room on one side, 2 on the other.
    const dir = (home.x + (11 * grid) <= rect.x + rect.w) ? 1 : -1;
    const down = (home.y + (9 * grid) <= rect.y + rect.h) ? 1 : -1;
    const at = n => ({ x: home.x + (dir * n * grid), y: home.y });
    const place = async n => {
      const r = await gm(PLACE, { caster: mage.id, item: spell, ...at(n) });
      await pause(2500);
      if ( r?.error ) ctx.log(`placement: ${r.error}`);
      return r?.id ?? null;
    };
    const live = async id => (await ctx.liveTokens()).some(t => t.id === id);
    const pos = async id => { const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: id }); return { x: data.x, y: data.y }; };
    const displace = async (id, n) => {
      await gm(`const t = canvas.scene.tokens.get(args.id);
        await t.move([{ x: args.x, y: args.y, elevation: t._source.elevation, action: "displace" }], { constrainOptions: { ignoreWalls: true, ignoreCost: true } });
        return true;`, { id, ...at(n) });
      await pause(2000);
    };

    // 1. Floating.
    const first = await place(1);
    if ( !ctx.expect(!!first && (await live(first)), "the hand is placed next to the Magicien") ) return;
    const f = await gm(`const t = canvas.scene.tokens.get(args.id); const m = t.actor.system.attributes.movement;
      return { elevation: t.elevation, mode: t.movementAction, hover: m.hover, fly: m.speeds?.fly, falling: t.actor.statuses.has("falling") };`, { id: first });
    ctx.expect((f.elevation === 5) && (f.mode === "fly") && f.hover && (Number(f.fly) === 30) && !f.falling,
      `it hovers 5 ft up, Fly 30 ft, not Falling (${JSON.stringify(f)})`);

    // 3 (played here: a hand is on the scene). Cast again.
    const second = await place(5);
    ctx.expect(!(await live(first)) && (await live(second)), "cast again: the new hand replaces the old one");

    // 2. Range: the hand is 25 ft away.
    await displace(mage.id, -1);
    ctx.expect(await live(second), "the Magicien pushed 5 ft away: exactly 30 ft, the hand stays");
    await displace(mage.id, -2);
    ctx.expect(!(await live(second)), "pushed 5 ft farther: 35 ft, the hand vanishes");
    await displace(mage.id, 0);
    const third = await place(5);
    await displace(third, 6);
    ctx.expect(await live(third), "the hand itself displaced to 30 ft stays");
    await displace(third, 7);
    ctx.expect(!(await live(third)), "displaced to 35 ft, it vanishes");
    const far = await place(8);
    ctx.expect(!!far && !(await live(far)), "placed 40 ft away, it vanishes at once");

    // 4. In combat.
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId; };
    const turnOf = async t => {
      for ( let i = 0; (i < 4) && ((await current()) !== t.id); i++ ) { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1500); }
      return (await current()) === t.id;
    };
    const budget = async () => { const b = await ctx.engine("budget", { tokenId: mage.id }); return { action: b?.action, bonus: b?.bonus }; };
    /** An engine move of the hand, in squares; the refusal window, if any, is given up and its text kept in `refused`. */
    let refused = null;
    const move = async (id, squares) => {
      const p = await pos(id);
      refused = null;
      let over = false;
      const going = ctx.engine("move", { tokenId: id, point: { x: p.x + (grid / 4), y: p.y + (down * squares * grid) + (grid / 4) } }).finally(() => { over = true; });
      for ( let i = 0; (i < 20) && !over; i++ ) {
        await pause(500);
        const { windows = [] } = await ctx.call("list-dialogs", { dialogsOnly: true });
        const d = windows.find(w => (w.buttons ?? []).some(b => b.action === "cancel"));
        if ( !d ) continue;
        refused = [d.title, d.content, d.text].filter(Boolean).join(" ").replace(/\s+/g, " ").slice(0, 200);
        await ctx.call("answer-dialog", { id: d.id, button: "cancel" });
        break;
      }
      await going;
      await pause(2500);
      return Math.round(Math.abs((await pos(id)).y - p.y) / grid);
    };
    await ctx.startCombat([mage, zombi]);
    for ( const [i, t] of [mage, zombi].entries() ) {
      const c = (await state()).combatants.find(x => x.tokenId === t.id);
      await ctx.call("set-initiative", { combatId: ctx.ownCombat, combatantId: c.id, value: 20 - (10 * i) });
    }
    if ( !ctx.expect(await turnOf(mage), "combat: the Magicien's turn") ) return;
    let hand = await place(3);
    const b0 = await budget();
    const went = await move(hand, 8);
    const b1 = await budget();
    ctx.expect((went === 6) && (b0.action === 1) && (b1.action === 0) && (b1.bonus === b0.bonus),
      `asked for 40 ft the hand moves ${went * 5} ft and costs the action only (${JSON.stringify(b0)} → ${JSON.stringify(b1)})`);
    ctx.expect((await move(hand, -2)) === 0, "its 30 ft of the turn spent, the hand does not move again");
    await turnOf(zombi);
    ctx.expect(((await move(hand, -2)) === 0) && !!refused, `on the Zombi's turn the hand does not move (${refused})`);
    await ctx.ensureItem(mage, PHB + "classes.Item.phbrgeMageHandLe");
    await turnOf(mage);
    const b2 = await budget();
    const back = await move(hand, -2);
    const b3 = await budget();
    ctx.expect((back === 2) && (b2.bonus === 1) && (b3.bonus === 0) && (b3.action === b2.action),
      `with Mage Hand Legerdemain the move costs the Bonus Action only (${JSON.stringify(b2)} → ${JSON.stringify(b3)})`);
    const again = await move(hand, -1);
    const b4 = await budget();
    ctx.expect((again === 1) && (b4.bonus === b3.bonus) && (b4.action === b3.action), "5 ft more within the same command cost nothing");
    // Next round, the Bonus Action already spent on something else.
    await turnOf(zombi);
    await turnOf(mage);
    await patchBudget(ctx, mage, { bonus: 0 });
    const b5 = await budget();
    const byAction = await move(hand, 1);
    const b6 = await budget();
    ctx.expect((byAction === 1) && (b5.bonus === 0) && (b5.action === 1) && (b6.action === 0),
      `its Bonus Action already spent, the move costs the action (${JSON.stringify(b5)} → ${JSON.stringify(b6)})`);
    await turnOf(zombi);
    await turnOf(mage);
    await patchBudget(ctx, mage, { bonus: 0, action: 0 });
    ctx.expect(((await move(hand, 1)) === 0) && !!refused, `neither left: the hand does not move (${refused})`);
    await ctx.call("end-combat", { combatId: ctx.ownCombat });
    ctx.ownCombat = null;
    await pause(1500);

    // 5. Another scene.
    const other = await gm(`const mage = canvas.scene.tokens.get(args.mage); if ( !mage.actorLink ) return { linked: false };
      const scene = await Scene.create({ name: "DAS test - Mage Hand", width: 2000, height: 2000, grid: { size: 100 } });
      const level = scene.levels?.contents?.[0]?.id;
      const data = foundry.utils.mergeObject(mage.toObject(), { x: 500, y: 500, elevation: 0, ...(level ? { level } : {}) });
      const copy = foundry.utils.mergeObject(canvas.scene.tokens.get(args.hand).toObject(), { x: 700, y: 500, ...(level ? { level } : {}) });
      delete data._id; delete copy._id;
      const [m] = await scene.createEmbeddedDocuments("Token", [data]);
      return { linked: true, scene: scene.id, mage: m.id, copy };`, { mage: mage.id, hand });
    if ( !ctx.expect(other?.linked, "the Magicien's token is linked to its actor (needed for the change of scene)") ) return;
    sceneId = other.scene;
    await pause(1500);
    ctx.expect(await live(hand), "his token only placed on another scene: the hand stays");
    await gm(`await game.scenes.get(args.s).tokens.get(args.m).move([{ x: 600, y: 500, action: "displace" }]); return true;`, { s: sceneId, m: other.mage });
    await pause(2500);
    ctx.expect(!(await live(hand)), "he moves on the other scene: the hand left behind vanishes");
    const left = await gm(`const s = game.scenes.get(args.s);
      const [h] = await s.createEmbeddedDocuments("Token", [args.copy]);
      await new Promise(r => setTimeout(r, 2000));
      const before = s.tokens.has(h.id);
      await s.tokens.get(args.m).delete();
      await new Promise(r => setTimeout(r, 2500));
      return { before, after: s.tokens.has(h.id) };`, { s: sceneId, m: other.mage, copy: other.copy });
    ctx.expect(left?.before && !left.after, `his token leaves a scene: the hand there vanishes (${JSON.stringify(left)})`);
  }
};
