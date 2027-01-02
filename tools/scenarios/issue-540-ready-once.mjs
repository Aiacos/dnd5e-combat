/**
 * Issue #540 (§211, REA-73): a readied action « when an enemy comes within range » is offered once, when the enemy is within range. Seen from
 * the GM's client, which drags the Bandit; nobody else is connected: the GM answers for the Guerrier and the Paladin.
 *  A. the Opportunity Attack alone, on a path with a turn: offered once, as before;
 *  B. an item's reaction on approach (`onApproach`, a test feat): once, within its distance;
 *  C. the readied sword, 3 squares in a straight line: once, next to the Guerrier; declined, the walk ends and the plan stays;
 *  D. the window left to its timer: once, the plan stays; E. a path that turns before, then after, the reach;
 *  F. the reach crossed and left again: the readied action once, then the Opportunity Attack once;
 *  G. a wall that stops the walk short of the reach: nothing offered; a wall walked around: once;
 *  H. a longer reach: once, at its distance; I. the engine's walk (click): once;
 *  J. two readied actions, reached on two squares, then on the same one: each once, dragged and walked;
 *  K. accepted: once, in range, the attack is made, the walk ends.
 * Puts back: places, Hit Points, combat, walls, the test feat and its rule, the setting.
 */
import { readyWalk, windowsOf, pause } from "../lib/ready-walk.mjs";

const MODULE_ID = "dnd5e-combat";
const FEAT = "essai-540-on-approach", ACTIVITY = "essai540Approch1";

export default {
  name: "issue #540 — a readied action is offered once, within range",
  levels: ["full"],
  kind: "regression",
  fails: "C. straight line: offered once",

  async run(ctx) {
    const hero = await ctx.token("Guerrier"), second = await ctx.token("Paladin"), mover = await ctx.token("Bandit");
    const grid = await ctx.gridSize(), homes = new Map();
    for ( const t of [hero, second, mover] ) homes.set(t, { at: await ctx.position(t), hp: await ctx.hp(t) });
    const rect = (await ctx.call("run-script", { code: "const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y };" })).result;
    const w = readyWalk(ctx, { mover, grid, origin: { x: rect.x + (12 * grid), y: rect.y + (6 * grid) } });
    ctx.restore(async () => {
      for ( const [t, h] of homes ) {
        await ctx.call("move-token", { tokenId: t.id, x: h.at.x, y: h.at.y, elevation: h.at.elevation ?? 0 }).catch(() => {});
        await ctx.setHp(t, h.hp).catch(() => {});
      }
    });
    await w.place(hero, [0, 0]); await w.place(second, [0, 8]); await w.place(mover, [5, 0]);
    await ctx.setHp(mover, 300);
    await ctx.startCombat([hero, second, mover]);
    const s = await ctx.combat(), combat = s.combat ?? s.combats?.[0] ?? s;
    for ( const [t, value] of [[mover, 30], [hero, 20], [second, 10]] ) await ctx.call("set-initiative", { combatantId: combat.combatants.find(c => c.tokenId === t.id).id, value, combatId: ctx.ownCombat });
    await w.gm(`const c = game.combat; await c.update({ turn: c.turns.findIndex(t => t.tokenId === args.id) }); return true;`, { id: mover.id });
    await ctx.quiet("the Bandit's turn");
    const plan = async t => (await ctx.engine("budget", { tokenId: t.id })).readied;
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const part = async (letter, fn) => {
      if ( process.env.PART && !process.env.PART.split(",").includes(letter) ) return;
      try { await fn(); } catch ( err ) { ctx.expect(false, `${letter}. ${err.message}`); }
    };
    const once = (label, r, goal, expected=["Guerrier@1"]) => {
      ctx.expect(same(windowsOf(r.seen, "ready"), expected), `${label} (${windowsOf(r.seen, "ready").join(", ") || "none"})`);
      if ( goal ) ctx.expect(same(r.at, goal), `… and the walk ends where it was dragged (${r.at.join(", ")})`);
    };

    await part("A", async () => {
      await w.fresh(hero, second);
      const r = await w.go([1, 0], [[1, 1], [4, 1]]);
      ctx.expect(same(windowsOf(r.seen, "opportunity"), ["Guerrier@1"]), `A. the Opportunity Attack on a path with a turn: offered once, before the reach is left (${windowsOf(r.seen, "opportunity").join(", ") || "none"})`);
      ctx.expect(same(r.at, [4, 1]), `… and the walk ends where it was dragged (${r.at.join(", ")})`);
    });

    await part("B", async () => {
      await w.fresh(hero, second);
      const itemData = { name: "Test: on approach", type: "feat", img: "icons/svg/shield.svg", system: { identifier: FEAT, activities: { [ACTIVITY]: {
        _id: ACTIVITY, type: "utility", name: "React", activation: { type: "reaction", value: 1 }, range: { units: "self" } } } } };
      await ctx.call("upsert-actor-item", { actorId: hero.actorId, itemData, match: { path: "system.identifier", value: FEAT } });
      const lent = await ctx.itemId(hero.id, FEAT);
      const { before } = await ctx.engine("overrideContent", { identifier: FEAT, entry: { onApproach: { activity: ACTIVITY, distance: 5, units: "ft" } } });
      let gone = false;
      const back = async () => {
        if ( gone ) return;
        gone = true;
        await ctx.engine("overrideContent", { identifier: FEAT, entry: before }).catch(() => {});
        await ctx.call("remove-embedded-item", { documentType: "Actor", id: hero.actorId, itemId: lent }).catch(() => {});
      };
      ctx.restore(back);
      const r = await w.go([4, 0], [[1, 0]]);
      ctx.expect(same(windowsOf(r.seen, "approach"), ["Guerrier@1"]), `B. a reaction on approach: offered once, within its distance (${windowsOf(r.seen, "approach").join(", ") || "none"})`);
      ctx.expect(same(r.at, [1, 0]), `… and the walk ends where it was dragged (${r.at.join(", ")})`);
      await back();
    });

    await w.fresh(hero, second);
    await w.ready(hero);
    await part("C", async () => {
      once("C. straight line: offered once, next to the Guerrier", await w.go([4, 0], [[1, 0]]), [1, 0]);
      ctx.expect((await plan(hero))?.trigger === "enters", "… declined: the action stays readied");
    });
    await part("D", async () => {
      const set = await ctx.engine("setting", { key: "combatWindowSeconds", value: 3 });
      const back = () => ctx.engine("setting", { key: "combatWindowSeconds", value: set.before });
      ctx.restore(() => back().catch(() => {}));
      once("D. unanswered: offered once", await w.go([4, 0], [[1, 0]], { answer: "wait" }), [1, 0]);
      ctx.expect((await plan(hero))?.trigger === "enters", "… the action stays readied");
      await back();
    });
    await part("E", async () => {
      once("E. a turn before the reach: offered once", await w.go([4, 3], [[4, 0], [1, 0]]), [1, 0]);
      once("E. a turn within the reach: offered once", await w.go([4, 1], [[1, 1], [1, -1]]), [1, -1]);
    });
    await part("F", async () => {
      const r = await w.go([3, 1], [[-3, 1]]);
      once("F. the reach crossed: the readied action offered once", r, [-3, 1]);
      ctx.expect(windowsOf(r.seen, "opportunity").length === 1, `… then the Opportunity Attack once (${windowsOf(r.seen, "opportunity").join(", ") || "none"})`);
    });
    await part("G", async () => {
      const wall = async (col, top, bottom, sight=20) => w.gm(`const [d] = await canvas.scene.createEmbeddedDocuments("Wall", [{ c: [args.x, args.top, args.x, args.bottom], sight: args.sight, light: args.sight }]); return d.id;`,
        { sight, x: w.px([col, 0]).x, top: w.px([0, top]).y, bottom: w.px([0, bottom]).y });
      const drop = id => w.gm(`await canvas.scene.walls.get(args.id)?.delete(); return true;`, { id });
      let id = await wall(3, -3, 4, 0);   // seen through: the Guerrier sees the Bandit from the start
      ctx.restore(() => drop(id));
      once("G. a wall stops the walk 3 squares away: nothing offered", await w.go([5, 0], [[4, 0], [1, 0]]), null, []);
      await drop(id);
      id = await wall(2, -3, 1);
      once("G. around the end of a wall: offered once", await w.go([4, 0], [[3, 1], [2, 2], [1, 1]]), [1, 1]);
      await drop(id);
      // For the record, not judged: next to the Guerrier but behind a wall, then in the open without having left the 5 feet.
      id = await wall(1, -1, 1);
      const r = await w.go([3, 0], [[1, 0], [1, 1], [0, 1]]);
      ctx.log(`adjacent behind a wall, then in the open: ${r.seen.length} window(s)`);
      await drop(id);
      id = await wall(2, -3, 1);
      const hidden = await w.go([4, 0], [[3, 1], [2, 2], [1, 1]], { checkpoint: false });
      ctx.log(`out of sight when the walk starts, in one stretch around the wall: ${hidden.seen.length} window(s)`);
      await drop(id);
    });
    await part("I", async () => once("I. the engine's walk: offered once", await w.go([4, 0], [[1, 0]], { click: true }), [1, 0]));
    await part("J", async () => {
      await w.ready(second);
      await w.place(second, [-2, 0]);
      once("J. two readied actions, two squares: each offered once", await w.go([3, 1], [[-1, 1]]), [-1, 1], ["Guerrier@1", "Paladin@1"]);
      await w.place(second, [0, 1]);
      const both = r => windowsOf(r.seen, "ready").sort();
      for ( const click of [false, true] ) {
        const r = await w.go([4, 0], [[1, 0]], { click });
        ctx.expect(same(both(r), ["Guerrier@1", "Paladin@1"]) && same(r.at, [1, 0]), `J. reached on the same square, ${click ? "walked" : "dragged"}: each offered once (${both(r).join(", ") || "none"})`);
      }
      await w.fresh(second);
      await w.place(second, [0, 8]);
    });
    await part("H", async () => {
      await w.fresh(hero);
      await w.ready(hero, { reach: 15 });
      once("H. a range of 15 ft: offered once, at that distance", await w.go([6, 0], [[1, 0]]), [1, 0], ["Guerrier@3"]);
    });
    await part("K", async () => {
      await w.fresh(hero, second);
      await w.ready(hero);
      const since = await ctx.lastMessageId();
      once("K. accepted: offered once", await w.go([4, 0], [[1, 0]], { answer: "use" }), [1, 0]);
      const made = (await ctx.messagesSince(since)).filter(m => m.flags?.[MODULE_ID]?.readiedRelease === true).length;
      ctx.expect(made === 1, `… the readied attack is made, once (${made})`);
      const b = await ctx.engine("budget", { tokenId: hero.id });
      ctx.expect(!b.readied && (b.reaction === 0), "… the plan is used up, the Reaction spent");
    });
    await pause(300);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
